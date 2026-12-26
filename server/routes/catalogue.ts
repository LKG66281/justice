import { Router } from 'express';
import {
  archiveProvider,
  audiusProvider,
  jamendoProvider,
  providerRegistry,
  radioProvider,
  youtubeProvider,
} from '../providers/registry.ts';
import type { Album, Artist, Track } from '../../src/types/music.ts';

export const catalogueRouter = Router();

catalogueRouter.get('/providers/status', (_req, res) => {
  const providers = providerRegistry.listStatuses();
  const activeCount = providerRegistry.getActive().length;

  res.json({
    activeCount,
    configured: activeCount > 0,
    providers,
    message:
      activeCount > 0
        ? `${activeCount} music source${activeCount === 1 ? '' : 's'} active.`
        : 'No music catalogue provider is connected yet.',
  });
});

catalogueRouter.get('/catalogue/trending', async (req, res) => {
  const limitRaw = Number(req.query.limit ?? 12);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 30) : 12;
  const pageRaw = Number(req.query.page ?? 1);
  const page = Number.isFinite(pageRaw) ? Math.max(Math.trunc(pageRaw), 1) : 1;
  const timeRaw = typeof req.query.time === 'string' ? req.query.time : 'week';
  const time: 'week' | 'month' | 'allTime' =
    timeRaw === 'month' || timeRaw === 'allTime' ? timeRaw : 'week';
  const genre = typeof req.query.genre === 'string' ? req.query.genre.trim().slice(0, 60) : '';

  try {
    const result = await audiusProvider.getTrendingTracks({ limit, page, time, genre });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      code: 'PROVIDER_ERROR',
      error: err instanceof Error ? err.message : 'Unable to load trending tracks from Audius.',
      items: [],
      hasMore: false,
      page,
    });
  }
});

catalogueRouter.get('/catalogue/jamendo/popular', async (req, res) => {
  if (!jamendoProvider.isConfigured()) {
    res.status(503).json({
      code: 'PROVIDER_NOT_CONFIGURED',
      error: 'JAMENDO_CLIENT_ID is not configured on the server.',
      items: [],
      hasMore: false,
    });
    return;
  }

  const limitRaw = Number(req.query.limit ?? 12);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 30) : 12;
  const pageRaw = Number(req.query.page ?? 1);
  const page = Number.isFinite(pageRaw) ? Math.max(Math.trunc(pageRaw), 1) : 1;
  const orderRaw = typeof req.query.order === 'string' ? req.query.order : 'popularity_week';
  const order: 'popularity_week' | 'popularity_month' | 'popularity_total' =
    orderRaw === 'popularity_month' || orderRaw === 'popularity_total' ? orderRaw : 'popularity_week';
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().slice(0, 40) : '';

  try {
    const result = await jamendoProvider.getPopularTracks({ limit, page, order, tag });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      code: 'PROVIDER_ERROR',
      error: err instanceof Error ? err.message : 'Unable to load Jamendo tracks.',
      items: [],
      hasMore: false,
      page,
    });
  }
});

catalogueRouter.get('/catalogue/youtube/popular', async (req, res) => {
  if (!youtubeProvider.isConfigured()) {
    res.status(503).json({
      code: 'PROVIDER_NOT_CONFIGURED',
      error: 'YOUTUBE_API_KEY is not configured on the server.',
      items: [],
      hasMore: false,
    });
    return;
  }

  const limitRaw = Number(req.query.limit ?? 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 25) : 10;

  try {
    const result = await youtubeProvider.getPopularMusic(limit);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      code: 'PROVIDER_ERROR',
      error: err instanceof Error ? err.message : 'Unable to load YouTube music videos.',
      items: [],
      hasMore: false,
    });
  }
});

catalogueRouter.get('/catalogue/radio', async (req, res) => {
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().slice(0, 40) : '';
  const limitRaw = Number(req.query.limit ?? 18);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 40) : 18;
  const pageRaw = Number(req.query.page ?? 1);
  const page = Number.isFinite(pageRaw) ? Math.max(Math.trunc(pageRaw), 1) : 1;

  try {
    const result = await radioProvider.getPopularStations({ tag, limit, page });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      code: 'PROVIDER_ERROR',
      error: err instanceof Error ? err.message : 'Unable to load live radio stations.',
      items: [],
      hasMore: false,
      page,
    });
  }
});

function interleaveArrays<T>(groups: T[][]): T[] {
  const out: T[] = [];
  const maxLen = groups.reduce((acc, g) => Math.max(acc, g.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const group of groups) {
      if (i < group.length) out.push(group[i]);
    }
  }
  return out;
}

catalogueRouter.get('/catalogue/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const type = typeof req.query.type === 'string' ? req.query.type : 'tracks';
  const providerParam = typeof req.query.provider === 'string' ? req.query.provider : 'all';
  const limitRaw = Number(req.query.limit ?? 24);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 40) : 24;
  const pageRaw = Number(req.query.page ?? 1);
  const page = Number.isFinite(pageRaw) ? Math.max(Math.trunc(pageRaw), 1) : 1;

  if (!q) {
    res.status(400).json({ error: 'Query parameter "q" is required.' });
    return;
  }

  if (q.length > 160) {
    res.status(400).json({ error: 'Query must be 160 characters or fewer.' });
    return;
  }

  // Targeted single-provider search
  if (providerParam !== 'all') {
    const adapter = providerRegistry.getById(providerParam);
    if (!adapter) {
      res.status(404).json({ error: 'Requested music source not found.', items: [] });
      return;
    }
    if (!adapter.isConfigured()) {
      res.status(503).json({
        code: 'PROVIDER_NOT_CONFIGURED',
        error: `${adapter.name} is not configured yet. Add its secret key in AI Studio Secrets.`,
        items: [],
      });
      return;
    }
    try {
      if (type === 'artists') {
        res.json(await adapter.searchArtists(q, limit, page));
        return;
      }
      if (type === 'albums') {
        res.json(await adapter.searchAlbums(q, limit, page));
        return;
      }
      res.json(await adapter.searchTracks(q, limit, page));
      return;
    } catch (err) {
      res.status(502).json({
        code: 'PROVIDER_ERROR',
        error: err instanceof Error ? err.message : 'Music provider search failed.',
        items: [],
        hasMore: false,
        page,
      });
      return;
    }
  }

  // Unified multi-source search across all configured sources
  const activeProviders = providerRegistry.getActive();
  if (activeProviders.length === 0) {
    res.status(503).json({
      code: 'PROVIDER_NOT_CONFIGURED',
      error: 'No music provider is configured yet.',
      items: [],
    });
    return;
  }

  try {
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
      res.json({ items, total: items.length, providerId: 'all', page, hasMore });
      return;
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
      res.json({ items, total: items.length, providerId: 'all', page, hasMore });
      return;
    }

    const perSource = Math.max(6, Math.ceil(limit * 0.4));
    const entries: Array<{ id: string; promise: Promise<{ items: Track[]; hasMore: boolean }> }> = [
      { id: 'audius', promise: audiusProvider.searchTracks(q, perSource, page) },
      { id: 'archive', promise: archiveProvider.searchTracks(q, Math.min(perSource, 8), page) },
      { id: 'radio', promise: radioProvider.searchTracks(q, Math.min(perSource, 6), page) },
    ];
    if (jamendoProvider.isConfigured()) {
      entries.push({ id: 'jamendo', promise: jamendoProvider.searchTracks(q, perSource, page) });
    }
    if (youtubeProvider.isConfigured() && page === 1) {
      // Query YouTube only on page 1 in unified mode to preserve daily API quota
      entries.push({ id: 'youtube', promise: youtubeProvider.searchTracks(q, Math.min(perSource, 8), 1) });
    }

    const settled = await Promise.allSettled(entries.map((e) => e.promise));
    const groups: Track[][] = [];
    const sourceCounts: Record<string, number> = {};
    let hasMore = false;

    settled.forEach((s, idx) => {
      const id = entries[idx].id;
      if (s.status === 'fulfilled') {
        groups.push(s.value.items);
        sourceCounts[id] = s.value.items.length;
        hasMore = hasMore || s.value.hasMore;
      } else {
        sourceCounts[id] = 0;
      }
    });

    const items = interleaveArrays(groups);
    res.json({
      items,
      total: items.length,
      providerId: 'all',
      page,
      hasMore,
      sourceCounts,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Music provider search failed.';
    res.status(502).json({
      code: 'PROVIDER_ERROR',
      error: message,
      items: [],
      hasMore: false,
      page,
    });
  }
});

catalogueRouter.get('/catalogue/playlist/:providerId/:playlistId', async (req, res) => {
  const { providerId, playlistId } = req.params;
  if (!/^[a-zA-Z0-9._-]+$/.test(playlistId)) {
    res.status(400).json({ error: 'Invalid playlist identifier.', items: [] });
    return;
  }

  try {
    if (providerId === 'audius') {
      const items = await audiusProvider.getPlaylistTracks(playlistId, 40);
      res.json({ items, providerId, playlistId, total: items.length });
      return;
    }
    if (providerId === 'jamendo') {
      const items = await jamendoProvider.getAlbumTracks(playlistId, 40);
      res.json({ items, providerId, playlistId, total: items.length });
      return;
    }
    if (providerId === 'archive') {
      const items = await archiveProvider.getAlbumTracks(playlistId, 30);
      res.json({ items, providerId, playlistId, total: items.length });
      return;
    }
    res.status(404).json({ error: 'Playlist expansion is not supported for this provider.', items: [] });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load playlist tracks.',
      items: [],
    });
  }
});

catalogueRouter.get('/catalogue/track/:providerId/:trackId', async (req, res) => {
  const { providerId, trackId } = req.params;
  const adapter = providerRegistry.getById(providerId);
  if (!adapter || !adapter.isConfigured()) {
    res.status(404).json({ error: 'Music provider not found or not configured.' });
    return;
  }
  try {
    const track = await adapter.getTrack(trackId);
    if (!track) {
      res.status(404).json({ error: 'Track not found.' });
      return;
    }
    res.json(track);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch track.' });
  }
});
