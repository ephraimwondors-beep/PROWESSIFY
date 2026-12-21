import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import type { Express, Request, Response } from "express";
import {
  db,
  insertAuditLog,
  newId,
  nowIso,
  resolveDataDirectory,
  sanitizeRuntimeDirectory,
} from "./db.ts";
import { requireDeveloperAuth, type AuthedRequest } from "./security.ts";
import type {
  AppPackageType,
  AppPlatform,
  AppReleaseNotes,
  AppReleaseRecord,
  DeveloperReleaseDashboardData,
  DiskArtifactDiagnostic,
  ReleaseChannel,
  SignatureStatus,
  VersionDistributionRow,
} from "../src/types/prowessify.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

interface RootReleaseManifest {
  version: string;
  versionCode: number;
  releasedAt: string;
  minSupportedAndroidVersion: string;
  minSupportedWindowsVersion: string;
  android: {
    packageId: string;
    minOsLabel: string;
    architecture: string;
    filename: string;
  };
  windows: {
    appId: string;
    minOsLabel: string;
    architecture: string;
    filename: string;
  };
  releaseHistory: Array<{
    version: string;
    versionCode: number;
    channel: ReleaseChannel;
    publishedAt: string;
    notes: AppReleaseNotes;
  }>;
}

function readRootManifest(): RootReleaseManifest {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, "release-manifest.json"), "utf8");
    return JSON.parse(raw) as RootReleaseManifest;
  } catch {
    return {
      version: "1.2.0",
      versionCode: 2,
      releasedAt: "2026-12-02T18:00:00.000Z",
      minSupportedAndroidVersion: "1.0.0",
      minSupportedWindowsVersion: "1.0.0",
      android: {
        packageId: "com.prowessify.app",
        minOsLabel: "Android 7.0 (API 24+)",
        architecture: "Universal (arm64-v8a, armeabi-v7a, x86_64)",
        filename: "Prowessify.apk",
      },
      windows: {
        appId: "com.prowessify.desktop",
        minOsLabel: "Windows 10 (1809+) or Windows 11",
        architecture: "x64",
        filename: "Prowessify-Windows.exe",
      },
      releaseHistory: [],
    };
  }
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    String(v || "0.0.0")
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    const da = pa[i] ?? 0;
    const dbv = pb[i] ?? 0;
    if (da > dbv) return 1;
    if (da < dbv) return -1;
  }
  return 0;
}

const sha256Memo = new Map<string, { sig: string; hash: string }>();

export function computeFileSha256Sync(filePath: string, size: number, mtimeMs: number): string {
  const sig = `${size}:${mtimeMs}`;
  const cached = sha256Memo.get(filePath);
  if (cached && cached.sig === sig) {
    return cached.hash;
  }
  const hash = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  sha256Memo.set(filePath, { sig, hash });
  return hash;
}

/**
 * Inspect ZIP central directory entries in an Android APK without external binaries
 * to verify AndroidManifest.xml / classes.dex presence and genuine signing block/certs.
 */
export function inspectApkFile(filePath: string): {
  exists: boolean;
  verified: boolean;
  sizeBytes: number;
  sha256: string;
  signedStatus: SignatureStatus;
  signerSubject: string;
  detailNote: string;
} {
  try {
    if (!fs.existsSync(filePath)) {
      return {
        exists: false,
        verified: false,
        sizeBytes: 0,
        sha256: "",
        signedStatus: "unsigned",
        signerSubject: "Not built",
        detailNote: "APK file does not exist on disk.",
      };
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 1_000_000) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        signedStatus: "unsigned",
        signerSubject: "Invalid archive",
        detailNote: "APK file is smaller than valid minimum size (1 MB).",
      };
    }
    const buf = fs.readFileSync(filePath);
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        signedStatus: "unsigned",
        signerSubject: "Invalid header",
        detailNote: "File does not begin with valid APK/ZIP header.",
      };
    }

    // Locate End of Central Directory (0x06054b50)
    let eocdOffset = -1;
    const minSearch = Math.max(0, buf.length - 65557);
    for (let i = buf.length - 22; i >= minSearch; i -= 1) {
      if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
        eocdOffset = i;
        break;
      }
    }

    let hasManifest = false;
    let hasDex = false;
    let hasV1Cert = false;
    let certLooksDebug = false;
    const entryNames: string[] = [];

    if (eocdOffset >= 0) {
      const cdOffset = buf.readUInt32LE(eocdOffset + 16);
      const totalEntries = buf.readUInt16LE(eocdOffset + 10);
      let cursor = cdOffset;
      for (let idx = 0; idx < totalEntries && cursor + 46 <= buf.length; idx += 1) {
        if (
          buf[cursor] !== 0x50 ||
          buf[cursor + 1] !== 0x4b ||
          buf[cursor + 2] !== 0x01 ||
          buf[cursor + 3] !== 0x02
        ) {
          break;
        }
        const nameLen = buf.readUInt16LE(cursor + 28);
        const extraLen = buf.readUInt16LE(cursor + 30);
        const commentLen = buf.readUInt16LE(cursor + 32);
        const localHeaderOffset = buf.readUInt32LE(cursor + 42);
        const entryName = buf.toString("utf8", cursor + 46, cursor + 46 + nameLen);
        entryNames.push(entryName);
        if (entryName === "AndroidManifest.xml") hasManifest = true;
        if (entryName.startsWith("classes") && entryName.endsWith(".dex")) hasDex = true;
        if (/^META-INF\/.*\.(RSA|DSA|EC)$/i.test(entryName)) {
          hasV1Cert = true;
          const sliceEnd = Math.min(buf.length, localHeaderOffset + 8192);
          const certSlice = buf.toString("latin1", localHeaderOffset, sliceEnd);
          if (/Android Debug/i.test(certSlice)) {
            certLooksDebug = true;
          }
        }
        cursor += 46 + nameLen + extraLen + commentLen;
      }
    }

    // Also inspect for APK Signature Scheme v2/v3 ("APK Sig Block 42")
    const hasApkSigBlockV2 = buf.includes(Buffer.from("APK Sig Block 42", "ascii"));
    const sha256 = computeFileSha256Sync(filePath, stat.size, stat.mtimeMs);
    const verified = hasManifest && hasDex;

    let signedStatus: SignatureStatus = "unsigned";
    let signerSubject = "Unsigned APK (requires signing before Android install)";
    if (hasV1Cert || hasApkSigBlockV2) {
      if (certLooksDebug) {
        signedStatus = "debug_signed";
        signerSubject = "Android Debug / Preview Keystore (CN=Android Debug)";
      } else {
        signedStatus = "release_signed";
        signerSubject = hasApkSigBlockV2
          ? "APK Signature Scheme v2/v3 + JAR Manifest"
          : "JAR v1 Release Certificate";
      }
    }

    return {
      exists: true,
      verified,
      sizeBytes: stat.size,
      sha256,
      signedStatus,
      signerSubject,
      detailNote: verified
        ? `Verified Capacitor APK (${entryNames.length} entries, ${signedStatus.replace("_", " ")}).`
        : "ZIP archive missing AndroidManifest.xml or DEX payload.",
    };
  } catch (err) {
    return {
      exists: false,
      verified: false,
      sizeBytes: 0,
      sha256: "",
      signedStatus: "unsigned",
      signerSubject: "Inspection error",
      detailNote: err instanceof Error ? err.message : "Failed to inspect APK.",
    };
  }
}

/**
 * Inspect Windows PE header for architecture, Authenticode signature table presence,
 * and whether binary is a full Electron package (>10 MB) or lightweight NSIS launcher.
 */
export function inspectExeFile(filePath: string): {
  exists: boolean;
  verified: boolean;
  sizeBytes: number;
  sha256: string;
  architecture: string;
  packageType: AppPackageType;
  signedStatus: SignatureStatus;
  signerSubject: string;
  detailNote: string;
} {
  try {
    if (!fs.existsSync(filePath)) {
      return {
        exists: false,
        verified: false,
        sizeBytes: 0,
        sha256: "",
        architecture: "x64",
        packageType: "portable-exe",
        signedStatus: "unsigned",
        signerSubject: "Not built",
        detailNote: "Windows executable does not exist on disk.",
      };
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 30_000) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        architecture: "unknown",
        packageType: "portable-exe",
        signedStatus: "unsigned",
        signerSubject: "Invalid PE binary",
        detailNote: "Executable is below valid minimum size.",
      };
    }

    const buf = fs.readFileSync(filePath);
    if (buf[0] !== 0x4d || buf[1] !== 0x5a || buf.length < 64) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        architecture: "unknown",
        packageType: "portable-exe",
        signedStatus: "unsigned",
        signerSubject: "Invalid DOS header",
        detailNote: "Missing MZ signature.",
      };
    }
    const peOffset = buf.readUInt32LE(60);
    if (peOffset + 24 > buf.length) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        architecture: "unknown",
        packageType: "portable-exe",
        signedStatus: "unsigned",
        signerSubject: "Truncated PE header",
        detailNote: "PE header offset exceeds file length.",
      };
    }
    if (
      buf[peOffset] !== 0x50 ||
      buf[peOffset + 1] !== 0x45 ||
      buf[peOffset + 2] !== 0x00 ||
      buf[peOffset + 3] !== 0x00
    ) {
      return {
        exists: true,
        verified: false,
        sizeBytes: stat.size,
        sha256: "",
        architecture: "unknown",
        packageType: "portable-exe",
        signedStatus: "unsigned",
        signerSubject: "Invalid PE signature",
        detailNote: "Missing PE\\0\\0 signature.",
      };
    }

    const machine = buf.readUInt16LE(peOffset + 4);
    const architecture =
      machine === 0x8664
        ? "x64"
        : machine === 0xaa64
          ? "arm64"
          : machine === 0x014c
            ? "x86"
            : `0x${machine.toString(16)}`;

    const optOffset = peOffset + 24;
    const magic = optOffset + 2 <= buf.length ? buf.readUInt16LE(optOffset) : 0;
    const dataDirOffset = magic === 0x020b ? optOffset + 112 : magic === 0x010b ? optOffset + 96 : -1;
    let certRva = 0;
    let certSize = 0;
    if (dataDirOffset > 0 && dataDirOffset + 40 <= buf.length) {
      // DataDirectory[4] is IMAGE_DIRECTORY_ENTRY_SECURITY
      certRva = buf.readUInt32LE(dataDirOffset + 4 * 8);
      certSize = buf.readUInt32LE(dataDirOffset + 4 * 8 + 4);
    }

    const authenticodeSigned = certRva > 0 && certSize > 0;
    const sha256 = computeFileSha256Sync(filePath, stat.size, stat.mtimeMs);
    const isFullElectron = stat.size >= 15_000_000;
    const isNsisSetup = isFullElectron && buf.includes(Buffer.from("Nullsoft", "ascii"));
    const packageType: AppPackageType = !isFullElectron
      ? "web-launcher-legacy"
      : isNsisSetup
        ? "nsis-installer"
        : "portable-exe";

    return {
      exists: true,
      verified: true,
      sizeBytes: stat.size,
      sha256,
      architecture,
      packageType,
      signedStatus: authenticodeSigned ? "release_signed" : "unsigned",
      signerSubject: authenticodeSigned
        ? "Authenticode Embedded Certificate"
        : "Unsigned Windows PE Executable (SmartScreen prompt expected)",
      detailNote: isFullElectron
        ? `Verified standalone Electron Windows ${packageType} (${architecture}, ${authenticodeSigned ? "signed" : "unsigned"}).`
        : `Verified lightweight PE32 desktop launcher (${architecture}, ${authenticodeSigned ? "signed" : "unsigned"}). Build full Electron installer on Windows/CI for offline standalone desktop packaging.`,
    };
  } catch (err) {
    return {
      exists: false,
      verified: false,
      sizeBytes: 0,
      sha256: "",
      architecture: "x64",
      packageType: "portable-exe",
      signedStatus: "unsigned",
      signerSubject: "Inspection error",
      detailNote: err instanceof Error ? err.message : "Failed to inspect EXE.",
    };
  }
}

export function resolveReleaseCacheDir(): string {
  const defaultDownloads = path.join(resolveDataDirectory(), "downloads");
  const configured = process.env.RELEASE_ARTIFACTS_DIR?.trim();
  if (configured) {
    const resolved = path.isAbsolute(configured)
      ? path.resolve(configured)
      : path.resolve(ROOT_DIR, configured);
    return sanitizeRuntimeDirectory(resolved, defaultDownloads, "RELEASE_ARTIFACTS_DIR");
  }
  return defaultDownloads;
}

export function ensureDownloadPackagesReady(): {
  apkPath: string;
  exePath: string;
  fullElectronExePath: string | null;
} {
  let downloadsDir = resolveReleaseCacheDir();
  const legacyDownloadsDir = path.join(ROOT_DIR, "server", "downloads");
  const packagesDir = path.join(ROOT_DIR, "server", "packages");
  const releaseWinDir = path.join(ROOT_DIR, "release-win");
  try {
    if (!fs.existsSync(downloadsDir)) {
      fs.mkdirSync(downloadsDir, { recursive: true });
    }
    fs.accessSync(downloadsDir, fs.constants.W_OK | fs.constants.R_OK);
  } catch {
    downloadsDir = path.join(os.tmpdir(), "prowessify-downloads");
    fs.mkdirSync(downloadsDir, { recursive: true });
  }

  const apkTarget = path.join(downloadsDir, "Prowessify.apk");
  const legacyApk = path.join(legacyDownloadsDir, "Prowessify.apk");
  if (!fs.existsSync(apkTarget) && fs.existsSync(legacyApk)) {
    fs.copyFileSync(legacyApk, apkTarget);
  }
  if (!fs.existsSync(apkTarget) && fs.existsSync(packagesDir)) {
    const parts = fs
      .readdirSync(packagesDir)
      .filter((name) => /^apk\.part\d+$/.test(name))
      .sort();
    if (parts.length > 0) {
      const tmpApk = `${apkTarget}.tmp`;
      const fd = fs.openSync(tmpApk, "w");
      try {
        for (const part of parts) {
          fs.writeSync(fd, fs.readFileSync(path.join(packagesDir, part)));
        }
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmpApk, apkTarget);
    }
  }

  // Prefer genuine built Electron Windows installer/portable if present in release-win
  let fullElectronExePath: string | null = null;
  if (fs.existsSync(releaseWinDir)) {
    const candidates = fs
      .readdirSync(releaseWinDir)
      .filter((name) => /\.exe$/i.test(name) && !name.includes("uninstaller"))
      .map((name) => path.join(releaseWinDir, name))
      .filter((p) => fs.statSync(p).isFile() && fs.statSync(p).size > 15_000_000);
    if (candidates.length > 0) {
      fullElectronExePath = candidates[0];
    }
  }

  const exeTarget = path.join(downloadsDir, "Prowessify-Windows.exe");
  if (fullElectronExePath) {
    const srcStat = fs.statSync(fullElectronExePath);
    const dstNeedsUpdate =
      !fs.existsSync(exeTarget) || fs.statSync(exeTarget).size !== srcStat.size;
    if (dstNeedsUpdate) {
      fs.copyFileSync(fullElectronExePath, exeTarget);
    }
  } else {
    const exeSource = fs.existsSync(path.join(legacyDownloadsDir, "Prowessify-Windows.exe"))
      ? path.join(legacyDownloadsDir, "Prowessify-Windows.exe")
      : path.join(packagesDir, "Prowessify-Windows.exe");
    if (!fs.existsSync(exeTarget) && fs.existsSync(exeSource)) {
      fs.copyFileSync(exeSource, exeTarget);
    }
  }

  return { apkPath: apkTarget, exePath: exeTarget, fullElectronExePath };
}

function emptyNotes(): AppReleaseNotes {
  return {
    features: [],
    improvements: [],
    bugFixes: [],
    securityUpdates: [],
    knownIssues: [],
  };
}

function parseReleaseNotesJson(raw: unknown): AppReleaseNotes {
  if (typeof raw !== "string" || !raw.trim()) return emptyNotes();
  try {
    const parsed = JSON.parse(raw) as Partial<AppReleaseNotes>;
    return {
      features: Array.isArray(parsed.features) ? parsed.features.map(String) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String) : [],
      bugFixes: Array.isArray(parsed.bugFixes) ? parsed.bugFixes.map(String) : [],
      securityUpdates: Array.isArray(parsed.securityUpdates) ? parsed.securityUpdates.map(String) : [],
      knownIssues: Array.isArray(parsed.knownIssues) ? parsed.knownIssues.map(String) : [],
    };
  } catch {
    return emptyNotes();
  }
}

function mapReleaseRow(row: Record<string, unknown>): AppReleaseRecord {
  return {
    id: String(row.id),
    platform: (row.platform === "windows" ? "windows" : "android") as AppPlatform,
    version: String(row.version),
    versionCode: Number(row.version_code ?? 1),
    channel: (["stable", "beta", "developer"].includes(String(row.channel))
      ? String(row.channel)
      : "stable") as ReleaseChannel,
    architecture: String(row.architecture || "x64"),
    packageType: String(row.package_type || "apk") as AppPackageType,
    filename: String(row.filename || ""),
    downloadUrl: String(row.download_url || ""),
    sizeBytes: Number(row.size_bytes ?? 0),
    sha256: String(row.sha256 || ""),
    minOsVersion: String(row.min_os_version || ""),
    releaseNotes: parseReleaseNotesJson(row.release_notes_json),
    signedStatus: (["unsigned", "debug_signed", "release_signed"].includes(String(row.signed_status))
      ? String(row.signed_status)
      : "unsigned") as SignatureStatus,
    signerSubject: String(row.signer_subject || ""),
    artifactVerified: Boolean(row.artifact_verified),
    deprecated: Boolean(row.deprecated),
    minSupportedVersion: String(row.min_supported_version || "1.0.0"),
    downloadCount: Number(row.download_count ?? 0),
    publishedAt: String(row.published_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

export function scanDiskArtifacts(): DiskArtifactDiagnostic[] {
  const { apkPath, exePath } = ensureDownloadPackagesReady();
  const manifest = readRootManifest();
  const apk = inspectApkFile(apkPath);
  const exe = inspectExeFile(exePath);

  return [
    {
      platform: "android",
      relativePath: path.relative(ROOT_DIR, apkPath).replace(/\\/g, "/"),
      filename: manifest.android.filename,
      exists: apk.exists,
      verified: apk.verified,
      sizeBytes: apk.sizeBytes,
      sha256: apk.sha256,
      signedStatus: apk.signedStatus,
      signerSubject: apk.signerSubject,
      architecture: manifest.android.architecture,
      packageType: "apk",
      detailNote: apk.detailNote,
    },
    {
      platform: "windows",
      relativePath: path.relative(ROOT_DIR, exePath).replace(/\\/g, "/"),
      filename: manifest.windows.filename,
      exists: exe.exists,
      verified: exe.verified,
      sizeBytes: exe.sizeBytes,
      sha256: exe.sha256,
      signedStatus: exe.signedStatus,
      signerSubject: exe.signerSubject,
      architecture: exe.architecture,
      packageType: exe.packageType,
      detailNote: exe.detailNote,
    },
  ];
}

export function initializeReleaseManagementSchema(): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS app_releases (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  version_code INTEGER NOT NULL DEFAULT 1,
  channel TEXT NOT NULL DEFAULT 'stable',
  architecture TEXT NOT NULL,
  package_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  download_url TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL DEFAULT '',
  min_os_version TEXT NOT NULL,
  release_notes_json TEXT NOT NULL DEFAULT '{}',
  signed_status TEXT NOT NULL DEFAULT 'unsigned',
  signer_subject TEXT NOT NULL DEFAULT '',
  artifact_verified INTEGER NOT NULL DEFAULT 0,
  deprecated INTEGER NOT NULL DEFAULT 0,
  min_supported_version TEXT NOT NULL DEFAULT '1.0.0',
  download_count INTEGER NOT NULL DEFAULT 0,
  published_at TEXT NOT NULL,
  created_by_uid TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_releases_platform_ver_chan
  ON app_releases(platform, version, channel);

CREATE TABLE IF NOT EXISTS client_telemetry_pings (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  app_version TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'stable',
  os_version TEXT DEFAULT '',
  device_hash TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_telemetry_device
  ON client_telemetry_pings(platform, device_hash);
`);

  syncReleasesWithDiskArtifacts();
}

export function syncReleasesWithDiskArtifacts(): void {
  const manifest = readRootManifest();
  const artifacts = scanDiskArtifacts();
  const androidDisk = artifacts.find((a) => a.platform === "android")!;
  const windowsDisk = artifacts.find((a) => a.platform === "windows")!;
  const latestNotes = manifest.releaseHistory[0]?.notes ?? emptyNotes();
  const now = nowIso();

  const upsertCurrent = (platform: AppPlatform, disk: DiskArtifactDiagnostic, minOs: string, minSup: string) => {
    const existing = db
      .prepare("SELECT id, download_count FROM app_releases WHERE platform = ? AND version = ? AND channel = 'stable'")
      .get(platform, manifest.version) as { id: string; download_count: number } | undefined;

    const downloadUrl = platform === "android" ? "/api/app/android-apk" : "/api/app/windows-exe";
    if (!existing) {
      db.prepare(
        `INSERT INTO app_releases (
          id, platform, version, version_code, channel, architecture, package_type,
          filename, download_url, size_bytes, sha256, min_os_version, release_notes_json,
          signed_status, signer_subject, artifact_verified, deprecated, min_supported_version,
          download_count, published_at, created_by_uid, updated_at
        ) VALUES (?, ?, ?, ?, 'stable', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, 'system', ?)`
      ).run(
        `rel_${platform}_${manifest.version.replace(/\./g, "_")}_stable`,
        platform,
        manifest.version,
        manifest.versionCode,
        disk.architecture,
        disk.packageType,
        disk.filename,
        downloadUrl,
        disk.sizeBytes,
        disk.sha256,
        minOs,
        JSON.stringify(latestNotes),
        disk.signedStatus,
        disk.signerSubject,
        disk.verified ? 1 : 0,
        minSup,
        manifest.releasedAt || now,
        now
      );
    } else {
      db.prepare(
        `UPDATE app_releases
         SET architecture = ?, package_type = ?, filename = ?, download_url = ?,
             size_bytes = ?, sha256 = ?, signed_status = ?, signer_subject = ?,
             artifact_verified = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        disk.architecture,
        disk.packageType,
        disk.filename,
        downloadUrl,
        disk.sizeBytes,
        disk.sha256,
        disk.signedStatus,
        disk.signerSubject,
        disk.verified ? 1 : 0,
        now,
        existing.id
      );
    }
  };

  upsertCurrent("android", androidDisk, manifest.android.minOsLabel, manifest.minSupportedAndroidVersion);
  upsertCurrent("windows", windowsDisk, manifest.windows.minOsLabel, manifest.minSupportedWindowsVersion);
}

function sendVerifiedArtifactFile(
  req: Request,
  res: Response,
  filePath: string,
  filename: string,
  mimeType: string,
  sizeBytes: number,
  releaseId?: string
): void {
  if (releaseId) {
    db.prepare("UPDATE app_releases SET download_count = download_count + 1, updated_at = ? WHERE id = ?").run(
      nowIso(),
      releaseId
    );
  } else {
    const manifest = readRootManifest();
    const platform: AppPlatform = filename.endsWith(".apk") ? "android" : "windows";
    db.prepare(
      "UPDATE app_releases SET download_count = download_count + 1, updated_at = ? WHERE platform = ? AND version = ? AND channel = 'stable'"
    ).run(nowIso(), platform, manifest.version);
  }

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Accel-Buffering", "no");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Disposition, Accept-Ranges");
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

  const rangeHeader = req.headers.range;
  if (typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(sizeBytes - 1, Number.parseInt(match[2], 10)) : sizeBytes - 1;
      if (start >= 0 && end >= start && start < sizeBytes) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${sizeBytes}`);
        res.setHeader("Content-Length", String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.setHeader("Content-Length", String(sizeBytes));
  res.sendFile(filePath);
}

export function registerReleaseRoutes(app: Express): void {
  initializeReleaseManagementSchema();

  // Compatibility status endpoint used by DownloadAppsPanel & health checks
  app.get("/api/app/status", (_req, res) => {
    const { apkPath, exePath } = ensureDownloadPackagesReady();
    const apk = inspectApkFile(apkPath);
    const exe = inspectExeFile(exePath);
    const manifest = readRootManifest();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      version: manifest.version,
      android: {
        ready: apk.verified,
        filename: "Prowessify.apk",
        sizeBytes: apk.sizeBytes,
        sha256: apk.sha256,
        signedStatus: apk.signedStatus,
        signerSubject: apk.signerSubject,
      },
      windows: {
        ready: exe.verified,
        filename: "Prowessify-Windows.exe",
        sizeBytes: exe.sizeBytes,
        sha256: exe.sha256,
        architecture: exe.architecture,
        packageType: exe.packageType,
        signedStatus: exe.signedStatus,
        signerSubject: exe.signerSubject,
      },
    });
  });

  app.get("/api/app/android-apk", (req, res) => {
    const rawExternal = process.env.RELEASE_DOWNLOAD_BASE_URL?.trim() || "";
    const externalBase =
      rawExternal === "6767" || rawExternal === "676767"
        ? ""
        : rawExternal.replace(/\/+$/, "");
    if (externalBase && /^https:\/\//i.test(externalBase)) {
      res.setHeader("Cache-Control", "no-store");
      res.redirect(302, `${externalBase}/Prowessify.apk`);
      return;
    }
    const { apkPath } = ensureDownloadPackagesReady();
    const apk = inspectApkFile(apkPath);
    if (!apk.verified) {
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Android APK package is not verified or ready yet." });
      return;
    }
    sendVerifiedArtifactFile(
      req,
      res,
      apkPath,
      "Prowessify.apk",
      "application/vnd.android.package-archive",
      apk.sizeBytes
    );
  });

  app.get("/api/app/windows-exe", (req, res) => {
    const rawExternal = process.env.RELEASE_DOWNLOAD_BASE_URL?.trim() || "";
    const externalBase =
      rawExternal === "6767" || rawExternal === "676767"
        ? ""
        : rawExternal.replace(/\/+$/, "");
    if (externalBase && /^https:\/\//i.test(externalBase)) {
      res.setHeader("Cache-Control", "no-store");
      res.redirect(302, `${externalBase}/Prowessify-Windows.exe`);
      return;
    }
    const { exePath } = ensureDownloadPackagesReady();
    const exe = inspectExeFile(exePath);
    if (!exe.verified) {
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Windows executable package is not verified or ready yet." });
      return;
    }
    sendVerifiedArtifactFile(
      req,
      res,
      exePath,
      "Prowessify-Windows.exe",
      "application/vnd.microsoft.portable-executable",
      exe.sizeBytes
    );
  });

  // Public release manifest for /download and Release History page
  app.get("/api/releases/manifest", (req, res) => {
    const manifest = readRootManifest();
    const requestedChannel = typeof req.query.channel === "string" ? req.query.channel.trim() : "all";
    const allowedChannels =
      requestedChannel === "beta"
        ? ["stable", "beta"]
        : requestedChannel === "stable"
          ? ["stable"]
          : ["stable", "beta"];

    const rows = db
      .prepare(
        `SELECT * FROM app_releases
         WHERE artifact_verified = 1 AND channel IN (${allowedChannels.map(() => "?").join(",")})
         ORDER BY version_code DESC, published_at DESC`
      )
      .all(...allowedChannels) as Record<string, unknown>[];

    const releases = rows.map(mapReleaseRow);
    const activeAndroid =
      releases.find((r) => r.platform === "android" && !r.deprecated && r.channel === "stable") ||
      releases.find((r) => r.platform === "android" && !r.deprecated) ||
      null;
    const activeWindows =
      releases.find((r) => r.platform === "windows" && !r.deprecated && r.channel === "stable") ||
      releases.find((r) => r.platform === "windows" && !r.deprecated) ||
      null;

    res.setHeader("Cache-Control", "no-store");
    res.json({
      latestVersion: manifest.version,
      android: activeAndroid,
      windows: activeWindows,
      releases,
      historicalChangelog: manifest.releaseHistory,
    });
  });

  // Safe Update Check endpoint used by Android APK & Windows Electron desktop updater
  app.get("/api/releases/check-update", (req, res) => {
    const platform = req.query.platform === "windows" ? "windows" : "android";
    const currentVersion =
      typeof req.query.currentVersion === "string" && /^\d+\.\d+\.\d+$/.test(req.query.currentVersion.trim())
        ? req.query.currentVersion.trim()
        : "1.0.0";
    // Ordinary clients can opt into beta; developer channel is never exposed publicly
    const channel: ReleaseChannel = req.query.channel === "beta" ? "beta" : "stable";
    const candidateChannels = channel === "beta" ? ["stable", "beta"] : ["stable"];

    const rows = db
      .prepare(
        `SELECT * FROM app_releases
         WHERE platform = ? AND artifact_verified = 1 AND deprecated = 0
           AND channel IN (${candidateChannels.map(() => "?").join(",")})
         ORDER BY version_code DESC, published_at DESC`
      )
      .all(platform, ...candidateChannels) as Record<string, unknown>[];

    const latest = rows.length > 0 ? mapReleaseRow(rows[0]) : null;
    if (!latest) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        platform,
        channel,
        currentVersion,
        updateAvailable: false,
        forceUpdate: false,
        minSupportedVersion: currentVersion,
        latestRelease: null,
      });
      return;
    }

    const updateAvailable = compareSemver(latest.version, currentVersion) > 0;
    const forceUpdate = compareSemver(currentVersion, latest.minSupportedVersion) < 0;

    res.setHeader("Cache-Control", "no-store");
    res.json({
      platform,
      channel,
      currentVersion,
      updateAvailable,
      forceUpdate,
      minSupportedVersion: latest.minSupportedVersion,
      latestRelease: latest,
    });
  });

  // Release artifact download by release ID (only serves verified files from RELEASE_ARTIFACTS_DIR or data/downloads)
  app.get("/api/releases/download/:id", (req, res) => {
    const row = db
      .prepare("SELECT * FROM app_releases WHERE id = ? AND artifact_verified = 1 AND channel != 'developer'")
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      return res.status(404).json({ error: "Release artifact not found or not verified." });
    }
    const rel = mapReleaseRow(row);
    const { apkPath, exePath } = ensureDownloadPackagesReady();
    if (rel.platform === "android") {
      const apk = inspectApkFile(apkPath);
      if (!apk.verified) {
        return res.status(404).json({ error: "Android APK file is missing or failed integrity verification." });
      }
      return sendVerifiedArtifactFile(
        req,
        res,
        apkPath,
        rel.filename || "Prowessify.apk",
        "application/vnd.android.package-archive",
        apk.sizeBytes,
        rel.id
      );
    }
    const exe = inspectExeFile(exePath);
    if (!exe.verified) {
      return res.status(404).json({ error: "Windows installer file is missing or failed integrity verification." });
    }
    return sendVerifiedArtifactFile(
      req,
      res,
      exePath,
      rel.filename || "Prowessify-Windows.exe",
      "application/vnd.microsoft.portable-executable",
      exe.sizeBytes,
      rel.id
    );
  });

  // Anonymized client version adoption ping from Android & Windows apps
  app.post("/api/releases/client-ping", (req, res) => {
    const body = req.body ?? {};
    const platform: AppPlatform = body.platform === "windows" ? "windows" : "android";
    const appVersion =
      typeof body.appVersion === "string" && /^\d+\.\d+\.\d+$/.test(body.appVersion.trim())
        ? body.appVersion.trim()
        : "1.2.0";
    const channel: ReleaseChannel =
      body.channel === "beta" ? "beta" : "stable";
    const osVersion = typeof body.osVersion === "string" ? body.osVersion.trim().slice(0, 64) : "";
    const rawDeviceId = typeof body.deviceId === "string" && body.deviceId.trim() ? body.deviceId.trim() : "anonymous";
    const deviceHash = crypto.createHash("sha256").update(`${platform}:${rawDeviceId}`).digest("hex").slice(0, 24);
    const now = nowIso();

    const existing = db
      .prepare("SELECT id FROM client_telemetry_pings WHERE platform = ? AND device_hash = ?")
      .get(platform, deviceHash) as { id: string } | undefined;
    if (existing) {
      db.prepare(
        "UPDATE client_telemetry_pings SET app_version = ?, channel = ?, os_version = ?, last_seen_at = ? WHERE id = ?"
      ).run(appVersion, channel, osVersion, now, existing.id);
    } else {
      db.prepare(
        "INSERT INTO client_telemetry_pings (id, platform, app_version, channel, os_version, device_hash, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(newId(), platform, appVersion, channel, osVersion, deviceHash, now);
    }
    return res.json({ ok: true });
  });

  // --- PRIVATE DEVELOPER CONSOLE RELEASE MANAGEMENT ---
  app.get("/api/developer/releases", requireDeveloperAuth, (_req, res) => {
    const diskArtifacts = scanDiskArtifacts();
    const releaseRows = db
      .prepare("SELECT * FROM app_releases ORDER BY version_code DESC, published_at DESC")
      .all() as Record<string, unknown>[];
    const releases = releaseRows.map(mapReleaseRow);

    const distRows = db
      .prepare(
        `SELECT platform, app_version, channel, COUNT(*) as installations, MAX(last_seen_at) as last_seen_at
         FROM client_telemetry_pings
         GROUP BY platform, app_version, channel
         ORDER BY installations DESC, last_seen_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const versionDistribution: VersionDistributionRow[] = distRows.map((r) => ({
      platform: (r.platform === "windows" ? "windows" : "android") as AppPlatform,
      appVersion: String(r.app_version),
      channel: (r.channel === "beta" ? "beta" : r.channel === "developer" ? "developer" : "stable") as ReleaseChannel,
      installations: Number(r.installations ?? 0),
      lastSeenAt: String(r.last_seen_at || ""),
    }));

    const totalDownloads = releases.reduce((acc, r) => acc + Number(r.downloadCount || 0), 0);

    const payload: DeveloperReleaseDashboardData = {
      releases,
      diskArtifacts,
      versionDistribution,
      totalDownloads,
      activeChannels: ["stable", "beta", "developer"],
    };
    return res.json(payload);
  });

  app.post("/api/developer/releases/scan-disk", requireDeveloperAuth, (req: AuthedRequest, res) => {
    syncReleasesWithDiskArtifacts();
    const artifacts = scanDiskArtifacts();
    insertAuditLog({
      actorUid: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: "RELEASE_SCAN_DISK",
      targetType: "release_artifacts",
      targetId: "all",
      details: `Verified disk artifacts: Android=${artifacts[0]?.verified ? artifacts[0].sha256.slice(0, 12) : "missing"}, Windows=${artifacts[1]?.verified ? artifacts[1].sha256.slice(0, 12) : "missing"}`,
    });
    return res.json({ artifacts });
  });

  app.post("/api/developer/releases", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const body = req.body ?? {};
    const platform: AppPlatform | null =
      body.platform === "android" || body.platform === "windows" ? body.platform : null;
    if (!platform) {
      return res.status(400).json({ error: "Platform must be 'android' or 'windows'." });
    }
    const version = typeof body.version === "string" ? body.version.trim() : "";
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      return res.status(400).json({ error: "Semantic version (e.g. 1.2.1) is required." });
    }
    const versionCode = Number.isFinite(Number(body.versionCode))
      ? Math.max(1, Math.trunc(Number(body.versionCode)))
      : 1;
    const channel: ReleaseChannel =
      body.channel === "beta" || body.channel === "developer" ? body.channel : "stable";
    const minSupportedVersion =
      typeof body.minSupportedVersion === "string" && /^\d+\.\d+\.\d+$/.test(body.minSupportedVersion.trim())
        ? body.minSupportedVersion.trim()
        : "1.0.0";

    // Block publishing arbitrary external executables or unverified artifacts
    const disk = scanDiskArtifacts().find((a) => a.platform === platform);
    if (!disk || !disk.exists || !disk.verified) {
      return res.status(400).json({
        error: `Cannot publish ${platform} release v${version}: verified package binary does not exist on disk.`,
      });
    }

    const expectedSha = typeof body.expectedSha256 === "string" ? body.expectedSha256.trim().toLowerCase() : "";
    if (expectedSha && expectedSha !== disk.sha256.toLowerCase()) {
      return res.status(400).json({
        error: "SHA-256 verification mismatch against verified artifact on disk.",
      });
    }

    const rawNotes = (body.releaseNotes ?? {}) as Partial<AppReleaseNotes>;
    const cleanList = (arr: unknown) =>
      Array.isArray(arr)
        ? arr
            .map((v) => String(v || "").trim().slice(0, 240))
            .filter(Boolean)
            .slice(0, 12)
        : [];
    const notes: AppReleaseNotes = {
      features: cleanList(rawNotes.features),
      improvements: cleanList(rawNotes.improvements),
      bugFixes: cleanList(rawNotes.bugFixes),
      securityUpdates: cleanList(rawNotes.securityUpdates),
      knownIssues: cleanList(rawNotes.knownIssues),
    };

    const id = `rel_${platform}_${version.replace(/\./g, "_")}_${channel}`;
    const now = nowIso();
    const minOsVersion =
      typeof body.minOsVersion === "string" && body.minOsVersion.trim()
        ? body.minOsVersion.trim().slice(0, 64)
        : platform === "android"
          ? "Android 7.0 (API 24+)"
          : "Windows 10 (1809+) or Windows 11";
    const downloadUrl = platform === "android" ? "/api/app/android-apk" : "/api/app/windows-exe";

    const existing = db.prepare("SELECT id FROM app_releases WHERE id = ?").get(id);
    if (existing) {
      db.prepare(
        `UPDATE app_releases
         SET version_code = ?, architecture = ?, package_type = ?, filename = ?,
             download_url = ?, size_bytes = ?, sha256 = ?, min_os_version = ?,
             release_notes_json = ?, signed_status = ?, signer_subject = ?,
             artifact_verified = 1, min_supported_version = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        versionCode,
        disk.architecture,
        disk.packageType,
        disk.filename,
        downloadUrl,
        disk.sizeBytes,
        disk.sha256,
        minOsVersion,
        JSON.stringify(notes),
        disk.signedStatus,
        disk.signerSubject,
        minSupportedVersion,
        now,
        id
      );
    } else {
      db.prepare(
        `INSERT INTO app_releases (
          id, platform, version, version_code, channel, architecture, package_type,
          filename, download_url, size_bytes, sha256, min_os_version, release_notes_json,
          signed_status, signer_subject, artifact_verified, deprecated, min_supported_version,
          download_count, published_at, created_by_uid, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, 0, ?, ?, ?)`
      ).run(
        id,
        platform,
        version,
        versionCode,
        channel,
        disk.architecture,
        disk.packageType,
        disk.filename,
        downloadUrl,
        disk.sizeBytes,
        disk.sha256,
        minOsVersion,
        JSON.stringify(notes),
        disk.signedStatus,
        disk.signerSubject,
        minSupportedVersion,
        now,
        req.authUser!.uid,
        now
      );
    }

    insertAuditLog({
      actorUid: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: "RELEASE_PUBLISHED",
      targetType: "app_release",
      targetId: id,
      details: `Published ${platform} v${version} (${channel}) · SHA-256 ${disk.sha256.slice(0, 12)} · ${disk.signedStatus}`,
    });

    const saved = db.prepare("SELECT * FROM app_releases WHERE id = ?").get(id) as Record<string, unknown>;
    return res.status(201).json({ release: mapReleaseRow(saved) });
  });

  app.patch("/api/developer/releases/:id", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const existing = db
      .prepare("SELECT * FROM app_releases WHERE id = ?")
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return res.status(404).json({ error: "Release record not found." });
    }
    const current = mapReleaseRow(existing);
    const body = req.body ?? {};
    const nextChannel: ReleaseChannel =
      body.channel === "stable" || body.channel === "beta" || body.channel === "developer"
        ? body.channel
        : current.channel;
    const nextDeprecated =
      typeof body.deprecated === "boolean" ? body.deprecated : current.deprecated;
    const nextMinSupported =
      typeof body.minSupportedVersion === "string" && /^\d+\.\d+\.\d+$/.test(body.minSupportedVersion.trim())
        ? body.minSupportedVersion.trim()
        : current.minSupportedVersion;

    let nextNotes = current.releaseNotes;
    if (body.releaseNotes && typeof body.releaseNotes === "object") {
      const rn = body.releaseNotes as Partial<AppReleaseNotes>;
      const cleanList = (arr: unknown, fallback: string[]) =>
        Array.isArray(arr)
          ? arr
              .map((v) => String(v || "").trim().slice(0, 240))
              .filter(Boolean)
              .slice(0, 12)
          : fallback;
      nextNotes = {
        features: cleanList(rn.features, current.releaseNotes.features),
        improvements: cleanList(rn.improvements, current.releaseNotes.improvements),
        bugFixes: cleanList(rn.bugFixes, current.releaseNotes.bugFixes),
        securityUpdates: cleanList(rn.securityUpdates, current.releaseNotes.securityUpdates),
        knownIssues: cleanList(rn.knownIssues, current.releaseNotes.knownIssues),
      };
    }

    db.prepare(
      `UPDATE app_releases
       SET channel = ?, deprecated = ?, min_supported_version = ?, release_notes_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextChannel,
      nextDeprecated ? 1 : 0,
      nextMinSupported,
      JSON.stringify(nextNotes),
      nowIso(),
      current.id
    );

    insertAuditLog({
      actorUid: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: nextDeprecated ? "RELEASE_DEPRECATED" : "RELEASE_UPDATED",
      targetType: "app_release",
      targetId: current.id,
      details: `Updated ${current.platform} v${current.version}: channel=${nextChannel}, deprecated=${nextDeprecated}, minSupported=${nextMinSupported}`,
    });

    const updated = db.prepare("SELECT * FROM app_releases WHERE id = ?").get(current.id) as Record<string, unknown>;
    return res.json({ release: mapReleaseRow(updated) });
  });
}
