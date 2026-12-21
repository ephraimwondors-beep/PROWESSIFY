import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { getDeveloperConfig, saveDeveloperConfig } from "../server/db.ts";
import {
  generateSecureSecretHex,
  resolveRuntimeSecretsFilePath,
  resolveSecretsState,
} from "../server/secrets.ts";
import { reencryptSensitiveValueIfNeeded } from "../server/security.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function upsertEnvFile(envPath: string, updates: Record<string, string>, overwriteExisting = false) {
  const existingContent = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf8")
    : fs.existsSync(path.join(ROOT_DIR, ".env.example"))
      ? fs.readFileSync(path.join(ROOT_DIR, ".env.example"), "utf8")
      : "";

  const lines = existingContent.split(/\r?\n/);
  const updatedKeys = new Set<string>();
  const nextLines = lines.map((line) => {
    const match = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match) return line;
    const key = match[1];
    if (!(key in updates)) return line;
    updatedKeys.add(key);
    const currentRaw = match[2].trim().replace(/^["']|["']$/g, "");
    if (!overwriteExisting && currentRaw.length >= 16) {
      return line;
    }
    return `${key}="${updates[key]}"`;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!updatedKeys.has(key)) {
      nextLines.push(`${key}="${val}"`);
    }
  }

  fs.writeFileSync(envPath, nextLines.join("\n").replace(/\n+$/, "\n"), {
    encoding: "utf8",
    mode: 0o600,
  });
  try {
    fs.chmodSync(envPath, 0o600);
  } catch {
    // non-POSIX ignore
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  const writeDotEnv = args.has("--env");
  const rotateTotp = args.has("--rotate-totp");

  const state = resolveSecretsState(process.env, { forceReload: true });

  if (rotateTotp) {
    const previousKey = state.totpEncryptionKey;
    const nextKey = generateSecureSecretHex(32);

    process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = previousKey;
    process.env.TOTP_ENCRYPTION_KEY = nextKey;
    resolveSecretsState(process.env, { forceReload: true });

    const cfg = getDeveloperConfig();
    const patch: Record<string, unknown> = {};
    const migratedFields: string[] = [];

    if (cfg.mfaTotpSecretEncrypted) {
      const res = reencryptSensitiveValueIfNeeded(cfg.mfaTotpSecretEncrypted);
      if (!res.plaintext) {
        throw new Error("Aborting TOTP key rotation: unable to decrypt stored TOTP secret.");
      }
      if (res.migratedCiphertext) {
        patch.mfaTotpSecretEncrypted = res.migratedCiphertext;
        migratedFields.push("mfaTotpSecretEncrypted");
      }
    }
    if (cfg.mfaTotpPendingSecretEncrypted) {
      const res = reencryptSensitiveValueIfNeeded(cfg.mfaTotpPendingSecretEncrypted);
      if (res.migratedCiphertext) {
        patch.mfaTotpPendingSecretEncrypted = res.migratedCiphertext;
        migratedFields.push("mfaTotpPendingSecretEncrypted");
      }
    }
    if (migratedFields.length > 0) {
      saveDeveloperConfig(patch);
    }

    const runtimeFile = resolveRuntimeSecretsFilePath();
    if (fs.existsSync(runtimeFile)) {
      const current = JSON.parse(fs.readFileSync(runtimeFile, "utf8")) as Record<string, unknown>;
      current.totpEncryptionKey = nextKey;
      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(runtimeFile, JSON.stringify(current, null, 2) + "\n", {
        encoding: "utf8",
        mode: 0o600,
      });
    }

    if (writeDotEnv) {
      upsertEnvFile(
        path.join(ROOT_DIR, ".env"),
        {
          SESSION_SECRET: state.sessionSecret,
          TOTP_ENCRYPTION_KEY: nextKey,
          TOTP_ENCRYPTION_KEY_PREVIOUS: "",
        },
        true
      );
    }

    delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
    console.log(
      JSON.stringify(
        {
          action: "rotate-totp",
          rotatedKeys: ["TOTP_ENCRYPTION_KEY"],
          migratedFields,
          previousKeyCleared: true,
          runtimeFileUpdated: fs.existsSync(runtimeFile),
          envFileUpdated: writeDotEnv,
        },
        null,
        2
      )
    );
    return;
  }

  if (writeDotEnv) {
    upsertEnvFile(path.join(ROOT_DIR, ".env"), {
      SESSION_SECRET: state.sessionSecret,
      TOTP_ENCRYPTION_KEY: state.totpEncryptionKey,
      ...(state.developerResetToken ? { DEVELOPER_RESET_TOKEN: state.developerResetToken } : {}),
    });
  }

  console.log(
    JSON.stringify(
      {
        action: "setup",
        keysReady: [
          "SESSION_SECRET",
          "TOTP_ENCRYPTION_KEY",
          ...(state.developerResetToken ? ["DEVELOPER_RESET_TOKEN"] : []),
        ],
        generatedKeys: state.generatedKeys,
        optionalGeneratedKeys: state.optionalGeneratedKeys,
        sessionSecretSource: state.sessionSecretSource,
        totpKeySource: state.totpKeySource,
        developerResetTokenSource: state.developerResetTokenSource,
        runtimeFilePath: state.runtimeFilePath
          ? path.relative(ROOT_DIR, state.runtimeFilePath)
          : null,
        envFileUpdated: writeDotEnv,
        keysSeparated: state.sessionSecret !== state.totpEncryptionKey,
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
