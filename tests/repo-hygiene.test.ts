import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";

const tmpDbPath = path.join(os.tmpdir(), `prowessify-hygiene-test-${crypto.randomUUID()}.db`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = "test-hygiene-session-secret-minimum-32-chars!!";

let app: Express;

beforeAll(async () => {
  const mod = await import("../server.ts");
  app = await mod.createApp({ enableVite: false });
});

afterAll(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    const f = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
});

describe("Repository Hygiene, Storage Protection & Owner TOTP MFA", () => {
  it("passes full repository hygiene check without DB artifacts or secrets", async () => {
    const { runRepoHygieneCheck, checkGitignoreCompleteness } = await import(
      "../scripts/repo-hygiene.ts"
    );
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), ".gitignore"), "utf8");
    expect(checkGitignoreCompleteness(gitignore)).toEqual([]);

    const result = runRepoHygieneCheck();
    expect(result.ok).toBe(true);
    expect(result.findings).toEqual([]);
  });

  it("rejects accidental SQLite database paths in repository root or tracked source folders", async () => {
    const { validateDatabaseStoragePath, resolveDatabasePath } = await import("../server/db.ts");
    expect(() =>
      validateDatabaseStoragePath(path.resolve(process.cwd(), "676767"))
    ).toThrow(/repository root/i);
    expect(() =>
      validateDatabaseStoragePath(path.resolve(process.cwd(), "src", "accidental.db"))
    ).toThrow(/tracked source/i);
    expect(() =>
      validateDatabaseStoragePath(path.resolve(process.cwd(), "data", "prowessify.db"))
    ).not.toThrow();

    const prevDbEnv = process.env.DATABASE_PATH;
    const prevDataEnv = process.env.DATA_DIR;
    const prevRelEnv = process.env.RELEASE_ARTIFACTS_DIR;
    try {
      process.env.DATABASE_PATH = "676767";
      process.env.DATA_DIR = "676767";
      process.env.RELEASE_ARTIFACTS_DIR = "676767";
      const { resolveDataDirectory } = await import("../server/db.ts");
      const { resolveReleaseCacheDir } = await import("../server/releaseRoutes.ts");
      expect(resolveDataDirectory()).toBe(path.resolve(process.cwd(), "data"));
      expect(resolveDatabasePath()).toBe(path.resolve(process.cwd(), "data", "prowessify.db"));
      expect(resolveReleaseCacheDir()).toBe(path.resolve(process.cwd(), "data", "downloads"));
    } finally {
      if (prevDbEnv === undefined) delete process.env.DATABASE_PATH;
      else process.env.DATABASE_PATH = prevDbEnv;
      if (prevDataEnv === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataEnv;
      if (prevRelEnv === undefined) delete process.env.RELEASE_ARTIFACTS_DIR;
      else process.env.RELEASE_ARTIFACTS_DIR = prevRelEnv;
    }
  });

  it("exposes DB storage metrics, WAL checkpointing, and verified VACUUM INTO backups", async () => {
    const {
      checkpointDatabaseWal,
      createVerifiedDatabaseBackup,
      getDatabaseStorageMetrics,
    } = await import("../server/db.ts");

    const metrics = getDatabaseStorageMetrics();
    expect(metrics.journalMode).toBe("wal");
    expect(metrics.mainFileBytes).toBeGreaterThan(0);

    const cp = checkpointDatabaseWal("PASSIVE");
    expect(cp.mode).toBe("PASSIVE");

    const snapPath = path.join(os.tmpdir(), `prowessify-snap-${crypto.randomUUID()}.db`);
    try {
      const backup = createVerifiedDatabaseBackup(snapPath);
      expect(backup.integrity.toLowerCase()).toBe("ok");
      expect(backup.bytes).toBeGreaterThan(100_000);
    } finally {
      if (fs.existsSync(snapPath)) fs.rmSync(snapPath, { force: true });
    }
  });

  it("supports RFC 6238 TOTP enrollment, login verification, and /developer DB maintenance APIs", async () => {
    const { computeTotpCode } = await import("../server/security.ts");

    const boot = await request(app)
      .post("/api/developer/bootstrap")
      .set("X-Requested-With", "prowessify")
      .send({
        email: "ephraimwondors@gmail.com",
        password: "OwnerStrongPassword#2026",
        mfaPin: "987654",
      });
    expect(boot.status).toBe(201);
    const ownerToken = boot.body.token as string;

    const setup = await request(app)
      .post("/api/developer/mfa/totp/setup")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({});
    expect(setup.status).toBe(200);
    expect(setup.body.secret).toMatch(/^[A-Z2-7]{16,}$/);
    expect(setup.body.otpauthUri).toContain("otpauth://totp/");

    const badEnable = await request(app)
      .post("/api/developer/mfa/totp/enable")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ code: "000000" });
    // Extremely rare 1-in-1M collision possible only if 000000 happens to be current step
    if (computeTotpCode(setup.body.secret, Math.floor(Date.now() / 30_000)) !== "000000") {
      expect(badEnable.status).toBe(400);
    }

    const validCode = computeTotpCode(setup.body.secret, Math.floor(Date.now() / 30_000));
    const enable = await request(app)
      .post("/api/developer/mfa/totp/enable")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ code: validCode });
    expect(enable.status).toBe(200);
    expect(enable.body.enabled).toBe(true);

    const status = await request(app).get("/api/developer/bootstrap-status");
    expect(status.status).toBe(200);
    expect(status.body.hasTotp).toBe(true);

    const login = await request(app)
      .post("/api/developer/login")
      .set("X-Requested-With", "prowessify")
      .send({
        email: "ephraimwondors@gmail.com",
        password: "OwnerStrongPassword#2026",
      });
    expect(login.status).toBe(200);
    expect(login.body.hasTotp).toBe(true);
    const preMfaToken = login.body.token as string;

    const invalidMfa = await request(app)
      .post("/api/developer/verify-mfa")
      .set("Authorization", `Bearer ${preMfaToken}`)
      .send({ code: "12345" });
    expect(invalidMfa.status).toBe(401);

    const mfaCode = computeTotpCode(setup.body.secret, Math.floor(Date.now() / 30_000));
    const validMfa = await request(app)
      .post("/api/developer/verify-mfa")
      .set("Authorization", `Bearer ${preMfaToken}`)
      .send({ code: mfaCode });
    expect(validMfa.status).toBe(200);
    expect(validMfa.body.verified).toBe(true);
    expect(validMfa.body.method).toBe("totp");

    const dbHealth = await request(app)
      .get("/api/developer/db-health")
      .set("Authorization", `Bearer ${validMfa.body.token}`);
    expect(dbHealth.status).toBe(200);
    expect(dbHealth.body.metrics.journalMode).toBe("wal");

    const checkpoint = await request(app)
      .post("/api/developer/db-maintenance")
      .set("Authorization", `Bearer ${validMfa.body.token}`)
      .send({ action: "checkpoint" });
    expect(checkpoint.status).toBe(200);
    expect(checkpoint.body.ok).toBe(true);

    const { encryptSensitiveValue, decryptSensitiveValue } = await import("../server/security.ts");
    const prevKey = process.env.TOTP_ENCRYPTION_KEY;
    const prevRotKey = process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
    try {
      process.env.TOTP_ENCRYPTION_KEY = "primary-totp-key-v1-minimum-32-chars-ok";
      const cipherText = encryptSensitiveValue("JBSWY3DPEHPK3PXP");
      process.env.TOTP_ENCRYPTION_KEY = "rotated-totp-key-v2-minimum-32-chars-ok";
      expect(decryptSensitiveValue(cipherText)).toBeNull();
      process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = "primary-totp-key-v1-minimum-32-chars-ok";
      expect(decryptSensitiveValue(cipherText)).toBe("JBSWY3DPEHPK3PXP");
    } finally {
      if (prevKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
      else process.env.TOTP_ENCRYPTION_KEY = prevKey;
      if (prevRotKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
      else process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = prevRotKey;
    }

    // Verify /api/developer/config exposes non-secret metadata only
    const cfgRes = await request(app)
      .get("/api/developer/config")
      .set("Authorization", `Bearer ${validMfa.body.token}`);
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.mfaTotpEnabled).toBe(true);
    expect(cfgRes.body.config.mfaTotpSecretEncrypted).toBeUndefined();
    expect(cfgRes.body.config.encryptionHealth.keysSeparated).toBe(true);
    expect(JSON.stringify(cfgRes.body)).not.toContain(setup.body.secret);
  });

  it("auto-generates persistent separate 32-byte dev keys, enforces strict prod secrets, and migrates TOTP on rotation", async () => {
    const { generateSecureSecretHex, resolveSecretsState } = await import("../server/secrets.ts");
    const { migrateStoredTotpSecrets } = await import("../server.ts");
    const { computeTotpCode } = await import("../server/security.ts");

    // 1. Strict production rejection when secrets are missing, weak, or identical
    expect(() =>
      resolveSecretsState(
        { NODE_ENV: "production" } as NodeJS.ProcessEnv,
        { forceReload: true }
      )
    ).toThrow(/Missing required secret SESSION_SECRET/);

    const sameKey = generateSecureSecretHex(32);
    expect(() =>
      resolveSecretsState(
        {
          NODE_ENV: "production",
          SESSION_SECRET: sameKey,
          TOTP_ENCRYPTION_KEY: sameKey,
        } as NodeJS.ProcessEnv,
        { forceReload: true }
      )
    ).toThrow(/distinct from SESSION_SECRET/);

    expect(() =>
      resolveSecretsState(
        {
          NODE_ENV: "production",
          SESSION_SECRET: "changeme",
          TOTP_ENCRYPTION_KEY: generateSecureSecretHex(32),
        } as NodeJS.ProcessEnv,
        { forceReload: true }
      )
    ).toThrow(/Insecure placeholder/);

    // 1b. Managed Cloud Run container auto-provisions distinct 256-bit keys when unset,
    // while still rejecting weak/short explicit env secrets or REQUIRE_ENV_SECRETS=true
    const cloudRunTmpDir = path.join(os.tmpdir(), `prowessify-cloudrun-${crypto.randomUUID()}`);
    try {
      const cloudRunState = resolveSecretsState(
        {
          NODE_ENV: "production",
          K_SERVICE: "prowessify",
          K_REVISION: "prowessify-00014-test",
          DATA_DIR: cloudRunTmpDir,
        } as NodeJS.ProcessEnv,
        { forceReload: true }
      );
      expect(cloudRunState.sessionSecret).toMatch(/^[0-9a-f]{64}$/);
      expect(cloudRunState.totpEncryptionKey).toMatch(/^[0-9a-f]{64}$/);
      expect(cloudRunState.totpEncryptionKey).not.toBe(cloudRunState.sessionSecret);
      expect(cloudRunState.generatedKeys).toEqual(["SESSION_SECRET", "TOTP_ENCRYPTION_KEY"]);

      expect(() =>
        resolveSecretsState(
          {
            NODE_ENV: "production",
            K_SERVICE: "prowessify",
            REQUIRE_ENV_SECRETS: "true",
          } as NodeJS.ProcessEnv,
          { forceReload: true }
        )
      ).toThrow(/Missing required secret SESSION_SECRET/);
    } finally {
      fs.rmSync(cloudRunTmpDir, { recursive: true, force: true });
      resolveSecretsState(process.env, { forceReload: true });
    }

    // 2. Non-test local dev auto-generation + persistence across restarts
    const fakeDataDir = path.join(os.tmpdir(), `prowessify-sec-${crypto.randomUUID()}`);
    try {
      const firstBoot = resolveSecretsState(
        { NODE_ENV: "development", DATA_DIR: fakeDataDir, DATABASE_PATH: "" } as NodeJS.ProcessEnv,
        { forceReload: true }
      );
      expect(firstBoot.sessionSecret).toMatch(/^[0-9a-f]{64}$/);
      expect(firstBoot.totpEncryptionKey).toMatch(/^[0-9a-f]{64}$/);
      expect(firstBoot.totpEncryptionKey).not.toBe(firstBoot.sessionSecret);
      expect(firstBoot.runtimeFilePath).toBeTruthy();

      const secondBoot = resolveSecretsState(
        { NODE_ENV: "development", DATA_DIR: fakeDataDir, DATABASE_PATH: "" } as NodeJS.ProcessEnv,
        { forceReload: true }
      );
      expect(secondBoot.sessionSecret).toBe(firstBoot.sessionSecret);
      expect(secondBoot.totpEncryptionKey).toBe(firstBoot.totpEncryptionKey);
      expect(secondBoot.generatedKeys).toEqual([]);
    } finally {
      fs.rmSync(fakeDataDir, { recursive: true, force: true });
      resolveSecretsState(process.env, { forceReload: true });
    }

    // 3. End-to-end DB TOTP secret migration with TOTP_ENCRYPTION_KEY_PREVIOUS -> clean removal
    const oldTotpKey = generateSecureSecretHex(32);
    const newTotpKey = generateSecureSecretHex(32);
    const prevEnvKey = process.env.TOTP_ENCRYPTION_KEY;
    const prevEnvPrevKey = process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
    try {
      process.env.TOTP_ENCRYPTION_KEY = oldTotpKey;
      delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
      resolveSecretsState(process.env, { forceReload: true });

      const login1 = await request(app)
        .post("/api/developer/login")
        .set("X-Requested-With", "prowessify")
        .send({ email: "ephraimwondors@gmail.com", password: "OwnerStrongPassword#2026" });
      const mfa1 = await request(app)
        .post("/api/developer/verify-mfa")
        .set("Authorization", `Bearer ${login1.body.token}`)
        .send({ pin: "987654" });
      const setup2 = await request(app)
        .post("/api/developer/mfa/totp/setup")
        .set("Authorization", `Bearer ${mfa1.body.token}`)
        .send({});
      const enrollCode = computeTotpCode(setup2.body.secret, Math.floor(Date.now() / 30_000));
      await request(app)
        .post("/api/developer/mfa/totp/enable")
        .set("Authorization", `Bearer ${mfa1.body.token}`)
        .send({ code: enrollCode });

      // Rotate to new key while providing previous key
      process.env.TOTP_ENCRYPTION_KEY = newTotpKey;
      process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = oldTotpKey;
      resolveSecretsState(process.env, { forceReload: true });

      const migrated = migrateStoredTotpSecrets();
      expect(migrated.migratedFields).toContain("mfaTotpSecretEncrypted");

      // Unset TOTP_ENCRYPTION_KEY_PREVIOUS after migration — existing TOTP still verifies cleanly!
      delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
      resolveSecretsState(process.env, { forceReload: true });

      const login2 = await request(app)
        .post("/api/developer/login")
        .set("X-Requested-With", "prowessify")
        .send({ email: "ephraimwondors@gmail.com", password: "OwnerStrongPassword#2026" });
      const postMigrationCode = computeTotpCode(
        setup2.body.secret,
        Math.floor(Date.now() / 30_000)
      );
      const mfa2 = await request(app)
        .post("/api/developer/verify-mfa")
        .set("Authorization", `Bearer ${login2.body.token}`)
        .send({ code: postMigrationCode });
      expect(mfa2.status).toBe(200);
      expect(mfa2.body.method).toBe("totp");
    } finally {
      if (prevEnvKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
      else process.env.TOTP_ENCRYPTION_KEY = prevEnvKey;
      if (prevEnvPrevKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
      else process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = prevEnvPrevKey;
      resolveSecretsState(process.env, { forceReload: true });
    }
  });
});
