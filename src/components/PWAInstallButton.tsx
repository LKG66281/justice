import { Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Add Justice to Home Screen"
          title="Add to Home Screen"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121217] px-2.5 text-[11px] font-medium text-[#F4F1F2] transition-colors hover:border-[var(--accent-color)]/35 hover:bg-[#19191F] whitespace-nowrap"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#E34855]" aria-hidden="true" />
          <span>Add App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#121217] px-3 py-2 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/35 hover:bg-[#19191F] whitespace-nowrap"
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#E34855]" aria-hidden="true" />
          Add to Home Screen
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090C]/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-white/[0.08] bg-[#121217] p-6">
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-install-title" className="font-display text-base font-semibold text-[#F4F1F2]">
                Add Justice to Home Screen
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {isIOS ? (
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                1. Tap the <span className="font-medium text-[#F4F1F2]">Share</span> button in Safari.
                <br />
                2. Scroll down and select <span className="font-medium text-[#F4F1F2]">Add to Home Screen</span>.
              </p>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                Open your browser menu (<span className="font-medium text-[#F4F1F2]">⋮</span> or <span className="font-medium text-[#F4F1F2]">Share</span>) and select{' '}
                <span className="font-medium text-[#F4F1F2]">Add to Home Screen</span> or{' '}
                <span className="font-medium text-[#F4F1F2]">Install app</span> to create a shortcut.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-lg border border-white/[0.08] bg-[#19191F] py-2.5 text-sm font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/40"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
