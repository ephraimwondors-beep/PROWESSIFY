import "dotenv/config";
import readline from "readline";
import {
  db,
  hashSecret,
  insertAuditLog,
  newId,
  nowIso,
  PLATFORM_OWNER_EMAIL,
  saveDeveloperConfig,
} from "../server/db.ts";
import { clearRateLimit } from "../server/security.ts";
import { validatePasswordStrength } from "../server/validation.ts";

function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  let newPassword = "";
  let newPin = "";

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--password" && args[i + 1]) {
      newPassword = args[i + 1];
      i += 1;
    } else if (args[i] === "--pin" && args[i + 1]) {
      newPin = args[i + 1];
      i += 1;
    }
  }

  if (!newPassword) {
    newPassword = await promptLine(`Enter new password for ${PLATFORM_OWNER_EMAIL} (min 8 chars): `);
  }
  const pwCheck = validatePasswordStrength(newPassword, 8);
  if (!pwCheck.ok) {
    console.error(`Invalid password: ${pwCheck.error}`);
    process.exit(1);
  }

  if (!newPin) {
    newPin = await promptLine("Enter new Developer MFA PIN (6-64 chars): ");
  }
  if (newPin.length < 6 || newPin.length > 64) {
    console.error("Invalid MFA PIN: must be between 6 and 64 characters.");
    process.exit(1);
  }

  const now = nowIso();
  const existing = db
    .prepare("SELECT uid, token_version FROM users WHERE LOWER(email) = ? OR role = 'platform_owner' LIMIT 1")
    .get(PLATFORM_OWNER_EMAIL.toLowerCase()) as { uid?: string; token_version?: number } | undefined;

  let ownerUid: string;
  if (existing?.uid) {
    ownerUid = existing.uid;
    db.prepare(
      `UPDATE users
       SET email = ?,
           password_hash = ?,
           role = 'platform_owner',
           account_status = 'active',
           verification_status = 'verified',
           email_verified = 1,
           deleted_at = '',
           token_version = COALESCE(token_version, 1) + 1,
           updated_at = ?
       WHERE uid = ?`
    ).run(PLATFORM_OWNER_EMAIL.toLowerCase(), hashSecret(newPassword), now, ownerUid);
  } else {
    ownerUid = `owner_${newId()}`;
    db.prepare(
      `INSERT INTO users (
        uid, email, password_hash, display_name, role, account_status, verification_status,
        email_verified, permissions_json, country, preferred_language, accessibility_mode, token_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'Prowessify Platform Owner', 'platform_owner', 'active', 'verified', 1, ?, 'Kenya', 'en', 'standard', 1, ?, ?)`
    ).run(
      ownerUid,
      PLATFORM_OWNER_EMAIL.toLowerCase(),
      hashSecret(newPassword),
      JSON.stringify(["super_admin_full_control"]),
      now,
      now
    );
  }

  saveDeveloperConfig({
    mfaPinHash: hashSecret(newPin),
    mfaTotpEnabled: false,
    mfaTotpSecretEncrypted: "",
    mfaTotpPendingSecretEncrypted: "",
  });

  db.prepare("DELETE FROM rate_limit_buckets WHERE bucket_key LIKE 'dev:%'").run();
  clearRateLimit(`dev:login:unknown`);

  insertAuditLog({
    actorUid: ownerUid,
    actorEmail: PLATFORM_OWNER_EMAIL,
    actorRole: "platform_owner",
    action: "PLATFORM_OWNER_CLI_RESET",
    targetType: "developerConsole",
    targetId: ownerUid,
    details: "Platform Owner password, MFA PIN, and TOTP reset via scripts/reset-owner.ts CLI",
  });

  console.log(`Platform Owner access reset cleanly for ${PLATFORM_OWNER_EMAIL}.`);
  console.log("Previous TOTP enrollment cleared and lockouts reset. You can now sign in on /developer.");
}

main().catch((err) => {
  console.error("Failed to reset owner credentials:", err instanceof Error ? err.message : err);
  process.exit(1);
});
