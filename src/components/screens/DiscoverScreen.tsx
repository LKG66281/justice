import { Radio } from 'lucide-react';
import { useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { fetchRadioStations, searchCatalogue } from '../../lib/api';
import { MOOD_COLLECTIONS } from '../../lib/mediaAssets';
import type { Track } from '../../types/music';
import { SafeImage } from '../SafeImage';
import { TrackRow } from '../TrackRow';

const RADIO_GENRES = [
  { id: 'bollywood', label: 'Bollywood' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'pop', label: 'Pop' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'classical', label: 'Classical' },
  { id: 'rock', label: 'Rock' },
  { id: 'ambient', label: 'Ambient' },
  { id: 'hip hop', label: 'Hip-Hop' },
  { id: 'chill', label: 'Chillout' },
];

export function DiscoverScreen() {
  const { setActiveScreen } = usePlayer();
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [selectedQuery, setSelectedQuery] = useState('');
  const [mode, setMode] = useState<'search' | 'radio'>('search');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);

  const revealResults = () => {
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const loadMood = async (title: string, query: string, nextPage = 1, append = false) => {
    setMode('search');
    setSelectedTitle(title);
    setSelectedQuery(query);
    setError(null);
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      revealResults();
    }
    try {
      const { status, data } = await searchCatalogue<Track>(query, 'tracks', 20, {
        provider: 'all',
        page: nextPage,
      });
      if (status >= 400) {
        setError(data.error || 'Unable to load tracks right now.');
        return;
      }
      const items = data.items ?? [];
      setTracks((prev) => {
        if (!append) return items;
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...items.filter((t) => !seen.has(t.id))];
      });
      setPage(nextPage);
      setHasMore(Boolean(data.hasMore));
    } catch {
      setError('Could not load tracks. Please try again.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const loadRadioGenre = async (label: string, tag: string, nextPage = 1, append = false) => {
    setMode('radio');
    setSelectedTitle(`${label} Live Radio`);
    setSelectedQuery(tag);
    setError(null);
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      revealResults();
    }
    try {
      const data = await fetchRadioStations({ tag, limit: 16, page: nextPage });
      const items = data.items ?? [];
      setTracks((prev) => {
        if (!append) return items;
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...items.filter((t) => !seen.has(t.id))];
      });
      setPage(nextPage);
      setHasMore(Boolean(data.hasMore));
    } catch {
      setError('Could not load radio stations right now.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-9">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-50">Discover</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Pick a mood or live radio genre to start listening right away.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-zinc-100">Mood & Soundscapes</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MOOD_COLLECTIONS.map((mood) => (
            <button
              key={mood.id}
              type="button"
              onClick={() => loadMood(mood.title, mood.searchQuery, 1, false)}
              className={`group relative overflow-hidden rounded-2xl border text-left transition-all ${
                selectedTitle === mood.title
                  ? 'border-[#e85d3f] ring-1 ring-[#e85d3f]/40'
                  : 'border-white/[0.08] hover:border-white/[0.2]'
              } bg-[#121216]`}
            >
              <div className="aspect-[4/3] overflow-hidden">
                <SafeImage
                  src={mood.imageUrl}
                  alt={mood.title}
                  accentColor={mood.accentColor}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <p className="text-sm font-semibold text-white">{mood.title}</p>
                <p className="mt-0.5 text-xs text-zinc-300">{mood.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Radio className="h-4.5 w-4.5 text-[#e85d3f]" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-zinc-100">Live Radio by Genre</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {RADIO_GENRES.map((genre) => (
            <button
              key={genre.id}
              type="button"
              onClick={() => loadRadioGenre(genre.label, genre.id, 1, false)}
              className={`rounded-xl border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedTitle === `${genre.label} Live Radio`
                  ? 'border-[#e85d3f]/70 bg-[#e85d3f]/15 text-[#f07d63]'
                  : 'border-white/[0.08] bg-[#121216]/80 text-zinc-300 hover:border-white/[0.18] hover:text-white'
              }`}
            >
              {genre.label}
            </button>
          ))}
        </div>
      </section>

      {selectedTitle && (
        <section ref={resultsRef} className="scroll-mt-16 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-zinc-100">
              {selectedTitle}
              {!loading && tracks.length > 0 ? ` · ${tracks.length}` : ''}
            </h2>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              Open full search
            </button>
          </div>
          {loading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
              Loading {selectedTitle}…
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-5 py-6 text-center text-sm text-red-200">
              {error}
            </div>
          ) : tracks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.12] px-5 py-8 text-center text-sm text-zinc-400">
              No playable results returned for {selectedTitle}.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
                {tracks.map((track) => (
                  <TrackRow key={track.id} track={track} queueContext={tracks} />
                ))}
              </div>
              {hasMore && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() =>
                      mode === 'radio'
                        ? loadRadioGenre(selectedTitle.replace(/ Live Radio$/, ''), selectedQuery, page + 1, true)
                        : loadMood(selectedTitle, selectedQuery, page + 1, true)
                    }
                    className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
