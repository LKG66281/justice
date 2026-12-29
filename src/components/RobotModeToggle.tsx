import { Disc3, Shield, Swords } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

type RobotMode = 'normal' | 'dance' | 'dynamic';

const MODES: Array<{ id: RobotMode; label: string; short: string; title: string; icon: typeof Shield }> = [
  { id: 'normal', label: 'Normal', short: 'NRM', title: 'Normal mode — clean, distraction-free companion', icon: Shield },
  { id: 'dance', label: 'Dance', short: 'DNC', title: 'Dance mode — choreographed pixel dance loops', icon: Disc3 },
  { id: 'dynamic', label: 'Dynamic', short: 'DYN', title: 'Dynamic mode — autonomous flights & pixel creature fights', icon: Swords },
];

export function RobotModeToggle({ compact = false }: { compact?: boolean }) {
  const { robotMode, setRobotMode } = usePlayer();

  return (
    <div
      role="group"
      aria-label="Robot companion mode"
      className="hud-btn inline-flex shrink-0 items-center border-2 border-[#2C2C36] bg-[#0F0F12] p-0.5"
    >
      {MODES.map((m) => {
        const Icon = m.icon;
        const active = robotMode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => setRobotMode(m.id)}
            aria-pressed={active}
            title={m.title}
            className={`inline-flex min-h-[28px] items-center gap-1 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors whitespace-nowrap ${
              compact ? 'min-h-[30px] px-1.5' : 'px-2.5'
            } ${
              active
                ? 'bg-[#FF2A3B] text-[#0F0F12]'
                : 'text-[#7E7E90] hover:bg-[#16161C] hover:text-[#E6E6EE]'
            }`}
          >
            <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{compact ? m.short : m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
