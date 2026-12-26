import { ArrowRight, Play, Pause, Radio, Sparkles, Youtube } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import {
  fetchHealth,
  fetchJamendoPopular,
  fetchProvidersStatus,
  fetchRadioStations,
  fetchTrendingTracks,
  fetchYouTubePopular,
  type HealthResponse,
} from '../../lib/api';
import { formatDuration } from '../../lib/format';
import { EDITORIAL_IMAGES, MOOD_COLLECTIONS } from '../../lib/mediaAssets';
import type { Track } from '../../types/music';
import { SafeImage } from '../SafeImage';
import { TrackRow } from '../TrackRow';

const AUDIUS_GENRES = [
  'All',
  'Electronic',
  'Hip-Hop/Rap',
  'Pop',
  'Rock',
  'Lo-Fi',
  'R&B/Soul',
  'Ambient',
  'Jazz',
  'Classical',
  'Soundtrack',
];

const RADIO_TAGS = [
  { id: 'all', label: 'Popular' },
  { id: 'pop', label: 'Pop' },
  { id: 'bollywood', label: 'Bollywood' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'rock', label: 'Rock' },
  { id: 'classical', label: 'Classical' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'chill', label: 'Chill' },
];

export function HomeScreen() {
  const {
    demoTracks,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlayPause,
    setActiveScreen,
    setSearchSeedQuery,
    setFullPlayerOpen,
  } = usePlayer();

  const [, setHealth] = useState<HealthResponse | null>(null);
  const [, setHealthError] = useState<string | null>(null);

  // Audius trending state with timeframe, genre, and pagination
  const [trendTime, setTrendTime] = useState<'week' | 'month' | 'allTime'>('week');
  const [trendGenre, setTrendGenre] = useState('All');
  const [trendPage, setTrendPage] = useState(1);
  const [trendHasMore, setTrendHasMore] = useState(false);
  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingMoreLoading, setTrendingMoreLoading] = useState(false);
  const [trendingError, setTrendingError] = useState<string | null>(null);

  // Radio Browser live stations state
  const [radioTag, setRadioTag] = useState('all');
  const [radioPage, setRadioPage] = useState(1);
  const [radioHasMore, setRadioHasMore] = useState(false);
  const [radioStations, setRadioStations] = useState<Track[]>([]);
  const [radioLoading, setRadioLoading] = useState(true);
  const [radioMoreLoading, setRadioMoreLoading] = useState(false);
  const [radioError, setRadioError] = useState<string | null>(null);

  // Jamendo popular tracks (only fetched if server secret is active)
  const [jamendoActive, setJamendoActive] = useState(false);
  const [jamendoTracks, setJamendoTracks] = useState<Track[]>([]);
  const [jamendoLoading, setJamendoLoading] = useState(false);

  // YouTube popular music videos (only fetched if server secret is active)
  const [youtubeActive, setYoutubeActive] = useState(false);
  const [youtubeVideos, setYoutubeVideos] = useState<Track[]>([]);
  const [youtubeLoading, setYoutubeLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((data) => {
        if (active) setHealth(data);
      })
      .catch((err) => {
        if (active) setHealthError(err instanceof Error ? err.message : 'Server unreachable');
      });

    fetchProvidersStatus()
      .then((status) => {
        if (!active) return;
        const hasJamendo = status.providers.some((p) => p.id === 'jamendo' && p.configured);
        const hasYouTube = status.providers.some((p) => p.id === 'youtube' && p.configured);
        setJamendoActive(hasJamendo);
        setYoutubeActive(hasYouTube);

        if (hasJamendo) {
          setJamendoLoading(true);
          fetchJamendoPopular({ limit: 8, page: 1 })
            .then((res) => {
              if (active) setJamendoTracks(res.items ?? []);
            })
            .catch(() => undefined)
            .finally(() => {
              if (active) setJamendoLoading(false);
            });
        }

        if (hasYouTube) {
          setYoutubeLoading(true);
          fetchYouTubePopular(8)
            .then((res) => {
              if (active) setYoutubeVideos(res.items ?? []);
            })
            .catch(() => undefined)
            .finally(() => {
              if (active) setYoutubeLoading(false);
            });
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const loadTrending = useCallback(
    async (opts: { time: 'week' | 'month' | 'allTime'; genre: string; page: number; append: boolean }) => {
      if (opts.append) setTrendingMoreLoading(true);
      else setTrendingLoading(true);
      setTrendingError(null);
      try {
        const data = await fetchTrendingTracks({
          limit: 12,
          page: opts.page,
          time: opts.time,
          genre: opts.genre,
        });
        const items = data.items ?? [];
        setTrendingTracks((prev) => {
          if (!opts.append) return items;
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...items.filter((t) => !seen.has(t.id))];
        });
        setTrendPage(opts.page);
        setTrendHasMore(Boolean(data.hasMore));
      } catch (err) {
        if (!opts.append) {
          setTrendingError(err instanceof Error ? err.message : 'Unable to load trending tracks.');
        }
      } finally {
        setTrendingLoading(false);
        setTrendingMoreLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadTrending({ time: trendTime, genre: trendGenre, page: 1, append: false });
  }, [trendTime, trendGenre, loadTrending]);

  const loadRadio = useCallback(async (opts: { tag: string; page: number; append: boolean }) => {
    if (opts.append) setRadioMoreLoading(true);
    else setRadioLoading(true);
    setRadioError(null);
    try {
      const data = await fetchRadioStations({ tag: opts.tag, limit: 10, page: opts.page });
      const items = data.items ?? [];
      setRadioStations((prev) => {
        if (!opts.append) return items;
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...items.filter((t) => !seen.has(t.id))];
      });
      setRadioPage(opts.page);
      setRadioHasMore(Boolean(data.hasMore));
    } catch (err) {
      if (!opts.append) {
        setRadioError(err instanceof Error ? err.message : 'Unable to load live radio stations.');
      }
    } finally {
      setRadioLoading(false);
      setRadioMoreLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRadio({ tag: radioTag, page: 1, append: false });
  }, [radioTag, loadRadio]);

  const openMoodSearch = (query: string) => {
    setSearchSeedQuery(query);
    setActiveScreen('search');
  };

  return (
    <div className="space-y-12">
      {/* Editorial Hero Split */}
      <section className="grid items-stretch gap-6 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
        <div className="flex flex-col justify-between py-2 lg:py-4">
          <div className="space-y-4">
            <p className="text-xs font-medium text-[#f07d63]">Justice</p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
              Music made for listening together
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-zinc-400">
              Discover full-length songs, music videos, and live global radio — share tracks in private group chats, and let your taste grow naturally.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#e85d3f] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] whitespace-nowrap"
            >
              Start Listening
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('discover')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/14 bg-white/[0.04] px-5 py-3 text-sm font-medium text-zinc-100 transition-colors hover:bg-white/[0.09] whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Explore Moods
            </button>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#121216]">
          <SafeImage
            src={EDITORIAL_IMAGES.heroVinyl}
            alt="Minimalist turntable playing vinyl in warm tungsten light"
            className="h-64 w-full sm:h-80 lg:h-full lg:min-h-[340px]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-zinc-100">Warm Analog Listening Space</p>
              <p className="mt-0.5 text-xs text-zinc-300">Touch anywhere to ripple · Drag to paint ambient glow</p>
            </div>
          </div>
        </div>
      </section>

      {/* Trending Tracks */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-100">
              Trending Now
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Explore by timeframe and genre
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-white/[0.05] p-1">
            {(
              [
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'allTime', label: 'All Time' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrendTime(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  trendTime === opt.id ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {AUDIUS_GENRES.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setTrendGenre(genre)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                trendGenre === genre
                  ? 'border-[#e85d3f]/70 bg-[#e85d3f]/15 text-[#f07d63]'
                  : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>

        {trendingLoading ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
            Loading trending tracks…
          </div>
        ) : trendingError || trendingTracks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] px-5 py-8 text-center text-sm text-zinc-400">
            {trendingError || `No trending tracks returned for ${trendGenre}. Try another genre or timeframe.`}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {trendingTracks.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={trendingTracks} />
              ))}
            </div>
            {trendHasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={trendingMoreLoading}
                  onClick={() =>
                    loadTrending({ time: trendTime, genre: trendGenre, page: trendPage + 1, append: true })
                  }
                  className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                >
                  {trendingMoreLoading ? 'Loading more…' : 'Load more tracks'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Live Radio Stations */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-[#e85d3f]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-100">
                Live Radio
              </h2>
            </div>
            <p className="mt-1 text-sm text-zinc-400">
              Global live music stations streaming right now
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('discover')}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 transition-colors hover:text-white whitespace-nowrap"
          >
            Browse all moods
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {RADIO_TAGS.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => setRadioTag(tag.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                radioTag === tag.id
                  ? 'border-[#e85d3f]/70 bg-[#e85d3f]/15 text-[#f07d63]'
                  : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tag.label}
            </button>
          ))}
        </div>

        {radioLoading ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
            Tuning in to live radio directory…
          </div>
        ) : radioError || radioStations.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] px-5 py-8 text-center text-sm text-zinc-400">
            {radioError || 'No HTTPS stations matched this category right now.'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {radioStations.map((station) => (
                <TrackRow key={station.id} track={station} queueContext={radioStations} />
              ))}
            </div>
            {radioHasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={radioMoreLoading}
                  onClick={() => loadRadio({ tag: radioTag, page: radioPage + 1, append: true })}
                  className="rounded-xl border border-white/12 bg-white/[0.04] px-5 py-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.09] disabled:opacity-50"
                >
                  {radioMoreLoading ? 'Loading stations…' : 'Load more stations'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Jamendo Popular Full-Length Section (when JAMENDO_CLIENT_ID is active) */}
      {jamendoActive && (jamendoLoading || jamendoTracks.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-100">
                Popular Tracks
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Fresh independent releases across pop, rock, acoustic, and chill
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap"
            >
              Browse more
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {jamendoLoading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
              Loading tracks…
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {jamendoTracks.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={jamendoTracks} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* YouTube Popular Music Videos Section (when YOUTUBE_API_KEY is active) */}
      {youtubeActive && (youtubeLoading || youtubeVideos.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Youtube className="h-5 w-5 text-[#e85d3f]" aria-hidden="true" />
                <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-100">
                  Popular Music Videos
                </h2>
              </div>
              <p className="mt-1 text-sm text-zinc-400">
                Watch and listen right inside Justice
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap"
            >
              Search videos
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {youtubeLoading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-8 text-center text-sm text-zinc-400">
              Loading music videos…
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#121216]/85">
              {youtubeVideos.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={youtubeVideos} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Editorial Mood Collections */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-100">Mood Collections</h2>
            <p className="mt-1 text-sm text-zinc-400">Pick a mood to start exploring</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('discover')}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 transition-colors hover:text-white whitespace-nowrap"
          >
            View Discover
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MOOD_COLLECTIONS.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => openMoodSearch(col.searchQuery)}
              className="group overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216]/85 text-left transition-colors hover:border-white/[0.16]"
            >
              <div className="aspect-square overflow-hidden">
                <SafeImage
                  src={col.imageUrl}
                  alt={col.title}
                  accentColor={col.accentColor}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-4">
                <h3 className="text-sm font-semibold text-zinc-100">{col.title}</h3>
                <p className="mt-1 text-xs text-zinc-400">{col.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Built-in Ambient Soundscapes for EQ */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-zinc-100">
              Ambient Soundscapes
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Built-in focus pads you can tune with the equalizer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playTrack(demoTracks[0], demoTracks);
              setFullPlayerOpen(true);
            }}
            className="text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap"
          >
            Open Equalizer
          </button>
        </div>

        <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#121216]/80">
          {demoTracks.map((track) => {
            const active = currentTrack?.id === track.id;
            return (
              <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => (active ? togglePlayPause() : playTrack(track, demoTracks))}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-full w-full" />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <Pause className="h-4 w-4 fill-white text-white" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-medium ${active ? 'text-[#f07d63]' : 'text-zinc-100'}`}>
                      {track.title}
                    </p>
                    <p className="truncate text-xs text-zinc-400">{track.mood}</p>
                  </div>
                </button>
                <span className="font-mono text-xs text-zinc-500 tabular-nums">
                  {formatDuration(track.durationSec)}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
