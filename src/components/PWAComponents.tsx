import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isDesktopApp, resolveApiUrl } from '../lib/apiClient';
import { hapticError, hapticNav, hapticSuccess } from '../lib/haptics';

interface PackageEntry {
  ready: boolean;
  filename: string;
  sizeBytes: number;
}

interface PackageStatus {
  android: PackageEntry;
  windows: PackageEntry;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'plum' }> = ({
  variant = 'light',
}) => {
  const { isInstallable, isInstalled, promptToInstall } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);
  const [pkgStatus, setPkgStatus] = useState<PackageStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'android' | 'windows' | null>(null);
  const [downloadingTarget, setDownloadingTarget] = useState<'android' | 'windows' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const isIos =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/i.test(navigator.userAgent);

  const refreshStatus = useCallback(async (): Promise<PackageStatus | null> => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/app/status?t=${Date.now()}`), {
        cache: 'no-store',
        headers: { 'X-Requested-With': 'prowessify' },
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        setStatusError('Server is warming up—retrying package check...');
        return null;
      }
      const data = (await res.json()) as PackageStatus;
      setPkgStatus(data);
      return data;
    } catch {
      setStatusError('Unable to reach server—retrying package check...');
      return null;
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!showModal) return;
    let cancelled = false;
    let retryTimer: number | undefined;
    let attempts = 0;

    const poll = async () => {
      const data = await refreshStatus();
      if (cancelled) return;
      attempts += 1;
      const bothReady = Boolean(data?.android.ready && data?.windows.ready);
      if (!bothReady && attempts < 8) {
        retryTimer = window.setTimeout(() => {
          void poll();
        }, 2000);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [showModal, refreshStatus]);

  if (Capacitor.isNativePlatform() || isDesktopApp()) {
    return null;
  }

  const androidHref = resolveApiUrl(
    `/api/app/android-apk${pkgStatus?.android.sizeBytes ? `?v=${pkgStatus.android.sizeBytes}` : ''}`
  );
  const windowsHref = resolveApiUrl(
    `/api/app/windows-exe${pkgStatus?.windows.sizeBytes ? `?v=${pkgStatus.windows.sizeBytes}` : ''}`
  );

  const getAbsoluteUrl = (relativeOrAbs: string) => {
    if (/^https?:\/\//i.test(relativeOrAbs)) return relativeOrAbs;
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${relativeOrAbs}`;
    }
    return relativeOrAbs;
  };

  const handleCopyLink = async (target: 'android' | 'windows', url: string) => {
    hapticNav();
    try {
      await navigator.clipboard.writeText(getAbsoluteUrl(url));
      hapticSuccess();
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleVerifiedDownload = async (
    target: 'android' | 'windows',
    url: string,
    filename: string
  ) => {
    hapticNav();
    setDownloadError(null);
    setDownloadingTarget(target);
    try {
      const headRes = await fetch(url, {
        method: 'HEAD',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'prowessify' },
      });
      const contentType = (headRes.headers.get('content-type') || '').toLowerCase();
      const contentLength = Number(headRes.headers.get('content-length') || '0');
      if (
        !headRes.ok ||
        contentType.includes('text/html') ||
        contentType.includes('application/json') ||
        (contentLength > 0 && contentLength < 1_000_000)
      ) {
        hapticError();
        setDownloadError(
          `${filename} is not ready on this server yet. Wait a few seconds and click Refresh.`
        );
        await refreshStatus();
        return;
      }

      hapticSuccess();
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      hapticError();
      setDownloadError(`Unable to reach download server for ${filename}.`);
    } finally {
      setDownloadingTarget(null);
    }
  };

  const handleOpenModal = () => {
    hapticNav();
    setShowModal(true);
  };

  const handleBrowserInstall = async () => {
    hapticNav();
    const result = await promptToInstall();
    if (result === 'accepted') {
      hapticSuccess();
      setShowModal(false);
    }
  };

  const androidReady = Boolean(pkgStatus?.android.ready);
  const windowsReady = Boolean(pkgStatus?.windows.ready);
  const androidSize = pkgStatus?.android.sizeBytes ? formatMb(pkgStatus.android.sizeBytes) : '';
  const windowsSize = pkgStatus?.windows.sizeBytes ? formatMb(pkgStatus.windows.sizeBytes) : '';

  return (
    <>
      <button
        type="button"
        onClick={handleOpenModal}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-all ease-apple whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'plum'
            ? 'bg-[#00FF85] text-[#240028] hover:bg-[#34ffa0]'
            : 'bg-[#37003C]/8 text-[#37003C] hover:bg-[#37003C]/14'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Get App
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Download Prowessify for Android and Windows"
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
                  <h3 className="text-base font-bold text-[#1D1D1F]">Get Prowessify</h3>
                  <p className="text-xs text-[#6E6E73]">
                    Verified native builds for Android &amp; Windows
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    void refreshStatus();
                  }}
                  className="p-2 rounded-full text-[#6E6E73] hover:bg-[#F5F5F7] cursor-pointer"
                  aria-label="Refresh package availability"
                  title="Refresh availability"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingStatus ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="p-2 rounded-full text-[#6E6E73] hover:bg-[#F5F5F7] cursor-pointer"
                  aria-label="Close download modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {(downloadError || statusError) && (
              <div className="p-3 rounded-2xl bg-[#E90052]/10 border border-[#E90052]/25 text-xs text-[#A6003A] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{downloadError || statusError}</span>
              </div>
            )}

            <div className="space-y-3">
              {/* Android APK */}
              <div className="rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#00FF85]/25 text-[#240028] flex items-center justify-center">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#1D1D1F]">Android App (.apk)</p>
                      <p className="text-[11px] text-[#6E6E73]">
                        {loadingStatus && !pkgStatus
                          ? 'Checking Android APK...'
                          : androidReady
                            ? `Prowessify.apk · ${androidSize}`
                            : statusError
                              ? 'Waiting for server...'
                              : 'Android APK not built yet'}
                      </p>
                    </div>
                  </div>
                  {androidReady && (
                    <button
                      type="button"
                      onClick={() => handleCopyLink('android', androidHref)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-black/[0.08] text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
                      title="Copy direct APK download link"
                    >
                      {copiedTarget === 'android' ? (
                        <>
                          <Check className="w-3 h-3 text-[#047857]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy link
                        </>
                      )}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!androidReady || downloadingTarget === 'android'}
                  onClick={() =>
                    void handleVerifiedDownload('android', androidHref, 'Prowessify.apk')
                  }
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                    androidReady
                      ? 'bg-[#00FF85] text-[#240028] hover:bg-[#34ffa0] cursor-pointer'
                      : 'bg-black/[0.06] text-[#6E6E73] cursor-not-allowed'
                  }`}
                >
                  {downloadingTarget === 'android' || (loadingStatus && !pkgStatus) ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {androidReady
                    ? `Download Prowessify.apk (${androidSize})`
                    : loadingStatus && !pkgStatus
                      ? 'Checking Android APK...'
                      : 'Android APK not ready'}
                  {androidReady && <ExternalLink className="w-3 h-3 opacity-70" />}
                </button>
              </div>

              {/* Windows EXE */}
              <div className="rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#37003C] text-[#00FF85] flex items-center justify-center">
                      <Monitor className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#1D1D1F]">Windows Desktop (.exe)</p>
                      <p className="text-[11px] text-[#6E6E73]">
                        {loadingStatus && !pkgStatus
                          ? 'Checking Windows EXE...'
                          : windowsReady
                            ? `Prowessify-Windows.exe · ${windowsSize}`
                            : statusError
                              ? 'Waiting for server...'
                              : 'Windows EXE not built yet'}
                      </p>
                    </div>
                  </div>
                  {windowsReady && (
                    <button
                      type="button"
                      onClick={() => handleCopyLink('windows', windowsHref)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-black/[0.08] text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.04] cursor-pointer"
                      title="Copy direct Windows EXE download link"
                    >
                      {copiedTarget === 'windows' ? (
                        <>
                          <Check className="w-3 h-3 text-[#047857]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy link
                        </>
                      )}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!windowsReady || downloadingTarget === 'windows'}
                  onClick={() =>
                    void handleVerifiedDownload(
                      'windows',
                      windowsHref,
                      'Prowessify-Windows.exe'
                    )
                  }
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                    windowsReady
                      ? 'bg-[#37003C] text-white hover:bg-[#240028] cursor-pointer'
                      : 'bg-black/[0.06] text-[#6E6E73] cursor-not-allowed'
                  }`}
                >
                  {downloadingTarget === 'windows' || (loadingStatus && !pkgStatus) ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#00FF85]" />
                  ) : (
                    <Download className="w-4 h-4 text-[#00FF85]" />
                  )}
                  {windowsReady
                    ? `Download Prowessify-Windows.exe (${windowsSize})`
                    : loadingStatus && !pkgStatus
                      ? 'Checking Windows EXE...'
                      : 'Windows EXE not ready'}
                  {windowsReady && <ExternalLink className="w-3 h-3 opacity-70" />}
                </button>
              </div>

              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={handleBrowserInstall}
                  className="w-full py-2.5 px-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.08] text-[#1D1D1F] text-xs font-semibold hover:bg-black/[0.06] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#37003C]" />
                  Install Quick Web App
                </button>
              )}

              {isInstalled && (
                <p className="text-xs text-[#047857] font-medium flex items-center justify-center gap-1.5 pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Browser app installed
                </p>
              )}

              {isIos && (
                <p className="text-[11px] text-[#6E6E73] text-center px-2">
                  On iPhone/iPad Safari, tap <span className="font-semibold text-[#1D1D1F]">Share</span> then{' '}
                  <span className="font-semibold text-[#1D1D1F]">Add to Home Screen</span>.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="w-full py-3 rounded-xl bg-[#F5F5F7] text-[#1D1D1F] text-xs font-semibold hover:bg-black/[0.06] cursor-pointer"
            >
              Close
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
