import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ensureDownloadPackagesReady, inspectApkFile, inspectExeFile } from "../server/releaseRoutes.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function main() {
  const cmd = process.argv[2] || "verify";
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
    version: string;
  };
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, "release-manifest.json"), "utf8")
  ) as {
    version: string;
    versionCode: number;
    android: { filename: string; packageId: string };
    windows: { filename: string; appId: string };
  };

  if (manifest.version !== pkg.version) {
    throw new Error(
      `Version mismatch: package.json=${pkg.version} vs release-manifest.json=${manifest.version}`
    );
  }

  const requiredConfigs = [
    "capacitor.config.ts",
    "electron-builder.json",
    "electron/main.cjs",
    "android/app/build.gradle",
    "android/app/src/main/AndroidManifest.xml",
  ];
  for (const rel of requiredConfigs) {
    if (!fs.existsSync(path.join(ROOT_DIR, rel))) {
      throw new Error(`Missing required packaging config: ${rel}`);
    }
  }

  const manifestXml = fs.readFileSync(
    path.join(ROOT_DIR, "android/app/src/main/AndroidManifest.xml"),
    "utf8"
  );
  if (!manifestXml.includes('android:allowBackup="false"')) {
    throw new Error("AndroidManifest.xml must enforce android:allowBackup=\"false\".");
  }

  const requireBinaries =
    process.argv.includes("--require-binaries") || Boolean(process.env.RELEASE_ARTIFACTS_DIR?.trim());
  const externalBaseUrl = process.env.RELEASE_DOWNLOAD_BASE_URL?.trim() || "";

  const { apkPath, exePath } = ensureDownloadPackagesReady();
  const apk = inspectApkFile(apkPath);
  const exe = inspectExeFile(exePath);

  if (requireBinaries) {
    if (!apk.verified) {
      throw new Error(`Android APK verification failed: ${apk.detailNote}`);
    }
    if (!exe.verified) {
      throw new Error(`Windows EXE verification failed: ${exe.detailNote}`);
    }
  }

  console.log(
    JSON.stringify(
      {
        command: cmd,
        version: manifest.version,
        versionCode: manifest.versionCode,
        distributionMode: externalBaseUrl
          ? "external_cdn_or_github_releases"
          : apk.verified && exe.verified
            ? "local_runtime_artifacts"
            : "configs_verified_external_artifacts_pending",
        externalBaseUrl: externalBaseUrl || null,
        android: {
          verified: apk.verified,
          sizeBytes: apk.sizeBytes,
          sha256: apk.sha256,
          signedStatus: apk.signedStatus,
        },
        windows: {
          verified: exe.verified,
          sizeBytes: exe.sizeBytes,
          sha256: exe.sha256,
          architecture: exe.architecture,
          packageType: exe.packageType,
          signedStatus: exe.signedStatus,
        },
      },
      null,
      2
    )
  );
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
