import type { Album, Artist, PlaybackInfo, ProviderCapabilities, Track } from '../../src/types/music.ts';
import type { MusicProviderAdapter, SearchResult } from './types.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface YouTubeThumbnail {
  url?: string;
}

interface YouTubeSearchItem {
  id?: {
    videoId?: string;
    channelId?: string;
  };
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: {
      high?: YouTubeThumbnail;
      medium?: YouTubeThumbnail;
      default?: YouTubeThumbnail;
    };
  };
}

interface YouTubeVideoDetail {
  id: string;
  contentDetails?: {
    duration?: string;
  };
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: {
      high?: YouTubeThumbnail;
      medium?: YouTubeThumbnail;
      default?: YouTubeThumbnail;
    };
  };
}

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const CACHE_TTL_MS = 15 * 60 * 1000; // Generous cache to conserve daily YouTube API quota
const MAX_CACHE_ENTRIES = 160;
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const ACCENT_PALETTE = ['#e85d3f', '#b85c4e', '#c97b4a', '#7e8694', '#687e75'];

function pickAccent(seed: string): string {
  const num = seed.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return ACCENT_PALETTE[Math.abs(num) % ACCENT_PALETTE.length];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseIsoDuration(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  return hours * 3600 + mins * 60 + secs;
}

function pickThumbnail(thumbs?: { high?: YouTubeThumbnail; medium?: YouTubeThumbnail; default?: YouTubeThumbnail }): string | undefined {
  const candidate = thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url;
  if (!candidate) return undefined;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function extractYear(publishedAt?: string): number | undefined {
  if (!publishedAt) return undefined;
  const year = Number(publishedAt.slice(0, 4));
  return Number.isFinite(year) && year > 2004 && year < 2100 ? year : undefined;
}

export class YouTubeProviderAdapter implements MusicProviderAdapter {
  readonly id = 'youtube';
  readonly name = 'YouTube Data API v3';
  readonly documentationUrl = 'https://developers.google.com/youtube/v3';

  readonly capabilities: ProviderCapabilities = {
    supportsSearchTracks: true,
    supportsSearchArtists: false,
    supportsSearchAlbums: false,
    supportsFullPlayback: true,
    supportsPreviewPlayback: false,
    supportsOfflineDownloads: false,
    supportsSynchronizedRooms: false,
    requiresUserAuth: false,
    attributionRequired: true,
  };

  private cache = new Map<string, CacheEntry<unknown>>();

  private getApiKey(): string {
    return process.env.YOUTUBE_API_KEY?.trim() ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  private async fetchJson<T>(path: string, query: URLSearchParams): Promise<T> {
    const key = this.getApiKey();
    if (!key) {
      throw new Error('YOUTUBE_API_KEY is not configured on the server.');
    }
    query.set('key', key);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`${YT_API_BASE}${path}?${query.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        let message = `YouTube API returned HTTP ${res.status}.`;
        try {
          const body = (await res.json()) as { error?: { message?: string } };
          if (body?.error?.message) {
            message = body.error.message;
          }
        } catch {
          // Keep status message
        }
        throw new Error(message);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async enrichDurations(videoIds: string[]): Promise<Map<string, YouTubeVideoDetail>> {
    const map = new Map<string, YouTubeVideoDetail>();
    const valid = videoIds.filter((id) => VIDEO_ID_RE.test(id)).slice(0, 50);
    if (valid.length === 0) return map;

    const params = new URLSearchParams({
      part: 'contentDetails,snippet',
      id: valid.join(','),
    });
    const json = await this.fetchJson<{ items?: YouTubeVideoDetail[] }>('/videos', params);
    for (const item of json.items ?? []) {
      if (item.id && VIDEO_ID_RE.test(item.id)) {
        map.set(item.id, item);
      }
    }
    return map;
  }

  private mapVideo(videoId: string, snippet?: YouTubeSearchItem['snippet'], durationIso?: string): Track | null {
    if (!VIDEO_ID_RE.test(videoId)) return null;
    const rawTitle = snippet?.title?.trim();
    if (!rawTitle) return null;

    return {
      id: `youtube_${videoId}`,
      providerId: this.id,
      providerTrackId: videoId,
      title: decodeHtmlEntities(rawTitle),
      artist: decodeHtmlEntities(snippet?.channelTitle?.trim() || 'YouTube Music'),
      album: 'YouTube Official Embed',
      artworkUrl: pickThumbnail(snippet?.thumbnails),
      durationSec: parseIsoDuration(durationIso),
      genre: 'Music Video',
      releaseYear: extractYear(snippet?.publishedAt),
      availability: 'embed_only',
      // Official embed URL only — no audio scraping or downloading
      streamUrl: `https://www.youtube.com/embed/${videoId}`,
      licenseInfo: 'Played via the official YouTube embedded player',
      attribution: 'Video via YouTube',
      accentColor: pickAccent(videoId),
      isDemoSynth: false,
    };
  }

  async getPopularMusic(limit = 12): Promise<SearchResult<Track>> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 25);
    const cacheKey = `popular:${safeLimit}`;
    const cached = this.getCached<SearchResult<Track>>(cacheKey);
    if (cached) return cached;

    const params = new URLSearchParams({
      part: 'snippet,contentDetails',
      chart: 'mostPopular',
      videoCategoryId: '10',
      maxResults: String(safeLimit),
    });
    const json = await this.fetchJson<{ items?: YouTubeVideoDetail[] }>('/videos', params);
    const items = (json.items ?? [])
      .map((item) => this.mapVideo(item.id, item.snippet, item.contentDetails?.duration))
      .filter((t): t is Track => Boolean(t));

    const result: SearchResult<Track> = {
      items,
      total: items.length,
      providerId: this.id,
      page: 1,
      hasMore: false,
    };
    this.setCached(cacheKey, result);
    return result;
  }

  async searchTracks(query: string, limit = 16, page = 1): Promise<SearchResult<Track>> {
    const trimmed = query.trim();
    if (!trimmed) return { items: [], total: 0, providerId: this.id, page, hasMore: false };
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 25);
    const cacheKey = `search:${trimmed.toLowerCase()}:${safeLimit}:${page}`;
    const cached = this.getCached<SearchResult<Track>>(cacheKey);
    if (cached) return cached;

    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      videoCategoryId: '10',
      maxResults: String(safeLimit),
      q: trimmed,
    });
    const json = await this.fetchJson<{ items?: YouTubeSearchItem[] }>('/search', params);
    const videoIds = (json.items ?? [])
      .map((i) => i.id?.videoId)
      .filter((id): id is string => Boolean(id && VIDEO_ID_RE.test(id)));

    const detailsMap = await this.enrichDurations(videoIds).catch(() => new Map<string, YouTubeVideoDetail>());

    const items = (json.items ?? [])
      .map((i) => {
        const vid = i.id?.videoId;
        if (!vid) return null;
        const detail = detailsMap.get(vid);
        return this.mapVideo(vid, detail?.snippet ?? i.snippet, detail?.contentDetails?.duration);
      })
      .filter((t): t is Track => Boolean(t));

    const result: SearchResult<Track> = {
      items,
      total: items.length,
      providerId: this.id,
      page,
      hasMore: false,
    };
    this.setCached(cacheKey, result);
    return result;
  }

  async searchArtists(): Promise<SearchResult<Artist>> {
    return { items: [], total: 0, providerId: this.id, page: 1, hasMore: false };
  }

  async searchAlbums(): Promise<SearchResult<Album>> {
    return { items: [], total: 0, providerId: this.id, page: 1, hasMore: false };
  }

  async getTrack(providerTrackId: string): Promise<Track | null> {
    if (!VIDEO_ID_RE.test(providerTrackId)) return null;
    const cacheKey = `track:${providerTrackId}`;
    const cached = this.getCached<Track>(cacheKey);
    if (cached) return cached;

    const details = await this.enrichDurations([providerTrackId]);
    const item = details.get(providerTrackId);
    const mapped = item ? this.mapVideo(item.id, item.snippet, item.contentDetails?.duration) : null;
    if (mapped) this.setCached(cacheKey, mapped);
    return mapped;
  }

  async getPlaybackInfo(providerTrackId: string): Promise<PlaybackInfo> {
    if (!VIDEO_ID_RE.test(providerTrackId)) {
      return { trackId: `youtube_${providerTrackId}`, providerId: this.id, availability: 'unavailable' };
    }
    return {
      trackId: `youtube_${providerTrackId}`,
      providerId: this.id,
      availability: 'embed_only',
      streamUrl: `https://www.youtube.com/embed/${providerTrackId}`,
      attribution: 'Video via YouTube',
    };
  }

  async checkAvailability(providerTrackId: string): Promise<boolean> {
    return VIDEO_ID_RE.test(providerTrackId);
  }
}
