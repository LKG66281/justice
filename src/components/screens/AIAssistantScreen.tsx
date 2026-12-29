import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  Info,
  LogIn,
  Send,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { usePlayer } from '../../context/PlayerContext';
import { useRooms } from '../../context/RoomsContext';
import { sendAssistantMessage, type AssistantResponse } from '../../lib/api';
import {
  buildAssistantAppContext,
  executeAssistantActions,
  type AssistantExecutorDeps,
} from '../../lib/assistantActions';
import { trackAnalyticsEvent } from '../../lib/analytics';
import { getMoodPoolSize, getMoodPrompts, inferRobotMood, MOOD_LABELS } from '../../lib/moodPrompts';
import { formatTasteSummaryForAI, getTopTasteCategories, serializeMoodWeightsForAI } from '../../lib/tasteProfile';
import type { AssistantActionResult } from '../../types/assistant';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  structured?: AssistantResponse;
  actionResults?: AssistantActionResult[];
  savedPlaylistId?: string;
}

export function AIAssistantScreen() {
  const { user, signInWithGoogle, authBusy } = useAuth();
  const { groups, activeGroupId, setActiveGroupId, createGroup, addMemberByUsername, sendMessage } = useChat();
  const rooms = useRooms();
  const player = usePlayer();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [runningActions, setRunningActions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promptOffset, setPromptOffset] = useState(0);

  const topTaste = useMemo(
    () => getTopTasteCategories(player.tasteProfile, 3),
    [player.tasteProfile]
  );

  const activeMood = useMemo(
    () =>
      inferRobotMood({
        currentTrack: player.currentTrack,
        topCategories: topTaste.map((t) => t.label),
        isPlaying: player.isPlaying,
      }),
    [player.currentTrack, player.isPlaying, topTaste]
  );

  const starterPrompts = useMemo(
    () => getMoodPrompts(activeMood, 4, promptOffset),
    [activeMood, promptOffset]
  );

  const executorDeps = useMemo<AssistantExecutorDeps>(
    () => ({
      currentTrack: player.currentTrack,
      queue: player.queue,
      likedIds: player.likedIds,
      recentEvents: player.recentEvents,
      tasteProfile: player.tasteProfile,
      tasteWeights: serializeMoodWeightsForAI(player.tasteProfile),
      trackCache: player.trackCache,
      isPlaying: player.isPlaying,
      volume: player.volume,
      activeScreen: player.activeScreen,
      setActiveScreen: player.setActiveScreen,
      setSearchSeedQuery: player.setSearchSeedQuery,
      setFocusedPlaylistId: player.setFocusedPlaylistId,
      playTrack: player.playTrack,
      addToQueue: player.addToQueue,
      clearQueue: player.clearQueue,
      togglePlayPause: player.togglePlayPause,
      nextTrack: player.nextTrack,
      prevTrack: player.prevTrack,
      toggleShuffle: player.toggleShuffle,
      toggleMute: player.toggleMute,
      setVolume: player.setVolume,
      toggleLike: player.toggleLike,
      createPlaylist: player.createPlaylist,
      renamePlaylist: player.renamePlaylist,
      deletePlaylist: player.deletePlaylist,
      playlists: player.playlists,
      localFiles: player.localFiles,
      addTrackToPlaylist: player.addTrackToPlaylist,
      removeTrackFromPlaylist: player.removeTrackFromPlaylist,
      reorderPlaylistTracks: player.reorderPlaylistTracks,
      mergePlaylists: player.mergePlaylists,
      rememberTrack: player.rememberTrack,
      groups,
      activeGroupId,
      setActiveGroupId,
      createGroup,
      addMemberByUsername,
      sendGroupMessage: sendMessage,
      activeGroupRooms: rooms.activeGroupRooms,
      liveRooms: rooms.liveRooms,
      activeRoomSession: rooms.activeRoomSession,
      activeGroupRoomDoc: rooms.activeGroupRoomDoc,
      activeLiveRoomDoc: rooms.activeLiveRoomDoc,
      joinGroupRoom: rooms.joinGroupRoom,
      createLiveRoom: rooms.createLiveRoom,
      joinLiveRoom: rooms.joinLiveRoom,
      leaveRoom: rooms.leaveRoom,
      playTrackInRoom: rooms.playTrackInRoom,
      enqueueTrackInRoom: rooms.enqueueTrackInRoom,
      startRoomQueue: rooms.startRoomQueue,
      skipRoomNext: rooms.skipRoomNext,
      clearRoomQueue: rooms.clearRoomQueue,
      sendLiveRoomMessage: rooms.sendLiveRoomMessage,
      requestSocialTab: rooms.requestSocialTab,
      tasteSummary: formatTasteSummaryForAI(player.tasteProfile) || undefined,
      isSignedIn: Boolean(user),
      currentUserId: user?.uid ?? null,
    }),
    [player, groups, activeGroupId, setActiveGroupId, createGroup, addMemberByUsername, sendMessage, rooms, user]
  );

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || loading || runningActions || !user) return;

    setError(null);
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!promptText) setInput('');
    setLoading(true);

    try {
      const response = await sendAssistantMessage({
        message: text,
        history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        playerContext: buildAssistantAppContext(executorDeps),
        tasteSummary: formatTasteSummaryForAI(player.tasteProfile) || undefined,
        tasteWeights: serializeMoodWeightsForAI(player.tasteProfile),
      });

      const assistantId = `a_${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          text: response.reply,
          structured: response,
        },
      ]);
      setLoading(false);

      let results: AssistantActionResult[] = [];
      if (response.actions && response.actions.length > 0) {
        setRunningActions(true);
        results = await executeAssistantActions(response.actions, executorDeps, text);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, actionResults: results } : m))
        );
        setRunningActions(false);
      }

      const isSongCommand = results.some((r) =>
        [
          'search_and_play',
          'add_to_queue',
          'play_playlist',
          'join_group_room',
          'join_live_room',
          'create_live_room',
          'add_to_room_queue',
        ].includes(r.type)
      );
      trackAnalyticsEvent({
        type: 'ai_query',
        uid: user.uid,
        kind: isSongCommand ? 'song_command' : 'non_playback',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
      setLoading(false);
      setRunningActions(false);
    }
  };

  const handleSaveDraft = (msg: ChatMessage) => {
    const draft = msg.structured?.playlistDraft;
    if (!draft || msg.savedPlaylistId) return;
    const created = player.createPlaylist(draft.title, draft.description, 'ai_draft');
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, savedPlaylistId: created.id } : m))
    );
  };

  return (
    <div className="flex min-h-[70vh] flex-col space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#EDE7EC]">Music Assistant</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#B5ACBE]">
          Ask Justice to search and play songs, control playback, clear your queue, check or remove liked songs, or send messages to your chat groups.
        </p>
      </div>

      {!user ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-[#312B3E] bg-[#191620] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[var(--accent-color)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Sign in required</span>
            </div>
            <h2 className="text-base font-semibold text-[#EDE7EC]">Log in to use Justice controls</h2>
            <p className="max-w-xl text-sm leading-relaxed text-[#B5ACBE]">
              Regular listening remains open to guests. Sign in with Google to run assistant actions across your library, queue, and chat groups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => undefined)}
            disabled={authBusy}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E06C88] px-5 py-3 text-sm font-semibold text-[#121016] transition-colors hover:bg-[#E06C88]/90 disabled:opacity-50 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {authBusy ? 'Signing in…' : 'Log in / Sign up'}
          </button>
        </section>
      ) : (
        <>
          <div className="flex-1 space-y-4">
            {messages.length === 0 && (
              <div className="hud-panel hud-reticles space-y-4 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#EDE7EC]">
                    <Sparkles className="h-4.5 w-4.5 text-[#E06C88]" aria-hidden="true" />
                    <h2 className="font-pixel text-xs uppercase tracking-wider">Try a command</h2>
                    <span className="border border-[#312B3E] bg-[#121016] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#E8926A]">
                      {MOOD_LABELS[activeMood]}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPromptOffset((prev) => (prev + 4) % getMoodPoolSize(activeMood))
                    }
                    className="hud-btn inline-flex min-h-[34px] items-center gap-1.5 border border-[#312B3E] bg-[#121016] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[#EDE7EC] transition-colors hover:border-[#E06C88] hover:text-[#E06C88] focus-visible:border-[#E06C88] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E06C88]"
                  >
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                    Shuffle
                  </button>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="hud-btn min-h-[44px] border border-[#312B3E] bg-[#121016] p-4 text-left text-sm leading-relaxed text-[#EDE7EC] transition-colors hover:border-[#E06C88] hover:bg-[#4B2233]/30 focus-visible:border-[#E06C88] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E06C88]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl p-5 ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-2xl border border-[#E06C88]/35 bg-[#4B2233]/35 text-[#EDE7EC]'
                    : 'max-w-3xl border border-[#312B3E] bg-[#191620] text-[#EDE7EC]'
                }`}
              >
                <p className="text-xs font-medium text-[#B5ACBE]">
                  {msg.role === 'user' ? 'You' : 'Justice'}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed">{msg.text}</p>

                {msg.actionResults && msg.actionResults.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-[#312B3E] pt-3">
                    {msg.actionResults.map((res) => (
                      <div
                        key={res.id}
                        className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                          res.status === 'success'
                            ? 'border border-[#6EC4A7]/25 bg-[#6EC4A7]/12 text-[#9CDAC5]'
                            : res.status === 'error'
                            ? 'border border-[#E06C88]/30 bg-[#4B2233]/25 text-[#EDE7EC]'
                            : 'bg-[#221E2B] text-[#B5ACBE]'
                        }`}
                      >
                        {res.status === 'success' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : res.status === 'error' ? (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E06C88]" aria-hidden="true" />
                        ) : (
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{res.summary}</span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.structured && (
                  <div className="mt-4 space-y-4 border-t border-[#312B3E] pt-4">
                    {(msg.structured.moods.length > 0 || msg.structured.genres.length > 0) && (
                      <p className="text-xs text-[#B5ACBE]">
                        {[...msg.structured.moods, ...msg.structured.genres].join(' · ')}
                      </p>
                    )}

                    {msg.structured.playlistDraft && (
                      <div className="rounded-xl border border-[#312B3E] bg-[#221E2B] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1">
                            <h3 className="text-sm font-semibold text-[#EDE7EC]">
                              {msg.structured.playlistDraft.title}
                            </h3>
                            <p className="text-xs leading-relaxed text-[#B5ACBE]">
                              {msg.structured.playlistDraft.description}
                            </p>
                            <p className="text-xs text-[#B5ACBE]">
                              Energy: {msg.structured.playlistDraft.targetEnergy} · Target:{' '}
                              {msg.structured.playlistDraft.recommendedTrackCount} tracks
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveDraft(msg)}
                            disabled={Boolean(msg.savedPlaylistId)}
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#312B3E] bg-[#191620] px-3 py-2 text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/45 hover:bg-[#4B2233]/20 disabled:opacity-60 whitespace-nowrap"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5 text-[#E06C88]" aria-hidden="true" />
                            {msg.savedPlaylistId ? 'Saved to Library' : 'Save Draft'}
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.structured.searchQueries.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.structured.searchQueries.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => {
                              player.setSearchSeedQuery(q);
                              player.setActiveScreen('search');
                            }}
                            className="rounded-lg border border-[#312B3E] bg-[#221E2B] px-3 py-1.5 text-xs text-[#B5ACBE] transition-colors hover:border-[#E06C88]/40 hover:text-[#EDE7EC]"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {(loading || runningActions) && (
              <div className="max-w-md rounded-2xl border border-[#312B3E] bg-[#191620] px-5 py-4 text-sm text-[#B5ACBE]">
                {runningActions ? 'Searching…' : 'Thinking…'}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-[#E8926A]/35 bg-[#E8926A]/10 p-4 text-sm text-[#EDE7EC]"
              >
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#E8926A]" aria-hidden="true" />
                <p>{error}</p>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex gap-2 border-t border-[#312B3E] pt-4"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a command or just call Justice anytime…"
              className="h-12 min-w-0 flex-1 rounded-xl border border-[#312B3E] bg-[#191620] px-4 text-sm text-[#EDE7EC] placeholder:text-[#8B8296] focus:border-[#E06C88] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E06C88]"
            />
            <button
              type="submit"
              disabled={loading || runningActions || !input.trim()}
              aria-label="Send message"
              className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E06C88] px-5 text-sm font-semibold text-[#121016] transition-colors hover:bg-[#E06C88]/90 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
}
