import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  Info,
  LogIn,
  Mic,
  MicOff,
  Send,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getSpeechRecognitionCtor,
  playVoiceChime,
  type SpeechRecognitionLike,
} from '../../lib/voiceAssistant';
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
import { formatTasteSummaryForAI } from '../../lib/tasteProfile';
import type { AssistantActionResult } from '../../types/assistant';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  structured?: AssistantResponse;
  actionResults?: AssistantActionResult[];
  savedPlaylistId?: string;
}

const STARTER_PROMPTS = [
  'Search and play Tu Hai Kahan',
  'Clear the queue',
  'Go to my library, check if Tu Hai Kahan is liked, and remove it if it is there',
  'Send "hello everyone" in my chat group',
];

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
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceRef = useRef<number | null>(null);
  const transcriptRef = useRef('');

  const executorDeps = useMemo<AssistantExecutorDeps>(
    () => ({
      currentTrack: player.currentTrack,
      queue: player.queue,
      likedIds: player.likedIds,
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

      if (response.actions && response.actions.length > 0) {
        setRunningActions(true);
        const results = await executeAssistantActions(response.actions, executorDeps, text);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, actionResults: results } : m))
        );
        setRunningActions(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
      setLoading(false);
      setRunningActions(false);
    }
  };

  const stopVoiceCapture = useCallback(() => {
    if (silenceRef.current !== null) {
      window.clearTimeout(silenceRef.current);
      silenceRef.current = null;
    }
    if (recRef.current) {
      try {
        recRef.current.abort();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
    setListening(false);
  }, []);

  useEffect(() => stopVoiceCapture, [stopVoiceCapture]);

  const toggleVoiceCapture = () => {
    if (listening) {
      playVoiceChime('cancel');
      stopVoiceCapture();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    setError(null);
    if (player.isPlaying && !player.broadcastLock) player.togglePlayPause();
    playVoiceChime('wake');
    transcriptRef.current = '';
    setListening(true);

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    recRef.current = rec;

    rec.onresult = (event) => {
      let full = '';
      for (let i = 0; i < event.results.length; i += 1) {
        full += ` ${event.results[i][0]?.transcript ?? ''}`;
      }
      const cleaned = full.trim();
      transcriptRef.current = cleaned;
      setInput(cleaned);
      if (silenceRef.current !== null) window.clearTimeout(silenceRef.current);
      if (cleaned) {
        silenceRef.current = window.setTimeout(() => {
          const toSend = transcriptRef.current.trim();
          stopVoiceCapture();
          if (toSend) {
            playVoiceChime('send');
            handleSend(toSend);
            setInput('');
          }
        }, 3000);
      }
    };

    rec.onerror = () => {
      stopVoiceCapture();
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
    };
    try {
      rec.start();
    } catch {
      stopVoiceCapture();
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
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#F4F1F2]">Gemini Assistant</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#A1A1AA]">
          Ask Gemini to search and play songs, control playback, clear your queue, check or remove liked songs, or send messages to your chat groups.
        </p>
      </div>

      {!user ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-white/[0.08] bg-[#121217] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#E34855]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Sign in required</span>
            </div>
            <h2 className="text-base font-semibold text-[#F4F1F2]">Log in to use Gemini controls</h2>
            <p className="max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
              Regular listening remains open to guests. Sign in with Google to run Gemini actions across your library, queue, and chat groups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => undefined)}
            disabled={authBusy}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E34855] px-5 py-3 text-sm font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-50 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {authBusy ? 'Signing in…' : 'Log in / Sign up'}
          </button>
        </section>
      ) : (
        <>
          <div className="flex-1 space-y-4">
            {messages.length === 0 && (
              <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121217] p-6">
                <div className="flex items-center gap-2 text-[#F4F1F2]">
                  <Sparkles className="h-4.5 w-4.5 text-[#E34855]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold">Try a command</h2>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="min-h-[44px] rounded-xl border border-white/[0.08] bg-[#19191F] p-4 text-left text-sm leading-relaxed text-[#F4F1F2] transition-colors hover:border-[#E34855]/45 hover:bg-[#761B2B]/20"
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
                    ? 'ml-auto max-w-2xl border border-[#E34855]/35 bg-[#761B2B]/35 text-[#F4F1F2]'
                    : 'max-w-3xl border border-white/[0.08] bg-[#121217] text-[#F4F1F2]'
                }`}
              >
                <p className="text-xs font-medium text-[#A1A1AA]">
                  {msg.role === 'user' ? 'You' : 'Gemini'}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed">{msg.text}</p>

                {msg.actionResults && msg.actionResults.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-white/[0.08] pt-3">
                    {msg.actionResults.map((res) => (
                      <div
                        key={res.id}
                        className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                          res.status === 'success'
                            ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-200'
                            : res.status === 'error'
                            ? 'border border-[#E34855]/30 bg-[#761B2B]/25 text-[#F4F1F2]'
                            : 'bg-[#19191F] text-[#A1A1AA]'
                        }`}
                      >
                        {res.status === 'success' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : res.status === 'error' ? (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E34855]" aria-hidden="true" />
                        ) : (
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{res.summary}</span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.structured && (
                  <div className="mt-4 space-y-4 border-t border-white/[0.08] pt-4">
                    {(msg.structured.moods.length > 0 || msg.structured.genres.length > 0) && (
                      <p className="text-xs text-[#A1A1AA]">
                        {[...msg.structured.moods, ...msg.structured.genres].join(' · ')}
                      </p>
                    )}

                    {msg.structured.playlistDraft && (
                      <div className="rounded-xl border border-white/[0.08] bg-[#19191F] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1">
                            <h3 className="text-sm font-semibold text-[#F4F1F2]">
                              {msg.structured.playlistDraft.title}
                            </h3>
                            <p className="text-xs leading-relaxed text-[#A1A1AA]">
                              {msg.structured.playlistDraft.description}
                            </p>
                            <p className="text-xs text-[#A1A1AA]">
                              Energy: {msg.structured.playlistDraft.targetEnergy} · Target:{' '}
                              {msg.structured.playlistDraft.recommendedTrackCount} tracks
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveDraft(msg)}
                            disabled={Boolean(msg.savedPlaylistId)}
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121217] px-3 py-2 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/45 hover:bg-[#761B2B]/20 disabled:opacity-60 whitespace-nowrap"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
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
                            className="rounded-lg border border-white/[0.08] bg-[#19191F] px-3 py-1.5 text-xs text-[#A1A1AA] transition-colors hover:border-[#E34855]/40 hover:text-[#F4F1F2]"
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
              <div className="max-w-md rounded-2xl border border-white/[0.08] bg-[#121217] px-5 py-4 text-sm text-[#A1A1AA]">
                {runningActions ? 'Searching…' : 'Thinking…'}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-[#F18A48]/35 bg-[#F18A48]/10 p-4 text-sm text-[#F4F1F2]"
              >
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#F18A48]" aria-hidden="true" />
                <p>{error}</p>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex gap-2 border-t border-white/[0.08] pt-4"
          >
            <button
              type="button"
              onClick={toggleVoiceCapture}
              disabled={loading || runningActions}
              aria-label={listening ? 'Stop voice input' : 'Speak command'}
              title="Tap to speak (auto-sends after 3s silence)"
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                listening
                  ? 'border-[#E34855] bg-[#E34855] text-[#09090C]'
                  : 'border-white/[0.08] bg-[#121217] text-[#F4F1F2] hover:border-[#E34855]/50 hover:bg-[#19191F]'
              }`}
            >
              {listening ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? 'Listening… pause 3s to send automatically'
                  : 'Speak or type a command for Justice…'
              }
              className="h-12 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#121217] px-4 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || runningActions || !input.trim()}
              aria-label="Send message"
              className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E34855] px-5 text-sm font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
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
