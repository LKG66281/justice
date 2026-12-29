import { Mic, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VoiceMode } from '../hooks/useWakeWordVoice';
import type { RobotMood } from '../lib/moodPrompts';
import { playBounceSound, playThrowSound } from '../lib/voiceAssistant';

type RobotMode = 'normal' | 'dance' | 'dynamic';
type CreatureKind = 'crow' | 'hound' | 'bat';
type WeaponKind = 'bolt' | 'arc';

interface SpawnedCreature {
  id: number;
  kind: CreatureKind;
  x: number;
  y: number; // px from bottom floor upward
  vx: number;
  vy: number;
  facing: -1 | 1;
  flapPhase: number;
  hp: number;
  hitFlash: number;
  dead: boolean;
}

interface Spark {
  x: number;
  y: number; // viewport top-left coords
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ActiveShot {
  kind: WeaponKind;
  fromX: number;
  fromY: number; // viewport top-left
  toX: number;
  toY: number;
  progress: number; // 0..1
  color: string;
}

interface RobotMascotProps {
  isOpen: boolean;
  isPlaying: boolean;
  hasBottomPlayer: boolean;
  robotMode?: RobotMode;
  dynamicMode?: boolean;
  mood?: RobotMood;
  danceNonce?: number;
  voiceMode: VoiceMode;
  liveTranscript: string;
  silenceProgress: number;
  statusText?: string | null;
  onTap: () => void;
  onPositionChange?: (xPx: number) => void;
}

const GRAVITY = 2100;
const FLOOR_BOUNCE = 0.5;
const WALL_BOUNCE = 0.6;
const FLOOR_FRICTION = 0.78;
const ROBOT_WIDTH = 68;
const ROBOT_HEIGHT = 76;
const DANCE_DURATION_MS = 14000;
const DANCE_STYLES_COUNT = 5;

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
    return hasBottomPlayer ? 84 : 20;
  }
  const safeBottom = getSafeAreaBottomPx();
  return hasBottomPlayer ? 124 + safeBottom : 68 + safeBottom;
}

/** Crisp pixel-art hostile creature sprites for Dynamic Mode fights */
function PixelCreatureSprite({ kind, flap }: { kind: CreatureKind; flap: boolean }) {
  if (kind === 'crow') {
    return (
      <svg viewBox="0 0 18 14" width="38" height="30" className="pixelated" shapeRendering="crispEdges" aria-hidden="true">
        {/* Wings */}
        {flap ? (
          <>
            <rect x="2" y="1" width="5" height="3" fill="#16161C" />
            <rect x="4" y="3" width="4" height="3" fill="#2C2C36" />
            <rect x="11" y="1" width="5" height="3" fill="#16161C" />
            <rect x="10" y="3" width="4" height="3" fill="#2C2C36" />
          </>
        ) : (
          <>
            <rect x="1" y="7" width="6" height="3" fill="#16161C" />
            <rect x="3" y="5" width="5" height="3" fill="#2C2C36" />
            <rect x="11" y="7" width="6" height="3" fill="#16161C" />
            <rect x="10" y="5" width="5" height="3" fill="#2C2C36" />
          </>
        )}
        {/* Body */}
        <rect x="6" y="4" width="6" height="6" fill="#16161C" />
        <rect x="7" y="5" width="4" height="4" fill="#2C2C36" />
        {/* Beak */}
        <rect x="12" y="5" width="4" height="2" fill="#FF5533" />
        <rect x="14" y="7" width="2" height="1" fill="#FF7B54" />
        {/* Glowing crimson eye */}
        <rect x="10" y="5" width="2" height="2" fill="#FF2A3B" />
        {/* Tail */}
        <rect x="3" y="8" width="3" height="2" fill="#16161C" />
      </svg>
    );
  }
  if (kind === 'hound') {
    return (
      <svg viewBox="0 0 20 14" width="44" height="31" className="pixelated" shapeRendering="crispEdges" aria-hidden="true">
        {/* Mechanical hound chassis */}
        <rect x="3" y="4" width="11" height="5" fill="#1F1F29" />
        <rect x="4" y="5" width="9" height="3" fill="#323242" />
        {/* Jagged ears & snout */}
        <rect x="12" y="1" width="2" height="3" fill="#FF2A3B" />
        <rect x="14" y="2" width="4" height="5" fill="#1F1F29" />
        <rect x="17" y="4" width="3" height="2" fill="#FF5533" />
        {/* Eye visor */}
        <rect x="15" y="3" width="2" height="1" fill="#FF2A3B" />
        {/* Crimson exhaust core */}
        <rect x="6" y="6" width="3" height="1" fill="#FF2A3B" />
        {/* Mechanical legs */}
        <rect x="4" y={flap ? '9' : '10'} width="2" height="3" fill="#47475A" />
        <rect x="7" y={flap ? '10' : '9'} width="2" height="3" fill="#2C2C36" />
        <rect x="11" y={flap ? '9' : '10'} width="2" height="3" fill="#47475A" />
        <rect x="13" y={flap ? '10' : '9'} width="2" height="3" fill="#2C2C36" />
        {/* Tail spark */}
        <rect x="0" y="3" width="3" height="2" fill="#FF5533" />
      </svg>
    );
  }
  // Shadow Bat
  return (
    <svg viewBox="0 0 18 12" width="40" height="26" className="pixelated" shapeRendering="crispEdges" aria-hidden="true">
      {flap ? (
        <>
          <rect x="0" y="1" width="5" height="3" fill="#16161C" />
          <rect x="2" y="3" width="4" height="3" fill="#4A0E16" />
          <rect x="13" y="1" width="5" height="3" fill="#16161C" />
          <rect x="12" y="3" width="4" height="3" fill="#4A0E16" />
        </>
      ) : (
        <>
          <rect x="0" y="6" width="5" height="3" fill="#16161C" />
          <rect x="2" y="4" width="4" height="3" fill="#4A0E16" />
          <rect x="13" y="6" width="5" height="3" fill="#16161C" />
          <rect x="12" y="4" width="4" height="3" fill="#4A0E16" />
        </>
      )}
      <rect x="6" y="3" width="6" height="5" fill="#16161C" />
      <rect x="6" y="1" width="2" height="2" fill="#FF2A3B" />
      <rect x="10" y="1" width="2" height="2" fill="#FF2A3B" />
      {/* Glowing fangs & eyes */}
      <rect x="7" y="4" width="1" height="1" fill="#FF7B54" />
      <rect x="10" y="4" width="1" height="1" fill="#FF7B54" />
      <rect x="7" y="6" width="1" height="1" fill="#E6E6EE" />
      <rect x="10" y="6" width="1" height="1" fill="#E6E6EE" />
    </svg>
  );
}

/** Crisp pixel-art Demon Robot Sprite with 5 mood expressions, horns, armor, floating wings & arm cannon */
function DemonRobotPixelSprite({
  mood,
  voiceMode,
  isPlaying,
  isDancing,
  isVictory,
  isCharging,
  isBounced,
  isThrown,
  blink,
  eqPulse,
  wingFrame,
  scanOffset,
  facing,
  showCannon,
}: {
  mood: RobotMood;
  voiceMode: VoiceMode;
  isPlaying: boolean;
  isDancing: boolean;
  isVictory: boolean;
  isCharging: boolean;
  isBounced: boolean;
  isThrown: boolean;
  blink: boolean;
  eqPulse: number;
  wingFrame: 0 | 1;
  scanOffset: number;
  facing: -1 | 1;
  showCannon: boolean;
}) {
  const isListening = voiceMode === 'listening';
  const isSearching = voiceMode === 'searching';
  const isThinking = voiceMode === 'thinking';
  const isSpeaking = voiceMode === 'speaking';

  const hornGlow = isListening || isDancing || isCharging || isVictory || mood === 'intense';
  const eyeColor =
    isListening || isCharging
      ? '#FF2A3B'
      : mood === 'sad'
      ? '#7FA8D9'
      : mood === 'chill'
      ? '#FF7B54'
      : mood === 'happy' || isVictory
      ? '#FF7B54'
      : '#FF2A3B';

  const wingY = wingFrame === 0 ? -1 : 1;

  return (
    <svg
      viewBox="0 0 28 28"
      width="68"
      height="68"
      className="pixelated overflow-visible drop-shadow-[0_6px_12px_rgba(0,0,0,0.8)]"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Floating mechanical wing segments */}
      <g transform={`translate(0, ${wingY})`}>
        {/* Left wing */}
        <rect x="0" y="9" width="3" height="2" fill={hornGlow ? '#FF2A3B' : '#2C2C36'} />
        <rect x="2" y="10" width="3" height="3" fill="#16161C" />
        <rect x="1" y="13" width="3" height="2" fill="#FF5533" opacity={isPlaying || isDancing || isCharging ? 0.95 : 0.45} />
        {/* Right wing */}
        <rect x="25" y="9" width="3" height="2" fill={hornGlow ? '#FF2A3B' : '#2C2C36'} />
        <rect x="23" y="10" width="3" height="3" fill="#16161C" />
        <rect x="24" y="13" width="3" height="2" fill="#FF5533" opacity={isPlaying || isDancing || isCharging ? 0.95 : 0.45} />
      </g>

      {/* Sharp curved twin demon horns */}
      <rect x="7" y="1" width="2" height="2" fill="#FF5533" />
      <rect x="8" y="3" width="2" height="2" fill="#FF2A3B" />
      <rect x="9" y="5" width="2" height="2" fill={hornGlow ? '#FF2A3B' : '#4A0E16'} />

      <rect x="19" y="1" width="2" height="2" fill="#FF5533" />
      <rect x="18" y="3" width="2" height="2" fill="#FF2A3B" />
      <rect x="17" y="5" width="2" height="2" fill={hornGlow ? '#FF2A3B' : '#4A0E16'} />

      {/* Head armor outer frame */}
      <rect x="7" y="6" width="14" height="1" fill="#47475A" />
      <rect x="6" y="7" width="16" height="9" fill="#16161C" />
      <rect x="5" y="9" width="1" height="5" fill="#2C2C36" />
      <rect x="22" y="9" width="1" height="5" fill="#2C2C36" />
      {/* Crown crest jewel */}
      <rect x="13" y="6" width="2" height="1" fill={hornGlow ? '#FF7B54' : '#FF2A3B'} />
      {/* Armor corner rivets */}
      <rect x="6" y="7" width="1" height="1" fill="#7E7E90" />
      <rect x="21" y="7" width="1" height="1" fill="#7E7E90" />
      <rect x="6" y="15" width="1" height="1" fill="#FF2A3B" />
      <rect x="21" y="15" width="1" height="1" fill="#FF2A3B" />

      {/* Recessed Obsidian Visor Screen */}
      <rect x="7" y="8" width="14" height="7" fill="#0F0F12" />
      <rect x="7" y="8" width="14" height="1" fill={isCharging ? '#FF2A3B' : '#2C2C36'} opacity="0.65" />

      {/* Visor Expression Matrix */}
      {isListening ? (
        <>
          <rect x="13" y="9" width="2" height="4" fill="#FF2A3B" />
          <rect x="11" y="11" width="1" height="2" fill="#FF5533" />
          <rect x="16" y="11" width="1" height="2" fill="#FF5533" />
          <rect x="12" y="13" width="4" height="1" fill="#FF7B54" />
        </>
      ) : isBounced ? (
        <>
          {/* > < impact face */}
          <rect x="9" y="10" width="1" height="1" fill="#FF2A3B" />
          <rect x="10" y="11" width="1" height="1" fill="#FF7B54" />
          <rect x="9" y="12" width="1" height="1" fill="#FF2A3B" />
          <rect x="18" y="10" width="1" height="1" fill="#FF2A3B" />
          <rect x="17" y="11" width="1" height="1" fill="#FF7B54" />
          <rect x="18" y="12" width="1" height="1" fill="#FF2A3B" />
        </>
      ) : isThrown ? (
        <>
          {/* Surprised wide eyes */}
          <rect x="9" y="9" width="3" height="3" fill="#FF2A3B" />
          <rect x="10" y="10" width="1" height="1" fill="#0F0F12" />
          <rect x="16" y="9" width="3" height="3" fill="#FF2A3B" />
          <rect x="17" y="10" width="1" height="1" fill="#0F0F12" />
          <rect x="13" y="13" width="2" height="1" fill="#FF5533" />
        </>
      ) : isSearching || isThinking || mood === 'focused' ? (
        <>
          {/* Narrow scanning laser line sweeping left-to-right */}
          <rect x="8" y="11" width="12" height="1" fill="#2C2C36" />
          <rect x={8 + scanOffset} y="10" width="3" height="3" fill="#FF2A3B" />
          <rect x={9 + scanOffset} y="11" width="1" height="1" fill="#FF7B54" />
        </>
      ) : isSpeaking ? (
        <>
          {/* 5-bar pixel EQ mouth */}
          {[0.5, 1, 0.75, 0.9, 0.45].map((m, i) => {
            const h = Math.max(1, Math.min(5, Math.round((1 + eqPulse * 4) * m)));
            return (
              <rect
                key={i}
                x={9 + i * 2}
                y={14 - h}
                width="1"
                height={h}
                fill={i === 2 ? '#FF7B54' : '#FF2A3B'}
              />
            );
          })}
        </>
      ) : isDancing || isVictory || mood === 'happy' ? (
        <>
          {/* Happy / Upbeat: bright coral crescent eyes + coral grin */}
          <rect x="9" y="10" width="1" height="1" fill="#FF7B54" />
          <rect x="10" y="9" width="1" height="1" fill="#FF7B54" />
          <rect x="11" y="10" width="1" height="1" fill="#FF7B54" />

          <rect x="16" y="10" width="1" height="1" fill="#FF7B54" />
          <rect x="17" y="9" width="1" height="1" fill="#FF7B54" />
          <rect x="18" y="10" width="1" height="1" fill="#FF7B54" />

          <rect x="11" y="12" width="1" height="1" fill="#FF5533" />
          <rect x="12" y="13" width="4" height="1" fill="#FF7B54" />
          <rect x="16" y="12" width="1" height="1" fill="#FF5533" />
        </>
      ) : mood === 'intense' || isCharging ? (
        <>
          {/* Intense / Phonk / Metal: sharp slanted triangular crimson eyes + jagged grin + sparks */}
          <rect x="8" y="9" width="2" height="1" fill="#FF2A3B" />
          <rect x="9" y="10" width="3" height="1" fill="#FF2A3B" />
          <rect x="10" y="11" width="2" height="1" fill="#FF7B54" />

          <rect x="18" y="9" width="2" height="1" fill="#FF2A3B" />
          <rect x="16" y="10" width="3" height="1" fill="#FF2A3B" />
          <rect x="16" y="11" width="2" height="1" fill="#FF7B54" />

          {/* Jagged ember grin */}
          <rect x="10" y="13" width="1" height="1" fill="#FF5533" />
          <rect x="11" y="12" width="1" height="1" fill="#FF2A3B" />
          <rect x="12" y="13" width="1" height="1" fill="#FF7B54" />
          <rect x="13" y="12" width="2" height="1" fill="#FF2A3B" />
          <rect x="15" y="13" width="1" height="1" fill="#FF7B54" />
          <rect x="16" y="12" width="1" height="1" fill="#FF2A3B" />
          <rect x="17" y="13" width="1" height="1" fill="#FF5533" />
          {/* Overheat corner sparks */}
          <rect x="4" y="4" width="1" height="1" fill="#FF5533" />
          <rect x="23" y="5" width="1" height="1" fill="#FF7B54" />
        </>
      ) : mood === 'chill' ? (
        <>
          {/* Chill / Lo-Fi: half-lidded horizontal bars + soft pulse */}
          <rect x="8" y="10" width="4" height="1" fill="#FF5533" />
          <rect x="9" y="11" width="2" height="1" fill="#FF7B54" opacity={0.6 + eqPulse * 0.4} />
          <rect x="16" y="10" width="4" height="1" fill="#FF5533" />
          <rect x="17" y="11" width="2" height="1" fill="#FF7B54" opacity={0.6 + eqPulse * 0.4} />
          <rect x="12" y="13" width="4" height="1" fill="#7E7E90" />
        </>
      ) : mood === 'sad' ? (
        <>
          {/* Sad / Ambient: drooping diagonal eyes + dimmed blue-amber tint */}
          <rect x="9" y="10" width="2" height="1" fill="#6F95C4" />
          <rect x="8" y="11" width="2" height="1" fill="#6F95C4" />
          <rect x="17" y="10" width="2" height="1" fill="#6F95C4" />
          <rect x="18" y="11" width="2" height="1" fill="#6F95C4" />
          <rect x="12" y="13" width="4" height="1" fill="#5A6C85" />
          <rect x="11" y="14" width="1" height="1" fill="#5A6C85" />
          <rect x="16" y="14" width="1" height="1" fill="#5A6C85" />
        </>
      ) : (
        <>
          {/* Neutral demon stance: sharp glowing rectangular eyes + slit */}
          {blink ? (
            <>
              <rect x="9" y="11" width="3" height="1" fill={eyeColor} />
              <rect x="16" y="11" width="3" height="1" fill={eyeColor} />
            </>
          ) : (
            <>
              <rect x="9" y="9" width="3" height="3" fill={eyeColor} />
              <rect x="10" y="9" width="1" height="1" fill="#FF7B54" />
              <rect x="16" y="9" width="3" height="3" fill={eyeColor} />
              <rect x="17" y="9" width="1" height="1" fill="#FF7B54" />
            </>
          )}
          <rect x="12" y="13" width="4" height="1" fill="#4A0E16" />
          <rect x="13" y="13" width="2" height="1" fill="#FF5533" />
        </>
      )}

      {/* Torso armor chestplate */}
      <rect x="9" y="16" width="10" height="6" fill="#23232D" />
      <rect x="10" y="17" width="8" height="4" fill="#16161C" />
      {/* Crimson reactor core */}
      <rect x="12" y="18" width="4" height="2" fill={isCharging ? '#FF7B54' : '#FF2A3B'} />
      <rect x="13" y="18" width="2" height="1" fill="#E6E6EE" opacity="0.7" />
      {/* Shoulder plates */}
      <rect x="6" y="16" width="3" height="3" fill="#2C2C36" />
      <rect x="19" y="16" width="3" height="3" fill="#2C2C36" />
      <rect x="6" y="16" width="1" height="1" fill="#FF2A3B" />
      <rect x="21" y="16" width="1" height="1" fill="#FF2A3B" />

      {/* Pixel Arm Cannon during Dynamic combat */}
      {showCannon && (
        <g transform={facing === 1 ? 'translate(21, 17)' : 'translate(-1, 17)'}>
          <rect x="0" y="1" width="6" height="3" fill="#2C2C36" />
          <rect x="1" y="0" width="4" height="1" fill="#47475A" />
          <rect x={facing === 1 ? '5' : '0'} y="1" width="2" height="3" fill={isCharging ? '#FF7B54' : '#FF2A3B'} />
          {isCharging && (
            <rect x={facing === 1 ? '7' : '-3'} y="0" width="3" height="5" fill="#FF5533" opacity="0.85" />
          )}
        </g>
      )}

      {/* Armored legs & crimson boots */}
      <rect x="10" y="22" width="3" height="3" fill="#2C2C36" />
      <rect x="15" y="22" width="3" height="3" fill="#2C2C36" />
      <rect x="9" y="25" width="4" height="2" fill="#16161C" />
      <rect x="15" y="25" width="4" height="2" fill="#16161C" />
      <rect x="9" y="26" width="4" height="1" fill="#FF2A3B" />
      <rect x="15" y="26" width="4" height="1" fill="#FF2A3B" />
    </svg>
  );
}

export function RobotMascot({
  isOpen,
  isPlaying,
  hasBottomPlayer,
  robotMode,
  dynamicMode = true,
  mood = 'neutral',
  danceNonce = 0,
  voiceMode,
  liveTranscript,
  silenceProgress,
  statusText,
  onTap,
  onPositionChange,
}: RobotMascotProps) {
  const effectiveMode: RobotMode = robotMode ?? (dynamicMode ? 'dynamic' : 'normal');
  const isDynamic = effectiveMode === 'dynamic';
  const isDanceMode = effectiveMode === 'dance';

  const [x, setX] = useState(() =>
    typeof window !== 'undefined' ? Math.max(24, window.innerWidth - 110) : 280
  );
  const [yFromFloor, setYFromFloor] = useState(44);
  const [facing, setFacing] = useState<-1 | 1>(-1);
  const [isThrown, setIsThrown] = useState(false);
  const [tempDancing, setTempDancing] = useState(false);
  const [danceStyleIdx, setDanceStyleIdx] = useState(0);
  const [blink, setBlink] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [wingFrame, setWingFrame] = useState<0 | 1>(0);
  const [scanOffset, setScanOffset] = useState(0);
  const [floatPhase, setFloatPhase] = useState(0);
  const [tiltAngle, setTiltAngle] = useState(0);
  const [squash, setSquash] = useState({ sx: 1, sy: 1 });
  const [isBouncedFace, setIsBouncedFace] = useState(false);

  // Dynamic Mode combat state
  const [creature, setCreature] = useState<SpawnedCreature | null>(null);
  const [isCharging, setIsCharging] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const [shot, setShot] = useState<ActiveShot | null>(null);
  const [sparks, setSparks] = useState<Spark[]>([]);

  const isDancing = isDanceMode || tempDancing;

  const xRef = useRef(x);
  const yRef = useRef(yFromFloor);
  const vxRef = useRef(0);
  const vyRef = useRef(0);
  const thrownRef = useRef(false);
  const tempDancingRef = useRef(false);
  const danceEndTimerRef = useRef<number | null>(null);
  const cruiseTargetRef = useRef<{ x: number; y: number } | null>(null);
  const cruisePauseUntilRef = useRef(Date.now() + 900);
  const squashTimerRef = useRef(0);
  const bounceFaceTimerRef = useRef(0);
  const hasBottomRef = useRef(hasBottomPlayer);
  const handledDanceNonceRef = useRef(danceNonce);
  const modeRef = useRef<RobotMode>(effectiveMode);
  const creatureRef = useRef<SpawnedCreature | null>(null);
  const nextCombatAtRef = useRef<number>(Date.now() + 6500);
  const chargeTimerRef = useRef<number | null>(null);
  const victoryTimerRef = useRef<number | null>(null);
  const shotClearRef = useRef<number | null>(null);
  const creatureIdRef = useRef(1);
  const sparksRef = useRef<Spark[]>([]);

  xRef.current = x;
  yRef.current = yFromFloor;
  hasBottomRef.current = hasBottomPlayer;
  tempDancingRef.current = tempDancing;
  modeRef.current = effectiveMode;
  creatureRef.current = creature;
  sparksRef.current = sparks;

  const getBounds = () => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const h = typeof window !== 'undefined' ? window.innerHeight : 768;
    const floorOffset = getFloorOffsetPx(hasBottomRef.current);
    const minX = w >= 768 ? 256 : 12;
    const maxX = Math.max(minX + 40, w - ROBOT_WIDTH - 12);
    const maxY = Math.max(120, h - floorOffset - ROBOT_HEIGHT - 16);
    const maxCruiseY = Math.max(85, Math.min(maxY * 0.65, 290));
    return { minX, maxX, maxY, maxCruiseY, floorOffset, w, h };
  };

  const triggerSquash = (intensity = 1, withSound = false) => {
    const k = Math.max(0.3, Math.min(1.2, intensity));
    setSquash({ sx: 1 + 0.22 * k, sy: 1 - 0.2 * k });
    squashTimerRef.current = 0.14;
    if (withSound) {
      playBounceSound(k);
      if (k > 0.35) {
        setIsBouncedFace(true);
        bounceFaceTimerRef.current = 0.32;
      }
    }
  };

  const spawnBurst = useCallback((cx: number, cy: number, color = '#FF2A3B', count = 14) => {
    const created: Spark[] = [];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 70 + Math.random() * 160;
      created.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        color: i % 3 === 0 ? '#FF7B54' : i % 2 === 0 ? '#FF5533' : color,
        size: i % 2 === 0 ? 5 : 4,
      });
    }
    setSparks((prev) => [...prev.slice(-30), ...created]);
  }, []);

  const clearCombatState = useCallback(() => {
    if (chargeTimerRef.current !== null) {
      window.clearTimeout(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
    if (victoryTimerRef.current !== null) {
      window.clearTimeout(victoryTimerRef.current);
      victoryTimerRef.current = null;
    }
    if (shotClearRef.current !== null) {
      window.clearTimeout(shotClearRef.current);
      shotClearRef.current = null;
    }
    creatureRef.current = null;
    setCreature(null);
    setIsCharging(false);
    setShot(null);
    setIsVictory(false);
  }, []);

  const stopTempDance = useCallback(() => {
    if (danceEndTimerRef.current !== null) {
      window.clearTimeout(danceEndTimerRef.current);
      danceEndTimerRef.current = null;
    }
    setTempDancing(false);
    setTiltAngle(0);
  }, []);

  const startDanceSequence = useCallback(() => {
    if (dragRef.current.active) return;
    clearCombatState();
    if (danceEndTimerRef.current !== null) {
      window.clearTimeout(danceEndTimerRef.current);
      danceEndTimerRef.current = null;
    }
    thrownRef.current = false;
    setIsThrown(false);
    vxRef.current = 0;
    vyRef.current = 0;
    yRef.current = 0;
    setYFromFloor(0);
    setDanceStyleIdx((prev) => (prev + 1) % DANCE_STYLES_COUNT);
    setTempDancing(true);
    danceEndTimerRef.current = window.setTimeout(() => {
      stopTempDance();
    }, DANCE_DURATION_MS);
  }, [clearCombatState, stopTempDance]);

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

  // External dance trigger ("dance", AI tool)
  useEffect(() => {
    if (danceNonce === handledDanceNonceRef.current) return;
    handledDanceNonceRef.current = danceNonce;
    startDanceSequence();
  }, [danceNonce, startDanceSequence]);

  // Rotate through all 5 choreographed dance loops while Dance Mode is active
  useEffect(() => {
    if (!isDancing) return;
    const id = window.setInterval(() => {
      setDanceStyleIdx((prev) => (prev + 1) % DANCE_STYLES_COUNT);
    }, 3400);
    return () => window.clearInterval(id);
  }, [isDancing]);

  // Anchor cleanly on floor when switching to Dance Mode; clear combat when leaving Dynamic Mode
  useEffect(() => {
    if (effectiveMode !== 'dynamic') {
      clearCombatState();
    } else {
      nextCombatAtRef.current = Date.now() + 6200 + Math.random() * 2500;
    }
    if (effectiveMode === 'dance') {
      thrownRef.current = false;
      setIsThrown(false);
      yRef.current = 0;
      setYFromFloor(0);
      setTiltAngle(0);
    } else if (effectiveMode === 'normal') {
      stopTempDance();
      thrownRef.current = false;
      setIsThrown(false);
      yRef.current = 24;
      setYFromFloor(24);
      setTiltAngle(0);
    }
  }, [effectiveMode, clearCombatState, stopTempDance]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearCombatState();
      if (danceEndTimerRef.current !== null) {
        window.clearTimeout(danceEndTimerRef.current);
      }
    };
  }, [clearCombatState]);

  // Clamp position on resize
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

  // Blinking + wing flap toggle + scanning visor bar
  useEffect(() => {
    const blinkTimer = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 120);
    }, 3200);
    const flapTimer = window.setInterval(() => {
      setWingFrame((f) => (f === 0 ? 1 : 0));
    }, 240);
    const scanTimer = window.setInterval(() => {
      setScanOffset((s) => (s + 1) % 10);
    }, 95);
    return () => {
      window.clearInterval(blinkTimer);
      window.clearInterval(flapTimer);
      window.clearInterval(scanTimer);
    };
  }, []);

  // Structured random creature combat events every 6-12s while idle in Dynamic Mode ONLY
  useEffect(() => {
    if (!isDynamic) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const scheduler = window.setInterval(() => {
      if (
        modeRef.current !== 'dynamic' ||
        isOpen ||
        dragging ||
        thrownRef.current ||
        tempDancingRef.current ||
        voiceMode !== 'armed' ||
        creatureRef.current !== null
      ) {
        return;
      }
      if (Date.now() < nextCombatAtRef.current) return;

      const { minX, maxX, maxCruiseY } = getBounds();
      const kinds: CreatureKind[] = ['crow', 'hound', 'bat'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const spawnFromLeft = Math.random() < 0.5;
      const startX = spawnFromLeft ? minX - 48 : maxX + 76;
      const targetY = kind === 'hound' ? 12 : Math.max(70, Math.min(maxCruiseY + 40, 90 + Math.random() * 170));
      const speed = kind === 'crow' ? 115 : kind === 'bat' ? 98 : 88;

      const spawned: SpawnedCreature = {
        id: creatureIdRef.current++,
        kind,
        x: startX,
        y: targetY,
        vx: spawnFromLeft ? speed : -speed,
        vy: 0,
        facing: spawnFromLeft ? 1 : -1,
        flapPhase: 0,
        hp: 1,
        hitFlash: 0,
        dead: false,
      };
      creatureRef.current = spawned;
      setCreature(spawned);

      // Schedule next cooldown window (6–12 seconds after spawn completes)
      nextCombatAtRef.current = Date.now() + 9000 + Math.random() * 5000;

      // Turn robot toward incoming creature & start 2-frame charge anticipation
      setFacing(startX > xRef.current ? 1 : -1);
      setIsCharging(true);

      chargeTimerRef.current = window.setTimeout(() => {
        const cur = creatureRef.current;
        if (!cur || cur.dead || modeRef.current !== 'dynamic') {
          setIsCharging(false);
          return;
        }
        const { floorOffset, h } = getBounds();
        const robotCenterX = xRef.current + ROBOT_WIDTH / 2 + (cur.x > xRef.current ? 24 : -24);
        const robotCenterY = h - floorOffset - yRef.current - 34;
        const targetScreenX = cur.x + 20;
        const targetScreenY = h - floorOffset - cur.y - 16;

        const weapon: WeaponKind = Math.random() < 0.5 ? 'bolt' : 'arc';
        setIsCharging(false);
        setShot({
          kind: weapon,
          fromX: robotCenterX,
          fromY: robotCenterY,
          toX: targetScreenX,
          toY: targetScreenY,
          progress: 1,
          color: weapon === 'bolt' ? '#FF2A3B' : '#FF7B54',
        });

        // Impact sparks & recoil
        spawnBurst(robotCenterX, robotCenterY, '#FF7B54', 6);
        spawnBurst(targetScreenX, targetScreenY, '#FF2A3B', 16);
        triggerSquash(0.45, false);

        creatureRef.current = null;
        setCreature(null);

        shotClearRef.current = window.setTimeout(() => {
          setShot(null);
        }, 210);

        // Brief victory pose!
        setIsVictory(true);
        victoryTimerRef.current = window.setTimeout(() => {
          setIsVictory(false);
        }, 1250);
      }, 420);
    }, 850);

    return () => window.clearInterval(scheduler);
  }, [isDynamic, isOpen, dragging, voiceMode, spawnBurst]);

  // Unified physics loop: throwable gravity/bounces, gentle hover, creature glide & sparks
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      setFloatPhase((p) => p + dt * (isPlaying ? 3.2 : 2.1));

      if (squashTimerRef.current > 0) {
        squashTimerRef.current = Math.max(0, squashTimerRef.current - dt);
        if (squashTimerRef.current === 0) setSquash({ sx: 1, sy: 1 });
      }
      if (bounceFaceTimerRef.current > 0) {
        bounceFaceTimerRef.current = Math.max(0, bounceFaceTimerRef.current - dt);
        if (bounceFaceTimerRef.current === 0) setIsBouncedFace(false);
      }

      // Advance creature flight smoothly
      if (creatureRef.current && !creatureRef.current.dead) {
        const cur = creatureRef.current;
        const nextFlap = cur.flapPhase + dt * (cur.kind === 'bat' ? 14 : 9);
        const nextX = cur.x + cur.vx * dt;
        const bob = cur.kind === 'hound' ? Math.abs(Math.sin(nextFlap * 0.7)) * 10 : Math.sin(nextFlap * 0.45) * 14;
        const updated: SpawnedCreature = {
          ...cur,
          x: nextX,
          y: cur.y + (bob * dt * 2.5),
          flapPhase: nextFlap,
        };
        creatureRef.current = updated;
        setCreature(updated);
      }

      // Advance particle sparks
      if (sparksRef.current.length > 0) {
        const nextSparks: Spark[] = [];
        for (const sp of sparksRef.current) {
          const life = sp.life + dt;
          if (life >= sp.maxLife) continue;
          nextSparks.push({
            ...sp,
            x: sp.x + sp.vx * dt,
            y: sp.y + sp.vy * dt,
            vy: sp.vy + 220 * dt,
            life,
          });
        }
        sparksRef.current = nextSparks;
        setSparks(nextSparks);
      }

      if (dragRef.current.active) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const { minX, maxX, maxY, maxCruiseY } = getBounds();

      // Thrown ballistic physics (works in Normal & Dynamic)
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
            triggerSquash(Math.min(1.1, impactSpeed / 700), true);
          } else {
            nvy = 0;
            nvx = 0;
            thrownRef.current = false;
            setIsThrown(false);
            if (impactSpeed > 65) triggerSquash(0.45, true);
            cruiseTargetRef.current = null;
            cruisePauseUntilRef.current = Date.now() + 1200;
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
        setTiltAngle(Math.max(-22, Math.min(22, nvx * 0.03)));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // Autonomous cruising only when in Dynamic Mode and not busy/fighting/dancing
      const holdInPlace =
        modeRef.current !== 'dynamic' ||
        isOpen ||
        tempDancingRef.current ||
        voiceMode === 'listening' ||
        voiceMode === 'thinking' ||
        Boolean(creatureRef.current);

      if (!holdInPlace) {
        const curTime = Date.now();
        if (cruiseTargetRef.current === null) {
          if (curTime > cruisePauseUntilRef.current) {
            const spanX = maxX - minX;
            const spanY = Math.max(40, maxCruiseY - 24);
            const pickX = minX + Math.random() * spanX;
            cruiseTargetRef.current = {
              x: Math.abs(pickX - xRef.current) < 56
                ? xRef.current > minX + spanX / 2 ? minX + 36 : maxX - 36
                : pickX,
              y: 24 + Math.random() * spanY,
            };
          } else {
            setTiltAngle((prev) => prev * 0.88);
          }
        } else {
          const dx = cruiseTargetRef.current.x - xRef.current;
          const dy = cruiseTargetRef.current.y - yRef.current;
          const dist = Math.hypot(dx, dy);
          const cruiseSpeed = isPlaying ? 52 : 38;
          if (dist <= cruiseSpeed * dt + 3) {
            xRef.current = cruiseTargetRef.current.x;
            yRef.current = cruiseTargetRef.current.y;
            setX(xRef.current);
            setYFromFloor(yRef.current);
            onPositionChange?.(xRef.current);
            cruiseTargetRef.current = null;
            cruisePauseUntilRef.current = curTime + 1400 + Math.random() * 2400;
            setTiltAngle(0);
          } else {
            const nx = Math.max(minX, Math.min(maxX, xRef.current + (dx / dist) * cruiseSpeed * dt));
            const ny = Math.max(18, Math.min(maxCruiseY, yRef.current + (dy / dist) * cruiseSpeed * dt));
            xRef.current = nx;
            yRef.current = ny;
            setX(nx);
            setYFromFloor(ny);
            onPositionChange?.(nx);
            if (Math.abs(dx) > 4) setFacing(dx > 0 ? 1 : -1);
            setTiltAngle(Math.max(-10, Math.min(10, (dx / dist) * 8)));
          }
        }
      } else {
        setTiltAngle((prev) => (Math.abs(prev) < 0.2 ? 0 : prev * 0.85));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, voiceMode, onPositionChange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (tempDancingRef.current) stopTempDance();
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
    while (samples.length > 8 && now - samples[0].t > 130) samples.shift();

    if (Math.abs(dx) > 4) setFacing(dx >= 0 ? 1 : -1);
    xRef.current = nextX;
    yRef.current = nextY;
    setX(nextX);
    setYFromFloor(nextY);
    onPositionChange?.(nextX);

    if (samples.length >= 2) {
      const prev = samples[samples.length - 2];
      const dtS = Math.max(0.01, (now - prev.t) / 1000);
      setTiltAngle(Math.max(-22, Math.min(22, -((e.clientX - prev.cx) / dtS) * 0.018)));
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
      if (vyRef.current > 240) playThrowSound();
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
  const eqPulse = isPlaying || voiceMode === 'speaking' || isDancing ? Math.abs(Math.sin(floatPhase * 2.1)) : 0;

  const floorOffset = getFloorOffsetPx(hasBottomPlayer);
  const shadowScale = Math.max(0.3, 1 - yFromFloor / 400);
  const shadowOpacity = Math.max(0.14, 0.72 - yFromFloor / 440);

  const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const nearRightHalf = x + ROBOT_WIDTH / 2 > winW / 2;
  const statusBubbleMaxW = nearRightHalf
    ? Math.max(150, Math.min(230, x + ROBOT_WIDTH - 12))
    : Math.max(150, Math.min(230, winW - 12 - x));
  const listenBubbleW = Math.min(260, Math.max(200, winW - 24));
  const listenOffsetLeft =
    Math.max(12, Math.min(winW - 12 - listenBubbleW, x + ROBOT_WIDTH / 2 - listenBubbleW / 2)) - x;
  const nearTopEdge =
    typeof window !== 'undefined' &&
    floorOffset + yFromFloor + ROBOT_HEIGHT > window.innerHeight - 150;

  const arcPoints = useMemo(() => {
    if (!shot || shot.kind !== 'arc') return '';
    const steps = 6;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = shot.fromX + (shot.toX - shot.fromX) * t;
      const py = shot.fromY + (shot.toY - shot.fromY) * t;
      const jitter = i === 0 || i === steps ? 0 : (i % 2 === 0 ? -10 : 10);
      pts.push(`${Math.round(px + jitter * 0.4)},${Math.round(py + jitter)}`);
    }
    return pts.join(' ');
  }, [shot]);

  const danceClass = isDancing ? `demon-dance-${danceStyleIdx}` : !dragging && !isThrown ? 'animate-demon-bob' : '';

  return (
    <>
      {/* Dynamic Mode Combat Layer: Creatures + Energy Bolt / Electric Arc + Impact Sparks */}
      {(creature || shot || sparks.length > 0) && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[39] overflow-hidden">
          {creature && (
            <div
              style={{
                left: `${Math.round(creature.x)}px`,
                bottom: `${floorOffset + Math.round(creature.y)}px`,
                transform: `scaleX(${creature.facing})`,
              }}
              className="absolute"
            >
              <PixelCreatureSprite
                kind={creature.kind}
                flap={Math.sin(creature.flapPhase) > 0}
              />
            </div>
          )}

          {shot && (
            <svg className="pixelated fixed inset-0 h-full w-full" shapeRendering="crispEdges">
              {shot.kind === 'bolt' ? (
                <>
                  <line
                    x1={shot.fromX}
                    y1={shot.fromY}
                    x2={shot.toX}
                    y2={shot.toY}
                    stroke="#FF2A3B"
                    strokeWidth="6"
                    opacity="0.45"
                  />
                  <line
                    x1={shot.fromX}
                    y1={shot.fromY}
                    x2={shot.toX}
                    y2={shot.toY}
                    stroke="#FF7B54"
                    strokeWidth="2.5"
                  />
                </>
              ) : (
                <>
                  <polyline
                    points={arcPoints}
                    fill="none"
                    stroke="#FF2A3B"
                    strokeWidth="5"
                    opacity="0.55"
                  />
                  <polyline
                    points={arcPoints}
                    fill="none"
                    stroke="#E6E6EE"
                    strokeWidth="2"
                  />
                </>
              )}
              <rect
                x={shot.fromX - 6}
                y={shot.fromY - 6}
                width="12"
                height="12"
                fill="#FF7B54"
                opacity="0.85"
              />
            </svg>
          )}

          {sparks.map((sp, i) => (
            <span
              key={i}
              style={{
                left: `${Math.round(sp.x)}px`,
                top: `${Math.round(sp.y)}px`,
                width: `${sp.size}px`,
                height: `${sp.size}px`,
                backgroundColor: sp.color,
                opacity: Math.max(0, 1 - sp.life / sp.maxLife),
              }}
              className="absolute"
            />
          ))}
        </div>
      )}

      {/* Main Demon Robot Overlay */}
      <div
        style={{
          left: `${Math.round(x)}px`,
          bottom: `${floorOffset}px`,
          width: `${ROBOT_WIDTH}px`,
        }}
        className="pointer-events-none fixed z-40 select-none"
      >
        {/* Subtle crimson dance floor glow */}
        {isDancing && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 bg-[#FF2A3B]/20 blur-xl animate-pulse"
          />
        )}

        {/* Ground Shadow */}
        <div
          aria-hidden="true"
          style={{
            transform: `scaleX(${(isDancing ? 1.2 : shadowScale).toFixed(2)})`,
            opacity: (isDancing ? 0.85 : shadowOpacity).toFixed(2),
            backgroundColor: isListening || isCharging ? '#FF2A3B' : '#000000',
          }}
          className="pointer-events-none mx-auto h-2 w-12 blur-sm transition-colors"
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
                : { bottom: `${Math.round(yFromFloor) + ROBOT_HEIGHT + 12}px` }
            }
          >
            <div
              style={{ maxWidth: `${Math.round(statusBubbleMaxW)}px` }}
              className="hud-panel-sm flex items-center gap-2 border-[#FF2A3B]/55 bg-[#16161C] px-3 py-2 font-mono text-[11px] font-medium text-[#E6E6EE] shadow-[0_12px_28px_rgba(0,0,0,0.75)]"
            >
              {statusText ? (
                <span className="line-clamp-2 leading-snug break-words [overflow-wrap:anywhere]">{statusText}</span>
              ) : isSearching ? (
                <>
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#FF2A3B]" aria-hidden="true" />
                  <span className="whitespace-nowrap">SCANNING…</span>
                </>
              ) : (
                <>
                  <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
                    <span className="h-1.5 w-1.5 animate-pulse bg-[#FF2A3B]" />
                    <span className="h-1.5 w-1.5 animate-pulse bg-[#FF5533] [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 animate-pulse bg-[#FF7B54] [animation-delay:240ms]" />
                  </span>
                  <span className="whitespace-nowrap">THINKING…</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Live Voice Transcript Bubble */}
        {isListening && (
          <div
            className="hud-panel-sm pointer-events-auto absolute z-50 border-[#FF2A3B] bg-[#0F0F12] p-3 shadow-[0_14px_40px_rgba(0,0,0,0.85)]"
            style={{
              left: `${Math.round(listenOffsetLeft)}px`,
              width: `${Math.round(listenBubbleW)}px`,
              ...(nearTopEdge
                ? { top: `calc(100% + 12px - ${Math.round(yFromFloor)}px)` }
                : { bottom: `${Math.round(yFromFloor) + ROBOT_HEIGHT + 16}px` }),
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FF2A3B]">
                <span className="h-2 w-2 animate-hud-pulse bg-[#FF2A3B]" />
                Listening
              </span>
            </div>

            <p className="mt-1.5 min-h-[20px] break-words text-xs leading-relaxed text-[#E6E6EE]">
              {liveTranscript.trim() || 'Speak your command now…'}
            </p>

            {(liveTranscript.trim() || silenceProgress > 0) && (
              <div className="mt-2 h-1.5 overflow-hidden bg-[#2C2C36]">
                <div
                  className="h-full bg-gradient-to-r from-[#FF2A3B] to-[#FF5533] transition-[width] duration-75"
                  style={{ width: `${Math.max(0, (1 - silenceProgress) * 100)}%` }}
                />
              </div>
            )}
            <p className="mt-1 font-mono text-[10px] text-[#7E7E90] tabular-nums">
              {liveTranscript.trim()
                ? `Auto-sending in ${Math.max(1, Math.ceil((1 - silenceProgress) * 3))}s`
                : silenceProgress > 0
                ? `Picking randomly in ${Math.max(1, Math.ceil((1 - silenceProgress) * 5))}s…`
                : 'Pause 3s when done'}
            </p>
          </div>
        )}

        {/* Robot Interactive Trigger */}
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label={
            isDancing
              ? 'Justice demon robot is dancing — tap to chat'
              : isListening
              ? 'Justice is listening — tap to open'
              : isOpen
              ? 'Close Justice assistant'
              : 'Open Justice assistant'
          }
          aria-expanded={isOpen}
          title={
            effectiveMode === 'dynamic'
              ? 'Dynamic mode · Tap to chat or drag & throw!'
              : effectiveMode === 'dance'
              ? 'Dance mode · Tap to chat!'
              : 'Tap to chat · Drag & throw'
          }
          style={{
            transform: `translateY(${(-yFromFloor).toFixed(1)}px) rotate(${tiltAngle.toFixed(
              1
            )}deg) scale(${squash.sx.toFixed(2)}, ${squash.sy.toFixed(2)})`,
          }}
          className="pointer-events-auto relative -mt-2 flex touch-none cursor-grab flex-col items-center outline-none active:cursor-grabbing"
        >
          {isListening && (
            <span className="pointer-events-none absolute inset-0 animate-ping border-2 border-[#FF2A3B]/55" />
          )}

          <div className={`relative ${danceClass}`}>
            <DemonRobotPixelSprite
              mood={mood}
              voiceMode={voiceMode}
              isPlaying={isPlaying}
              isDancing={isDancing}
              isVictory={isVictory}
              isCharging={isCharging}
              isBounced={isBouncedFace}
              isThrown={isThrown || dragging}
              blink={blink}
              eqPulse={eqPulse}
              wingFrame={wingFrame}
              scanOffset={scanOffset}
              facing={facing}
              showCannon={isDynamic && (isCharging || Boolean(shot) || Boolean(creature))}
            />

            {voiceMode === 'armed' && (
              <span
                title="Wake phrase ready"
                className="absolute -right-0.5 top-0 flex h-4 w-4 items-center justify-center border border-[#0F0F12] bg-emerald-500 text-[#0F0F12]"
              >
                <Mic className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            )}
          </div>
        </button>
      </div>
    </>
  );
}
