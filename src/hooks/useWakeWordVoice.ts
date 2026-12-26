import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectWakeWord,
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  loadWakeWordConfig,
  playVoiceChime,
  stopSpeaking,
  WAKE_CONFIG_EVENT,
  type SpeechRecognitionLike,
  type WakeWordConfig,
} from '../lib/voiceAssistant';

export type VoiceMode = 'off' | 'armed' | 'listening' | 'thinking' | 'searching' | 'speaking';

const STORAGE_WAKE_KEY = 'justit_wake_word_enabled_v1';
const SILENCE_SUBMIT_MS = 3000;
const EMPTY_LISTENING_TIMEOUT_MS = 9000;

interface UseWakeWordVoiceOptions {
  onWakeDetected: () => void;
  onCommandReady: (command: string) => void;
}

export function useWakeWordVoice({ onWakeDetected, onCommandReady }: UseWakeWordVoiceOptions) {
  const supported = isSpeechRecognitionSupported();
  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !isSpeechRecognitionSupported()) return false;
    try {
      const saved = localStorage.getItem(STORAGE_WAKE_KEY);
      if (saved === null) return true;
      return saved === '1';
    } catch {
      return true;
    }
  });

  const [wakeConfig, setWakeConfig] = useState<WakeWordConfig>(() => loadWakeWordConfig());
  const [mode, setMode] = useState<VoiceMode>('off');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [silenceProgress, setSilenceProgress] = useState(0); // 0 -> 1 as 3s elapses
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const modeRef = useRef<VoiceMode>('off');
  const wakeEnabledRef = useRef(wakeWordEnabled);
  const wakeConfigRef = useRef<WakeWordConfig>(wakeConfig);
  const commandTextRef = useRef('');
  const baseCommandRef = useRef(''); // text already spoken right after the wake phrase
  const wakeResultStartRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const emptyTimeoutRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const silenceStartedAtRef = useRef<number | null>(null);
  const manualOnlyRef = useRef(false);
  const activeSilenceMsRef = useRef(SILENCE_SUBMIT_MS);
  const activeEmptyTimeoutMsRef = useRef(EMPTY_LISTENING_TIMEOUT_MS);
  const onEmptyTimeoutRef = useRef<(() => void) | null>(null);
  const permissionDeniedRef = useRef(false);
  const playbackSuspendedRef = useRef(false);
  const armedWaitersRef = useRef<Array<() => void>>([]);
  const isUnmountedRef = useRef(false);

  const flushArmedWaiters = useCallback(() => {
    if (armedWaitersRef.current.length === 0) return;
    const waiters = armedWaitersRef.current;
    armedWaitersRef.current = [];
    waiters.forEach((fn) => fn());
  }, []);

  const onWakeRef = useRef(onWakeDetected);
  const onCommandRef = useRef(onCommandReady);
  onWakeRef.current = onWakeDetected;
  onCommandRef.current = onCommandReady;
  wakeEnabledRef.current = wakeWordEnabled;
  wakeConfigRef.current = wakeConfig;

  const setSyncedMode = useCallback((next: VoiceMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (emptyTimeoutRef.current !== null) {
      window.clearTimeout(emptyTimeoutRef.current);
      emptyTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    silenceStartedAtRef.current = null;
    setSilenceProgress(0);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopRecognitionInstance = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (!rec) return;
    try {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.abort();
    } catch {
      // Ignore
    }
  }, []);

  const returnToStandby = useCallback((options?: { keepMicOff?: boolean }) => {
    clearTimers();
    commandTextRef.current = '';
    baseCommandRef.current = '';
    wakeResultStartRef.current = null;
    manualOnlyRef.current = false;
    activeSilenceMsRef.current = SILENCE_SUBMIT_MS;
    activeEmptyTimeoutMsRef.current = EMPTY_LISTENING_TIMEOUT_MS;
    onEmptyTimeoutRef.current = null;
    setLiveTranscript('');
    const shouldStayOff = Boolean(options?.keepMicOff) || playbackSuspendedRef.current;
    if (shouldStayOff) {
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('off');
      return;
    }
    if (wakeEnabledRef.current && !permissionDeniedRef.current) {
      setSyncedMode('armed');
    } else {
      setSyncedMode('off');
      stopRecognitionInstance();
    }
  }, [clearRestartTimer, clearTimers, setSyncedMode, stopRecognitionInstance]);

  const submitCommand = useCallback(
    (raw?: string) => {
      const text = (raw ?? commandTextRef.current).trim();
      clearTimers();
      commandTextRef.current = '';
      baseCommandRef.current = '';
      wakeResultStartRef.current = null;
      manualOnlyRef.current = false;
      setLiveTranscript('');

      if (!text) {
        playVoiceChime('cancel');
        returnToStandby();
        return;
      }

      playVoiceChime('send');
      stopRecognitionInstance();
      setSyncedMode('thinking');
      onCommandRef.current(text);
    },
    [clearTimers, returnToStandby, setSyncedMode, stopRecognitionInstance]
  );

  const scheduleSilenceSubmit = useCallback(
    (hasText: boolean) => {
      clearTimers();
      if (hasText) {
        const submitMs = activeSilenceMsRef.current;
        silenceStartedAtRef.current = Date.now();
        countdownIntervalRef.current = window.setInterval(() => {
          if (!silenceStartedAtRef.current) return;
          const elapsed = Date.now() - silenceStartedAtRef.current;
          setSilenceProgress(Math.max(0, Math.min(1, elapsed / submitMs)));
        }, 75);
        silenceTimerRef.current = window.setTimeout(() => {
          submitCommand();
        }, submitMs);
      } else {
        const emptyMs = activeEmptyTimeoutMsRef.current;
        const hasCustomTimeout = Boolean(onEmptyTimeoutRef.current);
        if (hasCustomTimeout) {
          silenceStartedAtRef.current = Date.now();
          countdownIntervalRef.current = window.setInterval(() => {
            if (!silenceStartedAtRef.current) return;
            const elapsed = Date.now() - silenceStartedAtRef.current;
            setSilenceProgress(Math.max(0, Math.min(1, elapsed / emptyMs)));
          }, 75);
        }
        emptyTimeoutRef.current = window.setTimeout(() => {
          if (modeRef.current === 'listening' && !commandTextRef.current.trim()) {
            const timeoutCb = onEmptyTimeoutRef.current;
            onEmptyTimeoutRef.current = null;
            if (timeoutCb) {
              clearTimers();
              stopRecognitionInstance();
              setLiveTranscript('');
              timeoutCb();
            } else {
              playVoiceChime('cancel');
              returnToStandby();
            }
          }
        }, emptyMs);
      }
    },
    [clearTimers, returnToStandby, stopRecognitionInstance, submitCommand]
  );

  const startRecognitionLoop = useCallback(
    (initialMode: 'armed' | 'listening') => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
        return;
      }
      if (isUnmountedRef.current || permissionDeniedRef.current) return;

      clearRestartTimer();
      stopRecognitionInstance();

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = wakeConfigRef.current.lang;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;

      rec.onstart = () => {
        setVoiceError(null);
        if (modeRef.current === 'off' && initialMode === 'armed') {
          setSyncedMode('armed');
        }
        if (initialMode === 'armed') {
          flushArmedWaiters();
        }
      };

      rec.onresult = (event) => {
        const currentMode = modeRef.current;

        if (currentMode === 'armed') {
          // Scan only newly updated segments for any configured wake phrase (English + Hinglish)
          let combined = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            combined += ` ${event.results[i][0]?.transcript ?? ''}`;
          }
          const wake = detectWakeWord(combined, wakeConfigRef.current.words);
          if (!wake.matched) return;

          // Wake word triggered! Stop music, turn robot face into mic, start capturing command!
          stopSpeaking();
          playVoiceChime('wake');
          onWakeRef.current();

          wakeResultStartRef.current = event.resultIndex;
          baseCommandRef.current = wake.commandAfter;
          commandTextRef.current = wake.commandAfter;
          setLiveTranscript(wake.commandAfter);
          setSyncedMode('listening');
          scheduleSilenceSubmit(Boolean(wake.commandAfter));
          return;
        }

        if (currentMode === 'listening') {
          let spoken = '';
          const startIdx = wakeResultStartRef.current;

          if (startIdx !== null) {
            // Re-read everything starting from where wake word occurred and extract after wake word
            let fullFromWake = '';
            for (let i = startIdx; i < event.results.length; i += 1) {
              fullFromWake += ` ${event.results[i][0]?.transcript ?? ''}`;
            }
            const parsed = detectWakeWord(fullFromWake, wakeConfigRef.current.words);
            if (parsed.matched) {
              spoken = parsed.commandAfter;
            } else {
              // If the session rolled over past wake word, keep newer speech
              for (let i = Math.max(0, startIdx); i < event.results.length; i += 1) {
                spoken += ` ${event.results[i][0]?.transcript ?? ''}`;
              }
              spoken = spoken.trim();
            }
          } else {
            // Manual mic button capture — read entire session transcript
            for (let i = 0; i < event.results.length; i += 1) {
              spoken += ` ${event.results[i][0]?.transcript ?? ''}`;
            }
            spoken = spoken.trim();
          }

          if (spoken !== commandTextRef.current) {
            commandTextRef.current = spoken;
            setLiveTranscript(spoken);
          }
          scheduleSilenceSubmit(Boolean(spoken.trim()));
        }
      };

      rec.onerror = (event) => {
        const code = event.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          permissionDeniedRef.current = true;
          wakeEnabledRef.current = false;
          setWakeWordEnabled(false);
          try {
            localStorage.setItem(STORAGE_WAKE_KEY, '0');
          } catch {
            // Ignore
          }
          clearTimers();
          setSyncedMode('off');
          setVoiceError('Microphone access was blocked. Allow microphone permission to use Justice voice wake words.');
          flushArmedWaiters();
          return;
        }
        if (code === 'no-speech' || code === 'aborted') {
          // Normal during background listening — handled gently in onend
          return;
        }
        if (code === 'network') {
          setVoiceError('Voice recognition had a brief network glitch. Retrying…');
        }
      };

      rec.onend = () => {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        if (isUnmountedRef.current || permissionDeniedRef.current) return;

        // If user was actively speaking when browser ended recognition, wait or submit cleanly
        if (modeRef.current === 'listening') {
          if (commandTextRef.current.trim()) {
            // Keep the 3-second silence countdown alive if still running; don't lose transcript!
            if (silenceTimerRef.current === null) {
              scheduleSilenceSubmit(true);
            }
            return;
          }
          // Nothing spoken yet and session cut off — restart briefly
          if (manualOnlyRef.current) {
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              if (modeRef.current === 'listening') {
                wakeResultStartRef.current = null;
                startRecognitionLoop('listening');
              }
            }, 220);
            return;
          }
        }

        // If armed for wake words, restart background wake listening automatically!
        if (modeRef.current === 'armed' && wakeEnabledRef.current && !playbackSuspendedRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (
              modeRef.current === 'armed' &&
              wakeEnabledRef.current &&
              !permissionDeniedRef.current &&
              !playbackSuspendedRef.current
            ) {
              startRecognitionLoop('armed');
            }
          }, 260);
        }
      };

      try {
        rec.start();
      } catch {
        // Retry lightly if browser reports AlreadyStarted
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          if (modeRef.current === 'armed' || modeRef.current === 'listening') {
            startRecognitionLoop(initialMode);
          }
        }, 400);
      }
    },
    [clearRestartTimer, clearTimers, flushArmedWaiters, scheduleSilenceSubmit, setSyncedMode, stopRecognitionInstance]
  );

  // Sync recognition lifecycle when wakeWordEnabled changes
  useEffect(() => {
    isUnmountedRef.current = false;
    if (!supported) return;

    if (wakeWordEnabled) {
      permissionDeniedRef.current = false;
      if (modeRef.current === 'off' && !playbackSuspendedRef.current) {
        setSyncedMode('armed');
        startRecognitionLoop('armed');
      }
    } else if (modeRef.current === 'armed') {
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('off');
    }

    return () => {
      // Only full teardown on unmount below
    };
  }, [wakeWordEnabled, supported, clearRestartTimer, setSyncedMode, startRecognitionLoop, stopRecognitionInstance]);

  // Listen live for custom wake-word or recognition-language updates from Profile settings
  useEffect(() => {
    const handleConfigChange = (event: Event) => {
      const detail = (event as CustomEvent<WakeWordConfig>).detail;
      const next = detail ?? loadWakeWordConfig();
      const prevLang = wakeConfigRef.current.lang;
      wakeConfigRef.current = next;
      setWakeConfig(next);
      // Restart recognizer immediately if language changed while armed
      if (prevLang !== next.lang && modeRef.current === 'armed' && wakeEnabledRef.current && !permissionDeniedRef.current) {
        startRecognitionLoop('armed');
      }
    };
    window.addEventListener(WAKE_CONFIG_EVENT, handleConfigChange);
    return () => window.removeEventListener(WAKE_CONFIG_EVENT, handleConfigChange);
  }, [startRecognitionLoop]);

  // Ensure clean teardown when unmounted
  useEffect(() => {
    return () => {
      isUnmountedRef.current = true;
      clearTimers();
      clearRestartTimer();
      stopRecognitionInstance();
      stopSpeaking();
    };
  }, [clearRestartTimer, clearTimers, stopRecognitionInstance]);

  const toggleWakeWord = useCallback(() => {
    if (!supported) {
      setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    setVoiceError(null);
    permissionDeniedRef.current = false;
    setWakeWordEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_WAKE_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      if (next) {
        if (!playbackSuspendedRef.current) {
          setSyncedMode('armed');
          startRecognitionLoop('armed');
        }
      } else {
        playbackSuspendedRef.current = false;
        clearTimers();
        clearRestartTimer();
        stopRecognitionInstance();
        setLiveTranscript('');
        setSyncedMode('off');
      }
      return next;
    });
  }, [supported, clearRestartTimer, clearTimers, setSyncedMode, startRecognitionLoop, stopRecognitionInstance]);

  const startManualListening = useCallback(() => {
    if (!supported) {
      setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    setVoiceError(null);
    permissionDeniedRef.current = false;
    stopSpeaking();
    playVoiceChime('wake');
    onWakeRef.current();

    clearTimers();
    clearRestartTimer();
    commandTextRef.current = '';
    baseCommandRef.current = '';
    wakeResultStartRef.current = null;
    manualOnlyRef.current = true;
    activeSilenceMsRef.current = SILENCE_SUBMIT_MS;
    activeEmptyTimeoutMsRef.current = EMPTY_LISTENING_TIMEOUT_MS;
    onEmptyTimeoutRef.current = null;
    setLiveTranscript('');
    setSyncedMode('listening');
    startRecognitionLoop('listening');
    scheduleSilenceSubmit(false);
  }, [
    supported,
    clearRestartTimer,
    clearTimers,
    scheduleSilenceSubmit,
    setSyncedMode,
    startRecognitionLoop,
  ]);

  const startFollowUpListening = useCallback(
    (options?: { emptyTimeoutMs?: number; silenceMs?: number; onTimeout?: () => void }) => {
      if (!supported || permissionDeniedRef.current) {
        // Fallback so callers still get their timeout behavior even without mic support
        if (options?.onTimeout) {
          clearTimers();
          const emptyMs = options.emptyTimeoutMs ?? 5000;
          silenceStartedAtRef.current = Date.now();
          countdownIntervalRef.current = window.setInterval(() => {
            if (!silenceStartedAtRef.current) return;
            const elapsed = Date.now() - silenceStartedAtRef.current;
            setSilenceProgress(Math.max(0, Math.min(1, elapsed / emptyMs)));
          }, 75);
          emptyTimeoutRef.current = window.setTimeout(() => {
            clearTimers();
            options.onTimeout?.();
          }, emptyMs);
        }
        return;
      }

      setVoiceError(null);
      stopSpeaking();
      playVoiceChime('wake');
      clearTimers();
      clearRestartTimer();
      commandTextRef.current = '';
      baseCommandRef.current = '';
      wakeResultStartRef.current = null;
      manualOnlyRef.current = true;
      activeSilenceMsRef.current = options?.silenceMs ?? 1600;
      activeEmptyTimeoutMsRef.current = options?.emptyTimeoutMs ?? 5000;
      onEmptyTimeoutRef.current = options?.onTimeout ?? null;
      setLiveTranscript('');
      setSyncedMode('listening');
      startRecognitionLoop('listening');
      scheduleSilenceSubmit(false);
    },
    [supported, clearRestartTimer, clearTimers, scheduleSilenceSubmit, setSyncedMode, startRecognitionLoop]
  );

  const cancelListening = useCallback(() => {
    playVoiceChime('cancel');
    stopSpeaking();
    returnToStandby();
    if (wakeEnabledRef.current && !permissionDeniedRef.current) {
      startRecognitionLoop('armed');
    }
  }, [returnToStandby, startRecognitionLoop]);

  const notifyProcessingDone = useCallback(
    (options?: { keepMicOff?: boolean }) => {
      if (options?.keepMicOff) {
        playbackSuspendedRef.current = true;
      }
      if (modeRef.current === 'thinking' || modeRef.current === 'searching' || modeRef.current === 'speaking') {
        const stayOff = Boolean(options?.keepMicOff) || playbackSuspendedRef.current;
        returnToStandby({ keepMicOff: stayOff });
        if (!stayOff && wakeEnabledRef.current && !permissionDeniedRef.current) {
          startRecognitionLoop('armed');
        }
      }
    },
    [returnToStandby, startRecognitionLoop]
  );

  const setSpeakingState = useCallback(
    (speaking: boolean, options?: { keepMicOff?: boolean }) => {
      if (speaking) {
        stopRecognitionInstance();
        setSyncedMode('speaking');
      } else {
        notifyProcessingDone(options);
      }
    },
    [notifyProcessingDone, setSyncedMode, stopRecognitionInstance]
  );

  const suspendForPlayback = useCallback(() => {
    playbackSuspendedRef.current = true;
    if (modeRef.current === 'armed') {
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('off');
    }
  }, [clearRestartTimer, setSyncedMode, stopRecognitionInstance]);

  const resumeFromPlayback = useCallback(() => {
    playbackSuspendedRef.current = false;
    if (modeRef.current === 'off' && wakeEnabledRef.current && !permissionDeniedRef.current) {
      setSyncedMode('armed');
      startRecognitionLoop('armed');
    }
  }, [setSyncedMode, startRecognitionLoop]);

  const ensureArmedForPlayback = useCallback(async (): Promise<void> => {
    playbackSuspendedRef.current = false;
    if (!supported || !wakeEnabledRef.current || permissionDeniedRef.current || isUnmountedRef.current) {
      return;
    }
    if (modeRef.current === 'armed' && recognitionRef.current) {
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(safetyTimer);
        // Brief settle so mobile OS finishes locking in the mic audio session before video/audio starts
        window.setTimeout(resolve, 120);
      };
      const safetyTimer = window.setTimeout(done, 750);
      armedWaitersRef.current.push(done);
      setSyncedMode('armed');
      startRecognitionLoop('armed');
    });
  }, [setSyncedMode, startRecognitionLoop, supported]);

  return {
    supported,
    wakeWordEnabled,
    wakeWords: wakeConfig.words,
    wakeLang: wakeConfig.lang,
    mode,
    liveTranscript,
    silenceProgress,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    toggleWakeWord,
    startManualListening,
    startFollowUpListening,
    submitNow: () => submitCommand(),
    cancelListening,
    setThinking: () => {
      stopRecognitionInstance();
      setSyncedMode('thinking');
    },
    setSearching: () => {
      stopRecognitionInstance();
      setSyncedMode('searching');
    },
    setSpeakingState,
    notifyProcessingDone,
    ensureArmedForPlayback,
    suspendForPlayback,
    resumeFromPlayback,
  };
}
