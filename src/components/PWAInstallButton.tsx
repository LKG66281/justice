import { X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { JusticeLogoMark } from './JusticeLogo';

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
          className="hud-btn inline-flex h-9 items-center gap-1.5 border border-[#312B3E] bg-[#191620] px-2.5 text-[11px] font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/60 hover:bg-[#221E2B] whitespace-nowrap"
        >
          <JusticeLogoMark className="h-4 w-4 shrink-0" />
          <span>Add App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="hud-btn flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#312B3E] bg-[#191620] px-3 py-2 text-xs font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]/60 hover:bg-[#221E2B] whitespace-nowrap"
        >
          <JusticeLogoMark className="h-4 w-4 shrink-0" />
          Add to Home Screen
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#121016]/88 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="hud-panel hud-reticles w-full max-w-sm border-[#312B3E] bg-[#191620] p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <JusticeLogoMark className="h-10 w-10 shrink-0" />
                <h3 id="pwa-install-title" className="font-display text-base font-semibold text-[#EDE7EC]">
                  Add Justice to Home Screen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center text-[#8B8296] transition-colors hover:bg-[#221E2B] hover:text-[#EDE7EC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {isIOS ? (
              <p className="mt-3 text-sm leading-relaxed text-[#B5ACBE]">
                1. Tap the <span className="font-medium text-[#EDE7EC]">Share</span> button in Safari.
                <br />
                2. Scroll down and select <span className="font-medium text-[#EDE7EC]">Add to Home Screen</span>.
              </p>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-[#B5ACBE]">
                Open your browser menu (<span className="font-medium text-[#EDE7EC]">⋮</span> or <span className="font-medium text-[#EDE7EC]">Share</span>) and select{' '}
                <span className="font-medium text-[#EDE7EC]">Add to Home Screen</span> or{' '}
                <span className="font-medium text-[#EDE7EC]">Install app</span> to create a shortcut.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="hud-btn mt-5 min-h-[44px] w-full border border-[#E06C88]/45 bg-[#221E2B] py-2.5 text-sm font-medium text-[#EDE7EC] transition-colors hover:border-[#E06C88]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
