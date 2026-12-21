import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

export interface HygieneFinding {
  category: "db_artifact" | "secret" | "gitignore" | "large_binary" | "lockfile" | "env_file";
  path: string;
  message: string;
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "data",
  "dist",
  "build",
  "coverage",
  "release-win",
  ".gradle",
]);

const DB_ARTIFACT_REGEX =
  /(^676767($|-)|\.db$|\.db-(wal|shm|journal)$|\.sqlite3?($|-(wal|shm|journal)$)|-(wal|shm|journal)$)/i;

const SECRET_FILE_REGEX =
  /(^\.env(\..+)?$|^\.runtime-secrets\.json$|\.secrets\.json$|service[-_]?account.*\.json$|firebase-adminsdk.*\.json$|\.(pem|key|p12|pfx|jks|keystore)$|release-keystore\.properties$)/i;

const SECRET_CONTENT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { label: "Firebase Admin Service Account Key", regex: /"type"\s*:\s*"service_account"[\s\S]{0,400}"private_key"/ },
  { label: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "GitHub Personal Access Token", regex: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{30,}\b/ },
  { label: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/ },
  { label: "Stripe Live Secret Key", regex: /\bsk_live_[0-9A-Za-z]{20,}\b/ },
  {
    label: "Hardcoded App Cryptographic Secret",
    regex: /\b(?:SESSION_SECRET|TOTP_ENCRYPTION_KEY|TOTP_ENCRYPTION_KEY_PREVIOUS|DEVELOPER_TOTP_SECRET|DEVELOPER_RESET_TOKEN|PROWESSIFY_INFERENCE_API_KEY)\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']/,
  },
];

const TEXT_SCAN_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".md",
  ".rules",
  ".xml",
  ".gradle",
  ".txt",
  ".sh",
]);

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

export function checkGitignoreCompleteness(gitignoreContent: string): string[] {
  const requiredRules = [
    "data/",
    "backups/",
    "db-backups/",
    "*.db",
    "*-wal",
    "*-shm",
    "*-journal",
    "676767",
    "676767/",
    ".env.*",
    "!.env.example",
    "dist/",
    "node_modules/",
    "server/packages/",
    "server/downloads/*.apk",
    "server/downloads/*.exe",
    "!server/downloads/.gitkeep",
    "android/app/src/main/assets/public/",
  ];
  const lines = gitignoreContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  return requiredRules.filter((rule) => !lines.includes(rule));
}

export function runRepoHygieneCheck(options: {
  rootDir?: string;
  onlyRelativePaths?: string[];
  maxBinaryBytes?: number;
} = {}): { ok: boolean; findings: HygieneFinding[]; filesScanned: number } {
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : ROOT_DIR;
  const maxBinaryBytes = options.maxBinaryBytes ?? 5 * 1024 * 1024;
  const findings: HygieneFinding[] = [];

  const gitignorePath = path.join(rootDir, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    findings.push({
      category: "gitignore",
      path: ".gitignore",
      message: ".gitignore file is missing.",
    });
  } else {
    const missing = checkGitignoreCompleteness(fs.readFileSync(gitignorePath, "utf8"));
    for (const rule of missing) {
      findings.push({
        category: "gitignore",
        path: ".gitignore",
        message: `Missing required .gitignore ignore pattern: ${rule}`,
      });
    }
  }

  if (!options.onlyRelativePaths) {
    const pkgPath = path.join(rootDir, "package.json");
    const npmLockPath = path.join(rootDir, "package-lock.json");
    const bunLockPath = path.join(rootDir, "bun.lock");
    if (!fs.existsSync(pkgPath)) {
      findings.push({ category: "lockfile", path: "package.json", message: "Missing package.json." });
    }
    const hasNpmLock = fs.existsSync(npmLockPath) && fs.statSync(npmLockPath).size > 100;
    const hasBunLock = fs.existsSync(bunLockPath) && fs.statSync(bunLockPath).size > 100;
    if (!hasNpmLock && !hasBunLock) {
      findings.push({
        category: "lockfile",
        path: "package-lock.json",
        message: "Missing dependency lockfile (package-lock.json or bun.lock).",
      });
    }
  }

  const candidateFiles = options.onlyRelativePaths
    ? options.onlyRelativePaths
        .map((rel) => path.resolve(rootDir, rel))
        .filter((full) => fs.existsSync(full) && fs.statSync(full).isFile())
    : walkFiles(rootDir);

  for (const fullPath of candidateFiles) {
    const rel = path.relative(rootDir, fullPath).replace(/\\/g, "/");
    const base = path.basename(fullPath);

    if (
      DB_ARTIFACT_REGEX.test(base) ||
      rel.startsWith("676767/") ||
      rel.startsWith("backups/") ||
      rel.startsWith("db-backups/")
    ) {
      findings.push({
        category: "db_artifact",
        path: rel,
        message: "SQLite database/WAL/SHM or backup artifact detected outside data/.",
      });
    }

    if (SECRET_FILE_REGEX.test(base) && base !== ".env.example") {
      findings.push({
        category: "env_file",
        path: rel,
        message: "Sensitive environment, keystore, or service-account file detected.",
      });
    }

    const size = fs.statSync(fullPath).size;
    if (size > maxBinaryBytes) {
      findings.push({
        category: "large_binary",
        path: rel,
        message: `File exceeds ${(maxBinaryBytes / (1024 * 1024)).toFixed(1)} MB repository binary threshold (${(
          size /
          (1024 * 1024)
        ).toFixed(2)} MB).`,
      });
    }

    const ext = path.extname(base).toLowerCase();
    if (
      TEXT_SCAN_EXTS.has(ext) &&
      size <= 2 * 1024 * 1024 &&
      rel !== "scripts/repo-hygiene.ts" &&
      !rel.startsWith("tests/")
    ) {
      const content = fs.readFileSync(fullPath, "utf8");
      for (const pat of SECRET_CONTENT_PATTERNS) {
        if (pat.regex.test(content)) {
          findings.push({
            category: "secret",
            path: rel,
            message: `Potential ${pat.label} pattern matched.`,
          });
        }
      }
    }
  }

  // Verify built frontend assets (dist/assets/*.js) never expose server-only secret identifiers or runtime secrets
  if (!options.onlyRelativePaths) {
    const distAssetsDir = path.join(rootDir, "dist", "assets");
    if (fs.existsSync(distAssetsDir)) {
      const forbiddenBundleIdentifiers = [
        "TOTP_ENCRYPTION_KEY",
        "TOTP_ENCRYPTION_KEY_PREVIOUS",
        "SESSION_SECRET",
        "DEVELOPER_TOTP_SECRET",
        "PROWESSIFY_INFERENCE_API_KEY",
        "VITE_DEVELOPER_RESET_TOKEN",
      ];
      for (const entry of fs.readdirSync(distAssetsDir)) {
        if (!entry.endsWith(".js")) continue;
        const jsPath = path.join(distAssetsDir, entry);
        const jsText = fs.readFileSync(jsPath, "utf8");
        for (const id of forbiddenBundleIdentifiers) {
          if (jsText.includes(id)) {
            findings.push({
              category: "secret",
              path: `dist/assets/${entry}`,
              message: `Server-only secret identifier "${id}" found in client-side bundle.`,
            });
          }
        }
      }
    }
  }

  return {
    ok: findings.length === 0,
    findings,
    filesScanned: candidateFiles.length,
  };
}

function getStagedFiles(): string[] {
  const out = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
    cwd: ROOT_DIR,
    encoding: "utf8",
  });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const staged = process.argv.includes("--staged");
  let onlyRelativePaths: string[] | undefined;
  if (staged) {
    try {
      onlyRelativePaths = getStagedFiles();
    } catch {
      console.error("Unable to inspect staged files (git repository unavailable). Falling back to full scan.");
    }
  }
  const result = runRepoHygieneCheck({ onlyRelativePaths });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    process.exit(1);
  }
}
