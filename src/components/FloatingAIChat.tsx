import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  Compass,
  Ear,
  EarOff,
  Footprints,
  Info,
  LogIn,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { usePlayer } from '../context/PlayerContext';
import { useRooms } from '../context/RoomsContext';
import { useWakeWordVoice } from '../hooks/useWakeWordVoice';
import { sendAssistantMessage, type AssistantResponse } from '../lib/api';
import {
  buildAssistantAppContext,
  executeAssistantActions,
  matchPlaylistChoiceFromReply,
  playSavedPlaylist,
  type AssistantExecutorDeps,
  type AssistantPlaylistRef,
} from '../lib/assistantActions';
import { formatTasteSummaryForAI, getTopTasteCategories } from '../lib/tasteProfile';
import {
  isMobileDevice,
  isSpeechSynthesisSupported,
  speakPhraseWait,
  speakReply,
  stopSpeaking,
} from '../lib/voiceAssistant';
import type { AssistantActionResult } from '../types/assistant';
import { RobotMascot } from './RobotMascot';

interface FloatingChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  fromVoice?: boolean;
  structured?: AssistantResponse;
  actionResults?: AssistantActionResult[];
  savedPlaylistId?: string;
}

const COMMAND_EXAMPLES = [
  'Play my playlist',
  'Make a playlist named Her Touching Song and add Tu Hai Kahan, Yeh Tune Kya Kiya, and Pee Loo',
  'Search and play Tu Hai Kahan',
  'Clear the queue',
];

export function FloatingAIChat({
  isOpen,
  onToggle,
  onClose,
}: {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const { user, signInWithGoogle, authBusy } = useAuth();
  const { groups, activeGroupId, setActiveGroupId, createGroup, addMemberByUsername, sendMessage } = useChat();
  const rooms = useRooms();
  const player = usePlayer();

  const [expanded, setExpanded] = useState(false);
  const [walkingEnabled, setWalkingEnabled] = useState(true);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);
  const [sensorsNote, setSensorsNote] = useState<string | null>(null);
  const [messages, setMessages] = useState<FloatingChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [runningActions, setRunningActions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPlaylistChoice, setPendingPlaylistChoice] = useState<{
    candidates: AssistantPlaylistRef[];
    promptText: string;
  } | null>(null);
  const [pendingMergeDelete, setPendingMergeDelete] = useState<{
    sources: AssistantPlaylistRef[];
    mergedTitle: string;
    promptText: string;
  } | null>(null);
  const [robotStatus, setRobotStatus] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const pendingChoiceRef = useRef<{
    candidates: AssistantPlaylistRef[];
    promptText: string;
  } | null>(null);
  const pendingMergeDeleteRef = useRef<{
    sources: AssistantPlaylistRef[];
    mergedTitle: string;
    promptText: string;
  } | null>(null);
  const choiceSafetyTimerRef = useRef<number | null>(null);
  const mergeDeleteSafetyTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const flashRobotStatus = useCallback((text: string, durationMs = 4500) => {
    const clean = text.trim();
    if (!clean) return;
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setRobotStatus(clean.length > 140 ? `${clean.slice(0, 137)}…` : clean);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setRobotStatus(null);
    }, durationMs);
  }, []);

  useEffect(
    () => () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    },
    []
  );

  const topTaste = useMemo(
    () => getTopTasteCategories(player.tasteProfile, 3),
    [player.tasteProfile]
  );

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
      onRequestPlaylistChoice: (candidates, promptText) => {
        requestChoiceRef.current(candidates, promptText);
      },
      onRequestDeleteMergedSources: (sources, mergedTitle, promptText) => {
        requestMergeDeleteRef.current(sources, mergedTitle, promptText);
      },
      onProgress: (statusText) => {
        flashRobotStatus(statusText, 5000);
      },
      onBeforeStartPlayback: () => ensureArmedForPlaybackRef.current(),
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
    [player, groups, activeGroupId, setActiveGroupId, createGroup, addMemberByUsername, sendMessage, rooms, user, flashRobotStatus]
  );

  // Refs for fresh state inside asynchronous voice wake / auto-submit callbacks
  const executorDepsRef = useRef(executorDeps);
  const messagesRef = useRef(messages);
  const userRef = useRef(user);
  const isPlayingRef = useRef(player.isPlaying);
  const broadcastLockRef = useRef(player.broadcastLock);
  const togglePlayPauseRef = useRef(player.togglePlayPause);
  const tasteRef = useRef(player.tasteProfile);
  const voiceReplyRef = useRef(voiceReplyEnabled);
  const busyRef = useRef(loading || runningActions);
  const onToggleRef = useRef(onToggle);
  const isOpenRef = useRef(isOpen);

  executorDepsRef.current = executorDeps;
  messagesRef.current = messages;
  userRef.current = user;
  isPlayingRef.current = player.isPlaying;
  broadcastLockRef.current = player.broadcastLock;
  togglePlayPauseRef.current = player.togglePlayPause;
  tasteRef.current = player.tasteProfile;
  voiceReplyRef.current = voiceReplyEnabled;
  busyRef.current = loading || runningActions;
  onToggleRef.current = onToggle;
  isOpenRef.current = isOpen;

  const notifyVoiceDoneRef = useRef<(options?: { keepMicOff?: boolean }) => void>(() => undefined);
  const setSpeakingStateRef = useRef<
    (s: boolean, options?: { keepMicOff?: boolean }) => void
  >(() => undefined);
  const setThinkingRef = useRef<() => void>(() => undefined);
  const setSearchingRef = useRef<() => void>(() => undefined);
  const ensureArmedForPlaybackRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const startFollowUpRef = useRef<
    (options?: { emptyTimeoutMs?: number; silenceMs?: number; onTimeout?: () => void }) => void
  >(() => undefined);
  const requestChoiceRef = useRef<(candidates: AssistantPlaylistRef[], promptText: string) => void>(
    () => undefined
  );
  const requestMergeDeleteRef = useRef<
    (sources: AssistantPlaylistRef[], mergedTitle: string, promptText: string) => void
  >(() => undefined);

  const clearChoiceTimers = useCallback(() => {
    if (choiceSafetyTimerRef.current !== null) {
      window.clearTimeout(choiceSafetyTimerRef.current);
      choiceSafetyTimerRef.current = null;
    }
  }, []);

  const clearMergeDeleteTimers = useCallback(() => {
    if (mergeDeleteSafetyTimerRef.current !== null) {
      window.clearTimeout(mergeDeleteSafetyTimerRef.current);
      mergeDeleteSafetyTimerRef.current = null;
    }
  }, []);

  const resolvePlaylistChoice = useCallback(
    async (chosen: AssistantPlaylistRef, reason: 'user' | 'random') => {
      clearChoiceTimers();
      pendingChoiceRef.current = null;
      setPendingPlaylistChoice(null);
      stopSpeaking();

      const mobile = isMobileDevice();
      const willAttemptPlay = chosen.trackIds.length > 0;
      if (willAttemptPlay) {
        flashRobotStatus('Playing the song…', 3500);
        if (!mobile && voiceReplyRef.current && isSpeechSynthesisSupported()) {
          setSpeakingStateRef.current(true);
          await speakPhraseWait('Playing the song', {
            maxWaitMs: 1400,
            onStart: () => setSpeakingStateRef.current(true),
          });
        }
      }

      // playSavedPlaylist awaits onBeforeStartPlayback so mic turns ON before music/video starts!
      const outcome = await playSavedPlaylist(chosen, executorDepsRef.current);
      const text =
        reason === 'random'
          ? `Didn't hear a choice — randomly picking "${chosen.title}". ${outcome.message}`
          : outcome.message;
      setMessages((prev) => [
        ...prev,
        {
          id: `pl_${Date.now()}`,
          role: 'assistant',
          text,
          actionResults: [
            {
              id: `act_pl_${Date.now()}`,
              type: 'play_playlist',
              status: outcome.played ? 'success' : 'info',
              summary: outcome.message,
            },
          ],
        },
      ]);
      flashRobotStatus(outcome.message, 4500);
      if (outcome.played) {
        // Mic is already armed (started before playback) — leave it running without restarting or reading title over music
        notifyVoiceDoneRef.current();
      } else if (voiceReplyRef.current && isSpeechSynthesisSupported() && !mobile) {
        setSpeakingStateRef.current(true);
        speakReply(
          outcome.message,
          () => setSpeakingStateRef.current(true),
          () => setSpeakingStateRef.current(false)
        );
      } else {
        notifyVoiceDoneRef.current();
      }
    },
    [clearChoiceTimers, flashRobotStatus]
  );

  const handleRequestPlaylistChoice = useCallback(
    (candidates: AssistantPlaylistRef[], promptText: string) => {
      clearChoiceTimers();
      const payload = { candidates, promptText };
      pendingChoiceRef.current = payload;
      setPendingPlaylistChoice(payload);
      flashRobotStatus(promptText, 9000);

      const beginFiveSecMic = () => {
        // Guard against stale choice if user already clicked/typed
        if (!pendingChoiceRef.current) return;
        clearChoiceTimers();
        startFollowUpRef.current({
          emptyTimeoutMs: 5000,
          silenceMs: 1600,
          onTimeout: () => {
            const active = pendingChoiceRef.current;
            if (!active || active.candidates.length === 0) return;
            const randomPick =
              active.candidates[Math.floor(Math.random() * active.candidates.length)];
            resolvePlaylistChoice(randomPick, 'random').catch(() => undefined);
          },
        });
      };

      // Required interactive question — always speak aloud even when routine speaker replies are off
      if (isSpeechSynthesisSupported()) {
        setSpeakingStateRef.current(true);
        let started = false;
        const startOnce = () => {
          if (started) return;
          started = true;
          beginFiveSecMic();
        };
        // Safety timer in case browser TTS doesn't fire onend promptly
        choiceSafetyTimerRef.current = window.setTimeout(startOnce, 6500);
        speakReply(
          promptText,
          () => setSpeakingStateRef.current(true),
          startOnce
        );
      } else {
        beginFiveSecMic();
      }
    },
    [clearChoiceTimers, flashRobotStatus, resolvePlaylistChoice]
  );

  const resolveMergeDelete = useCallback(
    (shouldDelete: boolean) => {
      const active = pendingMergeDeleteRef.current;
      clearMergeDeleteTimers();
      pendingMergeDeleteRef.current = null;
      setPendingMergeDelete(null);
      stopSpeaking();

      if (!active) {
        notifyVoiceDoneRef.current();
        return;
      }

      let confirmText: string;
      let summaryText: string;
      if (shouldDelete) {
        for (const src of active.sources) {
          executorDepsRef.current.deletePlaylist?.(src.id);
        }
        confirmText =
          active.sources.length === 1
            ? `Deleted the old playlist "${active.sources[0].title}". Only "${active.mergedTitle}" remains.`
            : `Deleted the old playlists. Only "${active.mergedTitle}" remains.`;
        summaryText = `Deleted ${active.sources.map((s) => `"${s.title}"`).join(', ')}.`;
      } else {
        confirmText = 'Okay, keeping the original playlists.';
        summaryText = 'Kept the original playlists.';
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `md_${Date.now()}`,
          role: 'assistant',
          text: confirmText,
          actionResults: [
            {
              id: `act_md_${Date.now()}`,
              type: 'delete_playlist',
              status: shouldDelete ? 'success' : 'info',
              summary: summaryText,
            },
          ],
        },
      ]);

      flashRobotStatus(confirmText, 5000);
      if (voiceReplyRef.current && isSpeechSynthesisSupported()) {
        setSpeakingStateRef.current(true);
        speakReply(
          confirmText,
          () => setSpeakingStateRef.current(true),
          () => setSpeakingStateRef.current(false)
        );
      } else {
        notifyVoiceDoneRef.current();
      }
    },
    [clearMergeDeleteTimers, flashRobotStatus]
  );

  const handleRequestMergeDelete = useCallback(
    (sources: AssistantPlaylistRef[], mergedTitle: string, promptText: string) => {
      clearMergeDeleteTimers();
      const payload = { sources, mergedTitle, promptText };
      pendingMergeDeleteRef.current = payload;
      setPendingMergeDelete(payload);
      flashRobotStatus(promptText, 9500);

      const beginFiveSecMic = () => {
        if (!pendingMergeDeleteRef.current) return;
        clearMergeDeleteTimers();
        startFollowUpRef.current({
          emptyTimeoutMs: 5000,
          silenceMs: 1600,
          onTimeout: () => {
            if (!pendingMergeDeleteRef.current) return;
            resolveMergeDelete(false);
          },
        });
      };

      // Required confirmation question — always speak aloud even when routine speaker replies are off
      if (isSpeechSynthesisSupported()) {
        setSpeakingStateRef.current(true);
        let started = false;
        const startOnce = () => {
          if (started) return;
          started = true;
          beginFiveSecMic();
        };
        mergeDeleteSafetyTimerRef.current = window.setTimeout(startOnce, 7000);
        speakReply(
          promptText,
          () => setSpeakingStateRef.current(true),
          startOnce
        );
      } else {
        beginFiveSecMic();
      }
    },
    [clearMergeDeleteTimers, flashRobotStatus, resolveMergeDelete]
  );

  requestChoiceRef.current = handleRequestPlaylistChoice;
  requestMergeDeleteRef.current = handleRequestMergeDelete;

  useEffect(() => {
    return () => {
      clearChoiceTimers();
      clearMergeDeleteTimers();
    };
  }, [clearChoiceTimers, clearMergeDeleteTimers]);

  const handleSend = useCallback(async (promptText?: string, opts?: { fromVoice?: boolean }) => {
    const text = (promptText ?? input).trim();
    const fromVoice = Boolean(opts?.fromVoice);
    if (!text) return;

    // Intercept replies to the active 5-second post-merge delete confirmation prompt!
    const pendingMerge = pendingMergeDeleteRef.current;
    if (pendingMerge) {
      const isNo = /\b(no|nope|nah|keep|don't|dont|leave|nahi|nahin|na|rehne|mat)\b/i.test(text);
      const isYes =
        /\b(yes|yeah|yep|yup|sure|ok|okay|delete|remove|haan|ha|han|hata|hatao|kar\s*do|kardo)\b/i.test(
          text
        );
      if (isNo || isYes) {
        if (!promptText) setInput('');
        setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text, fromVoice }]);
        resolveMergeDelete(!isNo && isYes);
        return;
      }
      const looksLikeNewCommand =
        /\b(pause|stop|mute|unmute|skip|next|previous|clear|volume|open|search|create|make|send|like|play|add|move|rename|shuffle|merge)\b/i.test(
          text
        );
      if (!looksLikeNewCommand) {
        if (!promptText) setInput('');
        setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text, fromVoice }]);
        resolveMergeDelete(false);
        return;
      }
      clearMergeDeleteTimers();
      pendingMergeDeleteRef.current = null;
      setPendingMergeDelete(null);
    }

    // Intercept replies to the active 5-second playlist disambiguation prompt!
    const pending = pendingChoiceRef.current;
    if (pending) {
      const matched = matchPlaylistChoiceFromReply(text, pending.candidates);
      if (matched) {
        if (!promptText) setInput('');
        setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text, fromVoice }]);
        await resolvePlaylistChoice(matched, 'user');
        return;
      }
      // If user issued a completely unrelated command, clear the pending chooser and continue normally
      const looksLikeNewCommand =
        /\b(pause|stop|mute|unmute|skip|next|previous|clear|volume|open|search|create|make|send|like|remove)\b/i.test(
          text
        );
      if (!looksLikeNewCommand) {
        if (!promptText) setInput('');
        setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text, fromVoice }]);
        const randomPick =
          pending.candidates[Math.floor(Math.random() * pending.candidates.length)];
        await resolvePlaylistChoice(randomPick, 'random');
        return;
      }
      clearChoiceTimers();
      pendingChoiceRef.current = null;
      setPendingPlaylistChoice(null);
    }

    if (busyRef.current) return;

    if (!userRef.current) {
      if (!isOpenRef.current) onToggleRef.current();
      notifyVoiceDoneRef.current();
      return;
    }

    setError(null);
    const userMsg: FloatingChatMsg = { id: `u_${Date.now()}`, role: 'user', text, fromVoice };
    const nextHistory = [...messagesRef.current, userMsg];
    setMessages(nextHistory);
    if (!promptText) setInput('');
    setLoading(true);
    setThinkingRef.current();

    try {
      const response = await sendAssistantMessage({
        message: text,
        history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        playerContext: buildAssistantAppContext(executorDepsRef.current),
        tasteSummary: formatTasteSummaryForAI(tasteRef.current) || undefined,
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

      const willSearchAndPlay = Boolean(
        response.actions?.some((a) => a.type === 'search_and_play')
      );
      const playPlaylistAction = response.actions?.find((a) => a.type === 'play_playlist');
      const willPlayPlaylist = Boolean(playPlaylistAction);
      const savedPlaylists = executorDepsRef.current.playlists ?? [];
      const matchingNamedPlaylists = playPlaylistAction?.playlistName
        ? savedPlaylists.filter((p) =>
            p.title.toLowerCase().includes(playPlaylistAction.playlistName!.trim().toLowerCase())
          )
        : [];
      const willLikelyPlayPlaylistNow = Boolean(
        playPlaylistAction &&
          (savedPlaylists.length === 1 || matchingNamedPlaylists.length === 1) &&
          (savedPlaylists.length === 1 ? savedPlaylists[0].trackIds.length > 0 : matchingNamedPlaylists[0].trackIds.length > 0)
      );
      const willPlayTrack = willSearchAndPlay || willPlayPlaylist;
      const shouldAnnounceBeforePlay = willSearchAndPlay || willLikelyPlayPlaylistNow;
      const mobile = isMobileDevice();

      let announcedPlaying = false;
      if (shouldAnnounceBeforePlay) {
        flashRobotStatus('Playing the song…', 3500);
        if (!mobile && voiceReplyRef.current && isSpeechSynthesisSupported()) {
          announcedPlaying = true;
          setSpeakingStateRef.current(true);
          await speakPhraseWait('Playing the song', {
            maxWaitMs: 1400,
            onStart: () => setSpeakingStateRef.current(true),
          });
        }
      }

      let askedPlaylistChoice = false;
      let askedMergeDelete = false;
      let actionResults: AssistantActionResult[] = [];
      if (response.actions && response.actions.length > 0) {
        setRunningActions(true);
        setSearchingRef.current();
        const prevChoice = pendingChoiceRef.current;
        const prevMergeAsk = pendingMergeDeleteRef.current;
        // executeAssistantActions awaits onBeforeStartPlayback right before playTrack,
        // so the wake-word mic turns ON first and music/video starts AFTER with zero cutoff!
        actionResults = await executeAssistantActions(
          response.actions,
          executorDepsRef.current,
          text
        );
        askedPlaylistChoice = Boolean(
          pendingChoiceRef.current && pendingChoiceRef.current !== prevChoice
        );
        askedMergeDelete = Boolean(
          pendingMergeDeleteRef.current && pendingMergeDeleteRef.current !== prevMergeAsk
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, actionResults } : m))
        );
        setRunningActions(false);
      }

      if (askedPlaylistChoice || askedMergeDelete) {
        // Keep the voice flow alive — chooser/merge confirmation speaks the question & opens 5s mic
        return;
      }

      const uniqueSummaries = Array.from(
        new Set(actionResults.map((r) => r.summary.trim()).filter(Boolean))
      );
      const narration =
        uniqueSummaries.length > 0 ? uniqueSummaries.join(' ') : response.reply.trim();

      if (narration) {
        flashRobotStatus(narration, 5500);
      }

      const didStartPlayback = actionResults.some(
        (r) =>
          (r.type === 'search_and_play' || r.type === 'play_playlist') && r.status === 'success'
      );

      if (didStartPlayback) {
        if (mobile) {
          // Mic is already ON (started before playback) — leave it armed silently so music isn't interrupted
          notifyVoiceDoneRef.current();
          return;
        }
        // Desktop: say only "Playing the song" if not already announced, never read full title over music
        if (!announcedPlaying && voiceReplyRef.current && isSpeechSynthesisSupported()) {
          setSpeakingStateRef.current(true);
          speakReply(
            'Playing the song',
            () => setSpeakingStateRef.current(true),
            () => setSpeakingStateRef.current(false)
          );
        } else {
          notifyVoiceDoneRef.current();
        }
        return;
      }

      if (willPlayTrack && announcedPlaying && !actionResults.some((r) => r.status === 'error')) {
        notifyVoiceDoneRef.current();
        return;
      }

      const skipSpeechWhileMusicPlays = mobile && isPlayingRef.current;

      if (!skipSpeechWhileMusicPlays && voiceReplyRef.current && isSpeechSynthesisSupported() && narration) {
        setSpeakingStateRef.current(true);
        speakReply(
          narration.slice(0, 260),
          () => setSpeakingStateRef.current(true),
          () => setSpeakingStateRef.current(false)
        );
      } else {
        notifyVoiceDoneRef.current();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini right now.');
      setLoading(false);
      setRunningActions(false);
      if (!isOpenRef.current) onToggleRef.current();
      notifyVoiceDoneRef.current();
    }
  }, [clearChoiceTimers, clearMergeDeleteTimers, flashRobotStatus, input, resolveMergeDelete, resolvePlaylistChoice]);

  const handleWakeDetected = useCallback(() => {
    // Stop personal music on wake phrase, but never pause server-synced room broadcasts
    if (isPlayingRef.current && !broadcastLockRef.current) {
      togglePlayPauseRef.current();
    }
    setSensorsNote('Listening…');
    window.setTimeout(() => setSensorsNote(null), 1800);
  }, []);

  const handleVoiceCommandReady = useCallback(
    (command: string) => {
      if (!userRef.current) {
        if (!isOpenRef.current) onToggleRef.current();
        notifyVoiceDoneRef.current();
        return;
      }
      handleSend(command, { fromVoice: true });
    },
    [handleSend]
  );

  const voice = useWakeWordVoice({
    onWakeDetected: handleWakeDetected,
    onCommandReady: handleVoiceCommandReady,
  });

  notifyVoiceDoneRef.current = voice.notifyProcessingDone;
  setSpeakingStateRef.current = voice.setSpeakingState;
  setThinkingRef.current = voice.setThinking;
  setSearchingRef.current = voice.setSearching;
  startFollowUpRef.current = voice.startFollowUpListening;
  ensureArmedForPlaybackRef.current = voice.ensureArmedForPlayback;

  useEffect(() => {
    if (isOpen) {
      window.requestAnimationFrame(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  }, [isOpen, messages.length, loading, runningActions, voice.liveTranscript, pendingPlaylistChoice, pendingMergeDelete]);

  const enableTiltSensor = async () => {
    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        setSensorsNote(res === 'granted' ? 'Tilt sensor enabled' : 'Motion permission denied');
      } catch {
        setSensorsNote('Motion sensor unavailable');
      }
    } else if ('DeviceOrientationEvent' in window) {
      setSensorsNote('Tilt your phone left or right to move the robot');
    } else {
      setSensorsNote('Tilt sensors not available on this device');
    }
    window.setTimeout(() => setSensorsNote(null), 2600);
  };

  const handleSaveDraft = (msg: FloatingChatMsg) => {
    const draft = msg.structured?.playlistDraft;
    if (!draft || msg.savedPlaylistId) return;
    const created = player.createPlaylist(draft.title, draft.description, 'ai_draft');
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, savedPlaylistId: created.id } : m))
    );
  };

  const handleToggleVoiceReply = () => {
    setVoiceReplyEnabled((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  };

  return (
    <>
      <RobotMascot
        isOpen={isOpen}
        isPlaying={player.isPlaying}
        hasBottomPlayer={Boolean(player.currentTrack)}
        walkingEnabled={walkingEnabled}
        voiceMode={voice.mode}
        statusText={robotStatus}
        liveTranscript={voice.liveTranscript}
        silenceProgress={voice.silenceProgress}
        onTap={onToggle}
        onCancelVoice={voice.cancelListening}
        onSendVoiceNow={voice.submitNow}
      />

      {isOpen && (
        <aside
          role="dialog"
          aria-label="Gemini music assistant"
          className={`fixed right-3 z-50 flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121217] shadow-[0_24px_80px_rgba(0,0,0,0.75)] transition-all duration-200 md:right-5 ${
            player.currentTrack
              ? 'bottom-[calc(7.75rem+env(safe-area-inset-bottom,0px))] md:bottom-[175px]'
              : 'bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] md:bottom-[110px]'
          } ${
            expanded
              ? 'h-[min(78vh,740px)] w-[min(760px,calc(100vw-32px))]'
              : 'h-[min(560px,calc(100vh-220px))] w-[min(450px,calc(100vw-24px))]'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#09090C] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  voice.mode === 'listening'
                    ? 'bg-[#E34855] text-[#09090C]'
                    : 'border border-[#E34855]/30 bg-[#761B2B]/25 text-[#E34855]'
                }`}
              >
                {voice.mode === 'listening' ? (
                  <Mic className="h-4 w-4 animate-pulse" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-[#F4F1F2]">
                  Gemini Assistant
                </p>
                <p className="truncate text-[11px] text-[#A1A1AA]">
                  {sensorsNote
                    ? sensorsNote
                    : voice.mode === 'listening'
                    ? 'Listening… pause 3s to send'
                    : voice.mode === 'searching'
                    ? 'Searching…'
                    : voice.mode === 'thinking'
                    ? 'Thinking…'
                    : voice.mode === 'armed'
                    ? `Say ${voice.wakeWords.slice(0, 2).map((w) => `"${w}"`).join(' / ')} anytime`
                    : topTaste.length > 0
                    ? `Controls Justice · ${topTaste.map((t) => t.label).join(', ')}`
                    : 'Voice & text control for Justice'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={voice.toggleWakeWord}
                aria-label={
                  voice.wakeWordEnabled
                    ? 'Turn off wake-word listening'
                    : 'Turn on wake-word listening'
                }
                title={
                  voice.wakeWordEnabled
                    ? `Wake words on: ${voice.wakeWords.join(', ')}`
                    : `Enable wake words (${voice.wakeWords.slice(0, 2).join(', ')})`
                }
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  voice.wakeWordEnabled
                    ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                    : 'text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]'
                }`}
              >
                {voice.wakeWordEnabled ? <Ear className="h-4 w-4" /> : <EarOff className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  player.setActiveScreen('profile');
                  onClose();
                }}
                aria-label="Customize wake words"
                title="Customize wake words (up to 5)"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleVoiceReply}
                aria-label={voiceReplyEnabled ? 'Mute spoken replies' : 'Enable spoken replies'}
                title={voiceReplyEnabled ? 'Spoken reply: On' : 'Spoken reply: Off'}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  voiceReplyEnabled
                    ? 'text-[#E34855] hover:bg-[#19191F]'
                    : 'text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]'
                }`}
              >
                {voiceReplyEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setWalkingEnabled((prev) => !prev)}
                aria-label={walkingEnabled ? 'Pause robot walking' : 'Resume robot walking'}
                title={walkingEnabled ? 'Walk: On (click to stay)' : 'Walk: Off (click to wander)'}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  walkingEnabled
                    ? 'text-[#E34855] hover:bg-[#19191F]'
                    : 'text-[#A1A1AA] hover:bg-[#19191F] hover:text-[#F4F1F2]'
                }`}
              >
                <Footprints className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={enableTiltSensor}
                aria-label="Enable tilt sensor for robot"
                title="Tilt sensor"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
              >
                <Compass className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-label={expanded ? 'Shrink panel' : 'Expand panel'}
                title={expanded ? 'Compact view' : 'Expand view'}
                className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2] sm:flex"
              >
                {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Gemini assistant"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>

          {!user ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-7 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E34855]/30 bg-[#761B2B]/25 text-[#E34855]">
                <LogIn className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-[#F4F1F2]">
                  Sign in to use Gemini controls
                </h2>
                <p className="max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                  Guests can keep listening, searching, and throwing the robot around freely. Sign in with Google to use hands-free voice commands, manage your playlists &amp; library, clear your queue, and send group messages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => signInWithGoogle().catch(() => undefined)}
                disabled={authBusy}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#E34855] px-5 py-2.5 text-sm font-semibold text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {authBusy ? 'Signing in…' : 'Log in / Sign up'}
              </button>
            </div>
          ) : (
            <>
              {/* Wake-word banner inside drawer */}
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#19191F] px-4 py-2 text-[11px]">
                <span className={`truncate ${voice.wakeWordEnabled ? 'text-emerald-300' : 'text-[#A1A1AA]'}`}>
                  {voice.wakeWordEnabled
                    ? `Listening for ${voice.wakeWords.slice(0, 3).map((w) => `"${w}"`).join(', ')}${voice.wakeWords.length > 3 ? ` +${voice.wakeWords.length - 3}` : ''}`
                    : `Enable wake words (${voice.wakeWords.slice(0, 2).map((w) => `"${w}"`).join(', ')})`}
                </span>
                <button
                  type="button"
                  onClick={voice.toggleWakeWord}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    voice.wakeWordEnabled
                      ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'border border-[#E34855]/40 bg-[#761B2B]/30 text-[#F4F1F2] hover:bg-[#761B2B]/45'
                  }`}
                >
                  {voice.wakeWordEnabled ? 'On' : 'Enable'}
                </button>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
                {voice.voiceError && (
                  <div
                    role="alert"
                    className="flex items-start justify-between gap-2 rounded-xl border border-[#F18A48]/35 bg-[#F18A48]/10 p-3 text-xs text-[#F4F1F2]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F18A48]" aria-hidden="true" />
                      <span>{voice.voiceError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={voice.clearVoiceError}
                      aria-label="Dismiss voice alert"
                      className="text-[#A1A1AA] hover:text-[#F4F1F2]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {messages.length === 0 && !error && (
                  <div className="space-y-3">
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      Say <strong className="text-[#F4F1F2]">&ldquo;{voice.wakeWords[0] ?? 'hey justice'}&rdquo;</strong>, tap the mic, or type a command below. Customize up to 5 English/Hinglish wake words inside Profile!
                    </p>
                    <div className="grid gap-2">
                      {COMMAND_EXAMPLES.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => handleSend(prompt)}
                          className="rounded-xl border border-white/[0.08] bg-[#19191F] px-3.5 py-2.5 text-left text-xs text-[#F4F1F2] transition-colors hover:border-[#E34855]/45 hover:bg-[#761B2B]/20"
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
                    className={`space-y-2.5 rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'ml-10 border border-[#E34855]/35 bg-[#761B2B]/35 text-[#F4F1F2]'
                        : 'mr-4 border border-white/[0.08] bg-[#19191F] text-[#F4F1F2]'
                    }`}
                  >
                    <p className="break-words">{msg.text}</p>

                    {msg.actionResults && msg.actionResults.length > 0 && (
                      <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                        {msg.actionResults.map((res) => (
                        <div
                            key={res.id}
                            className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                              res.status === 'success'
                                ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-200'
                                : res.status === 'error'
                                ? 'border border-[#E34855]/30 bg-[#761B2B]/25 text-[#F4F1F2]'
                                : 'bg-[#121217] text-[#A1A1AA]'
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

                    {msg.structured?.playlistDraft && (
                      <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#121217] p-3">
                        <p className="text-xs font-semibold text-[#F4F1F2]">
                          {msg.structured.playlistDraft.title}
                        </p>
                        <p className="text-xs text-[#A1A1AA]">
                          {msg.structured.playlistDraft.description}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSaveDraft(msg)}
                          disabled={Boolean(msg.savedPlaylistId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#19191F] px-2.5 py-1.5 text-xs font-medium text-[#F4F1F2] hover:border-[#E34855]/45 hover:bg-[#761B2B]/20 disabled:opacity-50"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5 text-[#E34855]" aria-hidden="true" />
                          {msg.savedPlaylistId ? 'Saved' : 'Save Draft'}
                        </button>
                      </div>
                    )}

                    {msg.structured && msg.structured.searchQueries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {msg.structured.searchQueries.slice(0, 4).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => {
                              player.setSearchSeedQuery(q);
                              player.setActiveScreen('search');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121217] px-2.5 py-1 text-xs text-[#A1A1AA] hover:border-[#E34855]/40 hover:text-[#F4F1F2]"
                          >
                            <Search className="h-3 w-3" aria-hidden="true" />
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {(loading || runningActions) && (
                  <div className="mr-10 rounded-xl border border-white/[0.08] bg-[#19191F] px-3.5 py-2.5 text-xs text-[#A1A1AA]">
                    {runningActions ? 'Searching…' : 'Thinking…'}
                  </div>
                )}

                {pendingMergeDelete && (
                  <div className="space-y-2.5 rounded-2xl border border-[#F18A48]/40 bg-[#F18A48]/10 p-3.5 text-xs">
                    <p className="font-medium text-[#F4F1F2]">
                      {pendingMergeDelete.promptText}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          voice.cancelListening();
                          resolveMergeDelete(true);
                        }}
                        className="rounded-xl border border-[#E34855]/50 bg-[#761B2B]/40 px-3 py-1.5 font-medium text-[#F4F1F2] transition-colors hover:bg-[#E34855]/30"
                      >
                        Delete old playlists
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          voice.cancelListening();
                          resolveMergeDelete(false);
                        }}
                        className="rounded-xl border border-white/[0.08] bg-[#19191F] px-3 py-1.5 font-medium text-[#F4F1F2] transition-colors hover:border-white/25 hover:bg-[#121217]"
                      >
                        Keep originals
                      </button>
                    </div>
                  </div>
                )}

                {pendingPlaylistChoice && (
                  <div className="space-y-2.5 rounded-2xl border border-[#E34855]/40 bg-[#761B2B]/20 p-3.5 text-xs">
                    <p className="font-medium text-[#F4F1F2]">
                      {pendingPlaylistChoice.promptText}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {pendingPlaylistChoice.candidates.map((pl, idx) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            voice.cancelListening();
                            resolvePlaylistChoice(pl, 'user').catch(() => undefined);
                          }}
                          className="rounded-xl border border-white/[0.08] bg-[#19191F] px-3 py-1.5 font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855] hover:bg-[#761B2B]/35"
                        >
                          {idx + 1}. {pl.title} ({pl.trackIds.length})
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          voice.cancelListening();
                          const randomPick =
                            pendingPlaylistChoice.candidates[
                              Math.floor(Math.random() * pendingPlaylistChoice.candidates.length)
                            ];
                          resolvePlaylistChoice(randomPick, 'random').catch(() => undefined);
                        }}
                        className="rounded-xl border border-white/[0.08] bg-[#121217] px-3 py-1.5 font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F1F2]"
                      >
                        Pick randomly
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#F18A48]/35 bg-[#F18A48]/10 p-3 text-xs leading-relaxed text-[#F4F1F2]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F18A48]" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Active Voice Listening Strip inside Drawer */}
              {voice.mode === 'listening' && (
                <div className="border-t border-[#E34855]/35 bg-[#761B2B]/20 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Mic className="h-4 w-4 shrink-0 animate-pulse text-[#E34855]" />
                      <p className="truncate text-xs font-medium text-[#F4F1F2]">
                        {voice.liveTranscript.trim() || 'Listening… speak now'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {voice.liveTranscript.trim() && (
                        <button
                          type="button"
                          onClick={voice.submitNow}
                          className="rounded-lg bg-[#E34855] px-2.5 py-1 text-[11px] font-semibold text-[#09090C] hover:bg-[#E34855]/90"
                        >
                          Send
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={voice.cancelListening}
                        aria-label="Stop listening"
                        className="rounded-lg border border-white/[0.08] bg-[#19191F] p-1 text-[#A1A1AA] hover:text-[#F4F1F2]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {voice.liveTranscript.trim() && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.1]">
                      <div
                        className="h-full rounded-full bg-[#E34855] transition-[width] duration-75"
                        style={{ width: `${Math.max(0, (1 - voice.silenceProgress) * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Composer: Both Voice Mic AND Text Writing */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2 border-t border-white/[0.08] bg-[#09090C] p-3"
              >
                <button
                  type="button"
                  onClick={() =>
                    voice.mode === 'listening' ? voice.cancelListening() : voice.startManualListening()
                  }
                  disabled={loading || runningActions}
                  aria-label={voice.mode === 'listening' ? 'Stop voice input' : 'Speak command'}
                  title="Tap to speak (auto-sends after 3s silence)"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${
                    voice.mode === 'listening'
                      ? 'border-[#E34855] bg-[#E34855] text-[#09090C]'
                      : 'border-white/[0.08] bg-[#121217] text-[#F4F1F2] hover:border-[#E34855]/50 hover:bg-[#19191F]'
                  }`}
                >
                  {voice.mode === 'listening' ? (
                    <MicOff className="h-4.5 w-4.5" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4.5 w-4.5" aria-hidden="true" />
                  )}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type or tap the mic to control Justice…"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#121217] px-3.5 text-sm text-[#F4F1F2] placeholder:text-[#71717A] focus:border-[#E34855] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || runningActions || !input.trim()}
                  aria-label="Send message to Gemini"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E34855] text-[#09090C] transition-colors hover:bg-[#E34855]/90 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </>
          )}
        </aside>
      )}
    </>
  );
}
