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

export type VoiceMode = 'armed' | 'listening' | 'thinking' | 'searching' | 'speaking';

const SILENCE_SUBMIT_MS = 3000;
const EMPTY_LISTENING_TIMEOUT_MS = 9000;
const WATCHDOG_INTERVAL_MS = 3500;

interface UseWakeWordVoiceOptions {
  onWakeDetected: () => void;
  onCommandReady: (command: string) => void;
}

export function useWakeWordVoice({ onWakeDetected, onCommandReady }: UseWakeWordVoiceOptions) {
  const supported = isSpeechRecognitionSupported();
  const [wakeConfig, setWakeConfig] = useState<WakeWordConfig>(() => loadWakeWordConfig());
  const [mode, setMode] = useState<VoiceMode>('armed');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [silenceProgress, setSilenceProgress] = useState(0); // 0 -> 1 as 3s elapses
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const modeRef = useRef<VoiceMode>('armed');
  const wakeConfigRef = useRef<WakeWordConfig>(wakeConfig);
  const commandTextRef = useRef('');
  const wakeResultStartRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const emptyTimeoutRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const silenceStartedAtRef = useRef<number | null>(null);
  const activeSilenceMsRef = useRef(SILENCE_SUBMIT_MS);
  const activeEmptyTimeoutMsRef = useRef(EMPTY_LISTENING_TIMEOUT_MS);
  const onEmptyTimeoutRef = useRef<(() => void) | null>(null);
  const permissionDeniedRef = useRef(false);
  const armedWaitersRef = useRef<Array<() => void>>([]);
  const isUnmountedRef = useRef(false);

  const isBusyMode = (m: VoiceMode) => m === 'thinking' || m === 'searching' || m === 'speaking';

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

  const resetListeningState = useCallback(() => {
    clearTimers();
    commandTextRef.current = '';
    wakeResultStartRef.current = null;
    activeSilenceMsRef.current = SILENCE_SUBMIT_MS;
    activeEmptyTimeoutMsRef.current = EMPTY_LISTENING_TIMEOUT_MS;
    onEmptyTimeoutRef.current = null;
    setLiveTranscript('');
  }, [clearTimers]);

  const startRecognitionLoopRef = useRef<(initialMode: 'armed' | 'listening') => void>(() => undefined);

  const scheduleRestart = useCallback(
    (delayMs = 240) => {
      if (isUnmountedRef.current || permissionDeniedRef.current) return;
      if (isBusyMode(modeRef.current)) return;
      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (isUnmountedRef.current || permissionDeniedRef.current) return;
        if (isBusyMode(modeRef.current)) return;
        const targetMode: 'armed' | 'listening' =
          modeRef.current === 'listening' ? 'listening' : 'armed';
        startRecognitionLoopRef.current(targetMode);
      }, delayMs);
    },
    [clearRestartTimer]
  );

  const returnToArmed = useCallback(() => {
    resetListeningState();
    setSyncedMode('armed');
    if (!permissionDeniedRef.current && !isUnmountedRef.current) {
      startRecognitionLoopRef.current('armed');
    }
  }, [resetListeningState, setSyncedMode]);

  const submitCommand = useCallback(
    (raw?: string) => {
      const text = (raw ?? commandTextRef.current).trim();
      resetListeningState();

      if (!text) {
        playVoiceChime('cancel');
        returnToArmed();
        return;
      }

      playVoiceChime('send');
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('thinking');
      onCommandRef.current(text);
    },
    [clearRestartTimer, resetListeningState, returnToArmed, setSyncedMode, stopRecognitionInstance]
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
              clearRestartTimer();
              stopRecognitionInstance();
              setLiveTranscript('');
              timeoutCb();
            } else {
              playVoiceChime('cancel');
              returnToArmed();
            }
          }
        }, emptyMs);
      }
    },
    [clearRestartTimer, clearTimers, returnToArmed, stopRecognitionInstance, submitCommand]
  );

  const startRecognitionLoop = useCallback(
    (initialMode: 'armed' | 'listening') => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
        flushArmedWaiters();
        return;
      }
      if (isUnmountedRef.current || permissionDeniedRef.current) {
        flushArmedWaiters();
        return;
      }
      if (isBusyMode(modeRef.current)) {
        flushArmedWaiters();
        return;
      }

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
        permissionDeniedRef.current = false;
        if (initialMode === 'armed' && modeRef.current === 'armed') {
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

          stopSpeaking();
          playVoiceChime('wake');
          onWakeRef.current();

          wakeResultStartRef.current = event.resultIndex;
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
            let fullFromWake = '';
            for (let i = startIdx; i < event.results.length; i += 1) {
              fullFromWake += ` ${event.results[i][0]?.transcript ?? ''}`;
            }
            const parsed = detectWakeWord(fullFromWake, wakeConfigRef.current.words);
            if (parsed.matched) {
              spoken = parsed.commandAfter;
            } else {
              for (let i = Math.max(0, startIdx); i < event.results.length; i += 1) {
                spoken += ` ${event.results[i][0]?.transcript ?? ''}`;
              }
              spoken = spoken.trim();
            }
          } else {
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
          setVoiceError('Microphone access is blocked. Allow microphone permission in your browser so Justice can listen automatically.');
          flushArmedWaiters();
          return;
        }
        if (code === 'audio-capture') {
          setVoiceError('No active microphone detected. Retrying automatically…');
          scheduleRestart(1500);
          return;
        }
        if (code === 'network') {
          scheduleRestart(1200);
          return;
        }
        // no-speech / aborted are normal during always-on background listening; onend restarts automatically
      };

      rec.onend = () => {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        if (isUnmountedRef.current || permissionDeniedRef.current) return;
        if (isBusyMode(modeRef.current)) return;

        // If user was actively speaking when browser rolled the session, keep silence submit running
        if (modeRef.current === 'listening') {
          if (commandTextRef.current.trim()) {
            if (silenceTimerRef.current === null) {
              scheduleSilenceSubmit(true);
            }
            return;
          }
          // Nothing spoken yet and browser ended session — immediately restart listening so it never dies!
          wakeResultStartRef.current = null;
          scheduleRestart(220);
          return;
        }

        // Armed mode — keep listening continuously without ever dropping off
        scheduleRestart(220);
      };

      try {
        rec.start();
      } catch {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        scheduleRestart(450);
      }
    },
    [
      clearRestartTimer,
      flushArmedWaiters,
      scheduleRestart,
      scheduleSilenceSubmit,
      setSyncedMode,
      stopRecognitionInstance,
    ]
  );

  startRecognitionLoopRef.current = startRecognitionLoop;

  // Always-on automatic startup + screen wake / visibility / focus / online / gesture recovery + watchdog
  useEffect(() => {
    isUnmountedRef.current = false;
    if (!supported) {
      setVoiceError('Voice recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const ensureAlwaysListening = (forcePermissionRetry = false) => {
      if (isUnmountedRef.current || isBusyMode(modeRef.current)) return;
      if (forcePermissionRetry) {
        permissionDeniedRef.current = false;
      }
      if (permissionDeniedRef.current) return;
      if (!recognitionRef.current) {
        const target: 'armed' | 'listening' =
          modeRef.current === 'listening' ? 'listening' : 'armed';
        startRecognitionLoopRef.current(target);
      }
    };

    // Start immediately when user enters the website
    ensureAlwaysListening(true);

    // Re-arm immediately when screen turns back on, tab returns to foreground, window regains focus, or network returns
    const handleVisibility = () => {
      if (!document.hidden) {
        ensureAlwaysListening(true);
      }
    };
    const handleWakeEvent = () => {
      ensureAlwaysListening(true);
    };
    const handleGesture = () => {
      // Recovers automatically if the browser required a user gesture before activating the mic
      if (!recognitionRef.current && !isBusyMode(modeRef.current)) {
        ensureAlwaysListening(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleWakeEvent);
    window.addEventListener('pageshow', handleWakeEvent);
    window.addEventListener('online', handleWakeEvent);
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });

    // Watch permissions API so granting mic permission immediately re-arms without reload
    let micPermStatus: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (isUnmountedRef.current) return;
          micPermStatus = status;
          if (status.state === 'granted' && !recognitionRef.current) {
            ensureAlwaysListening(true);
          }
          status.onchange = () => {
            if (status.state === 'granted') {
              setVoiceError(null);
              ensureAlwaysListening(true);
            } else if (status.state === 'denied') {
              permissionDeniedRef.current = true;
              stopRecognitionInstance();
              setVoiceError('Microphone access is blocked. Allow microphone permission in your browser so Justice can listen automatically.');
            }
          };
        })
        .catch(() => undefined);
    }

    // Periodic health watchdog guarantees the mic never silently stays dead after browser timeouts or screen locks
    const watchdogId = window.setInterval(() => {
      if (isUnmountedRef.current || document.hidden || isBusyMode(modeRef.current)) return;
      if (!permissionDeniedRef.current && !recognitionRef.current && restartTimerRef.current === null) {
        const target: 'armed' | 'listening' =
          modeRef.current === 'listening' ? 'listening' : 'armed';
        startRecognitionLoopRef.current(target);
      }
    }, WATCHDOG_INTERVAL_MS);

    return () => {
      isUnmountedRef.current = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleWakeEvent);
      window.removeEventListener('pageshow', handleWakeEvent);
      window.removeEventListener('online', handleWakeEvent);
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('keydown', handleGesture);
      if (micPermStatus) micPermStatus.onchange = null;
      window.clearInterval(watchdogId);
      clearTimers();
      clearRestartTimer();
      stopRecognitionInstance();
      stopSpeaking();
    };
  }, [supported, clearRestartTimer, clearTimers, stopRecognitionInstance]);

  // Listen live for custom wake-word or recognition-language updates from Profile settings
  useEffect(() => {
    const handleConfigChange = (event: Event) => {
      const detail = (event as CustomEvent<WakeWordConfig>).detail;
      const next = detail ?? loadWakeWordConfig();
      const prevLang = wakeConfigRef.current.lang;
      wakeConfigRef.current = next;
      setWakeConfig(next);
      if (prevLang !== next.lang && modeRef.current === 'armed' && !permissionDeniedRef.current) {
        startRecognitionLoopRef.current('armed');
      }
    };
    window.addEventListener(WAKE_CONFIG_EVENT, handleConfigChange);
    return () => window.removeEventListener(WAKE_CONFIG_EVENT, handleConfigChange);
  }, []);

  const startFollowUpListening = useCallback(
    (options?: { emptyTimeoutMs?: number; silenceMs?: number; onTimeout?: () => void }) => {
      if (!supported || permissionDeniedRef.current) {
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
      wakeResultStartRef.current = null;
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

  const resetToArmed = useCallback(() => {
    stopSpeaking();
    returnToArmed();
  }, [returnToArmed]);

  const notifyProcessingDone = useCallback(() => {
    if (isBusyMode(modeRef.current) || modeRef.current === 'listening') {
      returnToArmed();
    }
  }, [returnToArmed]);

  const setSpeakingState = useCallback(
    (speaking: boolean) => {
      if (speaking) {
        clearRestartTimer();
        stopRecognitionInstance();
        setSyncedMode('speaking');
      } else {
        notifyProcessingDone();
      }
    },
    [clearRestartTimer, notifyProcessingDone, setSyncedMode, stopRecognitionInstance]
  );

  const ensureArmedForPlayback = useCallback(async (): Promise<void> => {
    if (!supported || permissionDeniedRef.current || isUnmountedRef.current) {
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
    wakeWords: wakeConfig.words,
    wakeLang: wakeConfig.lang,
    mode,
    liveTranscript,
    silenceProgress,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    startFollowUpListening,
    resetToArmed,
    setThinking: () => {
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('thinking');
    },
    setSearching: () => {
      clearRestartTimer();
      stopRecognitionInstance();
      setSyncedMode('searching');
    },
    setSpeakingState,
    notifyProcessingDone,
    ensureArmedForPlayback,
  };
}
