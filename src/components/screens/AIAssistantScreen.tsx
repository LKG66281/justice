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
  const { groups, activeGroupId, setActiveGroupId, sendMessage } = useChat();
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
      sendGroupMessage: sendMessage,
      tasteSummary: formatTasteSummaryForAI(player.tasteProfile) || undefined,
      isSignedIn: Boolean(user),
    }),
    [player, groups, activeGroupId, setActiveGroupId, sendMessage, user]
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
    if (player.isPlaying) player.togglePlayPause();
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
        <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-50">Gemini Assistant</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Ask Gemini to search and play songs, control playback, clear your queue, check or remove liked songs, or send messages to your chat groups.
        </p>
      </div>

      {!user ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-white/[0.08] bg-[#121216]/85 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#f07d63]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Sign in required</span>
            </div>
            <h2 className="text-base font-semibold text-zinc-100">Log in to use Gemini controls</h2>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-400">
              Regular listening remains open to guests. Sign in with Google to run Gemini actions across your library, queue, and chat groups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => undefined)}
            disabled={authBusy}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#e85d3f] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] disabled:opacity-50 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {authBusy ? 'Signing in…' : 'Log in / Sign up'}
          </button>
        </section>
      ) : (
        <>
          <div className="flex-1 space-y-4">
            {messages.length === 0 && (
              <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121216]/80 p-6">
                <div className="flex items-center gap-2 text-zinc-100">
                  <Sparkles className="h-4.5 w-4.5 text-[#e85d3f]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold">Try a command</h2>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 text-left text-sm leading-relaxed text-zinc-300 transition-colors hover:border-[#e85d3f]/40 hover:bg-white/[0.06]"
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
                    ? 'ml-auto max-w-2xl border border-white/[0.1] bg-white/[0.07] text-zinc-100'
                    : 'max-w-3xl border border-white/[0.08] bg-[#121216]/90 text-zinc-200'
                }`}
              >
                <p className="text-xs font-medium text-zinc-400">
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
                            ? 'bg-emerald-500/10 text-emerald-200'
                            : res.status === 'error'
                            ? 'bg-red-500/10 text-red-200'
                            : 'bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {res.status === 'success' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : res.status === 'error' ? (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                      <p className="text-xs text-zinc-400">
                        {[...msg.structured.moods, ...msg.structured.genres].join(' · ')}
                      </p>
                    )}

                    {msg.structured.playlistDraft && (
                      <div className="rounded-xl border border-white/[0.08] bg-black/25 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1">
                            <h3 className="text-sm font-semibold text-zinc-100">
                              {msg.structured.playlistDraft.title}
                            </h3>
                            <p className="text-xs leading-relaxed text-zinc-400">
                              {msg.structured.playlistDraft.description}
                            </p>
                            <p className="text-xs text-zinc-500">
                              Energy: {msg.structured.playlistDraft.targetEnergy} · Target:{' '}
                              {msg.structured.playlistDraft.recommendedTrackCount} tracks
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveDraft(msg)}
                            disabled={Boolean(msg.savedPlaylistId)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.1] px-3 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.16] disabled:opacity-60 whitespace-nowrap"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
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
                            className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/[0.1]"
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
              <div className="max-w-md rounded-2xl border border-white/[0.08] bg-[#121216]/80 px-5 py-4 text-sm text-zinc-400">
                {runningActions ? 'Searching…' : 'Thinking…'}
              </div>
            )}

            {error && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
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
                  ? 'border-[#ff6b4e] bg-[#e85d3f] text-white shadow-[0_0_16px_rgba(232,93,63,0.6)]'
                  : 'border-white/12 bg-[#121216] text-zinc-200 hover:border-[#e85d3f]/50 hover:text-white'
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
              className="h-12 min-w-0 flex-1 rounded-xl border border-white/12 bg-[#121216] px-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#e85d3f] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || runningActions || !input.trim()}
              aria-label="Send message"
              className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#e85d3f] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#d85033] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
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
