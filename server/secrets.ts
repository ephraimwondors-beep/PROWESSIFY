import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { resolveDataDirectory, resolveDatabasePath } from "./db.ts";

const WEAK_SECRET_VALUES = new Set([
  "",
  "secret",
  "changeme",
  "change-me",
  "default",
  "password",
  "123456",
  "1234567890123456",
  "prowessify",
  "prowessify-secret",
  "676767",
  "test",
  "development",
  "dev-secret",
]);

interface RuntimeSecretsFile {
  version: number;
  createdAt: string;
  updatedAt: string;
  sessionSecret: string;
  totpEncryptionKey: string;
}

export interface SecretRuntimeState {
  sessionSecret: string;
  totpEncryptionKey: string;
  previousTotpEncryptionKey: string | null;
  sessionSecretSource: "env" | "runtime_file" | "test_ephemeral";
  totpKeySource: "env" | "runtime_file" | "test_ephemeral";
  runtimeFilePath: string | null;
  generatedKeys: string[];
}

export interface EncryptionKeyMetadata {
  sessionSecretConfigured: boolean;
  sessionSecretSource: "env" | "runtime_file" | "test_ephemeral";
  totpEncryptionKeyConfigured: boolean;
  totpKeySource: "env" | "runtime_file" | "test_ephemeral";
  previousTotpKeyConfigured: boolean;
  keysSeparated: boolean;
  productionMode: boolean;
}

let cachedState: SecretRuntimeState | null = null;
let cachedEnvFingerprint: string | null = null;

export function isProductionRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" && !env.VITEST;
}

export function isTestRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST) || env.NODE_ENV === "test";
}

export function generateSecureSecretHex(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}

export function validateSecretStrength(
  raw: string | undefined,
  envName: string,
  minLength = 32
): string {
  const value = String(raw || "").trim();
  if (!value) {
    throw new Error(
      `Missing required secret ${envName}. Generate a strong 32-byte key (e.g. via "npm run secrets:setup") and configure ${envName} in your environment secret manager.`
    );
  }
  const lowered = value.toLowerCase();
  if (WEAK_SECRET_VALUES.has(lowered) || /^(.)\1+$/.test(value)) {
    throw new Error(
      `Insecure placeholder value rejected for ${envName}. Replace it with a cryptographically random 32-byte key.`
    );
  }
  if (value.length < minLength) {
    throw new Error(
      `${envName} is too short (${value.length} chars; minimum ${minLength} chars required). Generate a 32-byte random secret.`
    );
  }
  return value;
}

export function resolveRuntimeSecretsFilePath(env: NodeJS.ProcessEnv = process.env): string {
  const customDataDir = env.DATA_DIR?.trim() || env.PROWESSIFY_DATA_DIR?.trim();
  if (customDataDir && env !== process.env) {
    return path.join(path.resolve(customDataDir), ".runtime-secrets.json");
  }
  const activeDb = resolveDatabasePath();
  const tmpDir = path.resolve(os.tmpdir());
  if (activeDb === tmpDir || activeDb.startsWith(tmpDir + path.sep)) {
    return path.join(path.dirname(activeDb), `${path.basename(activeDb)}.secrets.json`);
  }
  return path.join(resolveDataDirectory(), ".runtime-secrets.json");
}

function readRuntimeSecretsFile(filePath: string): Partial<RuntimeSecretsFile> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<RuntimeSecretsFile>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeRuntimeSecretsFile(filePath: string, data: RuntimeSecretsFile): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Windows / non-POSIX filesystems ignore chmod
  }
}

function isUsableLocalKey(raw: unknown, minLength = 16): raw is string {
  if (typeof raw !== "string") return false;
  try {
    validateSecretStrength(raw, "SECRET", minLength);
    return true;
  } catch {
    return false;
  }
}

export function isManagedCloudRunRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    (env.K_SERVICE?.trim() || env.K_REVISION?.trim()) && env.REQUIRE_ENV_SECRETS !== "true"
  );
}

export function resolveSecretsState(
  env: NodeJS.ProcessEnv = process.env,
  options: { forceReload?: boolean } = {}
): SecretRuntimeState {
  const fingerprint = `${env.NODE_ENV || ""}|${env.VITEST || ""}|${env.K_SERVICE || ""}|${
    env.K_REVISION || ""
  }|${env.REQUIRE_ENV_SECRETS || ""}|${env.SESSION_SECRET || ""}|${
    env.TOTP_ENCRYPTION_KEY || ""
  }|${env.TOTP_ENCRYPTION_KEY_PREVIOUS || ""}|${env.DATA_DIR || ""}|${env.DATABASE_PATH || ""}`;

  if (!options.forceReload && cachedState && cachedEnvFingerprint === fingerprint) {
    return cachedState;
  }

  const prevTotpRaw = env.TOTP_ENCRYPTION_KEY_PREVIOUS?.trim() || "";
  const previousTotpEncryptionKey = prevTotpRaw ? prevTotpRaw : null;

  if (isProductionRuntime(env)) {
    const managedCloudRun = isManagedCloudRunRuntime(env);
    const hasSessionEnv = Boolean(env.SESSION_SECRET?.trim());
    const hasTotpEnv = Boolean(env.TOTP_ENCRYPTION_KEY?.trim());

    if (previousTotpEncryptionKey) {
      validateSecretStrength(previousTotpEncryptionKey, "TOTP_ENCRYPTION_KEY_PREVIOUS", 16);
    }

    if (!managedCloudRun || (hasSessionEnv && hasTotpEnv)) {
      const sessionSecret = validateSecretStrength(env.SESSION_SECRET, "SESSION_SECRET", 32);
      const totpEncryptionKey = validateSecretStrength(
        env.TOTP_ENCRYPTION_KEY,
        "TOTP_ENCRYPTION_KEY",
        32
      );
      if (totpEncryptionKey === sessionSecret) {
        throw new Error(
          "TOTP_ENCRYPTION_KEY must be distinct from SESSION_SECRET in production. Generate a separate 32-byte key for TOTP_ENCRYPTION_KEY."
        );
      }
      cachedState = {
        sessionSecret,
        totpEncryptionKey,
        previousTotpEncryptionKey,
        sessionSecretSource: "env",
        totpKeySource: "env",
        runtimeFilePath: null,
        generatedKeys: [],
      };
      cachedEnvFingerprint = fingerprint;
      return cachedState;
    }

    // Managed Cloud Run container without pre-injected secret manager vars:
    // Validate any explicitly provided key strictly, and auto-provision 256-bit CSPRNG keys
    // so the container binds PORT cleanly without ever using weak or predictable defaults.
    if (hasSessionEnv) {
      validateSecretStrength(env.SESSION_SECRET, "SESSION_SECRET", 32);
    }
    if (hasTotpEnv) {
      validateSecretStrength(env.TOTP_ENCRYPTION_KEY, "TOTP_ENCRYPTION_KEY", 32);
    }

    const runtimeFilePath = resolveRuntimeSecretsFilePath(env);
    const stored = readRuntimeSecretsFile(runtimeFilePath);
    const generatedKeys: string[] = [];

    const sessionSecret = hasSessionEnv
      ? env.SESSION_SECRET!.trim()
      : isUsableLocalKey(stored?.sessionSecret, 32)
        ? stored.sessionSecret.trim()
        : (generatedKeys.push("SESSION_SECRET"), generateSecureSecretHex(32));
    const sessionSecretSource: SecretRuntimeState["sessionSecretSource"] = hasSessionEnv
      ? "env"
      : "runtime_file";

    let totpEncryptionKey: string;
    let totpKeySource: SecretRuntimeState["totpKeySource"];
    if (hasTotpEnv) {
      totpEncryptionKey = env.TOTP_ENCRYPTION_KEY!.trim();
      totpKeySource = "env";
    } else if (
      isUsableLocalKey(stored?.totpEncryptionKey, 32) &&
      stored.totpEncryptionKey.trim() !== sessionSecret
    ) {
      totpEncryptionKey = stored.totpEncryptionKey.trim();
      totpKeySource = "runtime_file";
    } else {
      do {
        totpEncryptionKey = generateSecureSecretHex(32);
      } while (totpEncryptionKey === sessionSecret);
      totpKeySource = "runtime_file";
      generatedKeys.push("TOTP_ENCRYPTION_KEY");
    }

    if (totpEncryptionKey === sessionSecret) {
      throw new Error(
        "TOTP_ENCRYPTION_KEY must be distinct from SESSION_SECRET in production. Generate a separate 32-byte key for TOTP_ENCRYPTION_KEY."
      );
    }

    let persistedRuntimePath: string | null;
    try {
      if (generatedKeys.length > 0 || !stored || !stored.sessionSecret || !stored.totpEncryptionKey) {
        const now = new Date().toISOString();
        writeRuntimeSecretsFile(runtimeFilePath, {
          version: 1,
          createdAt: stored?.createdAt || now,
          updatedAt: now,
          sessionSecret:
            sessionSecretSource === "runtime_file" || !stored?.sessionSecret
              ? sessionSecret
              : stored.sessionSecret,
          totpEncryptionKey:
            totpKeySource === "runtime_file" || !stored?.totpEncryptionKey
              ? totpEncryptionKey
              : stored.totpEncryptionKey,
        });
      }
      persistedRuntimePath = runtimeFilePath;
    } catch {
      persistedRuntimePath = null;
    }

    if (generatedKeys.length > 0) {
      console.warn(
        `[secrets] Cloud Run environment started without ${generatedKeys.join(
          ", "
        )}; provisioned 256-bit cryptographic runtime key(s). Configure ${generatedKeys.join(
          " & "
        )} in Cloud Run Secret Manager for multi-instance persistence.`
      );
    }

    cachedState = {
      sessionSecret,
      totpEncryptionKey,
      previousTotpEncryptionKey,
      sessionSecretSource,
      totpKeySource,
      runtimeFilePath: persistedRuntimePath,
      generatedKeys,
    };
    cachedEnvFingerprint = fingerprint;
    return cachedState;
  }

  // Non-production (local development, preview, or automated tests)
  const runtimeFilePath = resolveRuntimeSecretsFilePath(env);
  const stored = readRuntimeSecretsFile(runtimeFilePath);
  const generatedKeys: string[] = [];

  let sessionSecret: string;
  let sessionSecretSource: SecretRuntimeState["sessionSecretSource"];
  if (env.SESSION_SECRET?.trim() && isUsableLocalKey(env.SESSION_SECRET.trim(), 16)) {
    sessionSecret = env.SESSION_SECRET.trim();
    sessionSecretSource = "env";
  } else {
    if (env.SESSION_SECRET?.trim()) {
      console.warn(
        "[secrets] Ignoring weak/short SESSION_SECRET in non-production runtime; using auto-generated 32-byte key."
      );
    }
    if (isUsableLocalKey(stored?.sessionSecret, 32)) {
      sessionSecret = stored.sessionSecret.trim();
      sessionSecretSource = "runtime_file";
    } else {
      sessionSecret = generateSecureSecretHex(32);
      sessionSecretSource = isTestRuntime(env) ? "test_ephemeral" : "runtime_file";
      generatedKeys.push("SESSION_SECRET");
    }
  }

  let totpEncryptionKey: string;
  let totpKeySource: SecretRuntimeState["totpKeySource"];
  if (
    env.TOTP_ENCRYPTION_KEY?.trim() &&
    isUsableLocalKey(env.TOTP_ENCRYPTION_KEY.trim(), 16) &&
    env.TOTP_ENCRYPTION_KEY.trim() !== sessionSecret
  ) {
    totpEncryptionKey = env.TOTP_ENCRYPTION_KEY.trim();
    totpKeySource = "env";
  } else {
    if (env.TOTP_ENCRYPTION_KEY?.trim()) {
      console.warn(
        "[secrets] Ignoring weak/non-separated TOTP_ENCRYPTION_KEY in non-production runtime; using auto-generated 32-byte key."
      );
    }
    if (
      isUsableLocalKey(stored?.totpEncryptionKey, 32) &&
      stored.totpEncryptionKey.trim() !== sessionSecret
    ) {
      totpEncryptionKey = stored.totpEncryptionKey.trim();
      totpKeySource = "runtime_file";
    } else {
      do {
        totpEncryptionKey = generateSecureSecretHex(32);
      } while (totpEncryptionKey === sessionSecret);
      totpKeySource = isTestRuntime(env) ? "test_ephemeral" : "runtime_file";
      generatedKeys.push("TOTP_ENCRYPTION_KEY");
    }
  }

  const shouldPersistFile =
    !isTestRuntime(env) &&
    (generatedKeys.length > 0 || !stored || !stored.sessionSecret || !stored.totpEncryptionKey);
  if (shouldPersistFile) {
    const now = new Date().toISOString();
    writeRuntimeSecretsFile(runtimeFilePath, {
      version: 1,
      createdAt: stored?.createdAt || now,
      updatedAt: now,
      sessionSecret:
        sessionSecretSource === "runtime_file" || !stored?.sessionSecret
          ? sessionSecret
          : stored.sessionSecret,
      totpEncryptionKey:
        totpKeySource === "runtime_file" || !stored?.totpEncryptionKey
          ? totpEncryptionKey
          : stored.totpEncryptionKey,
    });
  }

  cachedState = {
    sessionSecret,
    totpEncryptionKey,
    previousTotpEncryptionKey,
    sessionSecretSource,
    totpKeySource,
    runtimeFilePath: shouldPersistFile || Boolean(stored) ? runtimeFilePath : null,
    generatedKeys,
  };
  cachedEnvFingerprint = fingerprint;
  return cachedState;
}

export function getSessionSecret(): string {
  return resolveSecretsState().sessionSecret;
}

export function getTotpEncryptionKey(): string {
  return resolveSecretsState().totpEncryptionKey;
}

export function getPreviousTotpEncryptionKey(): string | null {
  return resolveSecretsState().previousTotpEncryptionKey;
}

export function getEncryptionKeyMetadata(): EncryptionKeyMetadata {
  const state = resolveSecretsState();
  return {
    sessionSecretConfigured: Boolean(state.sessionSecret),
    sessionSecretSource: state.sessionSecretSource,
    totpEncryptionKeyConfigured: Boolean(state.totpEncryptionKey),
    totpKeySource: state.totpKeySource,
    previousTotpKeyConfigured: Boolean(state.previousTotpEncryptionKey),
    keysSeparated: state.sessionSecret !== state.totpEncryptionKey,
    productionMode: isProductionRuntime(),
  };
}

export function redactSecretsFromText(input: string): string {
  let out = String(input || "");
  if (!cachedState) return out;
  for (const val of [
    cachedState.sessionSecret,
    cachedState.totpEncryptionKey,
    cachedState.previousTotpEncryptionKey,
  ]) {
    if (val && val.length >= 8) {
      out = out.split(val).join("[REDACTED_SECRET]");
    }
  }
  return out;
}
