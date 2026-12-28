import {
  archiveProvider,
  audiusProvider,
  jamendoProvider,
  providerRegistry,
  radioProvider,
  youtubeProvider,
} from './registry.ts';
import { normalizeSearchCacheKey, youtubeMusicCache } from './youtubeMusicCache.ts';
import type { Album, Artist, Track } from '../../src/types/music.ts';

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SUPABASE_TIMEOUT_MS = 5000;
const ACCENT_PALETTE = ['#e85d3f', '#b85c4e', '#c97b4a', '#7e8694', '#687e75'];
const SEARCH_FILLER_WORDS = new Set([
  'song',
  'songs',
  'music',
  'track',
  'tracks',
  'audio',
  'video',
  'official',
  'lyrics',
  'lyric',
  'full',
  'hd',
  '4k',
  'feat',
  'ft',
  'remix',
  'version',
  'the',
  'and',
  'for',
  'with',
  'from',
  'play',
  'me',
  'my',
]);
let searchTagsMissingUntil = 0;

interface SupabaseSongRow {
  video_id: string;
  title: string;
  artist_name: string;
  mood?: string | null;
  search_tags?: string | null;
  status?: string | null;
  fetched_at?: string | null;
}

export interface SearchMusicOptions {
  query: string;
  type?: 'tracks' | 'artists' | 'albums';
  provider?: string;
  limit?: number;
  page?: number;
  reason?: string;
  allowYoutubeFallback?: boolean;
}

export interface SearchMusicResult<T = Track | Artist | Album> {
  items: T[];
  total: number;
  providerId: string;
  page: number;
  hasMore: boolean;
  sourceCounts?: Record<string, number>;
  debugLogs?: string[];
}

interface SupabaseRuntimeConfig {
  url: string | null;
  readKey: string;
  secretKey: string;
  testMode: boolean;
  maxSave: number;
}

function pickAccent(seed: string): string {
  const num = seed.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return ACCENT_PALETTE[Math.abs(num) % ACCENT_PALETTE.length];
}

function sanitizeLogValue(value: string, maxLen = 120): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function validateSupabaseUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getSupabaseConfig(): SupabaseRuntimeConfig {
  const url = validateSupabaseUrl(process.env.SUPABASE_URL);
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim() ?? '';
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  // Prefer secret key server-side; fall back to publishable key for read-only SELECTs
  const readKey = secretKey || publishableKey;
  const testMode = process.env.SUPABASE_CACHE_TEST_MODE?.trim().toLowerCase() === 'true';
  const rawMax = Number(process.env.SUPABASE_CACHE_MAX_SAVE ?? 5);
  const maxSave = Number.isFinite(rawMax) ? Math.min(Math.max(Math.trunc(rawMax), 1), 25) : 5;
  return { url, readKey, secretKey, testMode, maxSave };
}

function sanitizePostgrestIlikeTerm(raw: string): string {
  // Strip PostgREST filter metacharacters and SQL wildcards to prevent filter injection
  return raw
    .replace(/[(),*\\"%_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function extractSearchTokens(safeTerm: string): string[] {
  const rawTokens = safeTerm
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}]+/gu, ''))
    .filter((t) => t.length >= 2);
  const uniqueAll = Array.from(new Set(rawTokens));
  const core = uniqueAll.filter((t) => !SEARCH_FILLER_WORDS.has(t));
  return (core.length > 0 ? core : uniqueAll).slice(0, 6);
}

function isMissingSearchTagsError(status: number, bodyText: string): boolean {
  if (status !== 400) return false;
  return (
    bodyText.includes('search_tags') ||
    bodyText.includes('PGRST204') ||
    bodyText.includes('42703')
  );
}

function buildSupabaseHeaders(apiKey: string, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: apiKey,
    Accept: 'application/json',
    ...extra,
  };
  // Send Bearer auth for legacy JWT keys; opaque sb_publishable_/sb_secret_ keys authenticate via apikey header
  if (apiKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

function supabaseRowToTrack(row: SupabaseSongRow): Track | null {
  const videoId = typeof row.video_id === 'string' ? row.video_id.trim() : '';
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const title = typeof row.title === 'string' ? row.title.trim() : '';
  const artist = typeof row.artist_name === 'string' ? row.artist_name.trim() : '';
  if (!title || !artist) return null;

  return {
    id: `youtube_${videoId}`,
    providerId: 'youtube',
    providerTrackId: videoId,
    title,
    artist,
    album: 'YouTube Music',
    artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSec: 0,
    genre: 'Music',
    mood: typeof row.mood === 'string' && row.mood.trim() ? row.mood.trim() : undefined,
    availability: 'embed_only',
    streamUrl: `https://www.youtube.com/embed/${videoId}`,
    licenseInfo: 'Official embedded YouTube Music player',
    attribution: 'Music via YouTube',
    accentColor: pickAccent(videoId),
    isDemoSynth: false,
  };
}

function interleaveArrays<T>(groups: T[][]): T[] {
  const out: T[] = [];
  const maxLen = groups.reduce((acc, g) => Math.max(acc, g.length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const group of groups) {
      if (i < group.length) out.push(group[i]);
    }
  }
  return out;
}

async function fetchSupabaseSongs(
  orFilter: string,
  limit: number,
  config: SupabaseRuntimeConfig,
  includeSearchTags: boolean
): Promise<{ rows: SupabaseSongRow[]; missingSearchTags?: boolean; errorStatus?: number; errorText?: string }> {
  const selectCols = includeSearchTags
    ? 'video_id,title,artist_name,mood,search_tags,status,fetched_at'
    : 'video_id,title,artist_name,mood,status,fetched_at';
  const params = new URLSearchParams({
    select: selectCols,
    status: 'eq.active',
    or: orFilter,
    limit: String(Math.min(Math.max(Math.trunc(limit), 1), 50)),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  try {
    const res = await fetch(`${config.url}/rest/v1/songs?${params.toString()}`, {
      method: 'GET',
      headers: buildSupabaseHeaders(config.readKey),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (includeSearchTags && isMissingSearchTagsError(res.status, errText)) {
        searchTagsMissingUntil = Date.now() + 60_000;
        return { rows: [], missingSearchTags: true };
      }
      return { rows: [], errorStatus: res.status, errorText: errText };
    }
    const data = (await res.json()) as unknown;
    return { rows: Array.isArray(data) ? (data as SupabaseSongRow[]) : [] };
  } finally {
    clearTimeout(timer);
  }
}

function buildExactOrFilter(safeTerm: string, includeSearchTags: boolean): string {
  const clauses = [
    `title.ilike.*${safeTerm}*`,
    `artist_name.ilike.*${safeTerm}*`,
    `mood.ilike.*${safeTerm}*`,
  ];
  if (includeSearchTags) {
    clauses.push(`search_tags.ilike.*${safeTerm}*`);
  }
  return `(${clauses.join(',')})`;
}

function buildTokenOrFilter(tokens: string[], includeSearchTags: boolean): string {
  const clauses: string[] = [];
  for (const token of tokens) {
    clauses.push(`title.ilike.*${token}*`, `artist_name.ilike.*${token}*`, `mood.ilike.*${token}*`);
    if (includeSearchTags) {
      clauses.push(`search_tags.ilike.*${token}*`);
    }
  }
  return `(${clauses.join(',')})`;
}

function rankTokenMatches(rows: SupabaseSongRow[], tokens: string[], limit: number): SupabaseSongRow[] {
  const minHits = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.6);
  const scored: Array<{ row: SupabaseSongRow; hits: number }> = [];

  for (const row of rows) {
    const haystack = [row.title, row.artist_name, row.mood ?? '', row.search_tags ?? '']
      .join(' ')
      .toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    if (hits >= minHits) {
      scored.push({ row, hits });
    }
  }

  scored.sort((a, b) => b.hits - a.hits);
  return scored.slice(0, limit).map((s) => s.row);
}

async function querySupabaseSongs(
  query: string,
  limit: number,
  config: SupabaseRuntimeConfig
): Promise<{ rows: SupabaseSongRow[]; configured: boolean; matchMode?: 'exact' | 'tokens'; log?: string }> {
  if (!config.url || !config.readKey) {
    return { rows: [], configured: false };
  }
  const safeTerm = sanitizePostgrestIlikeTerm(query);
  if (!safeTerm) {
    return { rows: [], configured: true };
  }

  let includeSearchTags = Date.now() >= searchTagsMissingUntil;
  const clampedLimit = Math.min(Math.max(Math.trunc(limit), 1), 25);

  try {
    // Pass 1: exact phrase match across title, artist_name, mood (and search_tags when available)
    let exactRes = await fetchSupabaseSongs(
      buildExactOrFilter(safeTerm, includeSearchTags),
      clampedLimit,
      config,
      includeSearchTags
    );
    if (exactRes.missingSearchTags) {
      includeSearchTags = false;
      exactRes = await fetchSupabaseSongs(
        buildExactOrFilter(safeTerm, false),
        clampedLimit,
        config,
        false
      );
    }
    if (exactRes.errorStatus) {
      const log = `[DB READ ERR] q="${sanitizeLogValue(query)}" status=${exactRes.errorStatus} error="${sanitizeLogValue(exactRes.errorText ?? '', 200)}"`;
      console.warn(log);
      return { rows: [], configured: true, log };
    }
    if (exactRes.rows.length > 0) {
      return { rows: exactRes.rows, configured: true, matchMode: 'exact' };
    }

    // Pass 2: multi-token fallback for queries split across title/artist/mood/tags
    const tokens = extractSearchTokens(safeTerm);
    if (tokens.length < 2) {
      return { rows: [], configured: true };
    }

    const tokenRes = await fetchSupabaseSongs(
      buildTokenOrFilter(tokens, includeSearchTags),
      50,
      config,
      includeSearchTags
    );
    if (tokenRes.errorStatus) {
      const log = `[DB READ ERR] q="${sanitizeLogValue(query)}" status=${tokenRes.errorStatus} error="${sanitizeLogValue(tokenRes.errorText ?? '', 200)}"`;
      console.warn(log);
      return { rows: [], configured: true, log };
    }

    const ranked = rankTokenMatches(tokenRes.rows, tokens, clampedLimit);
    if (ranked.length > 0) {
      return { rows: ranked, configured: true, matchMode: 'tokens' };
    }
    return { rows: [], configured: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const log = `[DB READ ERR] q="${sanitizeLogValue(query)}" error="${sanitizeLogValue(message, 200)}"`;
    console.warn(log);
    return { rows: [], configured: true, log };
  }
}

async function postSupabaseUpsert(
  rowsToSave: Array<Record<string, unknown>>,
  config: SupabaseRuntimeConfig
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  try {
    return await fetch(`${config.url}/rest/v1/songs?on_conflict=video_id`, {
      method: 'POST',
      headers: buildSupabaseHeaders(config.secretKey, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(rowsToSave),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function saveYouTubeTracksToSupabase(
  query: string,
  ytTracks: Track[],
  config: SupabaseRuntimeConfig
): Promise<string | null> {
  if (!config.url) {
    const log = '[DB SAVE SKIPPED] reason=missing_supabase_url';
    console.log(log);
    return log;
  }
  if (!config.secretKey) {
    const log = '[DB SAVE SKIPPED] reason=missing_secret_key';
    console.log(log);
    return log;
  }
  if (!config.testMode) {
    const log = '[DB SAVE SKIPPED] reason=test_mode_off';
    console.log(log);
    return log;
  }

  const nowIso = new Date().toISOString();
  const normalizedTag = sanitizePostgrestIlikeTerm(query).toLowerCase().slice(0, 120);
  const includeSearchTags = Date.now() >= searchTagsMissingUntil;

  const baseRows = ytTracks
    .filter((t) => t.providerId === 'youtube' && VIDEO_ID_RE.test(t.providerTrackId))
    .slice(0, config.maxSave)
    .map((t) => {
      const row: Record<string, unknown> = {
        video_id: t.providerTrackId,
        title: t.title.slice(0, 300),
        artist_name: t.artist.slice(0, 200),
        mood: t.mood?.trim().slice(0, 80) || null,
        status: 'active',
        fetched_at: nowIso,
      };
      if (includeSearchTags && normalizedTag) {
        row.search_tags = normalizedTag;
      }
      return row;
    });

  if (baseRows.length === 0) {
    const log = '[DB SAVE SKIPPED] reason=no_valid_youtube_video_ids';
    console.log(log);
    return log;
  }

  try {
    let res = await postSupabaseUpsert(baseRows, config);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (includeSearchTags && isMissingSearchTagsError(res.status, errText)) {
        searchTagsMissingUntil = Date.now() + 60_000;
        const fallbackRows = baseRows.map(({ search_tags: _ignored, ...rest }) => rest);
        res = await postSupabaseUpsert(fallbackRows, config);
        if (!res.ok) {
          const retryErr = await res.text().catch(() => '');
          const log = `[DB SAVE ERR] q="${sanitizeLogValue(query)}" status=${res.status} error="${sanitizeLogValue(retryErr, 240)}"`;
          console.error(log);
          return log;
        }
      } else {
        const log = `[DB SAVE ERR] q="${sanitizeLogValue(query)}" status=${res.status} error="${sanitizeLogValue(errText, 240)}"`;
        console.error(log);
        return log;
      }
    }
    const savedTitles = baseRows
      .map((r) => `"${sanitizeLogValue(String(r.title ?? ''), 45)}"`)
      .join(', ');
    const log = `[DB SAVE] q="${sanitizeLogValue(query)}" saved=${baseRows.length} titles=[${savedTitles}] (test mode)`;
    console.log(log);
    return log;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const log = `[DB SAVE ERR] q="${sanitizeLogValue(query)}" error="${sanitizeLogValue(message, 240)}"`;
    console.error(log);
    return log;
  }
}

export async function searchMusic<T = Track | Artist | Album>(
  options: SearchMusicOptions
): Promise<SearchMusicResult<T>> {
  const q = options.query.trim();
  const type = options.type ?? 'tracks';
  const providerParam = options.provider ?? 'all';
  const limit = Number.isFinite(options.limit) ? Math.min(Math.max(Math.trunc(options.limit ?? 24), 1), 40) : 24;
  const page = Number.isFinite(options.page) ? Math.max(Math.trunc(options.page ?? 1), 1) : 1;
  const reason = sanitizeLogValue(options.reason || 'unspecified', 40);
  const allowYoutubeFallback = options.allowYoutubeFallback !== false;

  if (!q) {
    return { items: [], total: 0, providerId: providerParam, page, hasMore: false };
  }

  const safeLogQ = sanitizeLogValue(q);
  const debugLogs: string[] = [];
  const pushLog = (line: string, level: 'log' | 'warn' = 'log') => {
    debugLogs.push(line);
    if (level === 'warn') console.warn(line);
    else console.log(line);
  };
  pushLog(
    `[SEARCH] reason=${reason} q="${safeLogQ}" type=${type} provider=${providerParam} page=${page} ytFallback=${allowYoutubeFallback}`
  );

  // Targeted single-provider search
  if (providerParam !== 'all') {
    const adapter = providerRegistry.getById(providerParam);
    if (!adapter) {
      throw Object.assign(new Error('Requested music source not found.'), { statusCode: 404, code: 'NOT_FOUND' });
    }
    if (!adapter.isConfigured()) {
      throw Object.assign(
        new Error(`${adapter.name} is not configured yet. Add its secret key in AI Studio Secrets.`),
        { statusCode: 503, code: 'PROVIDER_NOT_CONFIGURED' }
      );
    }
    if (type === 'artists') {
      return { ...((await adapter.searchArtists(q, limit, page)) as SearchMusicResult<T>), debugLogs };
    }
    if (type === 'albums') {
      return { ...((await adapter.searchAlbums(q, limit, page)) as SearchMusicResult<T>), debugLogs };
    }
    if (providerParam === 'youtube') {
      const ytLimit = Math.min(Math.max(Math.trunc(limit), 1), 25);
      const supabaseConfig = getSupabaseConfig();

      if (page === 1) {
        const dbQuery = await querySupabaseSongs(q, ytLimit, supabaseConfig);
        if (dbQuery.log) debugLogs.push(dbQuery.log);
        const dbTracks = dbQuery.rows
          .map(supabaseRowToTrack)
          .filter((t): t is Track => Boolean(t));

        if (dbTracks.length >= 1) {
          pushLog(
            `[DB HIT] q="${safeLogQ}" count=${dbTracks.length} match=${dbQuery.matchMode ?? 'exact'} -> skipping YouTube API`
          );
          return {
            items: dbTracks as unknown as T[],
            total: dbTracks.length,
            providerId: 'youtube',
            page,
            hasMore: false,
            sourceCounts: { supabase: dbTracks.length },
            debugLogs,
          };
        }

        pushLog(
          dbQuery.configured
            ? `[DB MISS] q="${safeLogQ}" -> checking YouTube fallback`
            : `[DB MISS] q="${safeLogQ}" (supabase_not_configured) -> checking YouTube fallback`
        );

        if (!allowYoutubeFallback) {
          pushLog(`[YT SKIPPED] q="${safeLogQ}" reason=yt_fallback_disabled`);
          return {
            items: [],
            total: 0,
            providerId: 'youtube',
            page,
            hasMore: false,
            sourceCounts: {},
            debugLogs,
          };
        }
      }

      const wasCached = Boolean(youtubeMusicCache.getQuery(normalizeSearchCacheKey(q, ytLimit, page)));
      const result = await youtubeProvider.searchTracks(q, ytLimit, page);
      const ytItems = result.items ?? [];
      pushLog(
        wasCached
          ? `[YT CACHE HIT] q="${safeLogQ}" count=${ytItems.length}`
          : `[YT API FETCH] q="${safeLogQ}" count=${ytItems.length}`
      );
      if (page === 1 && ytItems.length > 0) {
        const saveLog = await saveYouTubeTracksToSupabase(q, ytItems, supabaseConfig);
        if (saveLog) debugLogs.push(saveLog);
      }
      return {
        ...result,
        sourceCounts: { youtube: ytItems.length },
        debugLogs,
      } as unknown as SearchMusicResult<T>;
    }
    return { ...((await adapter.searchTracks(q, limit, page)) as SearchMusicResult<T>), debugLogs };
  }

  const activeProviders = providerRegistry.getActive();
  if (activeProviders.length === 0) {
    throw Object.assign(new Error('No music provider is configured yet.'), {
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
    });
  }

  if (type === 'artists') {
    const jobs: Array<Promise<{ items: Artist[]; hasMore: boolean }>> = [
      audiusProvider.searchArtists(q, 10, page),
      archiveProvider.searchArtists(q, 8, page),
    ];
    if (jamendoProvider.isConfigured()) {
      jobs.push(jamendoProvider.searchArtists(q, 10, page));
    }
    const settled = await Promise.allSettled(jobs);
    const groups: Artist[][] = [];
    let hasMore = false;
    for (const s of settled) {
      if (s.status === 'fulfilled') {
        groups.push(s.value.items);
        hasMore = hasMore || s.value.hasMore;
      }
    }
    const items = interleaveArrays(groups).slice(0, limit);
    return { items: items as T[], total: items.length, providerId: 'all', page, hasMore };
  }

  if (type === 'albums') {
    const jobs: Array<Promise<{ items: Album[]; hasMore: boolean }>> = [
      audiusProvider.searchAlbums(q, 10, page),
      archiveProvider.searchAlbums(q, 8, page),
    ];
    if (jamendoProvider.isConfigured()) {
      jobs.push(jamendoProvider.searchAlbums(q, 10, page));
    }
    const settled = await Promise.allSettled(jobs);
    const groups: Album[][] = [];
    let hasMore = false;
    for (const s of settled) {
      if (s.status === 'fulfilled') {
        groups.push(s.value.items);
        hasMore = hasMore || s.value.hasMore;
      }
    }
    const items = interleaveArrays(groups).slice(0, limit);
    return { items: items as T[], total: items.length, providerId: 'all', page, hasMore };
  }

  // Unified track search: Supabase first -> non-quota providers in parallel -> YouTube fallback only on DB miss
  const perSource = Math.max(6, Math.ceil(limit * 0.4));
  const supabaseConfig = getSupabaseConfig();
  const dbLimit = Math.min(Math.max(limit, 1), 25);

  const nonQuotaEntries: Array<{ id: string; promise: Promise<{ items: Track[]; hasMore: boolean }> }> = [
    { id: 'audius', promise: audiusProvider.searchTracks(q, perSource, page) },
    { id: 'archive', promise: archiveProvider.searchTracks(q, Math.min(perSource, 8), page) },
    { id: 'radio', promise: radioProvider.searchTracks(q, Math.min(perSource, 6), page) },
  ];
  if (jamendoProvider.isConfigured()) {
    nonQuotaEntries.push({ id: 'jamendo', promise: jamendoProvider.searchTracks(q, perSource, page) });
  }
  const nonQuotaPromise = Promise.allSettled(nonQuotaEntries.map((e) => e.promise));

  const sourceCounts: Record<string, number> = {};
  const primaryYouTubeGroups: Track[][] = [];
  let hasMore = false;

  // Step 1: Query Supabase public.songs first (only on page 1, or paginate cleanly by skipping on page > 1)
  const dbQuery =
    page === 1
      ? await querySupabaseSongs(q, dbLimit, supabaseConfig)
      : {
          rows: [] as SupabaseSongRow[],
          configured: Boolean(supabaseConfig.url && supabaseConfig.readKey),
          matchMode: undefined as 'exact' | 'tokens' | undefined,
        };
  if ('log' in dbQuery && dbQuery.log) {
    debugLogs.push(dbQuery.log);
  }

  const dbTracks = dbQuery.rows
    .map(supabaseRowToTrack)
    .filter((t): t is Track => Boolean(t));

  if (page === 1 && dbTracks.length >= 1) {
    // Step 2: DB HIT -> skip YouTube API completely
    pushLog(
      `[DB HIT] q="${safeLogQ}" count=${dbTracks.length} match=${dbQuery.matchMode ?? 'exact'} -> skipping YouTube API`
    );
    sourceCounts.supabase = dbTracks.length;
    primaryYouTubeGroups.push(dbTracks);
  } else if (page === 1) {
    // Step 3: DB MISS -> check YouTube fallback only if allowed, page === 1, and configured
    if (!dbQuery.configured) {
      pushLog(`[DB MISS] q="${safeLogQ}" (supabase_not_configured) -> checking YouTube fallback`);
    } else {
      pushLog(`[DB MISS] q="${safeLogQ}" -> checking YouTube fallback`);
    }

    if (!allowYoutubeFallback) {
      pushLog(`[YT SKIPPED] q="${safeLogQ}" reason=yt_fallback_disabled`);
    } else if (!youtubeProvider.isConfigured()) {
      pushLog(`[YT SKIPPED] q="${safeLogQ}" reason=missing_youtube_api_key`);
    } else {
      const ytLimit = Math.min(perSource, 8);
      const ytCacheKey = normalizeSearchCacheKey(q, ytLimit, 1);
      const wasYtCached = Boolean(youtubeMusicCache.getQuery(ytCacheKey));

      try {
        const ytResult = await youtubeProvider.searchTracks(q, ytLimit, 1);
        const ytItems = ytResult.items ?? [];
        sourceCounts.youtube = ytItems.length;
        pushLog(
          wasYtCached
            ? `[YT CACHE HIT] q="${safeLogQ}" count=${ytItems.length}`
            : `[YT API FETCH] q="${safeLogQ}" count=${ytItems.length}`
        );
        if (ytItems.length > 0) {
          primaryYouTubeGroups.push(ytItems);
          const saveLog = await saveYouTubeTracksToSupabase(q, ytItems, supabaseConfig);
          if (saveLog) debugLogs.push(saveLog);
        }
      } catch (err) {
        sourceCounts.youtube = 0;
        const message = err instanceof Error ? err.message : String(err);
        pushLog(`[YT API ERR] q="${safeLogQ}" error="${sanitizeLogValue(message, 200)}"`, 'warn');
      }
    }
  }

  // Merge/interleave with non-quota providers
  const settled = await nonQuotaPromise;
  const groups: Track[][] = [...primaryYouTubeGroups];
  settled.forEach((s, idx) => {
    const id = nonQuotaEntries[idx].id;
    if (s.status === 'fulfilled') {
      groups.push(s.value.items);
      sourceCounts[id] = s.value.items.length;
      hasMore = hasMore || s.value.hasMore;
    } else {
      sourceCounts[id] = 0;
    }
  });

  const items = interleaveArrays(groups);
  return {
    items: items as T[],
    total: items.length,
    providerId: 'all',
    page,
    hasMore,
    sourceCounts,
    debugLogs,
  };
}
