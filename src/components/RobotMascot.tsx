import { Mic, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { VoiceMode } from '../hooks/useWakeWordVoice';
import { playBounceSound, playThrowSound } from '../lib/voiceAssistant';

interface RobotMascotProps {
  isOpen: boolean;
  isPlaying: boolean;
  hasBottomPlayer: boolean;
  walkingEnabled: boolean;
  dynamicMode?: boolean;
  voiceMode: VoiceMode;
  liveTranscript: string;
  silenceProgress: number;
  statusText?: string | null;
  onTap: () => void;
  onPositionChange?: (xPx: number) => void;
}

const GRAVITY = 2100; // px/s^2 downward
const FLOOR_BOUNCE = 0.52;
const WALL_BOUNCE = 0.62;
const FLOOR_FRICTION = 0.78;
const ROBOT_WIDTH = 60;
const ROBOT_HEIGHT = 76;

let cachedSafeBottom: number | null = null;
function getSafeAreaBottomPx(): number {
  if (typeof document === 'undefined' || !document.body) return 0;
  if (cachedSafeBottom !== null) return cachedSafeBottom;
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden;';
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
  // MobileBottomNav (56px + safeBottom) + MiniPlayer (58px) + breathing room
  return hasBottomPlayer ? 124 + safeBottom : 66 + safeBottom;
}

export function RobotMascot({
  isOpen,
  isPlaying,
  hasBottomPlayer,
  walkingEnabled,
  dynamicMode = true,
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
  // yFromFloor: 0 = resting on bottom floor above player/nav, >0 = airborne height upward!
  const [yFromFloor, setYFromFloor] = useState(0);
  const [facing, setFacing] = useState<-1 | 1>(-1);
  const [isWalking, setIsWalking] = useState(false);
  const [isAirborne, setIsAirborne] = useState(false);
  const [isTilted, setIsTilted] = useState(false);
  const [blink, setBlink] = useState(false);
  const [hop, setHop] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [stepPhase, setStepPhase] = useState(0);
  const [wingPhase, setWingPhase] = useState(0);
  const [floatPhase, setFloatPhase] = useState(0);
  const [tiltAngle, setTiltAngle] = useState(0);
  const [squash, setSquash] = useState({ sx: 1, sy: 1 });
  const [isBouncedFace, setIsBouncedFace] = useState(false);

  const xRef = useRef(x);
  const yRef = useRef(yFromFloor);
  const vxRef = useRef(0);
  const vyRef = useRef(0); // positive = upward, negative = downward
  const airborneRef = useRef(false);
  const targetXRef = useRef<number | null>(null);
  const tiltGammaRef = useRef(0);
  const squashTimerRef = useRef(0);
  const bounceFaceTimerRef = useRef(0);
  const hasBottomRef = useRef(hasBottomPlayer);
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
  const pauseUntilRef = useRef(Date.now() + 1800);

  xRef.current = x;
  yRef.current = yFromFloor;

  const getBounds = () => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const h = typeof window !== 'undefined' ? window.innerHeight : 768;
    const floorOffset = getFloorOffsetPx(hasBottomRef.current);
    const minX = w >= 768 ? 256 : 12;
    const maxX = Math.max(minX + 40, w - ROBOT_WIDTH - 12);
    const maxY = Math.max(120, h - floorOffset - ROBOT_HEIGHT - 16);
    return { minX, maxX, maxY, floorOffset };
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

  // Listen to device tilt sensors only while Dynamic mode is on
  useEffect(() => {
    if (!dynamicMode) {
      tiltGammaRef.current = 0;
      setIsTilted(false);
      return;
    }
    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (typeof event.gamma !== 'number' || Number.isNaN(event.gamma)) return;
      tiltGammaRef.current = Math.max(-45, Math.min(45, event.gamma));
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [dynamicMode]);

  // Reset airborne state cleanly if Dynamic mode is switched off
  useEffect(() => {
    if (dynamicMode) return;
    dragRef.current.active = false;
    airborneRef.current = false;
    vxRef.current = 0;
    vyRef.current = 0;
    setDragging(false);
    setIsAirborne(false);
    setYFromFloor(0);
    setTiltAngle(0);
    setSquash({ sx: 1, sy: 1 });
  }, [dynamicMode]);

  // Gentle celebratory hop when waking into listening mode (Dynamic mode only)
  useEffect(() => {
    if (dynamicMode && voiceMode === 'listening' && !dragRef.current.active && yRef.current === 0) {
      vyRef.current = 380;
      airborneRef.current = true;
      setIsAirborne(true);
      setSquash({ sx: 0.88, sy: 1.16 });
      squashTimerRef.current = 0.12;
    }
  }, [dynamicMode, voiceMode]);

  // Periodic cute blinking and occasional playful hop
  useEffect(() => {
    const blinkTimer = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 140);
      if (
        dynamicMode &&
        Math.random() < 0.13 &&
        !isOpen &&
        !dragging &&
        !airborneRef.current &&
        voiceMode !== 'listening'
      ) {
        setHop(true);
        window.setTimeout(() => setHop(false), 420);
      }
    }, 3200);
    return () => window.clearInterval(blinkTimer);
  }, [dynamicMode, isOpen, dragging, voiceMode]);

  // Unified physics & animation loop: float bob, 2D throw gravity + bounce, tilt slide, random walking, wing flap
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      setFloatPhase((p) =>
        p + dt * (voiceMode === 'listening' || voiceMode === 'speaking' ? 4.2 : isPlaying ? 3.2 : 1.8)
      );

      // Advance wing flap smoothly whenever airborne, dragging, or hopping upward
      const movingUpOrFlying =
        dragRef.current.active || airborneRef.current || yRef.current > 1 || vyRef.current > 12;
      if (movingUpOrFlying) {
        setWingPhase((p) => p + dt * (vyRef.current > 60 || dragRef.current.active ? 26 : 19));
      } else {
        setWingPhase(0);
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
        setIsWalking(false);
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const { minX, maxX, maxY } = getBounds();

      // 1) Gravity / airborne projectile physics when thrown or hopping (Dynamic mode only)
      if (dynamicMode && (airborneRef.current || yRef.current > 0 || Math.abs(vyRef.current) > 4)) {
        let nx = xRef.current;
        let ny = yRef.current;
        let nvx = vxRef.current;
        let nvy = vyRef.current;

        nvy -= GRAVITY * dt;
        nx += nvx * dt;
        ny += nvy * dt;

        // Subtle air drag
        nvx *= Math.pow(0.96, dt * 60);

        // Left / right walls bounce
        if (nx <= minX) {
          nx = minX;
          nvx = Math.abs(nvx) * WALL_BOUNCE;
          triggerSquash(Math.min(0.85, Math.abs(nvx) / 480), Math.abs(nvx) > 95);
        } else if (nx >= maxX) {
          nx = maxX;
          nvx = -Math.abs(nvx) * WALL_BOUNCE;
          triggerSquash(Math.min(0.85, Math.abs(nvx) / 480), Math.abs(nvx) > 95);
        }

        // Ceiling bounce
        if (ny >= maxY) {
          ny = maxY;
          nvy = -Math.abs(nvy) * 0.5;
          triggerSquash(Math.min(0.8, Math.abs(nvy) / 650), Math.abs(nvy) > 100);
        }

        // Floor bounce with realistic squash-and-stretch + soft boing sound!
        if (ny <= 0) {
          ny = 0;
          const impactSpeed = Math.abs(nvy);
          if (impactSpeed > 145) {
            nvy = impactSpeed * FLOOR_BOUNCE;
            nvx *= FLOOR_FRICTION;
            triggerSquash(Math.min(1.15, impactSpeed / 700), true);
          } else {
            // Settled on floor!
            nvy = 0;
            nvx *= 0.6;
            if (Math.abs(nvx) < 12) nvx = 0;
            airborneRef.current = false;
            setIsAirborne(false);
            if (impactSpeed > 65) triggerSquash(0.45, true);
            pauseUntilRef.current = Date.now() + 1400;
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
        setIsWalking(false);
        setStepPhase((p) => p + dt * 18); // cute kicking feet mid-air!
      } else {
        // 2) Grounded on floor — check tilt sensor or autonomous wandering
        const shouldStandStill = isOpen || voiceMode === 'listening' || voiceMode === 'thinking';
        const gamma = dynamicMode ? tiltGammaRef.current : 0;

        if (!shouldStandStill && walkingEnabled && Math.abs(gamma) > 8) {
          setIsTilted(true);
          const accel = gamma * 4.2;
          vxRef.current = Math.max(-120, Math.min(120, vxRef.current * 0.92 + accel * dt));
          const next = Math.max(minX, Math.min(maxX, xRef.current + vxRef.current * dt));
          if (next === minX || next === maxX) vxRef.current *= -0.3;
          xRef.current = next;
          setX(next);
          onPositionChange?.(next);
          setFacing(gamma >= 0 ? 1 : -1);
          setTiltAngle(Math.max(-11, Math.min(11, gamma * 0.25)));
          setIsWalking(Math.abs(vxRef.current) > 10);
          setStepPhase((p) => p + dt * 8);
        } else if (!shouldStandStill && walkingEnabled) {
          setIsTilted(false);
          setTiltAngle(0);
          vxRef.current *= 0.85;

          const curTime = Date.now();
          if (targetXRef.current === null) {
            if (curTime > pauseUntilRef.current) {
              const span = maxX - minX;
              const pick = minX + Math.random() * span;
              targetXRef.current =
                Math.abs(pick - xRef.current) < 48
                  ? xRef.current > minX + span / 2
                    ? minX + 24
                    : maxX - 24
                  : pick;
            }
            setIsWalking(false);
          } else {
            const diff = targetXRef.current - xRef.current;
            const speed = 26;
            if (Math.abs(diff) <= speed * dt + 2) {
              xRef.current = targetXRef.current;
              setX(targetXRef.current);
              onPositionChange?.(targetXRef.current);
              targetXRef.current = null;
              setIsWalking(false);
              pauseUntilRef.current = curTime + 3200 + Math.random() * 4800;
            } else {
              const dir: -1 | 1 = diff > 0 ? 1 : -1;
              setFacing(dir);
              const next = Math.max(minX, Math.min(maxX, xRef.current + dir * speed * dt));
              xRef.current = next;
              setX(next);
              onPositionChange?.(next);
              setIsWalking(true);
              setStepPhase((p) => p + dt * 6.2);
            }
          }
        } else {
          setIsTilted(false);
          setIsWalking(false);
          setTiltAngle(0);
          vxRef.current *= 0.8;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [dynamicMode, walkingEnabled, isOpen, isPlaying, voiceMode, onPositionChange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dynamicMode) {
      onTap();
      return;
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
    airborneRef.current = false;
    setIsAirborne(false);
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
    // Dragging upward means negative clientY delta -> positive yFromFloor!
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

    // Subtle dangle tilt while holding/dragging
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

    // Calculate release throw velocity from recent pointer samples!
    let launchVx = 0;
    let launchVy = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const lastSample = samples[samples.length - 1];
      const dtS = (lastSample.t - first.t) / 1000;
      if (dtS > 0.012) {
        launchVx = (lastSample.cx - first.cx) / dtS;
        // Flip Y: dragging UP (negative delta clientY) = POSITIVE upward launchVy!
        launchVy = -(lastSample.cy - first.cy) / dtS;
      }
    }

    // Clamp max fling speeds for playful yet controllable physics
    vxRef.current = Math.max(-1300, Math.min(1300, launchVx));
    vyRef.current = Math.max(-900, Math.min(1500, launchVy));

    if (yRef.current > 1 || Math.abs(vyRef.current) > 40 || Math.abs(vxRef.current) > 40) {
      airborneRef.current = true;
      setIsAirborne(true);
      if (vyRef.current > 240) {
        playThrowSound();
      }
    }

    targetXRef.current = null;
    pauseUntilRef.current = Date.now() + 2200;
  };

  const isListening = voiceMode === 'listening';
  const isThinking = voiceMode === 'thinking';
  const isSearching = voiceMode === 'searching';
  const isSpeaking = voiceMode === 'speaking';
  const isArmed = voiceMode === 'armed';

  const isFlying = isAirborne || dragging || hop;
  const wingFlapDeg = isFlying ? Math.sin(wingPhase) * 34 - 8 : 16;

  const floatY =
    !dynamicMode
      ? 0
      : dragging || isAirborne
      ? 0
      : Math.sin(floatPhase) * (isListening ? 4.5 : isPlaying ? 5 : 3.5) + (hop ? -14 : 0);

  const leftFootY = isAirborne
    ? Math.sin(stepPhase) * 3 - 2
    : isWalking
    ? Math.max(0, Math.sin(stepPhase)) * -4
    : 0;
  const rightFootY = isAirborne
    ? Math.sin(stepPhase + Math.PI) * 3 - 2
    : isWalking
    ? Math.max(0, Math.sin(stepPhase + Math.PI)) * -4
    : 0;
  const leftFootRot = isAirborne
    ? Math.sin(stepPhase) * 24
    : isWalking
    ? Math.sin(stepPhase) * 18
    : 0;
  const rightFootRot = isAirborne
    ? Math.sin(stepPhase + Math.PI) * 24
    : isWalking
    ? Math.sin(stepPhase + Math.PI) * 18
    : 0;

  const eyeShiftX = isWalking || isTilted ? facing * 2.5 : 0;
  const eqPulse = isPlaying || isSpeaking ? Math.abs(Math.sin(floatPhase * 1.9)) : 0;

  const floorOffset = getFloorOffsetPx(hasBottomPlayer);
  const shadowScale = Math.max(0.28, 1 - yFromFloor / 420);
  const shadowOpacity = Math.max(0.12, 0.72 - yFromFloor / 460);

  // Place live speech & transcript bubbles strictly inside [12px, winW - 12px] so mobile never overflows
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
  const nearTopEdge = typeof window !== 'undefined' && floorOffset + yFromFloor + ROBOT_HEIGHT > window.innerHeight - 150;

  return (
    <div
      style={{
        left: `${Math.round(x)}px`,
        bottom: `${floorOffset}px`,
        width: `${ROBOT_WIDTH}px`,
      }}
      className="fixed z-40 pointer-events-none select-none"
    >
      {/* Dynamic ground shadow staying anchored on the floor beneath the robot! */}
      <div
        aria-hidden="true"
        style={{
          transform: `scaleX(${shadowScale.toFixed(2)})`,
          opacity: shadowOpacity.toFixed(2),
        }}
        className={`pointer-events-none mx-auto h-2.5 w-12 rounded-full blur-md transition-colors ${
          isListening ? 'bg-[#E34855]' : isOpen || isPlaying ? 'bg-[#761B2B]' : 'bg-black/80'
        }`}
      />

      {/* Comic Thought / Speech Cloud for Thinking, Searching, or Live Action Narration */}
      {(isThinking || isSearching || Boolean(statusText)) && !isListening && (
        <div
          aria-live="polite"
          className={`pointer-events-none absolute z-50 flex flex-col ${
            nearRightHalf ? 'right-0 items-end' : 'left-0 items-start'
          }`}
          style={
            nearTopEdge
              ? { top: `calc(100% + 10px - ${Math.round(yFromFloor)}px)` }
              : { bottom: `${Math.round(yFromFloor) + ROBOT_HEIGHT + 12}px` }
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
                <Search className="h-3.5 w-3.5 shrink-0 text-[#E34855]" aria-hidden="true" />
                <span className="whitespace-nowrap">Searching…</span>
              </>
            ) : (
              <>
                <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855] [animation-delay:-0.25s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855] [animation-delay:-0.12s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855]" />
                </span>
                <span className="whitespace-nowrap">Thinking…</span>
              </>
            )}
          </div>
          {/* Little floating thought-cloud puff trail leading to the robot head */}
          {!nearTopEdge && (
            <div className={`mt-1 flex flex-col gap-1 ${nearRightHalf ? 'mr-4 items-end' : 'ml-4 items-start'}`}>
              <span className="block h-2.5 w-2.5 rounded-full border border-white/[0.1] bg-[#19191F] shadow-sm" />
              <span className={`block h-1.5 w-1.5 rounded-full border border-white/[0.1] bg-[#121217] shadow-sm ${nearRightHalf ? 'mr-1' : 'ml-1'}`} />
            </div>
          )}
        </div>
      )}

      {/* Live Voice Transcript Bubble when a wake phrase activates listening */}
      {isListening && (
        <div
          className="pointer-events-auto absolute z-50 rounded-2xl border border-[#E34855]/50 bg-[#121217] p-3 shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
          style={{
            left: `${Math.round(listenOffsetLeft)}px`,
            width: `${Math.round(listenBubbleW)}px`,
            ...(nearTopEdge
              ? { top: `calc(100% + 12px - ${Math.round(yFromFloor)}px)` }
              : { bottom: `${Math.round(yFromFloor) + ROBOT_HEIGHT + 16}px` }),
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E34855]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#E34855]" />
              Listening…
            </span>
          </div>

          <p className="mt-1.5 min-h-[20px] break-words text-xs leading-relaxed text-[#F4F1F2]">
            {liveTranscript.trim() || 'Speak your command now…'}
          </p>

          {(liveTranscript.trim() || silenceProgress > 0) && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.1]">
              <div
                className="h-full rounded-full bg-[#E34855] transition-[width] duration-75"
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
          isListening
            ? 'Justice is listening — tap to open'
            : isOpen
            ? 'Close Justice robot assistant'
            : 'Open Justice robot assistant'
        }
        aria-expanded={isOpen}
        title={dynamicMode ? 'Tap to chat · Drag & throw me up!' : 'Tap to chat with Justice'}
        style={{
          transform: `translateY(${(-yFromFloor + floatY).toFixed(1)}px) rotate(${tiltAngle.toFixed(1)}deg) scale(${squash.sx.toFixed(2)}, ${squash.sy.toFixed(2)})`,
        }}
        className={`pointer-events-auto relative -mt-3 flex flex-col items-center outline-none group ${
          dynamicMode ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
      >
        {/* Expanding crimson mic sound waves when listening */}
        {isListening && (
          <>
            <span className="pointer-events-none absolute top-4 h-16 w-16 animate-ping rounded-2xl border border-[#E34855]/50" />
            <span className="pointer-events-none absolute top-3 h-18 w-18 animate-pulse rounded-2xl border border-[#E34855]/30" />
          </>
        )}

        {/* Twin horn-like antenna silhouette with signal node */}
        <div className="relative flex h-4.5 w-11 items-end justify-between px-0.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 12 16"
            className="h-4 w-3 -mb-1"
            fill="none"
          >
            <path
              d="M9 15C5 13 2.5 8.5 3.5 1.5C6 4.5 8.5 8 10.5 15"
              fill={isListening ? '#E34855' : '#26262F'}
              stroke={isListening ? '#F18A48' : 'rgba(255,255,255,0.16)'}
              strokeWidth="0.9"
            />
          </svg>
          <span
            className={`mb-0.5 h-2 w-2 rounded-full border border-white/20 transition-all ${
              isListening
                ? 'scale-125 bg-[#F18A48]'
                : isArmed
                ? 'bg-[#34d399]'
                : isOpen || isPlaying || isSpeaking
                ? 'bg-[#E34855]'
                : 'bg-[#761B2B]'
            }`}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 12 16"
            className="h-4 w-3 -mb-1 -scale-x-100"
            fill="none"
          >
            <path
              d="M9 15C5 13 2.5 8.5 3.5 1.5C6 4.5 8.5 8 10.5 15"
              fill={isListening ? '#E34855' : '#26262F'}
              stroke={isListening ? '#F18A48' : 'rgba(255,255,255,0.16)'}
              strokeWidth="0.9"
            />
          </svg>
        </div>

        {/* Dark Metal Infernal Robot Head with Animated Flight Wings */}
        <div
          className={`relative flex h-13 w-13 items-center justify-center rounded-2xl border transition-colors ${
            isListening
              ? 'border-[#E34855]/80 bg-gradient-to-b from-[#2A1419] to-[#0E090B] shadow-[0_12px_28px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(241,138,72,0.18)]'
              : 'border-white/[0.14] bg-gradient-to-b from-[#22222A] to-[#121217] shadow-[0_10px_28px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.1)]'
          }`}
        >
          {/* Left & Right animated robot wings (flap dynamically during flight/upward motion) */}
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
              fill={isFlying ? '#761B2B' : '#1E1E26'}
              stroke={isFlying ? '#F18A48' : 'rgba(255,255,255,0.18)'}
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <path
              d="M20 15C14 13 9 9 5 6"
              stroke={isFlying ? '#E34855' : 'rgba(255,255,255,0.1)'}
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
                fill={isFlying ? '#761B2B' : '#1E1E26'}
                stroke={isFlying ? '#F18A48' : 'rgba(255,255,255,0.18)'}
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
              <path
                d="M20 15C14 13 9 9 5 6"
                stroke={isFlying ? '#E34855' : 'rgba(255,255,255,0.1)'}
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            </g>
          </svg>

          {/* Side ear pods with subtle ember core when listening */}
          <span
            className={`absolute -left-1.5 top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-l-md transition-colors ${
              isListening ? 'bg-[#F18A48]' : 'bg-[#761B2B] group-hover:bg-[#E34855]'
            }`}
          />
          <span
            className={`absolute -right-1.5 top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-r-md transition-colors ${
              isListening ? 'bg-[#F18A48]' : 'bg-[#761B2B] group-hover:bg-[#E34855]'
            }`}
          />

          {/* Visor screen */}
          <div
            className={`flex h-8 w-10 flex-col items-center justify-center gap-1 rounded-xl border bg-[#09090C] shadow-inner transition-colors ${
              isListening ? 'border-[#E34855]/75' : 'border-white/[0.1]'
            }`}
          >
            {isListening ? (
              <Mic className="h-5 w-5 animate-pulse text-[#E34855]" aria-hidden="true" />
            ) : isBouncedFace ? (
              /* Squished > < impact face on bounce */
              <div className="flex items-center gap-1.5 font-mono text-xs font-black leading-none text-[#E34855]">
                <span>&gt;</span>
                <span>&lt;</span>
              </div>
            ) : isAirborne || dragging ? (
              /* Surprised O O flying/dragged face */
              <div className="flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="block h-2.5 w-2.5 rounded-full border-2 border-[#E34855]" />
                  <span className="block h-2.5 w-2.5 rounded-full border-2 border-[#E34855]" />
                </div>
                <span className="block h-1 w-1 rounded-full bg-[#F18A48]" />
              </div>
            ) : isSearching ? (
              <Search className="h-4.5 w-4.5 animate-pulse text-[#E34855]" aria-hidden="true" />
            ) : isThinking ? (
              <div className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855] [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855] [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E34855]" />
              </div>
            ) : isSpeaking ? (
              <div className="flex h-5 items-center gap-0.5">
                {[0.5, 1, 0.7, 0.9, 0.45].map((m, i) => (
                  <span
                    key={i}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      i === 2 ? 'bg-[#F18A48]' : 'bg-[#E34855]'
                    }`}
                    style={{ height: `${Math.max(4, Math.round((4 + eqPulse * 14) * m))}px` }}
                  />
                ))}
              </div>
            ) : (
              <>
                {/* Expressive Crimson Eyes */}
                <div
                  className="flex items-center gap-2 transition-transform duration-150"
                  style={{ transform: `translateX(${eyeShiftX}px)` }}
                >
                  <span
                    className="block w-2 rounded-full bg-[#E34855] transition-all duration-100"
                    style={{
                      height: blink ? '2px' : isPlaying ? `${6 + eqPulse * 4}px` : '8px',
                    }}
                  />
                  <span
                    className="block w-2 rounded-full bg-[#E34855] transition-all duration-100"
                    style={{
                      height: blink ? '2px' : isPlaying ? `${6 + (1 - eqPulse) * 4}px` : '8px',
                    }}
                  />
                </div>

                {/* Minimal mouth slit */}
                <span
                  className={`h-0.5 rounded-full transition-all ${
                    isOpen
                      ? 'w-3.5 bg-[#F4F1F2]'
                      : 'w-2.5 bg-[#761B2B] group-hover:w-3.5 group-hover:bg-[#E34855]'
                  }`}
                />
              </>
            )}
          </div>

          {/* Subtle green badge dot when always-on wake words are armed */}
          {isArmed && (
            <span
              title="Listening for your wake phrases"
              className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#09090C] bg-emerald-500 text-white shadow-md"
            >
              <Mic className="h-2.5 w-2.5" aria-hidden="true" />
            </span>
          )}
        </div>

        {/* Mechanical Feet */}
        <div className="mt-0.5 flex items-center gap-3">
          <span
            className="block h-2 w-3.5 rounded-b-md rounded-t-sm border border-white/[0.14] bg-[#19191F]"
            style={{ transform: `translateY(${leftFootY.toFixed(1)}px) rotate(${leftFootRot.toFixed(1)}deg)` }}
          />
          <span
            className="block h-2 w-3.5 rounded-b-md rounded-t-sm border border-white/[0.14] bg-[#19191F]"
            style={{ transform: `translateY(${rightFootY.toFixed(1)}px) rotate(${rightFootRot.toFixed(1)}deg)` }}
          />
        </div>
      </button>
    </div>
  );
}
