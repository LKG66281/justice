export type TasteCategoryKey =
  | 'romantic'
  | 'pop'
  | 'hip_hop'
  | 'electronic'
  | 'rock'
  | 'lofi_chill'
  | 'acoustic'
  | 'jazz_blues'
  | 'classical'
  | 'indian_bollywood'
  | 'ambient'
  | 'live_radio';

export type TasteScores = Record<TasteCategoryKey, number>;

export interface TasteProfileData {
  scores: TasteScores;
  totalSignals: number;
  updatedAt: string;
}

export interface TasteCategoryMeta {
  key: TasteCategoryKey;
  label: string;
  keywords: string[];
}

export const TASTE_CATEGORIES: TasteCategoryMeta[] = [
  {
    key: 'romantic',
    label: 'Romantic',
    keywords: ['romantic', 'love', 'heart', 'valentine', 'ballad', 'slow', 'intimate', 'pyar', 'ishq', 'mohabbat', 'dil'],
  },
  {
    key: 'indian_bollywood',
    label: 'Bollywood & Hindi',
    keywords: ['hindi', 'bollywood', 'punjabi', 'urdu', 'desi', 'ghazal', 'sufi', 'arijit', 'atif', 'rahman', 'indian', 'qawwali', 'bhajan', 'bhangra', 'tu hai kahan', 'aur'],
  },
  {
    key: 'pop',
    label: 'Pop',
    keywords: ['pop', 'dance pop', 'synthpop', 'synth-pop', 'chart', 'mainstream', 'k-pop', 'kpop', 'j-pop', 'electropop', 'indie pop'],
  },
  {
    key: 'hip_hop',
    label: 'Hip-Hop & Rap',
    keywords: ['hip-hop', 'hip hop', 'hiphop', 'rap', 'trap', 'boom bap', 'drill', 'freestyle', 'beat', 'r&b', 'rnb'],
  },
  {
    key: 'electronic',
    label: 'Electronic & EDM',
    keywords: ['electronic', 'edm', 'house', 'techno', 'trance', 'dubstep', 'dnb', 'drum and bass', 'synthwave', 'electro', 'club', 'remix', 'future bass'],
  },
  {
    key: 'lofi_chill',
    label: 'Lo-Fi & Chill',
    keywords: ['lo-fi', 'lofi', 'chill', 'chillhop', 'study', 'focus', 'relax', 'calm', 'late night', 'rainy', 'sleep', 'vibe', 'mellow', 'downtempo'],
  },
  {
    key: 'rock',
    label: 'Rock & Alt',
    keywords: ['rock', 'alt', 'alternative', 'indie rock', 'punk', 'metal', 'grunge', 'garage', 'post-rock', 'classic rock', 'hard rock'],
  },
  {
    key: 'acoustic',
    label: 'Acoustic & Folk',
    keywords: ['acoustic', 'folk', 'unplugged', 'guitar', 'singer-songwriter', 'indie folk', 'country', 'americana', 'vocal', 'soft'],
  },
  {
    key: 'jazz_blues',
    label: 'Jazz & Blues',
    keywords: ['jazz', 'blues', 'soul', 'funk', 'swing', 'bossa', 'saxophone', 'neo-soul', 'groove'],
  },
  {
    key: 'classical',
    label: 'Classical & Piano',
    keywords: ['classical', 'piano', 'orchestra', 'symphony', 'violin', 'cello', 'instrumental', 'baroque', 'sonata', 'chopin', 'mozart', 'beethoven', 'opera'],
  },
  {
    key: 'ambient',
    label: 'Ambient & Soundscape',
    keywords: ['ambient', 'drone', 'meditation', 'nature', 'cinematic', 'score', 'soundtrack', 'atmospheric', 'space', 'noise', 'peaceful'],
  },
  {
    key: 'live_radio',
    label: 'Live Radio',
    keywords: ['radio', 'live stream', 'broadcast', 'fm', 'station', 'on air'],
  },
];

export const TASTE_STORAGE_KEY = 'sona_taste_profile_v1';

const MAX_SCORE = 500;

export function createEmptyTasteScores(): TasteScores {
  return {
    romantic: 0,
    pop: 0,
    hip_hop: 0,
    electronic: 0,
    rock: 0,
    lofi_chill: 0,
    acoustic: 0,
    jazz_blues: 0,
    classical: 0,
    indian_bollywood: 0,
    ambient: 0,
    live_radio: 0,
  };
}

export function createEmptyTasteProfile(): TasteProfileData {
  return {
    scores: createEmptyTasteScores(),
    totalSignals: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeTasteProfile(raw: unknown): TasteProfileData {
  const base = createEmptyTasteProfile();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as { scores?: Record<string, unknown>; totalSignals?: unknown; updatedAt?: unknown };
  if (obj.scores && typeof obj.scores === 'object') {
    for (const cat of TASTE_CATEGORIES) {
      const val = obj.scores[cat.key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        base.scores[cat.key] = Math.max(0, Math.min(MAX_SCORE, Math.round(val)));
      }
    }
  }
  if (typeof obj.totalSignals === 'number' && Number.isFinite(obj.totalSignals)) {
    base.totalSignals = Math.max(0, Math.min(100000, Math.round(obj.totalSignals)));
  }
  if (typeof obj.updatedAt === 'string') {
    base.updatedAt = obj.updatedAt;
  }
  return base;
}

export function loadLocalTasteProfile(): TasteProfileData {
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return createEmptyTasteProfile();
    return normalizeTasteProfile(JSON.parse(raw));
  } catch {
    return createEmptyTasteProfile();
  }
}

export function saveLocalTasteProfile(profile: TasteProfileData): void {
  try {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function inferTasteCategories(signal: {
  title?: string;
  artist?: string;
  genre?: string;
  mood?: string;
  query?: string;
  providerId?: string;
  isLive?: boolean;
}): TasteCategoryKey[] {
  const matched = new Set<TasteCategoryKey>();

  if (signal.isLive || signal.providerId === 'radio') {
    matched.add('live_radio');
  }

  const haystack = [
    signal.genre ?? '',
    signal.mood ?? '',
    signal.title ?? '',
    signal.artist ?? '',
    signal.query ?? '',
  ]
    .join(' ')
    .toLowerCase();

  if (!haystack.trim()) {
    return Array.from(matched);
  }

  for (const cat of TASTE_CATEGORIES) {
    if (cat.key === 'live_radio' && matched.has('live_radio')) continue;
    for (const kw of cat.keywords) {
      if (haystack.includes(kw)) {
        matched.add(cat.key);
        break;
      }
    }
  }

  return Array.from(matched).slice(0, 3);
}

const EVENT_DELTAS: Record<string, number> = {
  track_started: 1,
  track_completed: 2,
  track_liked: 3,
  track_replayed: 2,
  playlist_added: 2,
  search_performed: 1,
  track_skipped: -1,
  track_disliked: -2,
  playlist_removed: 0,
};

export function applyTasteSignal(
  current: TasteProfileData,
  eventType: string,
  signal: {
    title?: string;
    artist?: string;
    genre?: string;
    mood?: string;
    query?: string;
    providerId?: string;
    isLive?: boolean;
  }
): { next: TasteProfileData; changed: boolean } {
  const delta = EVENT_DELTAS[eventType] ?? 0;
  if (delta === 0) return { next: current, changed: false };

  const categories = inferTasteCategories(signal);
  if (categories.length === 0) return { next: current, changed: false };

  const nextScores: TasteScores = { ...current.scores };
  let changed = false;

  for (const cat of categories) {
    const prev = nextScores[cat] ?? 0;
    const updated = Math.max(0, Math.min(MAX_SCORE, prev + delta));
    if (updated !== prev) {
      nextScores[cat] = updated;
      changed = true;
    }
  }

  if (!changed) return { next: current, changed: false };

  return {
    next: {
      scores: nextScores,
      totalSignals: Math.min(100000, current.totalSignals + 1),
      updatedAt: new Date().toISOString(),
    },
    changed: true,
  };
}

export function getTopTasteCategories(
  profile: TasteProfileData,
  limit = 4
): Array<{ key: TasteCategoryKey; label: string; score: number }> {
  return TASTE_CATEGORIES.map((cat) => ({
    key: cat.key,
    label: cat.label,
    score: profile.scores[cat.key] ?? 0,
  }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function formatTasteSummaryForAI(profile: TasteProfileData): string {
  const top = getTopTasteCategories(profile, 5);
  if (top.length === 0) return '';
  return top.map((item) => `${item.label} (${item.score})`).join(', ');
}
