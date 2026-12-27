import { Mic, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceMode } from '../hooks/useWakeWordVoice';
import { startDiscoCycle, stopDiscoCycleToRandomVibrant } from '../lib/themeAccent';
import { playBounceSound, playThrowSound } from '../lib/voiceAssistant';

interface RobotMascotProps {
  isOpen: boolean;
  isPlaying: boolean;
  hasBottomPlayer: boolean;
  dynamicMode?: boolean;
  danceNonce?: number;
  voiceMode: VoiceMode;
  liveTranscript: string;
  silenceProgress: number;
  statusText?: string | null;
  onTap: () => void;
  onPositionChange?: (xPx: number) => void;
}

const GRAVITY = 2100; // px/s^2 downward for thrown bounces
const FLOOR_BOUNCE = 0.52;
const WALL_BOUNCE = 0.62;
const FLOOR_FRICTION = 0.78;
const ROBOT_WIDTH = 60;
const ROBOT_HEIGHT = 76;
const DANCE_DURATION_MS = 15000;

let cachedSafeBottom: number | null = null;
function getSafeAreaBottomPx(): number {
  if (typeof document === 'undefined' || !document.body) return 0;
  if (cachedSafeBottom !== null) return cachedSafeBottom;
  try {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden;';
    document.body.appendChild(probe);
    const val = probe.getBoundingClientRect().height || 0;
    document.body.removeChild(probe);
    cachedSafeBottom = Number.isFinite(val) ? val : 0;
    return cachedSafeBottom;
  } catch {
    return 0;
  }
}

function getFloorOffsetPx(hasBottomPlayer: boolean): number {
  const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
  if (isDesktop) {
    return hasBottomPlayer ? 86 : 20;
  }
  const safeBottom = getSafeAreaBottomPx();
  return hasBottomPlayer ? 124 + safeBottom : 66 + safeBottom;
}

export function RobotMascot({
  isOpen,
  isPlaying,
  hasBottomPlayer,
  dynamicMode = true,
  danceNonce = 0,
  voiceMode,
  liveTranscript,
  silenceProgress,
  statusText,
  onTap,
  onPositionChange,
}: RobotMascotProps) {
  const [x, setX] = useState(() =>
    typeof window !== 'undefined' ? Math.max(24, window.innerWidth - 110) : 280
  );
  // yFromFloor: 0 = bottom floor above player/nav, >0 = flying height upward
  const [yFromFloor, setYFromFloor] = useState(56);
  const [facing, setFacing] = useState<-1 | 1>(-1);
  const [isThrown, setIsThrown] = useState(false);
  const [isDancing, setIsDancing] = useState(false);
  const [isLandingForDance, setIsLandingForDance] = useState(false);
  const [blink, setBlink] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dancePhase, setDancePhase] = useState(0);
  const [wingPhase, setWingPhase] = useState(0);
  const [floatPhase, setFloatPhase] = useState(0);
  const [tiltAngle, setTiltAngle] = useState(0);
  const [squash, setSquash] = useState({ sx: 1, sy: 1 });
  const [isBouncedFace, setIsBouncedFace] = useState(false);

  const xRef = useRef(x);
  const yRef = useRef(yFromFloor);
  const vxRef = useRef(0);
  const vyRef = useRef(0);
  const thrownRef = useRef(false);
  const isDancingRef = useRef(false);
  const landingForDanceRef = useRef(false);
  const danceEndTimerRef = useRef<number | null>(null);
  const cruiseTargetRef = useRef<{ x: number; y: number } | null>(null);
  const cruisePauseUntilRef = useRef(Date.now() + 900);
  const tiltGammaRef = useRef(0);
  const squashTimerRef = useRef(0);
  const bounceFaceTimerRef = useRef(0);
  const hasBottomRef = useRef(hasBottomPlayer);
  const handledDanceNonceRef = useRef(danceNonce);
  hasBottomRef.current = hasBottomPlayer;

  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
    samples: Array<{ t: number; cx: number; cy: number }>;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    moved: false,
    samples: [],
  });

  xRef.current = x;
  yRef.current = yFromFloor;

  const getBounds = () => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const h = typeof window !== 'undefined' ? window.innerHeight : 768;
    const floorOffset = getFloorOffsetPx(hasBottomRef.current);
    const minX = w >= 768 ? 256 : 12;
    const maxX = Math.max(minX + 40, w - ROBOT_WIDTH - 12);
    const maxY = Math.max(120, h - floorOffset - ROBOT_HEIGHT - 16);
    const maxCruiseY = Math.max(85, Math.min(maxY * 0.72, 320));
    return { minX, maxX, maxY, maxCruiseY, floorOffset };
  };

  const triggerSquash = (intensity = 1, withSound = false) => {
    const k = Math.max(0.3, Math.min(1.2, intensity));
    setSquash({ sx: 1 + 0.24 * k, sy: 1 - 0.22 * k });
    squashTimerRef.current = 0.14;
    if (withSound) {
      playBounceSound(k);
      if (k > 0.35) {
        setIsBouncedFace(true);
        bounceFaceTimerRef.current = 0.32;
      }
    }
  };

  const stopDance = useCallback(() => {
    if (danceEndTimerRef.current !== null) {
      window.clearTimeout(danceEndTimerRef.current);
      danceEndTimerRef.current = null;
    }
    const wasDancingOrLanding = isDancingRef.current || landingForDanceRef.current;
    isDancingRef.current = false;
    landingForDanceRef.current = false;
    setIsDancing(false);
    setIsLandingForDance(false);
    setTiltAngle(0);

    if (wasDancingOrLanding) {
      // Settles on a random vibrant accent color instead of resetting to red
      stopDiscoCycleToRandomVibrant();
      // Gently take off back into 2D flight cruise
      cruiseTargetRef.current = null;
      cruisePauseUntilRef.current = Date.now() + 260;
      if (yRef.current < 16) {
        vyRef.current = 0;
      }
    }
  }, []);

  const startDanceSequence = useCallback(() => {
    if (dragRef.current.active) return;
    if (danceEndTimerRef.current !== null) {
      window.clearTimeout(danceEndTimerRef.current);
      danceEndTimerRef.current = null;
    }
    thrownRef.current = false;
    setIsThrown(false);
    vxRef.current = 0;
    vyRef.current = 0;
    cruiseTargetRef.current = null;

    if (yRef.current > 2) {
      landingForDanceRef.current = true;
      setIsLandingForDance(true);
      isDancingRef.current = false;
      setIsDancing(false);
    } else {
      yRef.current = 0;
      setYFromFloor(0);
      landingForDanceRef.current = false;
      setIsLandingForDance(false);
      isDancingRef.current = true;
      setIsDancing(true);
      startDiscoCycle();
      danceEndTimerRef.current = window.setTimeout(() => {
        stopDance();
      }, DANCE_DURATION_MS);
    }
  }, [stopDance]);

  // Clean up disco timer on unmount
  useEffect(() => {
    return () => {
      if (danceEndTimerRef.current !== null) {
        window.clearTimeout(danceEndTimerRef.current);
      }
    };
  }, []);

  // External dance trigger ("dance", "bro, dance", AI tool)
  useEffect(() => {
    if (danceNonce === handledDanceNonceRef.current) return;
    handledDanceNonceRef.current = danceNonce;
    startDanceSequence();
  }, [danceNonce, startDanceSequence]);

  // Occasional automatic funny dance break every ~50-80s when idle/awake
  useEffect(() => {
    const id = window.setInterval(() => {
      if (
        !isOpen &&
        !dragging &&
        !isDancingRef.current &&
        !landingForDanceRef.current &&
        !thrownRef.current &&
        voiceMode === 'armed' &&
        Math.random() < 0.35
      ) {
        startDanceSequence();
      }
    }, 32000);
    return () => window.clearInterval(id);
  }, [isOpen, dragging, voiceMode, startDanceSequence]);

  // Clamp when window resizes
  useEffect(() => {
    const onResize = () => {
      const { minX, maxX, maxY } = getBounds();
      setX((prev) => {
        const clamped = Math.max(minX, Math.min(maxX, prev));
        onPositionChange?.(clamped);
        return clamped;
      });
      setYFromFloor((prev) => Math.max(0, Math.min(maxY, prev)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [onPositionChange]);

  // Device tilt sensor listener when Dynamic mode is enabled
  useEffect(() => {
    if (!dynamicMode) {
      tiltGammaRef.current = 0;
      return;
    }
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (typeof event.gamma !== 'number' || Number.isNaN(event.gamma)) return;
      tiltGammaRef.current = Math.max(-45, Math.min(45, event.gamma));
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [dynamicMode]);

  // Cute blinking
  useEffect(() => {
    const blinkTimer = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 140);
    }, 3100);
    return () => window.clearInterval(blinkTimer);
  }, []);

  // Always-active 2D flight, throwable gravity/bounces, and 15s floor dance loop
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      setFloatPhase((p) =>
        p + dt * (voiceMode === 'listening' || voiceMode === 'speaking' ? 4.2 : isPlaying ? 3.2 : 2.1)
      );

      // Wing flap: fast during flight/drag/throw, parked when floor dancing
      if (isDancingRef.current) {
        setWingPhase(0);
        setDancePhase((p) => p + dt * 9.5);
      } else {
        const fastFlap = dragRef.current.active || thrownRef.current || landingForDanceRef.current;
        setWingPhase((p) => p + dt * (fastFlap ? 24 : 15.5));
      }

      if (squashTimerRef.current > 0) {
        squashTimerRef.current = Math.max(0, squashTimerRef.current - dt);
        if (squashTimerRef.current === 0) {
          setSquash({ sx: 1, sy: 1 });
        }
      }
      if (bounceFaceTimerRef.current > 0) {
        bounceFaceTimerRef.current = Math.max(0, bounceFaceTimerRef.current - dt);
        if (bounceFaceTimerRef.current === 0) {
          setIsBouncedFace(false);
        }
      }

      if (dragRef.current.active) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const { minX, maxX, maxY, maxCruiseY } = getBounds();

      // A) Smoothly descending to the bottom floor to begin the 15s disco dance
      if (landingForDanceRef.current) {
        const descSpeed = 240;
        const ny = Math.max(0, yRef.current - descSpeed * dt);
        yRef.current = ny;
        setYFromFloor(ny);
        setTiltAngle(0);
        if (ny <= 0.5) {
          yRef.current = 0;
          setYFromFloor(0);
          landingForDanceRef.current = false;
          setIsLandingForDance(false);
          isDancingRef.current = true;
          setIsDancing(true);
          triggerSquash(0.55, false);
          startDiscoCycle();
          danceEndTimerRef.current = window.setTimeout(() => {
            stopDance();
          }, DANCE_DURATION_MS);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // B) Anchored on floor grooving during 15s dance
      if (isDancingRef.current) {
        if (yRef.current !== 0) {
          yRef.current = 0;
          setYFromFloor(0);
        }
        setTiltAngle(Math.sin(now * 0.009) * 8);
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // C) Thrown ballistic projectile physics with wall/ceiling/floor bounces
      if (thrownRef.current) {
        let nx = xRef.current;
        let ny = yRef.current;
        let nvx = vxRef.current;
        let nvy = vyRef.current;

        nvy -= GRAVITY * dt;
        nx += nvx * dt;
        ny += nvy * dt;
        nvx *= Math.pow(0.96, dt * 60);

        if (nx <= minX) {
          nx = minX;
          nvx = Math.abs(nvx) * WALL_BOUNCE;
          triggerSquash(Math.min(0.85, Math.abs(nvx) / 480), Math.abs(nvx) > 95);
        } else if (nx >= maxX) {
          nx = maxX;
          nvx = -Math.abs(nvx) * WALL_BOUNCE;
          triggerSquash(Math.min(0.85, Math.abs(nvx) / 480), Math.abs(nvx) > 95);
        }

        if (ny >= maxY) {
          ny = maxY;
          nvy = -Math.abs(nvy) * 0.5;
          triggerSquash(Math.min(0.8, Math.abs(nvy) / 650), Math.abs(nvy) > 100);
        }

        if (ny <= 0) {
          ny = 0;
          const impactSpeed = Math.abs(nvy);
          if (impactSpeed > 155) {
            nvy = impactSpeed * FLOOR_BOUNCE;
            nvx *= FLOOR_FRICTION;
            triggerSquash(Math.min(1.15, impactSpeed / 700), true);
          } else {
            nvy = 0;
            nvx = 0;
            thrownRef.current = false;
            setIsThrown(false);
            if (impactSpeed > 65) triggerSquash(0.45, true);
            cruiseTargetRef.current = null;
            cruisePauseUntilRef.current = Date.now() + 900;
          }
        }

        xRef.current = nx;
        yRef.current = ny;
        vxRef.current = nvx;
        vyRef.current = nvy;
        setX(nx);
        setYFromFloor(ny);
        onPositionChange?.(nx);
        if (Math.abs(nvx) > 16) setFacing(nvx > 0 ? 1 : -1);
        setTiltAngle(Math.max(-24, Math.min(24, nvx * 0.032)));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // D) Autonomous 2D flight across horizontal + vertical screen space (always active!)
      const holdInPlace = isOpen || voiceMode === 'listening' || voiceMode === 'thinking';
      const gamma = dynamicMode ? tiltGammaRef.current : 0;

      if (!holdInPlace && Math.abs(gamma) > 8) {
        const accel = gamma * 4.5;
        vxRef.current = Math.max(-135, Math.min(135, vxRef.current * 0.92 + accel * dt));
        const nx = Math.max(minX, Math.min(maxX, xRef.current + vxRef.current * dt));
        if (nx === minX || nx === maxX) vxRef.current *= -0.35;
        const targetHoverY = Math.max(36, Math.min(maxCruiseY, yRef.current || 64));
        const ny = yRef.current + (targetHoverY - yRef.current) * Math.min(1, dt * 2.5);
        xRef.current = nx;
        yRef.current = ny;
        setX(nx);
        setYFromFloor(ny);
        onPositionChange?.(nx);
        setFacing(gamma >= 0 ? 1 : -1);
        setTiltAngle(Math.max(-12, Math.min(12, gamma * 0.28)));
      } else if (!holdInPlace) {
        const curTime = Date.now();
        if (cruiseTargetRef.current === null) {
          if (curTime > cruisePauseUntilRef.current) {
            const spanX = maxX - minX;
            const minFlightY = 24;
            const spanY = Math.max(40, maxCruiseY - minFlightY);
            const pickX = minX + Math.random() * spanX;
            const pickY = minFlightY + Math.random() * spanY;
            cruiseTargetRef.current = {
              x:
                Math.abs(pickX - xRef.current) < 52
                  ? xRef.current > minX + spanX / 2
                    ? minX + 28
                    : maxX - 28
                  : pickX,
              y: pickY,
            };
          } else {
            // Gentle air hover above floor if sitting low
            if (yRef.current < 22) {
              const ny = Math.min(34, yRef.current + 36 * dt);
              yRef.current = ny;
              setYFromFloor(ny);
            }
            setTiltAngle((prev) => prev * 0.9);
          }
        } else {
          const dx = cruiseTargetRef.current.x - xRef.current;
          const dy = cruiseTargetRef.current.y - yRef.current;
          const dist = Math.hypot(dx, dy);
          const cruiseSpeed = isPlaying ? 56 : 42;
          if (dist <= cruiseSpeed * dt + 3) {
            xRef.current = cruiseTargetRef.current.x;
            yRef.current = cruiseTargetRef.current.y;
            setX(xRef.current);
            setYFromFloor(yRef.current);
            onPositionChange?.(xRef.current);
            cruiseTargetRef.current = null;
            cruisePauseUntilRef.current = curTime + 1100 + Math.random() * 2200;
            setTiltAngle(0);
          } else {
            const stepX = (dx / dist) * cruiseSpeed * dt;
            const stepY = (dy / dist) * cruiseSpeed * dt;
            const nx = Math.max(minX, Math.min(maxX, xRef.current + stepX));
            const ny = Math.max(18, Math.min(maxCruiseY, yRef.current + stepY));
            xRef.current = nx;
            yRef.current = ny;
            setX(nx);
            setYFromFloor(ny);
            onPositionChange?.(nx);
            if (Math.abs(dx) > 4) setFacing(dx > 0 ? 1 : -1);
            setTiltAngle(Math.max(-14, Math.min(14, (dx / dist) * 10)));
          }
        }
      } else {
        // Hold steady position while user is interacting with chat / speaking
        setTiltAngle(0);
        vxRef.current *= 0.82;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [dynamicMode, isOpen, isPlaying, voiceMode, onPositionChange, stopDance]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Interrupt 15s dance & disco cycling immediately on touch/click/drag
    if (isDancingRef.current || landingForDanceRef.current) {
      stopDance();
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: xRef.current,
      originY: yRef.current,
      moved: false,
      samples: [{ t: now, cx: e.clientX, cy: e.clientY }],
    };
    vxRef.current = 0;
    vyRef.current = 0;
    thrownRef.current = false;
    setIsThrown(false);
    setDragging(true);
    setTiltAngle(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startClientX;
    const dy = e.clientY - dragRef.current.startClientY;
    if (Math.hypot(dx, dy) > 7) dragRef.current.moved = true;

    const { minX, maxX, maxY } = getBounds();
    const nextX = Math.max(minX, Math.min(maxX, dragRef.current.originX + dx));
    const nextY = Math.max(0, Math.min(maxY, dragRef.current.originY - dy));

    const now = performance.now();
    const samples = dragRef.current.samples;
    samples.push({ t: now, cx: e.clientX, cy: e.clientY });
    while (samples.length > 8 && now - samples[0].t > 130) {
      samples.shift();
    }

    if (Math.abs(dx) > 4) setFacing(dx >= 0 ? 1 : -1);
    xRef.current = nextX;
    yRef.current = nextY;
    setX(nextX);
    setYFromFloor(nextY);
    onPositionChange?.(nextX);

    if (samples.length >= 2) {
      const prev = samples[samples.length - 2];
      const dtS = Math.max(0.01, (now - prev.t) / 1000);
      const instVx = (e.clientX - prev.cx) / dtS;
      setTiltAngle(Math.max(-22, Math.min(22, -instVx * 0.018)));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const wasMoved = dragRef.current.moved;
    const samples = dragRef.current.samples;
    dragRef.current.active = false;
    setDragging(false);

    if (!wasMoved) {
      setTiltAngle(0);
      onTap();
      return;
    }

    let launchVx = 0;
    let launchVy = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const lastSample = samples[samples.length - 1];
      const dtS = (lastSample.t - first.t) / 1000;
      if (dtS > 0.012) {
        launchVx = (lastSample.cx - first.cx) / dtS;
        launchVy = -(lastSample.cy - first.cy) / dtS;
      }
    }

    vxRef.current = Math.max(-1300, Math.min(1300, launchVx));
    vyRef.current = Math.max(-900, Math.min(1500, launchVy));

    if (Math.hypot(vxRef.current, vyRef.current) > 150) {
      thrownRef.current = true;
      setIsThrown(true);
      if (vyRef.current > 240) {
        playThrowSound();
      }
    } else {
      thrownRef.current = false;
      setIsThrown(false);
    }

    cruiseTargetRef.current = null;
    cruisePauseUntilRef.current = Date.now() + 1400;
  };

  const isListening = voiceMode === 'listening';
  const isThinking = voiceMode === 'thinking';
  const isSearching = voiceMode === 'searching';
  const isSpeaking = voiceMode === 'speaking';
  const isArmed = voiceMode === 'armed';

  const isFlying = !isDancing && (yFromFloor > 2 || dragging || isThrown || isLandingForDance);
  const wingFlapDeg = isDancing ? 18 : Math.sin(wingPhase) * (dragging || isThrown ? 36 : 26) - 6;

  const floatY =
    dragging || isThrown || isLandingForDance
      ? 0
      : isDancing
      ? -Math.abs(Math.sin(dancePhase)) * 7
      : Math.sin(floatPhase) * (isListening ? 4.5 : isPlaying ? 5.5 : 4);

  // Rhythmic limb animation during 15s disco dance (doubled legs + waving doubled arms)
  const leftArmWaveDeg = Math.sin(dancePhase) * 48 - 28;
  const rightArmWaveDeg = Math.sin(dancePhase + Math.PI) * 48 + 28;
  const leftFootY = isDancing
    ? Math.max(0, Math.sin(dancePhase)) * -10
    : Math.sin(floatPhase * 1.4) * 2;
  const rightFootY = isDancing
    ? Math.max(0, Math.sin(dancePhase + Math.PI)) * -10
    : Math.sin(floatPhase * 1.4 + Math.PI) * 2;
  const leftFootRot = isDancing ? Math.sin(dancePhase) * 28 : Math.sin(floatPhase) * 8;
  const rightFootRot = isDancing ? Math.sin(dancePhase + Math.PI) * 28 : Math.sin(floatPhase + Math.PI) * 8;

  const eyeShiftX = !isDancing ? facing * 2 : Math.sin(dancePhase * 0.5) * 2;
  const eqPulse = isPlaying || isSpeaking || isDancing ? Math.abs(Math.sin(floatPhase * 1.9)) : 0;

  const floorOffset = getFloorOffsetPx(hasBottomPlayer);
  const shadowScale = Math.max(0.28, 1 - yFromFloor / 420);
  const shadowOpacity = Math.max(0.12, 0.72 - yFromFloor / 460);

  const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const nearRightHalf = x + ROBOT_WIDTH / 2 > winW / 2;
  const statusBubbleMaxW = nearRightHalf
    ? Math.max(150, Math.min(230, x + ROBOT_WIDTH - 12))
    : Math.max(150, Math.min(230, winW - 12 - x));
  const listenBubbleW = Math.min(256, Math.max(200, winW - 24));
  const clampedListenScreenLeft = Math.max(
    12,
    Math.min(winW - 12 - listenBubbleW, x + ROBOT_WIDTH / 2 - listenBubbleW / 2)
  );
  const listenOffsetLeft = clampedListenScreenLeft - x;
  const effectiveHeight = isDancing ? ROBOT_HEIGHT + 28 : ROBOT_HEIGHT;
  const nearTopEdge =
    typeof window !== 'undefined' &&
    floorOffset + yFromFloor + effectiveHeight > window.innerHeight - 150;

  return (
    <div
      style={{
        left: `${Math.round(x)}px`,
        bottom: `${floorOffset}px`,
        width: `${ROBOT_WIDTH}px`,
      }}
      className="fixed z-40 pointer-events-none select-none"
    >
      {/* Local disco light glow effect around robot during dance */}
      {isDancing && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-8 rounded-full bg-gradient-to-r from-red-500/35 via-orange-500/35 to-pink-500/35 blur-xl animate-pulse"
        />
      )}

      {/* Dynamic floor shadow */}
      <div
        aria-hidden="true"
        style={{
          transform: `scaleX(${(isDancing ? 1.25 : shadowScale).toFixed(2)})`,
          opacity: (isDancing ? 0.85 : shadowOpacity).toFixed(2),
          backgroundColor: isListening ? 'var(--accent-color)' : isOpen || isPlaying ? 'var(--accent-soft)' : 'rgba(0,0,0,0.8)',
        }}
        className="pointer-events-none mx-auto h-2.5 w-12 rounded-full blur-md transition-colors"
      />

      {/* Thought / Status Bubble */}
      {(isThinking || isSearching || Boolean(statusText)) && !isListening && (
        <div
          aria-live="polite"
          className={`pointer-events-none absolute z-50 flex flex-col ${
            nearRightHalf ? 'right-0 items-end' : 'left-0 items-start'
          }`}
          style={
            nearTopEdge
              ? { top: `calc(100% + 10px - ${Math.round(yFromFloor)}px)` }
              : { bottom: `${Math.round(yFromFloor) + effectiveHeight + 12}px` }
          }
        >
          <div
            style={{ maxWidth: `${Math.round(statusBubbleMaxW)}px` }}
            className="flex items-center gap-2 rounded-2xl border border-white/[0.12] bg-[#19191F] px-3.5 py-2 text-xs font-medium text-[#F4F1F2] shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
          >
            {statusText ? (
              <span className="line-clamp-2 leading-snug break-words [overflow-wrap:anywhere]">{statusText}</span>
            ) : isSearching ? (
              <>
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent-color)]" aria-hidden="true" />
                <span className="whitespace-nowrap">Searching…</span>
              </>
            ) : (
              <>
                <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)] [animation-delay:-0.25s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)] [animation-delay:-0.12s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)]" />
                </span>
                <span className="whitespace-nowrap">Thinking…</span>
              </>
            )}
          </div>
          {!nearTopEdge && (
            <div className={`mt-1 flex flex-col gap-1 ${nearRightHalf ? 'mr-4 items-end' : 'ml-4 items-start'}`}>
              <span className="block h-2.5 w-2.5 rounded-full border border-white/[0.1] bg-[#19191F] shadow-sm" />
              <span
                className={`block h-1.5 w-1.5 rounded-full border border-white/[0.1] bg-[#121217] shadow-sm ${
                  nearRightHalf ? 'mr-1' : 'ml-1'
                }`}
              />
            </div>
          )}
        </div>
      )}

      {/* Live Voice Transcript Bubble */}
      {isListening && (
        <div
          className="pointer-events-auto absolute z-50 rounded-2xl border border-[var(--accent-color)]/50 bg-[#121217] p-3 shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
          style={{
            left: `${Math.round(listenOffsetLeft)}px`,
            width: `${Math.round(listenBubbleW)}px`,
            ...(nearTopEdge
              ? { top: `calc(100% + 12px - ${Math.round(yFromFloor)}px)` }
              : { bottom: `${Math.round(yFromFloor) + effectiveHeight + 16}px` }),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-color)]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-color)]" />
              Listening…
            </span>
          </div>

          <p className="mt-1.5 min-h-[20px] break-words text-xs leading-relaxed text-[#F4F1F2]">
            {liveTranscript.trim() || 'Speak your command now…'}
          </p>

          {(liveTranscript.trim() || silenceProgress > 0) && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.1]">
              <div
                className="h-full rounded-full bg-[var(--accent-color)] transition-[width] duration-75"
                style={{ width: `${Math.max(0, (1 - silenceProgress) * 100)}%` }}
              />
            </div>
          )}
          <p className="mt-1 font-mono text-[10px] text-[#A1A1AA] tabular-nums">
            {liveTranscript.trim()
              ? `Auto-sending in ${Math.max(1, Math.ceil((1 - silenceProgress) * 3))}s of silence`
              : silenceProgress > 0
              ? `Picking randomly in ${Math.max(1, Math.ceil((1 - silenceProgress) * 5))}s…`
              : 'Pause for 3s when done'}
          </p>
        </div>
      )}

      {/* Robot Body */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={
          isDancing
            ? 'Justice is dancing — tap to interrupt and chat'
            : isListening
            ? 'Justice is listening — tap to open'
            : isOpen
            ? 'Close Justice robot assistant'
            : 'Open Justice robot assistant'
        }
        aria-expanded={isOpen}
        title={isDancing ? 'Disco mode! Tap or drag to stop' : 'Tap to chat · Drag & throw me!'}
        style={{
          transform: `translateY(${(-yFromFloor + floatY).toFixed(1)}px) rotate(${tiltAngle.toFixed(
            1
          )}deg) scale(${squash.sx.toFixed(2)}, ${squash.sy.toFixed(2)})`,
        }}
        className="pointer-events-auto relative -mt-3 flex touch-none cursor-grab flex-col items-center outline-none group active:cursor-grabbing"
      >
        {isListening && (
          <>
            <span className="pointer-events-none absolute top-4 h-16 w-16 animate-ping rounded-2xl border border-[var(--accent-color)]/50" />
            <span className="pointer-events-none absolute top-3 h-18 w-18 animate-pulse rounded-2xl border border-[var(--accent-color)]/30" />
          </>
        )}

        {/* Antenna Horns */}
        <div className="relative flex h-4.5 w-11 items-end justify-between px-0.5">
          <svg aria-hidden="true" viewBox="0 0 12 16" className="h-4 w-3 -mb-1" fill="none">
            <path
              d="M9 15C5 13 2.5 8.5 3.5 1.5C6 4.5 8.5 8 10.5 15"
              fill={isListening || isDancing ? 'var(--accent-color)' : '#26262F'}
              stroke={isListening || isDancing ? '#F18A48' : 'rgba(255,255,255,0.16)'}
              strokeWidth="0.9"
            />
          </svg>
          <span
            className={`mb-0.5 h-2 w-2 rounded-full border border-white/20 transition-all ${
              isListening
                ? 'scale-125 bg-[#F18A48]'
                : isDancing
                ? 'scale-125 bg-[var(--accent-color)] animate-pulse'
                : isArmed
                ? 'bg-[#34d399]'
                : isOpen || isPlaying || isSpeaking
                ? 'bg-[var(--accent-color)]'
                : 'bg-[var(--accent-soft)]'
            }`}
          />
          <svg aria-hidden="true" viewBox="0 0 12 16" className="h-4 w-3 -mb-1 -scale-x-100" fill="none">
            <path
              d="M9 15C5 13 2.5 8.5 3.5 1.5C6 4.5 8.5 8 10.5 15"
              fill={isListening || isDancing ? 'var(--accent-color)' : '#26262F'}
              stroke={isListening || isDancing ? '#F18A48' : 'rgba(255,255,255,0.16)'}
              strokeWidth="0.9"
            />
          </svg>
        </div>

        {/* Robot Head + Wings + 2x Dance Arms & Hands */}
        <div
          className={`relative flex h-13 w-13 items-center justify-center rounded-2xl border transition-colors ${
            isListening || isDancing
              ? 'border-[var(--accent-color)]/80 bg-gradient-to-b from-[#2A1419] to-[#0E090B] shadow-[0_12px_28px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(241,138,72,0.18)]'
              : 'border-white/[0.14] bg-gradient-to-b from-[#22222A] to-[#121217] shadow-[0_10px_28px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.1)]'
          }`}
        >
          {/* Flight Wings (hidden cleanly while arms come out in dance mode) */}
          {!isDancing && (
            <>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 26"
                style={{
                  transform: `rotate(${wingFlapDeg.toFixed(1)}deg) scale(${isFlying ? 1.08 : 0.86})`,
                  transformOrigin: '22px 14px',
                }}
                className="pointer-events-none absolute -left-[20px] top-1/2 -mt-3.5 h-6 w-5.5 transition-opacity"
                fill="none"
              >
                <path
                  d="M22 14C15 11 9 5 2 3C4 9 7 13 11 15C7 16 4 19 3 23C9 22 16 19 22 17Z"
                  fill={isFlying ? 'var(--accent-soft)' : '#1E1E26'}
                  stroke={isFlying ? '#F18A48' : 'rgba(255,255,255,0.18)'}
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M20 15C14 13 9 9 5 6"
                  stroke={isFlying ? 'var(--accent-color)' : 'rgba(255,255,255,0.1)'}
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </svg>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 26"
                style={{
                  transform: `rotate(${(-wingFlapDeg).toFixed(1)}deg) scale(${isFlying ? 1.08 : 0.86})`,
                  transformOrigin: '2px 14px',
                }}
                className="pointer-events-none absolute -right-[20px] top-1/2 -mt-3.5 h-6 w-5.5 transition-opacity"
                fill="none"
              >
                <g transform="translate(24 0) scale(-1 1)">
                  <path
                    d="M22 14C15 11 9 5 2 3C4 9 7 13 11 15C7 16 4 19 3 23C9 22 16 19 22 17Z"
                    fill={isFlying ? 'var(--accent-soft)' : '#1E1E26'}
                    stroke={isFlying ? '#F18A48' : 'rgba(255,255,255,0.18)'}
                    strokeWidth="1.1"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M20 15C14 13 9 9 5 6"
                    stroke={isFlying ? 'var(--accent-color)' : 'rgba(255,255,255,0.1)'}
                    strokeWidth="0.9"
                    strokeLinecap="round"
                  />
                </g>
              </svg>
            </>
          )}

          {/* Funny Double-Sized Arms & Waving Hands during 15s Disco Dance */}
          {isDancing && (
            <>
              <div
                aria-hidden="true"
                style={{
                  transform: `rotate(${leftArmWaveDeg.toFixed(1)}deg)`,
                  transformOrigin: 'right center',
                }}
                className="pointer-events-none absolute -left-[34px] top-1/2 -mt-2.5 flex items-center"
              >
                <div className="h-4.5 w-4.5 rounded-full border-2 border-[var(--accent-color)] bg-[#19191F] shadow-md" />
                <div className="-ml-0.5 h-2.5 w-5 rounded-full border border-white/20 bg-[var(--accent-soft)]" />
              </div>
              <div
                aria-hidden="true"
                style={{
                  transform: `rotate(${rightArmWaveDeg.toFixed(1)}deg)`,
                  transformOrigin: 'left center',
                }}
                className="pointer-events-none absolute -right-[34px] top-1/2 -mt-2.5 flex items-center"
              >
                <div className="-mr-0.5 h-2.5 w-5 rounded-full border border-white/20 bg-[var(--accent-soft)]" />
                <div className="h-4.5 w-4.5 rounded-full border-2 border-[var(--accent-color)] bg-[#19191F] shadow-md" />
              </div>
            </>
          )}

          {/* Side ear pods */}
          <span
            className={`absolute -left-1.5 top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-l-md transition-colors ${
              isListening || isDancing
                ? 'bg-[var(--accent-color)]'
                : 'bg-[var(--accent-soft)] group-hover:bg-[var(--accent-color)]'
            }`}
          />
          <span
            className={`absolute -right-1.5 top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-r-md transition-colors ${
              isListening || isDancing
                ? 'bg-[var(--accent-color)]'
                : 'bg-[var(--accent-soft)] group-hover:bg-[var(--accent-color)]'
            }`}
          />

          {/* Visor screen */}
          <div
            className={`flex h-8 w-10 flex-col items-center justify-center gap-1 rounded-xl border bg-[#09090C] shadow-inner transition-colors ${
              isListening || isDancing ? 'border-[var(--accent-color)]/75' : 'border-white/[0.1]'
            }`}
          >
            {isListening ? (
              <Mic className="h-5 w-5 animate-pulse text-[var(--accent-color)]" aria-hidden="true" />
            ) : isBouncedFace ? (
              <div className="flex items-center gap-1.5 font-mono text-xs font-black leading-none text-[var(--accent-color)]">
                <span>&gt;</span>
                <span>&lt;</span>
              </div>
            ) : isDancing ? (
              /* Cheeky happy disco eyes + grin */
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-2 font-mono text-[11px] font-black leading-none text-[var(--accent-color)]">
                  <span>^</span>
                  <span>^</span>
                </div>
                <span className="block h-1.5 w-3.5 rounded-b-full bg-[var(--accent-color)]" />
              </div>
            ) : isThrown || dragging ? (
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="block h-2.5 w-2.5 rounded-full border-2 border-[var(--accent-color)]" />
                  <span className="block h-2.5 w-2.5 rounded-full border-2 border-[var(--accent-color)]" />
                </div>
                <span className="block h-1 w-1 rounded-full bg-[#F18A48]" />
              </div>
            ) : isSearching ? (
              <Search className="h-4.5 w-4.5 animate-pulse text-[var(--accent-color)]" aria-hidden="true" />
            ) : isThinking ? (
              <div className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)] [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)] [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent-color)]" />
              </div>
            ) : isSpeaking ? (
              <div className="flex h-5 items-center gap-0.5">
                {[0.5, 1, 0.7, 0.9, 0.45].map((m, i) => (
                  <span
                    key={i}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      i === 2 ? 'bg-[#F18A48]' : 'bg-[var(--accent-color)]'
                    }`}
                    style={{ height: `${Math.max(4, Math.round((4 + eqPulse * 14) * m))}px` }}
                  />
                ))}
              </div>
            ) : (
              <>
                <div
                  className="flex items-center gap-2 transition-transform duration-150"
                  style={{ transform: `translateX(${eyeShiftX}px)` }}
                >
                  <span
                    className="block w-2 rounded-full bg-[var(--accent-color)] transition-all duration-100"
                    style={{
                      height: blink ? '2px' : isPlaying ? `${6 + eqPulse * 4}px` : '8px',
                    }}
                  />
                  <span
                    className="block w-2 rounded-full bg-[var(--accent-color)] transition-all duration-100"
                    style={{
                      height: blink ? '2px' : isPlaying ? `${6 + (1 - eqPulse) * 4}px` : '8px',
                    }}
                  />
                </div>
                <span
                  className={`h-0.5 rounded-full transition-all ${
                    isOpen
                      ? 'w-3.5 bg-[#F4F1F2]'
                      : 'w-2.5 bg-[var(--accent-soft)] group-hover:w-3.5 group-hover:bg-[var(--accent-color)]'
                  }`}
                />
              </>
            )}
          </div>

          {isArmed && (
            <span
              title="Listening for your wake phrases"
              className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#09090C] bg-emerald-500 text-white shadow-md"
            >
              <Mic className="h-2.5 w-2.5" aria-hidden="true" />
            </span>
          )}
        </div>

        {/* Mechanical Legs & Feet — Doubles in size (2x) during 15s Funny Dance! */}
        <div
          className={`mt-0.5 flex items-start transition-all duration-200 ${
            isDancing ? 'gap-3.5' : 'gap-3'
          }`}
        >
          <div
            style={{
              transform: `translateY(${leftFootY.toFixed(1)}px) rotate(${leftFootRot.toFixed(1)}deg)`,
              transformOrigin: 'top center',
            }}
            className="flex flex-col items-center"
          >
            {isDancing && (
              <span className="block h-5 w-2.5 rounded-sm border border-white/[0.16] bg-[var(--accent-soft)]" />
            )}
            <span
              className={`block rounded-b-md rounded-t-sm border transition-all duration-200 ${
                isDancing
                  ? 'h-4 w-6 border-[var(--accent-color)]/70 bg-[#19191F]'
                  : 'h-2 w-3.5 border-white/[0.14] bg-[#19191F]'
              }`}
            />
          </div>
          <div
            style={{
              transform: `translateY(${rightFootY.toFixed(1)}px) rotate(${rightFootRot.toFixed(1)}deg)`,
              transformOrigin: 'top center',
            }}
            className="flex flex-col items-center"
          >
            {isDancing && (
              <span className="block h-5 w-2.5 rounded-sm border border-white/[0.16] bg-[var(--accent-soft)]" />
            )}
            <span
              className={`block rounded-b-md rounded-t-sm border transition-all duration-200 ${
                isDancing
                  ? 'h-4 w-6 border-[var(--accent-color)]/70 bg-[#19191F]'
                  : 'h-2 w-3.5 border-white/[0.14] bg-[#19191F]'
              }`}
            />
          </div>
        </div>
      </button>
    </div>
  );
}
