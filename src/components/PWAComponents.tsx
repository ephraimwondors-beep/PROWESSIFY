import React, { useState } from 'react';
import { CheckCircle2, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'plum' }> = ({
  variant = 'light',
}) => {
  const { isInstallable, isInstalled, promptToInstall } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) {
    return (
      <span
        className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
          variant === 'plum' ? 'text-[#00FF85]' : 'text-[#047857]'
        }`}
      >
        <CheckCircle2 className="w-3.5 h-3.5" />
        App Installed
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await promptToInstall();
      if (result === 'unavailable') {
        setShowInstructions(true);
      }
      return;
    }
    setShowInstructions(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-all ease-apple whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'plum'
            ? 'bg-[#00FF85] text-[#240028] hover:bg-[#34ffa0]'
            : 'bg-[#37003C]/8 text-[#37003C] hover:bg-[#37003C]/14'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5" />
        Install App
      </button>

      {showInstructions && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Prowessify on Android or iPhone"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-black/[0.08]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Prowessify App Icon"
                  className="w-12 h-12 rounded-2xl border border-black/[0.08]"
                />
                <div>
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Install Prowessify Mobile App
                  </h3>
                  <p className="text-xs text-[#6E6E73]">
                    Full-screen Android &amp; iOS standalone experience
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="p-2 rounded-full text-[#6E6E73] hover:bg-[#F5F5F7] cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#1D1D1F] leading-relaxed bg-[#F5F5F7] rounded-2xl p-4">
              <div>
                <p className="font-semibold text-[#37003C]">Android (Chrome / Edge)</p>
                <p className="text-[#6E6E73] mt-0.5">
                  Tap the browser menu <span className="font-mono text-[#1D1D1F]">⋮</span> and choose{' '}
                  <span className="font-semibold text-[#1D1D1F]">Install app</span> or{' '}
                  <span className="font-semibold text-[#1D1D1F]">Add to Home screen</span>.
                </p>
              </div>
              <div className="pt-2 border-t border-black/[0.06]">
                <p className="font-semibold text-[#37003C]">iPhone &amp; iPad (Safari)</p>
                <p className="text-[#6E6E73] mt-0.5">
                  Tap the <span className="font-semibold text-[#1D1D1F]">Share</span> button, then select{' '}
                  <span className="font-semibold text-[#1D1D1F]">Add to Home Screen</span>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="w-full py-3 rounded-xl bg-[#37003C] text-white text-xs font-semibold hover:bg-[#240028] cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ isOffline: boolean; message: string }> = ({
  isOffline,
  message,
}) => {
  if (!isOffline) return null;
  return (
    <div className="bg-[#E90052] text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
};
