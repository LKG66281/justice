import { Shield, Zap } from 'lucide-react';
import { useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { playLightningSound } from '../lib/voiceAssistant';

export const ROBOT_LIGHTNING_EVENT = 'justice-robot-lightning';

export interface RobotLightningEventDetail {
  fromX: number;
  fromY: number;
  targetMode: 'normal' | 'dynamic';
}

export function RobotModeToggle({ compact = false }: { compact?: boolean }) {
  const { robotMode, setRobotMode } = usePlayer();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const isDynamic = robotMode === 'dynamic';

  const handleToggle = () => {
    const nextMode: 'normal' | 'dynamic' = isDynamic ? 'normal' : 'dynamic';
    const rect = btnRef.current?.getBoundingClientRect();
    const fromX = rect ? rect.left + rect.width / 2 : window.innerWidth - 110;
    const fromY = rect ? rect.bottom : 46;

    setRobotMode(nextMode);
    playLightningSound();

    window.dispatchEvent(
      new CustomEvent<RobotLightningEventDetail>(ROBOT_LIGHTNING_EVENT, {
        detail: { fromX, fromY, targetMode: nextMode },
      })
    );
  };

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDynamic}
      onClick={handleToggle}
      title={
        isDynamic
          ? 'Dynamic mode active (recommended for devices with good RAM). Click to switch to Normal low-end mode.'
          : 'Normal mode active (optimized for low-end devices). Click to switch to Dynamic high-RAM mode.'
      }
      className={`hud-btn group inline-flex shrink-0 items-center gap-2 border-2 bg-[#121016] font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors whitespace-nowrap ${
        compact ? 'min-h-[32px] px-2 py-1' : 'min-h-[32px] px-3 py-1'
      } ${
        isDynamic
          ? 'border-[#E06C88] text-[#EDE7EC] shadow-[0_0_12px_rgba(224, 108, 136, 0.28)] hover:bg-[#191620]'
          : 'border-[#312B3E] text-[#B5ACBE] hover:border-[#E8926A] hover:text-[#EDE7EC]'
      }`}
    >
      {isDynamic ? (
        <Zap className="h-3.5 w-3.5 shrink-0 text-[#E06C88]" aria-hidden="true" />
      ) : (
        <Shield className="h-3.5 w-3.5 shrink-0 text-[#8B8296]" aria-hidden="true" />
      )}

      <span className="font-display text-[10px] tracking-wide">
        {compact ? (isDynamic ? 'DYN' : 'NRM') : isDynamic ? 'Dynamic' : 'Normal'}
      </span>

      {/* Toggle track & knob */}
      <span
        aria-hidden="true"
        className={`relative inline-flex h-3.5 w-7 shrink-0 items-center border transition-colors ${
          isDynamic ? 'border-[#E06C88] bg-[#4B2233]' : 'border-[#312B3E] bg-[#191620]'
        }`}
      >
        <span
          className={`block h-2 w-2.5 transition-transform duration-150 ${
            isDynamic ? 'translate-x-[14px] bg-[#E06C88]' : 'translate-x-[2px] bg-[#8B8296]'
          }`}
        />
      </span>
    </button>
  );
}
