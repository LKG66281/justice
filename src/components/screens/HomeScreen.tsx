import { ArrowRight, Play, Pause, Radio, RefreshCw, Sparkles, Youtube } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import {
  fetchHealth,
  fetchJamendoPopular,
  fetchProvidersStatus,
  fetchRadioStations,
  fetchTrendingTracks,
  fetchYouTubePopular,
  searchCatalogue,
  type HealthResponse,
} from '../../lib/api';
import { formatDuration } from '../../lib/format';
import { EDITORIAL_IMAGES, MOOD_COLLECTIONS } from '../../lib/mediaAssets';
import {
  biasTracksByMoodWeights,
  buildPreferenceProfile,
  rankCandidates,
} from '../../lib/recommendations';
import { pickProportionalCategories, scoreTrackByMoodWeights } from '../../lib/tasteProfile';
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

const moodMixCache: {
  bucket: number;
  seed: number;
  tracks: Track[];
  labels: string[];
} = {
  bucket: -1,
  seed: 0,
  tracks: [],
  labels: [],
};

export function HomeScreen() {
  const {
    demoTracks,
    currentTrack,
    isPlaying,
    tasteProfile,
    recentEvents,
    playTrack,
    togglePlayPause,
    setActiveScreen,
    setSearchSeedQuery,
    setFullPlayerOpen,
  } = usePlayer();

  const [, setHealth] = useState<HealthResponse | null>(null);
  const [, setHealthError] = useState<string | null>(null);

  // Mood-weighted personalized track suggestions
  const [moodMixTracks, setMoodMixTracks] = useState<Track[]>(() => moodMixCache.tracks);
  const [moodMixLabels, setMoodMixLabels] = useState<string[]>(() => moodMixCache.labels);
  const [moodMixLoading, setMoodMixLoading] = useState(false);
  const [moodMixSeed, setMoodMixSeed] = useState(() => moodMixCache.seed);
  const lastMoodFetchBucketRef = useRef<number>(moodMixCache.bucket);
  const lastMoodFetchSeedRef = useRef<number>(moodMixCache.seed);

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

  const signalBucket = tasteProfile.totalSignals > 0 ? Math.floor(tasteProfile.totalSignals / 4) : -1;

  useEffect(() => {
    if (tasteProfile.totalSignals <= 0) {
      setMoodMixTracks([]);
      setMoodMixLabels([]);
      lastMoodFetchBucketRef.current = -1;
      lastMoodFetchSeedRef.current = 0;
      moodMixCache.bucket = -1;
      moodMixCache.seed = 0;
      moodMixCache.tracks = [];
      moodMixCache.labels = [];
      return;
    }
    if (
      lastMoodFetchBucketRef.current === signalBucket &&
      lastMoodFetchSeedRef.current === moodMixSeed
    ) {
      return;
    }
    lastMoodFetchBucketRef.current = signalBucket;
    lastMoodFetchSeedRef.current = moodMixSeed;
    moodMixCache.bucket = signalBucket;
    moodMixCache.seed = moodMixSeed;

    const picks = pickProportionalCategories(tasteProfile, 3);
    if (picks.length === 0) return;

    let active = true;
    const nextLabels = picks.map((p) => `${p.label} ${p.percent}%`);
    setMoodMixLoading(true);
    setMoodMixLabels(nextLabels);
    moodMixCache.labels = nextLabels;

    Promise.allSettled(
      picks.map((cat) =>
        searchCatalogue<Track>(cat.searchQuery, 'tracks', 6, {
          provider: 'all',
          reason: 'home_mood_mix',
          allowYoutubeFallback: false,
        })
      )
    )
      .then((settled) => {
        if (!active) return;
        const pool: Track[] = [];
        const seen = new Set<string>();
        settled.forEach((res, idx) => {
          if (res.status !== 'fulfilled' || res.value.status >= 400) return;
          const items = res.value.data.items ?? [];
          const quota = Math.max(2, Math.min(5, Math.round(picks[idx].weight * 8)));
          let taken = 0;
          for (const t of items) {
            if (seen.has(t.id) || t.isLive) continue;
            seen.add(t.id);
            pool.push(t);
            taken += 1;
            if (taken >= quota) break;
          }
        });

        const prefProfile = buildPreferenceProfile(recentEvents);
        const ranked = rankCandidates(pool, prefProfile, tasteProfile);
        const rankedMap = new Map(ranked.map((r, i) => [r.trackId, i]));
        const ordered = [...pool].sort(
          (a, b) => (rankedMap.get(a.id) ?? 999) - (rankedMap.get(b.id) ?? 999)
        );
        const nextTracks = biasTracksByMoodWeights(ordered, tasteProfile).slice(0, 8);
        moodMixCache.tracks = nextTracks;
        setMoodMixTracks(nextTracks);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setMoodMixLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tasteProfile, recentEvents, signalBucket, moodMixSeed]);

  const orderedMoodCollections = useMemo(() => {
    if (tasteProfile.totalSignals <= 0) return MOOD_COLLECTIONS;
    return [...MOOD_COLLECTIONS].sort(
      (a, b) =>
        scoreTrackByMoodWeights({ title: b.title, mood: b.subtitle, genre: b.searchQuery }, tasteProfile) -
        scoreTrackByMoodWeights({ title: a.title, mood: a.subtitle, genre: a.searchQuery }, tasteProfile)
    );
  }, [tasteProfile]);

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
            <p className="font-display text-xs font-semibold tracking-[0.18em] text-[var(--accent-color)]">JUSTICE</p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-[#EDE7EC] sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
              Made for listening together.
            </h1>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="hud-btn inline-flex min-h-[44px] items-center gap-2 bg-[#E06C88] px-5 py-3 font-display text-xs font-semibold tracking-wider text-[#121016] transition-colors hover:bg-[#E8926A] whitespace-nowrap"
            >
              Start Listening
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setActiveScreen('discover')}
              className="hud-btn inline-flex min-h-[44px] items-center gap-2 border-2 border-[#312B3E] bg-[#191620] px-5 py-3 font-display text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/65 hover:bg-[#221E2B] whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-[#E06C88]" aria-hidden="true" />
              Explore Moods
            </button>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
          <SafeImage
            src={EDITORIAL_IMAGES.heroVinyl}
            alt="Minimalist turntable playing vinyl in warm tungsten light"
            className="h-64 w-full sm:h-80 lg:h-full lg:min-h-[340px]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#121016]/70 via-[#121016]/15 to-transparent" />
        </div>
      </section>

      {/* Mood-Weighted Suggestions */}
      {tasteProfile.totalSignals > 0 && (moodMixLoading || moodMixTracks.length > 0) && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">
                Suggested for your mood
              </h2>
            </div>
            <button
              type="button"
              disabled={moodMixLoading}
              onClick={() => {
                lastMoodFetchBucketRef.current = -1;
                setMoodMixSeed((n) => n + 1);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#312B3E] bg-[#191620] px-3 py-1.5 text-xs font-medium text-[#B5ACBE] transition-colors hover:border-[#E06C88]/40 hover:text-[#EDE7EC] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${moodMixLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh mix
            </button>
          </div>
          {moodMixLoading && moodMixTracks.length === 0 ? (
            <div className="rounded-xl border border-[#312B3E] bg-[#191620] px-5 py-8 text-center text-sm text-[#B5ACBE]">
              Building your mood mix…
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
              {moodMixTracks.map((track) => (
                <TrackRow key={track.id} track={track} queueContext={moodMixTracks} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Trending Tracks */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">
              Trending Now
            </h2>
            <p className="mt-1 text-sm text-[#B5ACBE]">
              Explore by timeframe and genre
            </p>
          </div>
          <div className="hud-panel-sm flex items-center gap-1 border-2 border-[#312B3E] bg-[#191620] p-1">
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
                className={`hud-btn min-h-[34px] px-3 py-1.5 font-display text-xs font-medium transition-colors whitespace-nowrap ${
                  trendTime === opt.id
                    ? 'bg-[#E06C88] text-[#121016]'
                    : 'text-[#B5ACBE] hover:text-[#EDE7EC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 justice-scrollbar">
          {AUDIUS_GENRES.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setTrendGenre(genre)}
              className={`hud-btn min-h-[36px] border-2 px-3 py-1.5 font-display text-xs font-medium transition-colors whitespace-nowrap ${
                trendGenre === genre
                  ? 'border-[#E06C88] bg-[#4B2233]/55 text-[#EDE7EC]'
                  : 'border-[#312B3E] bg-[#191620] text-[#B5ACBE] hover:border-[#E8926A]/60 hover:text-[#EDE7EC]'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>

        {trendingLoading ? (
          <div className="rounded-xl border border-[#312B3E] bg-[#191620] px-5 py-8 text-center text-sm text-[#B5ACBE]">
            Loading trending tracks…
          </div>
        ) : trendingError || trendingTracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-5 py-8 text-center text-sm text-[#B5ACBE]">
            {trendingError || `No trending tracks returned for ${trendGenre}. Try another genre or timeframe.`}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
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
                  className="min-h-[44px] rounded-lg border border-[#312B3E] bg-[#191620] px-5 py-2.5 text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/40 hover:bg-[#221E2B] disabled:opacity-50"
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
              <Radio className="h-5 w-5 text-[#E06C88]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">
                Live Radio
              </h2>
            </div>
            <p className="mt-1 text-sm text-[#B5ACBE]">
              Global live music stations streaming right now
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('discover')}
            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#B5ACBE] transition-colors hover:text-[#EDE7EC] whitespace-nowrap"
          >
            Browse all moods
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 justice-scrollbar">
          {RADIO_TAGS.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => setRadioTag(tag.id)}
              className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                radioTag === tag.id
                  ? 'border-[#E06C88]/60 bg-[#4B2233]/25 text-[#EDE7EC]'
                  : 'border-[#312B3E] bg-[#191620] text-[#B5ACBE] hover:border-[#473F58] hover:text-[#EDE7EC]'
              }`}
            >
              {tag.label}
            </button>
          ))}
        </div>

        {radioLoading ? (
          <div className="rounded-xl border border-[#312B3E] bg-[#191620] px-5 py-8 text-center text-sm text-[#B5ACBE]">
            Tuning in to live radio directory…
          </div>
        ) : radioError || radioStations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#473F58]/75 bg-[#191620]/50 px-5 py-8 text-center text-sm text-[#B5ACBE]">
            {radioError || 'No HTTPS stations matched this category right now.'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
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
                  className="min-h-[44px] rounded-lg border border-[#312B3E] bg-[#191620] px-5 py-2.5 text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/40 hover:bg-[#221E2B] disabled:opacity-50"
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
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">
                Popular Tracks
              </h2>
              <p className="mt-1 text-sm text-[#B5ACBE]">
                Fresh independent releases across pop, rock, acoustic, and chill
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#B5ACBE] hover:text-[#EDE7EC] whitespace-nowrap"
            >
              Browse more
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {jamendoLoading ? (
            <div className="rounded-xl border border-[#312B3E] bg-[#191620] px-5 py-8 text-center text-sm text-[#B5ACBE]">
              Loading tracks…
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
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
                <Youtube className="h-5 w-5 text-[#E06C88]" aria-hidden="true" />
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">
                  YouTube Music Charts
                </h2>
              </div>
              <p className="mt-1 text-sm text-[#B5ACBE]">
                Music-category tracks via official embedded audio stream
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('search')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#B5ACBE] hover:text-[#EDE7EC] whitespace-nowrap"
            >
              Search YouTube Music
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          {youtubeLoading ? (
            <div className="rounded-xl border border-[#312B3E] bg-[#191620] px-5 py-8 text-center text-sm text-[#B5ACBE]">
              Loading YouTube Music tracks…
            </div>
          ) : (
            <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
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
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#EDE7EC]">Mood Collections</h2>
            <p className="mt-1 text-sm text-[#B5ACBE]">Pick a mood to start exploring</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('discover')}
            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-[#B5ACBE] transition-colors hover:text-[#EDE7EC] whitespace-nowrap"
          >
            View Discover
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {orderedMoodCollections.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => openMoodSearch(col.searchQuery)}
              className="hud-panel group overflow-hidden border-[#312B3E] bg-[#191620] text-left transition-colors hover:border-[#E06C88]/65"
            >
              <div className="aspect-[4/3] overflow-hidden">
                <SafeImage
                  src={col.imageUrl}
                  alt={col.title}
                  accentColor={col.accentColor}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-4">
                <h3 className="font-display text-sm font-semibold text-[#EDE7EC]">{col.title}</h3>
                <p className="mt-1 text-xs text-[#B5ACBE]">{col.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Built-in Ambient Soundscapes */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight text-[#EDE7EC]">
              Ambient Soundscapes
            </h2>
            <p className="mt-1 text-xs text-[#B5ACBE]">
              Built-in focus pads ready whenever you need calm background audio.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playTrack(demoTracks[0], demoTracks, { preserveQueue: true });
              setFullPlayerOpen(true);
            }}
            className="min-h-[36px] text-xs font-medium text-[#B5ACBE] transition-colors hover:text-[#EDE7EC] whitespace-nowrap"
          >
            Open Player
          </button>
        </div>

        <div className="divide-y divide-[#312B3E]/70 overflow-hidden rounded-xl border border-[#312B3E] bg-[#191620]">
          {demoTracks.map((track) => {
            const active = currentTrack?.id === track.id;
            return (
              <div key={track.id} className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[#221E2B]/50 sm:px-5">
                <button
                  type="button"
                  onClick={() => (active ? togglePlayPause() : playTrack(track, demoTracks, { preserveQueue: true }))}
                  className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#312B3E]">
                    <SafeImage src={track.artworkUrl} alt={track.title} accentColor={track.accentColor} className="h-full w-full" />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-[#121016]/70 transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <Pause className="h-4 w-4 fill-[#E06C88] text-[#E06C88]" aria-hidden="true" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4 fill-[#EDE7EC] text-[#EDE7EC]" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-medium ${active ? 'text-[#E06C88]' : 'text-[#EDE7EC]'}`}>
                      {track.title}
                    </p>
                    <p className="truncate text-xs text-[#B5ACBE]">{track.mood}</p>
                  </div>
                </button>
                <span className="font-mono text-xs text-[#B5ACBE] tabular-nums">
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
