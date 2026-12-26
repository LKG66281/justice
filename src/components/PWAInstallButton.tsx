import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#121217] px-3 py-2 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/35 hover:bg-[#19191F] whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#121217] px-3 py-2 text-xs font-medium text-[#F4F1F2] transition-colors hover:border-[#E34855]/35 hover:bg-[#19191F] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090C]/85 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-xl border border-white/[0.08] bg-[#121217] p-6">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-base font-semibold text-[#F4F1F2]">
                  Add Justice to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#19191F] hover:text-[#F4F1F2]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                1. Tap the <span className="font-medium text-[#F4F1F2]">Share</span> button in Safari.
                <br />
                2. Scroll down and select <span className="font-medium text-[#F4F1F2]">Add to Home Screen</span>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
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

  return null;
}
