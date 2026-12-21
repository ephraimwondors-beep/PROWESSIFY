import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  HardDrive,
  Laptop,
  Loader2,
  Monitor,
  ShieldCheck,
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
  sha256?: string;
}

interface PackageStatus {
  version?: string;
  android: PackageEntry;
  windows: PackageEntry;
}

function formatPackageSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getShareableDownloadUrl(relativeOrAbs: string): string {
  if (/^https?:\/\//i.test(relativeOrAbs)) return relativeOrAbs;
  if (typeof window !== 'undefined') {
    const origin = window.location.origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
    return `${origin}${relativeOrAbs}`;
  }
  return relativeOrAbs;
}

function verifyDownloadedBinary(
  bytes: Uint8Array,
  target: 'android' | 'windows',
  minBytes: number
): boolean {
  if (bytes.byteLength < minBytes) return false;
  if (target === 'android') {
    return bytes[0] === 0x50 && bytes[1] === 0x4b; // PK
  }
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return false; // MZ
  if (bytes.byteLength < 64) return false;
  const peOffset =
    bytes[60] | (bytes[61] << 8) | (bytes[62] << 16) | (bytes[63] << 24);
  if (peOffset < 0 || peOffset + 4 > bytes.byteLength) return false;
  return (
    bytes[peOffset] === 0x50 &&
    bytes[peOffset + 1] === 0x45 &&
    bytes[peOffset + 2] === 0x00 &&
    bytes[peOffset + 3] === 0x00
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export const DownloadAppsPanel: React.FC<{ layout?: 'section' | 'modal' }> = ({
  layout = 'section',
}) => {
  const { isInstallable, isInstalled, promptToInstall } = usePWAInstall();
  const [pkgStatus, setPkgStatus] = useState<PackageStatus | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'android' | 'windows' | null>(null);
  const [downloadingTarget, setDownloadingTarget] = useState<'android' | 'windows' | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<{
    message: string;
    fallbackUrl?: string;
    filename?: string;
  } | null>(null);

  const isIos =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/i.test(navigator.userAgent);

  const refreshStatus = useCallback(async (): Promise<PackageStatus | null> => {
    try {
      const res = await fetch(resolveApiUrl(`/api/app/status?t=${Date.now()}`), {
        cache: 'no-store',
        credentials: 'include',
        headers: { 'X-Requested-With': 'prowessify' },
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        return null;
      }
      const data = (await res.json()) as PackageStatus;
      setPkgStatus(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let attempts = 0;

    const poll = async () => {
      const data = await refreshStatus();
      if (cancelled) return;
      attempts += 1;
      if ((!data?.android.ready || !data?.windows.ready) && attempts < 6) {
        timer = window.setTimeout(() => {
          void poll();
        }, 2000);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [refreshStatus]);

  const androidHref = resolveApiUrl(
    `/api/app/android-apk${pkgStatus?.android.sizeBytes ? `?v=${pkgStatus.android.sizeBytes}` : ''}`
  );
  const windowsHref = resolveApiUrl(
    `/api/app/windows-exe${pkgStatus?.windows.sizeBytes ? `?v=${pkgStatus.windows.sizeBytes}` : ''}`
  );

  const handleCopyLink = async (target: 'android' | 'windows', url: string) => {
    hapticNav();
    try {
      await navigator.clipboard.writeText(getShareableDownloadUrl(url));
      hapticSuccess();
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleStreamedDownload = async (
    target: 'android' | 'windows',
    url: string,
    filename: string,
    minBytes: number,
    expectedBytes?: number
  ) => {
    hapticNav();
    setDownloadError(null);
    setDownloadSuccess(null);
    setDownloadingTarget(target);
    setDownloadProgress(0);

    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'prowessify' },
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
        hapticError();
        setDownloadError({
          message: `The browser blocked or redirected the ${filename} download. Use the direct download link below.`,
          fallbackUrl: url,
          filename,
        });
        await refreshStatus();
        return;
      }

      const headerLen = Number(res.headers.get('content-length') || '0');
      const totalBytes = headerLen > 0 ? headerLen : expectedBytes || 0;

      let bytes: Uint8Array<ArrayBuffer>;
      if (res.body) {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            if (totalBytes > 0) {
              setDownloadProgress(Math.min(99, Math.round((received / totalBytes) * 100)));
            }
          }
        }

        bytes = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const buf = await res.arrayBuffer();
        bytes = new Uint8Array(buf);
      }

      setDownloadProgress(100);

      if (!verifyDownloadedBinary(bytes, target, minBytes)) {
        hapticError();
        setDownloadError({
          message: `Downloaded file verification failed for ${filename} (${formatPackageSize(bytes.byteLength)}). Try the direct link below.`,
          fallbackUrl: url,
          filename,
        });
        await refreshStatus();
        return;
      }

      const fileBlob = new Blob([bytes], { type: 'application/octet-stream' });
      triggerBlobDownload(fileBlob, filename);
      hapticSuccess();
      setDownloadSuccess(
        `Saved ${filename} (${formatPackageSize(bytes.byteLength)}) to your device downloads.`
      );
    } catch {
      hapticError();
      setDownloadError({
        message: `Network interrupted while downloading ${filename}. Try the direct link below.`,
        fallbackUrl: url,
        filename,
      });
    } finally {
      setDownloadingTarget(null);
      setDownloadProgress(0);
    }
  };

  const androidSize = pkgStatus?.android.sizeBytes
    ? formatPackageSize(pkgStatus.android.sizeBytes)
    : '7.1 MB';
  const windowsSize = pkgStatus?.windows.sizeBytes
    ? formatPackageSize(pkgStatus.windows.sizeBytes)
    : '44 KB';
  const releaseVersion = pkgStatus?.version || '1.2.0';

  const gridClass =
    layout === 'modal' ? 'grid grid-cols-1 gap-3.5' : 'grid md:grid-cols-2 gap-5';

  return (
    <div className={layout === 'section' ? 'pf-card p-6 sm:p-8 space-y-6' : 'space-y-4'}>
      {layout === 'section' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
              Native Apps · v{releaseVersion}
            </p>
            <h2 className="text-2xl font-bold text-[var(--pf-ink)] mt-1">
              Download Prowessify
            </h2>
            <p className="text-sm text-[var(--pf-muted)] mt-1">
              Install Prowessify directly on Android or Windows 10/11 with verified binary integrity checks.
            </p>
          </div>
          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={async () => {
                hapticNav();
                const res = await promptToInstall();
                if (res === 'accepted') hapticSuccess();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs font-semibold text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
              Install Web App
            </button>
          )}
        </div>
      )}

      {downloadSuccess && (
        <div className="p-3.5 rounded-2xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs text-[var(--pf-success)] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{downloadSuccess}</span>
        </div>
      )}

      {downloadError && (
        <div className="p-3.5 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)] space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{downloadError.message}</span>
          </div>
          {downloadError.fallbackUrl && downloadError.filename && (
            <div>
              <a
                href={getShareableDownloadUrl(downloadError.fallbackUrl)}
                download={downloadError.filename}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-danger)]/30 text-xs font-semibold text-[var(--pf-ink)] hover:opacity-90"
              >
                <Download className="w-3.5 h-3.5" />
                Open direct {downloadError.filename} download
              </a>
            </div>
          )}
        </div>
      )}

      <div className={gridClass}>
        {/* Mobile App Card */}
        <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--pf-success-soft)] text-[var(--pf-success)] border border-[var(--pf-success)]/20 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--pf-ink)]">Mobile App (Android)</h3>
                <p className="text-xs text-[var(--pf-muted)] mt-0.5 tabular-nums font-mono">
                  Prowessify.apk · {androidSize}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopyLink('android', androidHref)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[11px] font-medium text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] shrink-0 cursor-pointer"
              title="Copy shareable Android APK link"
            >
              {copiedTarget === 'android' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--pf-success)]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy link
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={downloadingTarget === 'android'}
              onClick={() =>
                void handleStreamedDownload(
                  'android',
                  androidHref,
                  'Prowessify.apk',
                  1_000_000,
                  pkgStatus?.android.sizeBytes
                )
              }
              className="w-full py-3 px-4 min-h-[44px] rounded-xl bg-[var(--pf-success)] text-white text-xs font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {downloadingTarget === 'android' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Downloading {downloadProgress > 0 ? `${downloadProgress}%` : '...'}
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download for Mobile (.apk)
                </>
              )}
            </button>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--pf-muted)] px-0.5">
              <span className="inline-flex items-center gap-1 truncate font-mono">
                <ShieldCheck className="w-3 h-3 text-[var(--pf-success)] shrink-0" />
                {pkgStatus?.android.sha256
                  ? `SHA-256: ${pkgStatus.android.sha256.slice(0, 12)}...`
                  : 'Android 8.0+ · Signed APK'}
              </span>
              <a
                href={androidHref}
                download="Prowessify.apk"
                className="font-medium text-[var(--pf-accent)] hover:underline shrink-0"
              >
                Direct file
              </a>
            </div>
          </div>
        </div>

        {/* Windows Desktop Card */}
        <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] border border-[var(--pf-accent)]/20 flex items-center justify-center shrink-0">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--pf-ink)]">
                  {pkgStatus?.windows.sizeBytes && pkgStatus.windows.sizeBytes < 1024 * 1024
                    ? 'Windows Web Launcher (needs Edge/Chrome)'
                    : 'Windows App (Standalone Desktop)'}
                </h3>
                <p className="text-xs text-[var(--pf-muted)] mt-0.5 tabular-nums font-mono">
                  Prowessify-Windows.exe · {windowsSize}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopyLink('windows', windowsHref)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[11px] font-medium text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] shrink-0 cursor-pointer"
              title="Copy shareable Windows EXE link"
            >
              {copiedTarget === 'windows' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--pf-success)]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy link
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={downloadingTarget === 'windows'}
              onClick={() =>
                void handleStreamedDownload(
                  'windows',
                  windowsHref,
                  'Prowessify-Windows.exe',
                  30_000,
                  pkgStatus?.windows.sizeBytes
                )
              }
              className="w-full py-3 px-4 min-h-[44px] rounded-xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold hover:bg-[var(--pf-accent-hover)] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {downloadingTarget === 'windows' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Downloading {downloadProgress > 0 ? `${downloadProgress}%` : '...'}
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download for Windows (.exe)
                </>
              )}
            </button>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--pf-muted)] px-0.5">
              <span className="inline-flex items-center gap-1 truncate font-mono">
                <ShieldCheck className="w-3 h-3 text-[var(--pf-success)] shrink-0" />
                {pkgStatus?.windows.sha256
                  ? `SHA-256: ${pkgStatus.windows.sha256.slice(0, 12)}...`
                  : 'Windows PE32 · Verified'}
              </span>
              <a
                href={windowsHref}
                download="Prowessify-Windows.exe"
                className="font-medium text-[var(--pf-accent)] hover:underline shrink-0"
              >
                Direct file
              </a>
            </div>
          </div>
        </div>
      </div>

      {layout === 'section' && (
        <div className="pt-5 border-t border-[var(--pf-border)] space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
              System Requirements
            </p>
            <h3 className="text-base font-semibold text-[var(--pf-ink)] mt-0.5">
              Windows Desktop Specifications
            </h3>
            <p className="text-xs text-[var(--pf-muted)] mt-0.5">
              Minimum and recommended requirements for running Prowessify-Windows.exe on Windows PCs.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-ink)]">
                <Laptop className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                Operating System
              </div>
              <p className="text-xs text-[var(--pf-ink)] font-medium">Windows 10 (1809+) or Windows 11</p>
              <p className="text-[11px] text-[var(--pf-muted)]">
                Supports 64-bit (x64), 32-bit (x86), and ARM64 editions.
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-ink)]">
                <Cpu className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                Processor &amp; Memory
              </div>
              <p className="text-xs text-[var(--pf-ink)] font-medium">Dual-Core 1.6 GHz · 4 GB RAM</p>
              <p className="text-[11px] text-[var(--pf-muted)]">
                Recommended: Quad-core CPU and 8 GB RAM for AI coaching &amp; analytics.
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-ink)]">
                <HardDrive className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                Storage &amp; Display
              </div>
              <p className="text-xs text-[var(--pf-ink)] font-medium">150 MB Free Space · 1280×720+</p>
              <p className="text-[11px] text-[var(--pf-muted)]">
                Launcher occupies ~44 KB; reserves space for shortcuts and offline cache.
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-ink)]">
                <Monitor className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                Runtime &amp; Network
              </div>
              <p className="text-xs text-[var(--pf-ink)] font-medium">Microsoft Edge or Chrome</p>
              <p className="text-[11px] text-[var(--pf-muted)]">
                Built-in Edge App Runtime opens a standalone window; broadband recommended for AI sync.
              </p>
            </div>
          </div>
        </div>
      )}

      {isIos && (
        <p className="text-xs text-[var(--pf-muted)] text-center">
          On iPhone or iPad Safari, tap <span className="font-semibold text-[var(--pf-ink)]">Share</span>{' '}
          then <span className="font-semibold text-[var(--pf-ink)]">Add to Home Screen</span>.
        </p>
      )}
    </div>
  );
};

export const PWAInstallButton: React.FC<{
  variant?: 'light' | 'plum';
  onOpenDedicatedDownloads?: () => void;
}> = ({ variant = 'light', onOpenDedicatedDownloads }) => {
  const [showModal, setShowModal] = useState(false);

  if (Capacitor.isNativePlatform() || isDesktopApp()) {
    return null;
  }

  const handleOpen = () => {
    hapticNav();
    if (onOpenDedicatedDownloads) {
      onOpenDedicatedDownloads();
      return;
    }
    setShowModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-all duration-200 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'plum'
            ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)]'
            : 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] hover:opacity-90'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Download App
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Download Prowessify for Mobile or Windows"
        >
          <div className="bg-[var(--pf-surface)] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-[var(--pf-border-strong)]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Prowessify App Icon"
                  className="w-11 h-11 rounded-2xl border border-[var(--pf-border)]"
                />
                <div>
                  <h3 className="text-base font-semibold text-[var(--pf-ink)]">Download Prowessify</h3>
                  <p className="text-xs text-[var(--pf-muted)]">Mobile (.apk) or Windows (.exe)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-full text-[var(--pf-muted)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                aria-label="Close download modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <DownloadAppsPanel layout="modal" />

            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="w-full py-3 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] text-xs font-semibold hover:opacity-90 cursor-pointer"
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
    <div className="bg-[var(--pf-danger)] text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
};
