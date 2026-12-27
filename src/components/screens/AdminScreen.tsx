import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
   Headphones,
  Loader2,
  RefreshCw,
   ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { collection, getCountFromServer, getDocs, limit, query } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { fetchAnalyticsSummary, type AnalyticsSummaryResponse } from '../../lib/analytics';
import { formatDuration } from '../../lib/format';

export function AdminScreen() {
  const { user, profile, isAnalyticsAdmin } = useAuth();
  const [summary, setSummary] = useState<AnalyticsSummaryResponse | null>(null);
  const [firestoreCounts, setFirestoreCounts] = useState<{ users: number; groups: number; liveRooms: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (isRefresh = false) => {
    if (!user || !isAnalyticsAdmin) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const token = await user.getIdToken();
      const [sumRes, usersCountSnap, groupsCountSnap, liveRoomsSnap] = await Promise.all([
        fetchAnalyticsSummary(token),
        getCountFromServer(collection(db, 'users')).catch(() => ({ data: () => ({ count: 0 }) })),
        getCountFromServer(collection(db, 'chatGroups')).catch(() => ({ data: () => ({ count: 0 }) })),
        getDocs(query(collection(db, 'liveRooms'), limit(50))).catch(() => ({ docs: [] })),
      ]);

      setSummary(sumRes);
      
      let peakListenersSum = 0;
      liveRoomsSnap.docs.forEach((d) => {
        const data = d.data();
        const listeners = data.activeListeners && typeof data.activeListeners === 'object' 
          ? Object.keys(data.activeListeners).length 
          : 0;
        peakListenersSum = Math.max(peakListenersSum, listeners);
      });

      setFirestoreCounts({
        users: usersCountSnap.data().count || sumRes.kpis.totalTrackedUsers,
        groups: groupsCountSnap.data().count,
        liveRooms: liveRoomsSnap.docs.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user, isAnalyticsAdmin]);

  if (!user || !isAnalyticsAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldCheck className="h-12 w-12 text-[var(--accent-color)]" aria-hidden="true" />
        <h1 className="mt-4 font-display text-2xl font-bold text-[#F4F1F2]">Restricted Access</h1>
        <p className="mt-2 max-w-md text-sm text-[#A1A1AA]">
          The Analytics Admin Panel is restricted strictly to accounts with administrator credentials (`admin` or `lkg`).
        </p>
      </div>
    );
  }

  const kpis = summary?.kpis;
  const content = summary?.content;
  const assistant = summary?.assistantAndReliability;

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-color)]" aria-hidden="true" />
            <span className="font-display text-xs font-semibold tracking-wider text-[var(--accent-color)]">
              STRICTLY READ-ONLY ADMIN ANALYTICS
            </span>
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">
            System Analytics &amp; Telemetry
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Signed in as @{profile?.username} · Authoritative Firestore records and real-time session telemetry.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={refreshing}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/[0.08] bg-[#121217] px-4 py-2 text-xs font-semibold text-[#F4F1F2] transition-colors hover:border-[var(--accent-color)]/45 disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[var(--accent-color)] ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing…' : 'Refresh analytics'}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-[var(--accent-color)]/30 bg-[var(--accent-soft)]/20 p-4 text-xs text-[#F4F1F2]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-[#A1A1AA]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent-color)]" />
          Loading analytics metrics…
        </div>
      ) : (
        <>
          {/* KPI Summary Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span className="text-xs font-medium">Total Users</span>
                <Users className="h-4.5 w-4.5 text-[var(--accent-color)]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#F4F1F2] tabular-nums">
                {firestoreCounts?.users ?? kpis?.totalTrackedUsers ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-[#A1A1AA]">
                +{kpis?.signupsToday ?? 0} today · {kpis?.signups7d ?? 0} this week
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span className="text-xs font-medium">Active Listeners (DAU)</span>
                <Activity className="h-4.5 w-4.5 text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#F4F1F2] tabular-nums">
                {kpis?.dauToday ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-emerald-300">
                Active active sessions today
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span className="text-xs font-medium">Total Plays &amp; Views</span>
                <Headphones className="h-4.5 w-4.5 text-[var(--accent-color)]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#F4F1F2] tabular-nums">
                {kpis?.totalPlays ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-[#A1A1AA]">
                {kpis?.playsToday ?? 0} plays recorded today
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-5">
              <div className="flex items-center justify-between text-[#A1A1AA]">
                <span className="text-xs font-medium">Listen Hours</span>
                <Clock className="h-4.5 w-4.5 text-[var(--accent-color)]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#F4F1F2] tabular-nums">
                {Math.round(((kpis?.listenMinutesAllTime ?? 0) / 60) * 10) / 10}h
              </p>
              <p className="mt-1 text-[11px] text-[#A1A1AA]">
                {Math.round(((kpis?.listenMinutesToday ?? 0) / 60) * 10) / 10}h today
              </p>
            </div>
          </div>

          {/* Secondary KPIs */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.08] bg-[#121217] p-4">
              <p className="text-xs text-[#A1A1AA]">PWA Installs</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#F4F1F2] tabular-nums">
                {kpis?.pwaInstalls ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#121217] p-4">
              <p className="text-xs text-[#A1A1AA]">Active Chat Groups</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#F4F1F2] tabular-nums">
                {firestoreCounts?.groups ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#121217] p-4">
              <p className="text-xs text-[#A1A1AA]">Active Live Rooms</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#F4F1F2] tabular-nums">
                {firestoreCounts?.liveRooms ?? 0}
              </p>
            </div>
          </div>

          {/* Listening & Content Analytics */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Top Tracks */}
            <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4.5 w-4.5 text-[var(--accent-color)]" />
                <h2 className="text-base font-semibold text-[#F4F1F2]">Top Played Tracks</h2>
              </div>
              {!content?.topTracks || content.topTracks.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#A1A1AA]">No track play telemetry recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {content.topTracks.map((tr, idx) => (
                    <div key={tr.trackId || idx} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#09090C] px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-5 font-mono text-xs text-[#A1A1AA] tabular-nums">#{idx + 1}</span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#F4F1F2]">{tr.title}</p>
                          <p className="truncate text-[11px] text-[#A1A1AA]">{tr.artist} · {tr.providerId}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[var(--accent-color)] tabular-nums">
                        {tr.plays} plays
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Moods & Playlist Lookup Hit Rate */}
            <div className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4.5 w-4.5 text-[var(--accent-color)]" />
                  <h2 className="text-base font-semibold text-[#F4F1F2]">Top Moods &amp; Categories</h2>
                </div>
                {!content?.topMoods || content.topMoods.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#A1A1AA]">No mood category data recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {content.topMoods.slice(0, 5).map((m) => (
                      <div key={m.name} className="flex items-center justify-between text-xs">
                        <span className="font-medium capitalize text-[#F4F1F2]">{m.name.replace('_', ' ')}</span>
                        <span className="font-mono text-[#A1A1AA] tabular-nums">{m.count} signals</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.08] pt-4">
                <h3 className="mb-2 text-xs font-semibold text-[#F4F1F2]">Playlist-First Lookup Efficiency</h3>
                <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#09090C] px-4 py-3">
                  <div>
                    <p className="text-xs text-[#A1A1AA]">Local Playlist Hits vs External Search Fallbacks</p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-emerald-400 tabular-nums">
                      {content && (content.playlistLookupHits + content.externalSearchFallbacks) > 0
                        ? Math.round((content.playlistLookupHits / (content.playlistLookupHits + content.externalSearchFallbacks)) * 100)
                        : 0}% Hit Rate
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs text-[#A1A1AA]">
                    <p>{content?.playlistLookupHits ?? 0} playlist hits</p>
                    <p>{content?.externalSearchFallbacks ?? 0} external searches</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Assistant & Reliability Readouts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4.5 w-4.5 text-[var(--accent-color)]" />
                <h2 className="text-base font-semibold text-[#F4F1F2]">Assistant &amp; Voice Telemetry</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/[0.06] bg-[#09090C] p-4">
                  <p className="text-xs text-[#A1A1AA]">Song Commands</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F1F2] tabular-nums">
                    {assistant?.aiSongCommands ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#09090C] p-4">
                  <p className="text-xs text-[#A1A1AA]">Non-Playback Queries (TTS)</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F1F2] tabular-nums">
                    {assistant?.aiNonPlaybackQueries ?? 0}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4.5 w-4.5 text-[var(--accent-color)]" />
                <h2 className="text-base font-semibold text-[#F4F1F2]">Reliability &amp; Error Readouts</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/[0.06] bg-[#09090C] p-4">
                  <p className="text-xs text-[#A1A1AA]">Audio / Stream Errors</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F1F2] tabular-nums">
                    {assistant?.audioErrors ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#09090C] p-4">
                  <p className="text-xs text-[#A1A1AA]">Microphone / Voice Errors</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#F4F1F2] tabular-nums">
                    {assistant?.micErrors ?? 0}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
