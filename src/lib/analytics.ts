const SESSION_KEY = 'justice_analytics_session_id_v1';
const INSTALL_REPORTED_KEY = 'justice_pwa_install_reported_v1';

function getActorId(uid?: string | null): string {
  if (uid && uid.trim()) return uid.trim();
  if (typeof window === 'undefined') return 'server';
  try {
    let existing = window.localStorage.getItem(SESSION_KEY);
    if (!existing) {
      existing = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(SESSION_KEY, existing);
    }
    return existing;
  } catch {
    return 'guest';
  }
}

export type AnalyticsEventPayload =
  | { type: 'user_seen'; uid?: string | null; isNewSignup?: boolean }
  | { type: 'pwa_installed'; uid?: string | null }
  | {
      type: 'track_play';
      uid?: string | null;
      trackId: string;
      title: string;
      artist: string;
      providerId: string;
      moods?: string[];
      isLive?: boolean;
    }
  | { type: 'listen_time'; uid?: string | null; seconds: number }
  | { type: 'playlist_lookup'; uid?: string | null; hit: boolean }
  | { type: 'ai_query'; uid?: string | null; kind: 'song_command' | 'non_playback' }
  | { type: 'device_error'; uid?: string | null; kind: 'audio' | 'mic' };

export function trackAnalyticsEvent(event: AnalyticsEventPayload): void {
  if (typeof window === 'undefined') return;

  if (event.type === 'pwa_installed') {
    try {
      if (window.localStorage.getItem(INSTALL_REPORTED_KEY) === '1') return;
      window.localStorage.setItem(INSTALL_REPORTED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  const actorId = getActorId(event.uid);
  const body = JSON.stringify({
    ...event,
    actorId,
    ...(event.type === 'pwa_installed' ? { installKey: getActorId(null) } : {}),
  });

  try {
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never disrupt UX for analytics
  }
}

export interface AnalyticsSummaryResponse {
  generatedAt: string;
  kpis: {
    totalTrackedUsers: number;
    signupsToday: number;
    signups7d: number;
    dauToday: number;
    totalPlays: number;
    playsToday: number;
    listenMinutesToday: number;
    listenMinutesAllTime: number;
    pwaInstalls: number;
  };
  content: {
    topTracks: Array<{
      trackId: string;
      title: string;
      artist: string;
      providerId: string;
      plays: number;
    }>;
    topMoods: Array<{ name: string; count: number }>;
    playlistLookupHits: number;
    externalSearchFallbacks: number;
    liveRadioPlays: number;
  };
  assistantAndReliability: {
    aiSongCommands: number;
    aiNonPlaybackQueries: number;
    audioErrors: number;
    micErrors: number;
    devices: Record<string, number>;
    browsers: Record<string, number>;
    os: Record<string, number>;
  };
  dailySeries: Array<{
    date: string;
    dau: number;
    plays: number;
    listenMinutes: number;
    signups: number;
  }>;
}

export async function fetchAnalyticsSummary(idToken: string): Promise<AnalyticsSummaryResponse> {
  const res = await fetch('/api/analytics/summary', {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Analytics request failed (${res.status}).`);
  }
  return data as AnalyticsSummaryResponse;
}
