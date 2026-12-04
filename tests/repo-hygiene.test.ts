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
      process.env.TOTP_ENCRYPTION_KEY = "primary-totp-key-v1-minimum-16-chars";
      const cipherText = encryptSensitiveValue("JBSWY3DPEHPK3PXP");
      process.env.TOTP_ENCRYPTION_KEY = "rotated-totp-key-v2-minimum-16-chars";
      expect(decryptSensitiveValue(cipherText)).toBeNull();
      process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = "primary-totp-key-v1-minimum-16-chars";
      expect(decryptSensitiveValue(cipherText)).toBe("JBSWY3DPEHPK3PXP");
    } finally {
      if (prevKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
      else process.env.TOTP_ENCRYPTION_KEY = prevKey;
      if (prevRotKey === undefined) delete process.env.TOTP_ENCRYPTION_KEY_PREVIOUS;
      else process.env.TOTP_ENCRYPTION_KEY_PREVIOUS = prevRotKey;
    }
  });
});
