import { Router } from 'express';
import { getGeminiClient, isGeminiConfigured } from '../gemini.ts';
import { providerRegistry } from '../providers/registry.ts';

export const aiRouter = Router();

const ASSISTANT_ACTION_SCHEMA = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      enum: [
        'search_and_play',
        'search_only',
        'add_to_queue',
        'clear_queue',
        'control_playback',
        'check_liked',
        'remove_liked',
        'like_current_track',
        'send_group_message',
        'navigate',
        'create_playlist',
        'add_to_playlist',
        'play_playlist',
        'open_playlist',
        'rename_playlist',
        'delete_playlist',
        'merge_playlists',
        'remove_from_playlist',
        'reorder_playlist',
      ],
    },
    query: {
      type: 'string',
      description: 'REQUIRED field: song title/artist to search, queue, check, remove, OR the song name to move/swap in reorder_playlist (e.g. "Pee Loo", "Kesariya"). Use empty string "" when not targeting a song by name.',
    },
    provider: {
      type: 'string',
      enum: ['all', 'audius', 'jamendo', 'youtube', 'archive', 'radio'],
    },
    command: {
      type: 'string',
      enum: ['play', 'pause', 'next', 'previous', 'toggle_shuffle', 'mute', 'unmute', 'set_volume'],
    },
    value: {
      type: 'number',
      description: 'Optional volume percentage 0..100 for set_volume.',
    },
    groupName: {
      type: 'string',
      description: 'Chat group name to target when sending a message.',
    },
    message: {
      type: 'string',
      description: 'Exact message text to post in the chat group.',
    },
    shareCurrentTrack: {
      type: 'boolean',
      description: 'Set true to also attach the currently playing song to the chat message.',
    },
    screen: {
      type: 'string',
      enum: ['home', 'search', 'discover', 'library', 'social', 'profile'],
    },
    title: {
      type: 'string',
      description: 'REQUIRED for create_playlist (playlist name), rename_playlist (NEW playlist name), and merge_playlists (combined playlist name). Use empty string "" for other action types.',
    },
    description: {
      type: 'string',
      description: 'Optional playlist description for create_playlist or rename_playlist.',
    },
    playlistName: {
      type: 'string',
      description: 'Existing saved playlist title to target.',
    },
    songs: {
      type: 'array',
      items: { type: 'string' },
      description: 'List of song titles (optionally with artist) to add or remove from the playlist.',
    },
    sourcePlaylists: {
      type: 'array',
      items: { type: 'string' },
      description: 'Two or more saved playlist names to combine for merge_playlists.',
    },
    deleteSources: {
      type: 'boolean',
      description: 'For merge_playlists: true to delete source playlists after merging, false to keep them.',
    },
    reorderMode: {
      type: 'string',
      enum: ['move', 'swap', 'shuffle', 'reverse', 'move_first_to_last', 'move_last_to_first'],
      description: 'Operation mode for reorder_playlist.',
    },
    fromPosition: {
      type: 'integer',
      description: '1-based track position in the playlist to move or swap (-1 means last/bottom song).',
    },
    toPosition: {
      type: 'integer',
      description: '1-based destination position in the playlist (-1 means last/bottom song, 1 means top/first).',
    },
    moveBy: {
      type: 'integer',
      description: 'Relative offset for reorder_playlist move mode (e.g., -1 moves up 1 slot, +1 moves down 1 slot).',
    },
  },
  required: ['type', 'title', 'query'],
};

const ASSISTANT_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Concise, helpful natural-language response to the user.',
    },
    moods: {
      type: 'array',
      items: { type: 'string' },
      description: 'Relevant mood descriptors identified from the user prompt.',
    },
    genres: {
      type: 'array',
      items: { type: 'string' },
      description: 'Relevant musical genres or cultural styles mentioned or implied.',
    },
    searchQueries: {
      type: 'array',
      items: { type: 'string' },
      description: 'Optional clickable search suggestions for discovery.',
    },
    actions: {
      type: 'array',
      items: ASSISTANT_ACTION_SCHEMA,
      description: 'Ordered executable app actions to run right now in Justice when requested by the user.',
    },
    playlistDraft: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        targetEnergy: { type: 'string' },
        recommendedTrackCount: { type: 'integer' },
      },
      required: ['title', 'description', 'targetEnergy', 'recommendedTrackCount'],
    },
    toolStatus: {
      type: 'string',
      description: 'Short factual note describing what actions were queued for execution.',
    },
  },
  required: ['reply', 'moods', 'genres', 'searchQueries', 'actions', 'toolStatus'],
};

interface AssistantRequestBody {
  message?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  playerContext?: {
    isPlaying: boolean;
    currentTitle: string | null;
    currentArtist?: string | null;
    isDemoSynth: boolean;
    volumePercent?: number;
    queueCount?: number;
    queueTitles?: string[];
    likedCount?: number;
    likedTitles?: string[];
    playlistNames?: string[];
    playlistsSummary?: Array<{ title: string; trackCount: number; tracks: string[] }>;
    chatGroupNames?: string[];
    activeGroupName?: string | null;
    activeScreen?: string;
  };
  tasteSummary?: string;
}

aiRouter.post('/ai/assistant', async (req, res) => {
  const body = (req.body ?? {}) as AssistantRequestBody;
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (!message) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  if (message.length > 2000) {
    res.status(400).json({ error: 'Message must be 2,000 characters or fewer.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(503).json({
      code: 'GEMINI_NOT_CONFIGURED',
      error:
        'Assistant is not configured on the server yet. Add MUSIC_API_KEY (or GEMINI_API_KEY) in Settings > Secrets to enable the assistant.',
    });
    return;
  }

  const activeProviders = providerRegistry.getActive();
  const providerSummary =
    activeProviders.length > 0
      ? activeProviders
          .map(
            (p) =>
              `${p.name} (previews: ${p.capabilities.supportsPreviewPlayback}, full playback: ${p.capabilities.supportsFullPlayback})`
          )
          .join(', ')
      : 'None';

  const ctx = body.playerContext ?? { isPlaying: false, currentTitle: null, isDemoSynth: false };

  const systemInstruction = [
    'You are Gemini, the interactive in-app music assistant & controller inside Justice, a social music streaming app.',
    'You CAN execute real app actions immediately by returning items in the `actions` array. The Justice client runs them right after your reply and displays exact real results.',
    'Available actions:',
    '- search_and_play { query, provider? }: searches the live music catalogue and starts playing the best match.',
    '- search_only { query, provider? }: opens Search and runs the query without auto-playing.',
    '- add_to_queue { query, provider? }: searches and appends the top matching song to the queue.',
    '- clear_queue {}: clears upcoming tracks from the queue.',
    '- control_playback { command: play|pause|next|previous|toggle_shuffle|mute|unmute|set_volume, value?: 0..100 }.',
    '- check_liked { query }: navigates to Library and checks whether the song is in Liked Songs.',
    '- remove_liked { query }: navigates to Library, checks whether the song is in Liked Songs, and removes it if present.',
    '- like_current_track {}: toggles like on the currently playing song.',
    '- send_group_message { groupName?, message, shareCurrentTrack? }: opens Social & Groups, selects the matching group (or active/first group if groupName omitted), and posts the real message.',
    '- navigate { screen: home|search|discover|library|social|profile }.',
    '- create_playlist { title, description, songs? }: creates a new playlist AND searches/picks/adds every song listed in `songs`.',
    '- add_to_playlist { playlistName?, songs }: finds an existing playlist by title (or most recent) AND searches/picks/adds every song listed in `songs`.',
    '- play_playlist { playlistName? }: plays a playlist saved inside the user\'s Library / device. Omit `playlistName` if the user says "play my playlist" or "play the playlist" without naming one.',
    '- open_playlist { playlistName? }: opens Library and expands the specified saved playlist so the user can view/manage its songs.',
    '- rename_playlist { playlistName, title, description? }: renames saved playlist `playlistName` to the NEW name `title`.',
    '- delete_playlist { playlistName }: permanently deletes a saved playlist from Library.',
    '- merge_playlists { sourcePlaylists, title, deleteSources? }: combines two or more saved playlists into one playlist named `title`. Set `deleteSources: true` only if the user asks to remove/delete the old playlists.',
    '- remove_from_playlist { playlistName?, songs }: removes specified song title(s) or position(s) (e.g. "1", "last") from a saved playlist.',
    '- reorder_playlist { playlistName?, reorderMode, query?, fromPosition?, toPosition?, moveBy? }: reorders songs INSIDE a saved playlist. Modes: `move` (uses `query` or 1-based `fromPosition` [-1 = last], plus `toPosition` [1 = top, -1 = bottom] or relative `moveBy` [-1 = up, +1 = down]), `swap` (swaps 1-based `fromPosition` and `toPosition`, or `query` with `toPosition`), `move_first_to_last`, `move_last_to_first`, `shuffle` (shuffles song order inside the playlist), `reverse`.',
    'Rules:',
    '- Whenever the user asks to DO something (search and play, pause, skip, volume, clear queue, check/remove liked song, send chat message, create/add/open/rename/delete/merge/remove/reorder/shuffle a playlist, play a saved playlist, open a screen), ALWAYS emit the corresponding action(s) in `actions` — never just tell the user to click manually!',
    '- CRITICAL: When the user says "play the playlist", "play my playlist", "play a playlist", or names a playlist in `playlistNames`, ALWAYS emit `play_playlist` — NEVER emit `search_and_play` or `search_only` for saved playlists!',
    '- CRITICAL: When the user says "put the first song at the bottom", emit `reorder_playlist { reorderMode: "move_first_to_last" }`. When they say "put the second song on top", emit `reorder_playlist { reorderMode: "move", fromPosition: 2, toPosition: 1 }`. When they say "move <song> to the first/4th position", emit `reorder_playlist { playlistName, reorderMode: "move", query: "<song>", toPosition: 1 }` (or `toPosition: 4`). Always use 1-based `toPosition` (1 = top/first, 4 = fourth place shifting others below, -1 = bottom). When they say "move song 1 to second place", emit `move` with `fromPosition: 1, toPosition: 2`. When they say "swap first and second", emit `swap` with `fromPosition: 1, toPosition: 2`. When they say "move <song> up/down", emit `move` with `query: "<song>", moveBy: -1` (up) or `+1` (down). When they say "shuffle songs in my playlist", emit `reorder_playlist { reorderMode: "shuffle" }` (NOT `toggle_shuffle` unless they mean global player shuffle!).',
    '- CRITICAL: When the user says "add <song> and put it at position N", emit `add_to_playlist { playlistName, songs: ["<song>"] }` followed by `reorder_playlist { playlistName, reorderMode: "move", query: "<song>", toPosition: N }`.',
    '- CRITICAL: If the user says "merge A and B into C and add song X", emit `merge_playlists { sourcePlaylists: ["A", "B"], title: "C", deleteSources: false }` followed by `add_to_playlist { playlistName: "C", songs: ["X"] }` (the app will ask the user whether to delete A and B after merging).',
    '- CRITICAL: If the user asks for multiple playlist edits in one sentence (e.g. "move the first song to the bottom and second song to top"), emit each step in order in `actions`.',
    '- CRITICAL: If the user says "rename X to Y", emit `rename_playlist { playlistName: "X", title: "Y" }`. If the user says "merge A and B into C", emit `merge_playlists { sourcePlaylists: ["A", "B"], title: "C" }`.',
    '- CRITICAL: If the user says "make a playlist named X and add song A, song B, song C", emit `create_playlist` with `title: "X"`, `description`, AND `songs: ["song A", "song B", "song C"]` so every requested song is searched and inserted!',
    '- Multiple actions can be chained in order when the user asks for several steps.',
    '- If the user only asks for recommendations or conversation without asking you to execute an action, return `actions: []`.',
    '- Be honest: say you are running the requested action rather than inventing fake song URLs or claiming unverified outcomes.',
    `- Connected music provider(s): ${providerSummary}.`,
    `- Live Justice state: ${JSON.stringify(ctx)}.`,
    ...(typeof body.tasteSummary === 'string' && body.tasteSummary.trim()
      ? [`- Listener taste profile (higher = listened more): ${body.tasteSummary.trim().slice(0, 300)}.`]
      : []),
    '- Keep replies warm, crisp, and plain prose (no markdown clutter).',
  ].join('\n');

  const safeHistory = Array.isArray(body.history)
    ? body.history
        .slice(-8)
        .filter((item) => item && typeof item.text === 'string' && (item.role === 'user' || item.role === 'assistant'))
        .map((item) => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.text.slice(0, 600)}`)
        .join('\n')
    : '';

  const prompt = safeHistory ? `Recent context:\n${safeHistory}\n\nLatest user request:\n${message}` : message;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ASSISTANT_SCHEMA,
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(raw);
    const normalizedActions = Array.isArray(parsed.actions)
      ? parsed.actions.slice(0, 8).map((act: Record<string, unknown>) => {
          const next = { ...act };
          if (typeof next.title === 'string' && !next.title.trim()) {
            delete next.title;
          }
          if (typeof next.query === 'string' && !next.query.trim()) {
            delete next.query;
          }
          if (next.type !== 'reorder_playlist') {
            delete next.reorderMode;
            delete next.fromPosition;
            delete next.toPosition;
            delete next.moveBy;
          } else if (next.moveBy === 0 && typeof next.toPosition === 'number') {
            delete next.moveBy;
          }
          return next;
        })
      : [];
    res.json({
      ...parsed,
      actions: normalizedActions,
      providerConnected: activeProviders.length > 0,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
    res.status(502).json({
      code: 'GEMINI_REQUEST_FAILED',
      error: detail,
    });
  }
});

const PICK_TRACK_SCHEMA = {
  type: 'object',
  properties: {
    chosenIndex: {
      type: 'integer',
      description: '0-based index of the single best matching track from the provided candidates list.',
    },
    reason: {
      type: 'string',
      description: 'Very short reason (max 10 words) why this track best matches the request and mood.',
    },
  },
  required: ['chosenIndex', 'reason'],
};

interface PickTrackCandidate {
  index: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  providerId: string;
  durationSec?: number;
  isLive?: boolean;
}

interface PickTrackRequestBody {
  userRequest?: string;
  query?: string;
  tasteSummary?: string;
  candidates?: PickTrackCandidate[];
}

aiRouter.post('/ai/pick-track', async (req, res) => {
  const body = (req.body ?? {}) as PickTrackRequestBody;
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  const userRequest = typeof body.userRequest === 'string' ? body.userRequest.trim() : query;
  const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 8) : [];

  if (candidates.length === 0) {
    res.status(400).json({ error: 'At least one track candidate is required.' });
    return;
  }

  if (candidates.length === 1 || !isGeminiConfigured()) {
    res.json({ chosenIndex: 0, reason: 'Best available match.' });
    return;
  }

  const formattedCandidates = candidates
    .map((c, idx) => {
      const dur = typeof c.durationSec === 'number' && c.durationSec > 0 ? `${Math.round(c.durationSec)}s` : c.isLive ? 'LIVE' : 'unknown';
      const meta = [c.genre, c.album, c.providerId, dur].filter(Boolean).join(', ');
      return `${idx}. "${String(c.title).slice(0, 120)}" by ${String(c.artist).slice(0, 80)} (${meta})`;
    })
    .join('\n');

  const systemInstruction = [
    'You are the music track selector for Justice.',
    'Given a user request, a search query, optional listener mood/taste profile, and up to 5–8 candidate tracks, pick the SINGLE best track to play.',
    'Selection rules:',
    '- Prioritize the EXACT song title and original artist the user asked for.',
    '- Avoid unrelated reply songs, parodies, covers, slowed/reverb, mashups, lyric edits, or random songs sharing only one word unless the user explicitly asked for them.',
    '- Avoid LIVE radio stations unless the user asked for radio/live.',
    '- When multiple candidates match equally well, or when the user asked by mood/vibe (e.g. "something romantic" or "chill music"), use the listener mood/taste profile to choose the best fit.',
    `- Return a valid chosenIndex between 0 and ${candidates.length - 1}.`,
  ].join('\n');

  const prompt = [
    `User request: ${userRequest || query}`,
    `Search query: ${query}`,
    ...(typeof body.tasteSummary === 'string' && body.tasteSummary.trim()
      ? [`Listener taste profile (higher = listened more): ${body.tasteSummary.trim().slice(0, 300)}`]
      : []),
    '',
    'Candidates:',
    formattedCandidates,
  ].join('\n');

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PICK_TRACK_SCHEMA,
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.json({ chosenIndex: 0, reason: 'Best available match.' });
      return;
    }
    const parsed = JSON.parse(raw) as { chosenIndex?: number; reason?: string };
    const idx =
      typeof parsed.chosenIndex === 'number' &&
      Number.isInteger(parsed.chosenIndex) &&
      parsed.chosenIndex >= 0 &&
      parsed.chosenIndex < candidates.length
        ? parsed.chosenIndex
        : 0;
    res.json({
      chosenIndex: idx,
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 100) : 'Best match for your request.',
    });
  } catch {
    res.json({ chosenIndex: 0, reason: 'Best available match.' });
  }
});

