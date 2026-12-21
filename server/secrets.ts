import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { getActiveDatabasePath, resolveDataDirectory, resolveDatabasePath } from "./db.ts";

const CONTAINER_PLACEHOLDER_VALUES = new Set(["6767", "676767"]);

export function isContainerPlaceholderValue(raw: unknown): boolean {
  const val = typeof raw === "string" ? raw.trim() : "";
  return Boolean(val) && CONTAINER_PLACEHOLDER_VALUES.has(val);
}

export function stripContainerPlaceholder(raw: unknown): string {
  const val = typeof raw === "string" ? raw.trim() : "";
  return CONTAINER_PLACEHOLDER_VALUES.has(val) ? "" : val;
}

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
  "6767",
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
  developerResetToken?: string;
}

export interface SecretRuntimeState {
  sessionSecret: string;
  totpEncryptionKey: string;
  previousTotpEncryptionKey: string | null;
  developerResetToken: string | null;
  sessionSecretSource: "env" | "runtime_file" | "test_ephemeral";
  totpKeySource: "env" | "runtime_file" | "test_ephemeral";
  developerResetTokenSource: "env" | "runtime_file" | "unset";
  runtimeFilePath: string | null;
  generatedKeys: string[];
  optionalGeneratedKeys: string[];
}

export interface EncryptionKeyMetadata {
  sessionSecretConfigured: boolean;
  sessionSecretSource: "env" | "runtime_file" | "test_ephemeral";
  totpEncryptionKeyConfigured: boolean;
  totpKeySource: "env" | "runtime_file" | "test_ephemeral";
  previousTotpKeyConfigured: boolean;
  developerResetTokenConfigured: boolean;
  developerResetTokenSource: "env" | "runtime_file" | "unset";
  keysSeparated: boolean;
  productionMode: boolean;
}

export interface OptionalServiceEnvStatus {
  envVar: "PROWESSIFY_INFERENCE_URL" | "PROWESSIFY_EMBEDDINGS_URL" | "PROWESSIFY_STT_URL";
  configured: boolean;
  enabled: boolean;
  status: "configured" | "disabled" | "invalid_url";
  message: string;
}

export interface EnvironmentValidationReport {
  productionMode: boolean;
  requiredProductionSecrets: {
    sessionSigningKey: { ready: boolean; source: SecretRuntimeState["sessionSecretSource"] };
    totpEncryption: { ready: boolean; source: SecretRuntimeState["totpKeySource"] };
    previousTotpEncryption: { configured: boolean; status: "active_rotation" | "unset" };
  };
  optionalRecoverySecret: {
    developerRecoveryToken: {
      configured: boolean;
      source: SecretRuntimeState["developerResetTokenSource"];
      status: "configured" | "not_configured";
      message: string;
    };
  };
  optionalServices: {
    inferenceService: OptionalServiceEnvStatus;
    embeddingsService: OptionalServiceEnvStatus;
    sttService: OptionalServiceEnvStatus;
  };
  warnings: string[];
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
  const activeDb = env === process.env ? getActiveDatabasePath() : resolveDatabasePath();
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
  if (env.REQUIRE_ENV_SECRETS === "true") return false;
  return Boolean(
    env.K_SERVICE?.trim() ||
      env.K_REVISION?.trim() ||
      env.K_CONFIGURATION?.trim() ||
      env.CLOUD_RUN_EXECUTION?.trim() ||
      env.CLOUD_RUN_JOB?.trim() ||
      env.GOOGLE_CLOUD_PROJECT?.trim() ||
      env.RENDER?.trim() ||
      env.FLY_APP_NAME?.trim() ||
      env.RAILWAY_ENVIRONMENT?.trim() ||
      env.GAE_SERVICE?.trim() ||
      env.AUTO_PROVISION_SECRETS === "true"
  );
}

function resolveOptionalDeveloperResetToken(params: {
  env: NodeJS.ProcessEnv;
  stored: Partial<RuntimeSecretsFile> | null;
  disallowCollisions: string[];
  allowRuntimeGeneration: boolean;
}): {
  token: string | null;
  source: SecretRuntimeState["developerResetTokenSource"];
  generated: boolean;
} {
  const { env, stored, disallowCollisions, allowRuntimeGeneration } = params;
  const rawEnvRaw = env.DEVELOPER_RESET_TOKEN?.trim() || "";
  const rawEnv = allowRuntimeGeneration && isContainerPlaceholderValue(rawEnvRaw) ? "" : rawEnvRaw;
  if (rawEnv) {
    if (isProductionRuntime(env)) {
      validateSecretStrength(rawEnv, "DEVELOPER_RESET_TOKEN", 16);
      if (disallowCollisions.includes(rawEnv)) {
        throw new Error(
          "DEVELOPER_RESET_TOKEN must be distinct from SESSION_SECRET and TOTP_ENCRYPTION_KEY."
        );
      }
      return { token: rawEnv, source: "env", generated: false };
    }
    if (isUsableLocalKey(rawEnv, 16) && !disallowCollisions.includes(rawEnv)) {
      return { token: rawEnv, source: "env", generated: false };
    }
    console.warn(
      "[secrets] Ignoring weak/non-separated DEVELOPER_RESET_TOKEN in non-production runtime; using auto-generated 32-byte key."
    );
  }

  if (
    isUsableLocalKey(stored?.developerResetToken, 32) &&
    !disallowCollisions.includes(stored.developerResetToken.trim())
  ) {
    return {
      token: stored.developerResetToken.trim(),
      source: "runtime_file",
      generated: false,
    };
  }

  if (!allowRuntimeGeneration) {
    return { token: null, source: "unset", generated: false };
  }

  let candidate: string;
  do {
    candidate = generateSecureSecretHex(32);
  } while (disallowCollisions.includes(candidate));

  return { token: candidate, source: "runtime_file", generated: true };
}

export function resolveSecretsState(
  env: NodeJS.ProcessEnv = process.env,
  options: { forceReload?: boolean } = {}
): SecretRuntimeState {
  const fingerprint = `${env.NODE_ENV || ""}|${env.VITEST || ""}|${env.K_SERVICE || ""}|${
    env.K_REVISION || ""
  }|${env.REQUIRE_ENV_SECRETS || ""}|${env.SESSION_SECRET || ""}|${
    env.TOTP_ENCRYPTION_KEY || ""
  }|${env.TOTP_ENCRYPTION_KEY_PREVIOUS || ""}|${env.DEVELOPER_RESET_TOKEN || ""}|${
    env.DATA_DIR || ""
  }|${env.DATABASE_PATH || ""}`;

  if (!options.forceReload && cachedState && cachedEnvFingerprint === fingerprint) {
    return cachedState;
  }

  const prevTotpRaw = stripContainerPlaceholder(env.TOTP_ENCRYPTION_KEY_PREVIOUS);
  let previousTotpEncryptionKey: string | null = prevTotpRaw ? prevTotpRaw : null;

  if (isProductionRuntime(env)) {
    const managedCloudRun = isManagedCloudRunRuntime(env);
    const sessionEnvRaw = managedCloudRun
      ? stripContainerPlaceholder(env.SESSION_SECRET)
      : env.SESSION_SECRET?.trim() || "";
    const totpEnvRaw = managedCloudRun
      ? stripContainerPlaceholder(env.TOTP_ENCRYPTION_KEY)
      : env.TOTP_ENCRYPTION_KEY?.trim() || "";
    const hasSessionEnv = Boolean(sessionEnvRaw);
    const hasTotpEnv = Boolean(totpEnvRaw);

    if (previousTotpEncryptionKey) {
      validateSecretStrength(previousTotpEncryptionKey, "TOTP_ENCRYPTION_KEY_PREVIOUS", 16);
    }

    if (!managedCloudRun || (hasSessionEnv && hasTotpEnv)) {
      const sessionSecret = validateSecretStrength(sessionEnvRaw, "SESSION_SECRET", 32);
      const totpEncryptionKey = validateSecretStrength(
        totpEnvRaw,
        "TOTP_ENCRYPTION_KEY",
        32
      );
      if (totpEncryptionKey === sessionSecret) {
        throw new Error(
          "TOTP_ENCRYPTION_KEY must be distinct from SESSION_SECRET in production. Generate a separate 32-byte key for TOTP_ENCRYPTION_KEY."
        );
      }
      if (previousTotpEncryptionKey === totpEncryptionKey) {
        previousTotpEncryptionKey = null;
      }

      const runtimeFilePath = resolveRuntimeSecretsFilePath(env);
      const stored = readRuntimeSecretsFile(runtimeFilePath);
      const resetResolved = resolveOptionalDeveloperResetToken({
        env,
        stored,
        disallowCollisions: [sessionSecret, totpEncryptionKey],
        allowRuntimeGeneration: managedCloudRun,
      });

      cachedState = {
        sessionSecret,
        totpEncryptionKey,
        previousTotpEncryptionKey,
        developerResetToken: resetResolved.token,
        sessionSecretSource: "env",
        totpKeySource: "env",
        developerResetTokenSource: resetResolved.source,
        runtimeFilePath: stored ? runtimeFilePath : null,
        generatedKeys: [],
        optionalGeneratedKeys: resetResolved.generated ? ["DEVELOPER_RESET_TOKEN"] : [],
      };
      cachedEnvFingerprint = fingerprint;
      return cachedState;
    }

    // Managed Cloud Run container without pre-injected secret manager vars:
    // Validate any explicitly provided key strictly, and auto-provision 256-bit CSPRNG keys
    // so the container binds PORT cleanly without ever using weak or predictable defaults.
    if (hasSessionEnv) {
      validateSecretStrength(sessionEnvRaw, "SESSION_SECRET", 32);
    }
    if (hasTotpEnv) {
      validateSecretStrength(totpEnvRaw, "TOTP_ENCRYPTION_KEY", 32);
    }

    const runtimeFilePath = resolveRuntimeSecretsFilePath(env);
    const stored = readRuntimeSecretsFile(runtimeFilePath);
    const generatedKeys: string[] = [];
    const optionalGeneratedKeys: string[] = [];

    const sessionSecret = hasSessionEnv
      ? sessionEnvRaw
      : isUsableLocalKey(stored?.sessionSecret, 32)
        ? stored.sessionSecret.trim()
        : (generatedKeys.push("SESSION_SECRET"), generateSecureSecretHex(32));
    const sessionSecretSource: SecretRuntimeState["sessionSecretSource"] = hasSessionEnv
      ? "env"
      : "runtime_file";

    let totpEncryptionKey: string;
    let totpKeySource: SecretRuntimeState["totpKeySource"];
    if (hasTotpEnv) {
      totpEncryptionKey = totpEnvRaw;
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
    if (previousTotpEncryptionKey === totpEncryptionKey) {
      previousTotpEncryptionKey = null;
    }

    const resetResolved = resolveOptionalDeveloperResetToken({
      env,
      stored,
      disallowCollisions: [sessionSecret, totpEncryptionKey],
      allowRuntimeGeneration: true,
    });
    if (resetResolved.generated) {
      optionalGeneratedKeys.push("DEVELOPER_RESET_TOKEN");
    }

    let persistedRuntimePath: string | null;
    try {
      if (
        generatedKeys.length > 0 ||
        optionalGeneratedKeys.length > 0 ||
        !stored ||
        !stored.sessionSecret ||
        !stored.totpEncryptionKey
      ) {
        const now = new Date().toISOString();
        writeRuntimeSecretsFile(runtimeFilePath, {
          version: 2,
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
          developerResetToken:
            resetResolved.source === "runtime_file" && resetResolved.token
              ? resetResolved.token
              : stored?.developerResetToken,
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
      developerResetToken: resetResolved.token,
      sessionSecretSource,
      totpKeySource,
      developerResetTokenSource: resetResolved.source,
      runtimeFilePath: persistedRuntimePath,
      generatedKeys,
      optionalGeneratedKeys,
    };
    cachedEnvFingerprint = fingerprint;
    return cachedState;
  }

  // Non-production (local development, preview, or automated tests)
  const runtimeFilePath = resolveRuntimeSecretsFilePath(env);
  const stored = readRuntimeSecretsFile(runtimeFilePath);
  const generatedKeys: string[] = [];
  const optionalGeneratedKeys: string[] = [];

  let sessionSecret: string;
  let sessionSecretSource: SecretRuntimeState["sessionSecretSource"];
  const devSessionEnv = stripContainerPlaceholder(env.SESSION_SECRET);
  if (devSessionEnv && isUsableLocalKey(devSessionEnv, 16)) {
    sessionSecret = devSessionEnv;
    sessionSecretSource = "env";
  } else {
    if (devSessionEnv) {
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
  const devTotpEnv = stripContainerPlaceholder(env.TOTP_ENCRYPTION_KEY);
  if (
    devTotpEnv &&
    isUsableLocalKey(devTotpEnv, 16) &&
    devTotpEnv !== sessionSecret
  ) {
    totpEncryptionKey = devTotpEnv;
    totpKeySource = "env";
  } else {
    if (devTotpEnv) {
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
  if (previousTotpEncryptionKey === totpEncryptionKey) {
    previousTotpEncryptionKey = null;
  }

  const resetResolved = resolveOptionalDeveloperResetToken({
    env,
    stored,
    disallowCollisions: [sessionSecret, totpEncryptionKey],
    allowRuntimeGeneration: !isTestRuntime(env),
  });
  if (resetResolved.generated) {
    optionalGeneratedKeys.push("DEVELOPER_RESET_TOKEN");
  }

  const shouldPersistFile =
    !isTestRuntime(env) &&
    (generatedKeys.length > 0 ||
      optionalGeneratedKeys.length > 0 ||
      !stored ||
      !stored.sessionSecret ||
      !stored.totpEncryptionKey ||
      !stored.developerResetToken);
  let persistedRuntimePath: string | null = stored ? runtimeFilePath : null;
  if (shouldPersistFile) {
    try {
      const now = new Date().toISOString();
      writeRuntimeSecretsFile(runtimeFilePath, {
        version: 2,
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
        developerResetToken:
          resetResolved.source === "runtime_file" && resetResolved.token
            ? resetResolved.token
            : stored?.developerResetToken,
      });
      persistedRuntimePath = runtimeFilePath;
    } catch {
      persistedRuntimePath = null;
    }
  }

  cachedState = {
    sessionSecret,
    totpEncryptionKey,
    previousTotpEncryptionKey,
    developerResetToken: resetResolved.token,
    sessionSecretSource,
    totpKeySource,
    developerResetTokenSource: resetResolved.source,
    runtimeFilePath: persistedRuntimePath,
    generatedKeys,
    optionalGeneratedKeys,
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

export function getDeveloperResetToken(): string | null {
  return resolveSecretsState().developerResetToken;
}

function inspectOptionalUrlEnv(
  envVar: OptionalServiceEnvStatus["envVar"],
  rawValue: string | undefined,
  serviceLabel: string
): OptionalServiceEnvStatus {
  const trimmed = stripContainerPlaceholder(rawValue);
  if (!trimmed) {
    return {
      envVar,
      configured: false,
      enabled: false,
      status: "disabled",
      message: `${serviceLabel} (${envVar}) is not set; this optional capability is disabled gracefully.`,
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        envVar,
        configured: false,
        enabled: false,
        status: "invalid_url",
        message: `${serviceLabel} (${envVar}) must use http:// or https://; capability disabled gracefully.`,
      };
    }
    return {
      envVar,
      configured: true,
      enabled: true,
      status: "configured",
      message: `${serviceLabel} (${envVar}) is configured via self-hosted endpoint.`,
    };
  } catch {
    return {
      envVar,
      configured: false,
      enabled: false,
      status: "invalid_url",
      message: `${serviceLabel} (${envVar}) is not a valid URL; capability disabled gracefully.`,
    };
  }
}

export function validateEnvironmentConfiguration(
  env: NodeJS.ProcessEnv = process.env,
  overrides: {
    inferenceUrl?: string;
    embeddingsUrl?: string;
    sttUrl?: string;
  } = {}
): EnvironmentValidationReport {
  const state = resolveSecretsState(env);
  const warnings: string[] = [];

  const infStatus = inspectOptionalUrlEnv(
    "PROWESSIFY_INFERENCE_URL",
    overrides.inferenceUrl !== undefined ? overrides.inferenceUrl : env.PROWESSIFY_INFERENCE_URL,
    "Self-hosted Open-Weight Inference"
  );
  const embStatus = inspectOptionalUrlEnv(
    "PROWESSIFY_EMBEDDINGS_URL",
    overrides.embeddingsUrl !== undefined ? overrides.embeddingsUrl : env.PROWESSIFY_EMBEDDINGS_URL,
    "Self-hosted Dense Embeddings (BAAI/bge-m3)"
  );
  const sttStatus = inspectOptionalUrlEnv(
    "PROWESSIFY_STT_URL",
    overrides.sttUrl !== undefined ? overrides.sttUrl : env.PROWESSIFY_STT_URL,
    "Self-hosted Speech-to-Text (faster-whisper)"
  );

  for (const s of [infStatus, embStatus, sttStatus]) {
    if (s.status === "invalid_url") {
      warnings.push(s.message);
    }
  }

  return {
    productionMode: isProductionRuntime(env),
    requiredProductionSecrets: {
      sessionSigningKey: {
        ready: Boolean(state.sessionSecret),
        source: state.sessionSecretSource,
      },
      totpEncryption: {
        ready: Boolean(state.totpEncryptionKey),
        source: state.totpKeySource,
      },
      previousTotpEncryption: {
        configured: Boolean(state.previousTotpEncryptionKey),
        status: state.previousTotpEncryptionKey ? "active_rotation" : "unset",
      },
    },
    optionalRecoverySecret: {
      developerRecoveryToken: {
        configured: Boolean(state.developerResetToken && state.developerResetToken.length >= 16),
        source: state.developerResetTokenSource,
        status: state.developerResetToken ? "configured" : "not_configured",
        message: state.developerResetToken
          ? `Server-side recovery token ready (${state.developerResetTokenSource}, never exposed to client).`
          : "Optional recovery token is not configured; owner recovery remains available via verified Google Sign-In.",
      },
    },
    optionalServices: {
      inferenceService: infStatus,
      embeddingsService: embStatus,
      sttService: sttStatus,
    },
    warnings,
  };
}

export function getEncryptionKeyMetadata(): EncryptionKeyMetadata {
  const state = resolveSecretsState();
  return {
    sessionSecretConfigured: Boolean(state.sessionSecret),
    sessionSecretSource: state.sessionSecretSource,
    totpEncryptionKeyConfigured: Boolean(state.totpEncryptionKey),
    totpKeySource: state.totpKeySource,
    previousTotpKeyConfigured: Boolean(state.previousTotpEncryptionKey),
    developerResetTokenConfigured: Boolean(
      state.developerResetToken && state.developerResetToken.length >= 16
    ),
    developerResetTokenSource: state.developerResetTokenSource,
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
    cachedState.developerResetToken,
  ]) {
    if (val && val.length >= 8) {
      out = out.split(val).join("[REDACTED_SECRET]");
    }
  }
  return out;
}
