import { AlertCircle, ArrowLeft, Search as SearchIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import {
  fetchPlaylistTracks,
  searchCatalogue,
  type CatalogueProviderFilter,
} from '../../lib/api';
import { MOOD_COLLECTIONS } from '../../lib/mediaAssets';
import type { Album, Artist, Track } from '../../types/music';
import { SafeImage } from '../SafeImage';
import { TrackRow } from '../TrackRow';

type SearchTab = 'tracks' | 'artists' | 'albums';

const SOURCE_FILTERS: Array<{ id: CatalogueProviderFilter; label: string }> = [
  { id: 'all', label: 'All sources' },
  { id: 'audius', label: 'Audius' },
  { id: 'jamendo', label: 'Jamendo' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'archive', label: 'Internet Archive' },
  { id: 'radio', label: 'Live Radio' },
];

export function SearchScreen() {
  const { searchSeedQuery, setSearchSeedQuery, recordEvent } = usePlayer();
  const [query, setQuery] = useState(searchSeedQuery);
  const [activeTab, setActiveTab] = useState<SearchTab>('tracks');
  const [sourceFilter, setSourceFilter] = useState<CatalogueProviderFilter>('all');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number> | null>(null);

  const [tracks, setTracks] = useState<Track[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);

  // Playlist / Archive album expansion state
  const [openedCollection, setOpenedCollection] = useState<Album | null>(null);
  const [collectionTracks, setCollectionTracks] = useState<Track[]>([]);
  const [collectionLoading, setCollectionLoading] = useState(false);

  const executeSearch = useCallback(
    async (
      rawQuery: string,
      tab: SearchTab,
      provider: CatalogueProviderFilter,
      nextPage = 1,
      append = false
    ) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setOpenedCollection(null);
      }
      setError(null);
      setSearchedQuery(trimmed);

      if (!append) {
        recordEvent({
          providerId: provider,
          trackId: `search:${trimmed}`,
          eventType: 'search_performed',
          query: trimmed,
        });
      }

      try {
        if (tab === 'tracks') {
          const { status, data } = await searchCatalogue<Track>(trimmed, 'tracks', 24, {
            provider,
            page: nextPage,
          });
          if (status >= 400) throw new Error(data.error || `Search failed (${status}).`);
          const items = data.items ?? [];
          setTracks((prev) => {
            if (!append) return items;
            const seen = new Set(prev.map((t) => t.id));
            return [...prev, ...items.filter((t) => !seen.has(t.id))];
          });
          setSourceCounts(data.sourceCounts ?? null);
          setHasMore(Boolean(data.hasMore));
          setPage(nextPage);
        } else if (tab === 'artists') {
          const { status, data } = await searchCatalogue<Artist>(trimmed, 'artists', 20, {
            provider: provider === 'radio' || provider === 'youtube' ? 'all' : provider,
            page: nextPage,
          });
          if (status >= 400) throw new Error(data.error || `Search failed (${status}).`);
          const items = data.items ?? [];
          setArtists((prev) => {
            if (!append) return items;
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...items.filter((a) => !seen.has(a.id))];
          });
          setSourceCounts(null);
          setHasMore(Boolean(data.hasMore));
          setPage(nextPage);
        } else {
          const { status, data } = await searchCatalogue<Album>(trimmed, 'albums', 20, {
            provider: provider === 'radio' || provider === 'youtube' ? 'all' : provider,
            page: nextPage,
          });
          if (status >= 400) throw new Error(data.error || `Search failed (${status}).`);
          const items = data.items ?? [];
          setAlbums((prev) => {
            if (!append) return items;
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...items.filter((a) => !seen.has(a.id))];
          });
          setSourceCounts(null);
          setHasMore(Boolean(data.hasMore));
          setPage(nextPage);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach music catalogue.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [recordEvent]
  );

  useEffect(() => {
    if (searchSeedQuery.trim()) {
      setQuery(searchSeedQuery);
      setActiveTab('tracks');
      executeSearch(searchSeedQuery, 'tracks', sourceFilter, 1, false);
      setSearchSeedQuery('');
    }
  }, [searchSeedQuery, setSearchSeedQuery, executeSearch, sourceFilter]);

  const jumpToTrackSearch = (term: string) => {
    setQuery(term);
    setActiveTab('tracks');
    executeSearch(term, 'tracks', sourceFilter, 1, false);
  };

  const openAlbumOrPlaylist = async (album: Album) => {
    setOpenedCollection(album);
    setCollectionLoading(true);
    setCollectionTracks([]);
    try {
      const items = await fetchPlaylistTracks(album.providerId, album.providerAlbumId);
      setCollectionTracks(items);
    } finally {
      setCollectionLoading(false);
    }
  };

  return (
    <div className="space-y-7">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-50">Search</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Find songs, artists, albums, music videos, and live radio.
        </p>
      </div>

      {/* Real search form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          executeSearch(query, activeTab, sourceFilter, 1, false);
        }}
        className="flex flex-col gap-3 sm:flex-row"
      >
        <div className="relative flex-1">
          <SearchIcon
            className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, music videos, live concerts, jazz, bollywood, lofi, radio…"
            className="h-12 w-full rounded-xl border border-white/12 bg-[#121216] pl-11 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#e85d3f] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="h-12 rounded-xl bg-[#e85d3f] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {/* Tabs & source selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-fit items-center gap-1 rounded-xl bg-white/[0.05] p-1">
          {(['tracks', 'artists', 'albums'] as SearchTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                if (query.trim()) executeSearch(query, tab, sourceFilter, 1, false);
              }}
              className={`rounded-lg px-4 py-2 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                activeTab === tab ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab === 'albums' ? 'Playlists & Albums' : tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SOURCE_FILTERS.map((src) => {
            const disabled = (src.id === 'radio' || src.id === 'youtube') && activeTab !== 'tracks';
            return (
              <button
                key={src.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setSourceFilter(src.id);
                  if (query.trim()) executeSearch(query, activeTab, src.id, 1, false);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 ${
                  sourceFilter === src.id
                    ? 'border-[#e85d3f]/70 bg-[#e85d3f]/15 text-[#f07d63]'
                    : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {src.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
          Searching music sources for “{searchedQuery || query}”…
        </div>
      )}

      {/* Expanded playlist/album tracks view */}
      {!loading && openedCollection && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setOpenedCollection(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to results
          </button>

          <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-5 sm:flex-row sm:items-center">
            <SafeImage
              src={openedCollection.artworkUrl}
              alt={openedCollection.title}
              className="h-20 w-20 shrink-0 rounded-xl"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#f07d63]">
                {openedCollection.providerId === 'archive'
                  ? 'Collection'
                  : openedCollection.providerId === 'jamendo'
                  ? 'Album'
                  : 'Playlist'}
              </p>
              <h2 className="mt-0.5 truncate font-display text-xl font-bold text-zinc-50">
                {openedCollection.title}
              </h2>
              <p className="mt-0.5 text-sm text-zinc-400">{openedCollection.artist}</p>
            </div>
          </div>

          {collectionLoading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
              Loading full-length tracks…
            </div>
          ) : collectionTracks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-8 text-center text-sm text-zinc-400">
              No playable audio files were returned for this collection.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {collectionTracks.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={collectionTracks} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Results: Tracks */}
      {!loading && !openedCollection && searchedQuery && activeTab === 'tracks' && (
        tracks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-10 text-center text-sm text-zinc-400">
            No matching tracks or stations found for “{searchedQuery}”. Try another keyword or switch to All sources.
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500">
              Showing {tracks.length} playable results for “{searchedQuery}”
              {sourceCounts
                ? ` · ${Object.entries(sourceCounts)
                    .filter(([, count]) => count > 0)
                    .map(([k, count]) => `${k[0].toUpperCase() + k.slice(1)} ${count}`)
                    .join(', ')}`
                : ''}
            </p>
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {tracks.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={tracks} />
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => executeSearch(searchedQuery, 'tracks', sourceFilter, page + 1, true)}
                  className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                >
                  {loadingMore ? 'Loading more…' : 'Load more results'}
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Results: Artists */}
      {!loading && !openedCollection && searchedQuery && activeTab === 'artists' && (
        artists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-10 text-center text-sm text-zinc-400">
            No artists found for “{searchedQuery}”.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {artists.map((artist) => (
                <button
                  key={artist.id}
                  type="button"
                  onClick={() => jumpToTrackSearch(artist.name)}
                  className="flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-4 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.04]"
                >
                  <SafeImage src={artist.artworkUrl} alt={artist.name} className="h-11 w-11 shrink-0 rounded-full" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{artist.name}</p>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {artist.genres.length > 0 ? artist.genres[0] : 'Artist'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => executeSearch(searchedQuery, 'artists', sourceFilter, page + 1, true)}
                  className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                >
                  {loadingMore ? 'Loading more…' : 'Load more artists'}
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Results: Playlists & Albums (clickable to expand real tracks!) */}
      {!loading && !openedCollection && searchedQuery && activeTab === 'albums' && (
        albums.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] px-6 py-10 text-center text-sm text-zinc-400">
            No playlists or albums found for “{searchedQuery}”.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {albums.map((album) => (
                <button
                  key={album.id}
                  type="button"
                  onClick={() => openAlbumOrPlaylist(album)}
                  className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216]/85 text-left transition-colors hover:border-white/[0.18]"
                >
                  <div className="aspect-square overflow-hidden">
                    <SafeImage
                      src={album.artworkUrl}
                      alt={album.title}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-3.5">
                    <p className="truncate text-sm font-semibold text-zinc-100">{album.title}</p>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {album.artist}
                      {album.trackCount ? ` · ${album.trackCount} tracks` : ''}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {album.providerId === 'archive' ? 'Open collection' : 'Open tracks'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => executeSearch(searchedQuery, 'albums', sourceFilter, page + 1, true)}
                  className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                >
                  {loadingMore ? 'Loading more…' : 'Load more collections'}
                </button>
              </div>
            )}
          </div>
        )
      )}

      {!searchedQuery && !loading && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200">Quick searches</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MOOD_COLLECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpToTrackSearch(item.searchQuery)}
                className="rounded-xl border border-white/[0.08] bg-[#121216]/80 px-4 py-3 text-left transition-colors hover:border-white/[0.16] hover:bg-white/[0.05]"
              >
                <p className="text-sm font-medium text-zinc-100">{item.title}</p>
                <p className="mt-0.5 truncate text-xs text-zinc-400">{item.searchQuery}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
