import { Radio } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { fetchRadioStations, searchCatalogue } from '../../lib/api';
import { MOOD_COLLECTIONS } from '../../lib/mediaAssets';
import { biasTracksByMoodWeights } from '../../lib/recommendations';
import { getMoodWeights, scoreTrackByMoodWeights } from '../../lib/tasteProfile';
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
  const { setActiveScreen, tasteProfile } = usePlayer();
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
        reason: 'discover_mood',
      });
      if (status >= 400) {
        setError(data.error || 'Unable to load tracks right now.');
        return;
      }
      const items = biasTracksByMoodWeights(data.items ?? [], tasteProfile);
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

  const weightedMoods = useMemo(
    () => getMoodWeights(tasteProfile).ranked.slice(0, 6),
    [tasteProfile]
  );

  const orderedMoods = useMemo(() => {
    if (tasteProfile.totalSignals <= 0) return MOOD_COLLECTIONS;
    return [...MOOD_COLLECTIONS].sort(
      (a, b) =>
        scoreTrackByMoodWeights({ title: b.title, mood: b.subtitle, genre: b.searchQuery }, tasteProfile) -
        scoreTrackByMoodWeights({ title: a.title, mood: a.subtitle, genre: a.searchQuery }, tasteProfile)
    );
  }, [tasteProfile]);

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
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">Discover</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#A1A1AA]">
          Pick a mood or live radio genre to start listening right away.
        </p>
      </div>

      {weightedMoods.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#F4F1F2]">Your Mood Mix</h2>
          <div className="flex flex-wrap gap-2">
            {weightedMoods.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => loadMood(item.label, item.searchQuery, 1, false)}
                className={`min-h-[40px] rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedTitle === item.label
                    ? 'border-[var(--accent-color)]/60 bg-[var(--accent-soft)]/25 text-[#F4F1F2]'
                    : 'border-white/[0.08] bg-[#121217] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F1F2]'
                }`}
              >
                {item.label} · {item.percent}%
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#F4F1F2]">Mood & Soundscapes</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {orderedMoods.map((mood) => (
            <button
              key={mood.id}
              type="button"
              onClick={() => loadMood(mood.title, mood.searchQuery, 1, false)}
              className={`group relative overflow-hidden rounded-xl border bg-[#121217] text-left transition-colors ${
                selectedTitle === mood.title
                  ? 'border-[#E34855]'
                  : 'border-white/[0.08] hover:border-white/[0.18]'
              }`}
            >
              <div className="aspect-[4/3] overflow-hidden">
                <SafeImage
                  src={mood.imageUrl}
                  alt={mood.title}
                  accentColor={mood.accentColor}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090C]/92 via-[#09090C]/30 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <p className="font-display text-sm font-semibold text-[#F4F1F2]">{mood.title}</p>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">{mood.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Radio className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-[#F4F1F2]">Live Radio by Genre</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {RADIO_GENRES.map((genre) => (
            <button
              key={genre.id}
              type="button"
              onClick={() => loadRadioGenre(genre.label, genre.id, 1, false)}
              className={`min-h-[40px] rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedTitle === `${genre.label} Live Radio`
                  ? 'border-[#E34855]/60 bg-[#761B2B]/25 text-[#F4F1F2]'
                  : 'border-white/[0.08] bg-[#121217] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F1F2]'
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
            <h2 className="font-display text-base font-semibold text-[#F4F1F2]">
              {selectedTitle}
              {!loading && tracks.length > 0 ? ` · ${tracks.length}` : ''}
            </h2>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="min-h-[36px] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F1F2]"
            >
              Open full search
            </button>
          </div>
          {loading ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#121217] px-5 py-8 text-center text-sm text-[#A1A1AA]">
              Loading {selectedTitle}…
            </div>
          ) : error ? (
            <div className="rounded-xl border border-[#E34855]/30 bg-[#761B2B]/20 px-5 py-6 text-center text-sm text-[#F4F1F2]">
              {error}
            </div>
          ) : tracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#121217]/50 px-5 py-8 text-center text-sm text-[#A1A1AA]">
              No playable results returned for {selectedTitle}.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#121217]">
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
                    className="min-h-[44px] rounded-lg border border-white/[0.08] bg-[#121217] px-5 py-2.5 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/40 hover:bg-[#19191F] disabled:opacity-50"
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
