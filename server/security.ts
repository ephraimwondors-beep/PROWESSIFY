import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import {
  db,
  getLegacyDbSessionSecret,
  mapStudentRow,
  mapUserRow,
  newId,
  nowIso,
  PLATFORM_OWNER_EMAIL,
} from "./db.ts";
import {
  getPreviousTotpEncryptionKey,
  getSessionSecret,
  getTotpEncryptionKey,
} from "./secrets.ts";
import {
  buildGuestUserAccount,
  GUEST_EXPLORER_UID,
  GUEST_SAMPLE_STUDENT,
  GUEST_SAMPLE_STUDENT_ID,
} from "./guestSample.ts";
import type { StudentProfile, UserAccount, UserRole } from "../src/types/prowessify.ts";

export const SESSION_COOKIE_NAME = "prowessify_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
export const SESSION_REMEMBER_ME_TTL_MS = 1000 * 60 * 60 * 24 * 30;

export interface SessionPayload {
  uid: string;
  email: string;
  role: UserRole;
  isGuest?: boolean;
  mfaVerified?: boolean;
  tokenVersion: number;
  jti: string;
  exp: number;
}

export interface AuthedRequest extends Request {
  authUser?: UserAccount;
  sessionPayload?: SessionPayload;
}

export function signSessionToken(
  payload: Omit<SessionPayload, "exp" | "jti">,
  ttlMs = SESSION_TTL_MS
): string {
  const fullPayload: SessionPayload = {
    ...payload,
    tokenVersion: Number.isFinite(payload.tokenVersion) ? Number(payload.tokenVersion) : 1,
    jti: crypto.randomUUID(),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function isTokenRevoked(jti: string): boolean {
  if (!jti) return true;
  const row = db
    .prepare("SELECT 1 AS revoked FROM revoked_tokens WHERE jti = ? LIMIT 1")
    .get(jti) as { revoked?: number } | undefined;
  return Boolean(row?.revoked);
}

export function pruneExpiredRevokedTokens(): void {
  try {
    db.prepare("DELETE FROM revoked_tokens WHERE expires_at < ?").run(Date.now());
  } catch {
    // ignore cleanup failures
  }
}

export function maskIpAddress(ip: string): string {
  const clean = String(ip || "").trim();
  if (!clean || clean === "unknown") return "hidden";
  if (clean.includes(".")) {
    const parts = clean.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.***`;
  }
  if (clean.includes(":")) {
    const parts = clean.split(":").slice(0, 3);
    return `${parts.join(":")}::***`;
  }
  return "masked";
}

export function parseUserAgentSummary(uaRaw: string | undefined): {
  deviceLabel: string;
  browser: string;
  os: string;
} {
  const ua = String(uaRaw || "");
  let browser = "Web Browser";
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";
  else if (/supertest|node|vitest/i.test(ua)) browser = "Automated API Client";

  let os = "Desktop";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  const deviceLabel = `${browser} on ${os}`;
  return { deviceLabel, browser, os };
}

export function hashEmailForAnalytics(email: string): string {
  const norm = String(email || "").trim().toLowerCase();
  if (!norm) return "";
  return crypto.createHash("sha256").update(norm).digest("hex").slice(0, 16);
}

export function recordAuthSession(opts: {
  jti: string;
  uid: string;
  providerId?: string;
  req?: Request;
  rememberMe?: boolean;
  expiresAtMs: number;
}): void {
  try {
    const now = nowIso();
    const ua = opts.req ? String(opts.req.headers["user-agent"] || "") : "";
    const { deviceLabel, browser, os } = parseUserAgentSummary(ua);
    const ipMasked = opts.req ? maskIpAddress(getClientIp(opts.req)) : "masked";
    db.prepare(
      `INSERT OR REPLACE INTO auth_sessions (
        jti, uid, provider_id, device_label, browser, os, ip_masked,
        remember_me, expires_at, last_active_at, revoked_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`
    ).run(
      opts.jti,
      opts.uid,
      opts.providerId || "password",
      deviceLabel,
      browser,
      os,
      ipMasked,
      opts.rememberMe ? 1 : 0,
      new Date(opts.expiresAtMs).toISOString(),
      now,
      now
    );
  } catch {
    // non-fatal telemetry write
  }
}

export function touchAuthSession(jti: string): void {
  if (!jti) return;
  try {
    db.prepare(
      "UPDATE auth_sessions SET last_active_at = ? WHERE jti = ? AND COALESCE(revoked_at, '') = ''"
    ).run(nowIso(), jti);
  } catch {
    // ignore
  }
}

export function recordAuthEvent(opts: {
  uid?: string;
  email?: string;
  eventType: string;
  providerId?: string;
  success: boolean;
  req?: Request;
  reason?: string;
  stage?: string;
}): void {
  try {
    const ua = opts.req ? String(opts.req.headers["user-agent"] || "") : "";
    const { deviceLabel } = parseUserAgentSummary(ua);
    const ipMasked = opts.req ? maskIpAddress(getClientIp(opts.req)) : "masked";
    db.prepare(
      `INSERT INTO auth_events (
        id, uid, email_hash, event_type, provider_id, success,
        device_summary, ip_masked, reason, stage, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      opts.uid || "",
      hashEmailForAnalytics(opts.email || ""),
      opts.eventType,
      opts.providerId || "password",
      opts.success ? 1 : 0,
      deviceLabel,
      ipMasked,
      String(opts.reason || "").slice(0, 200),
      String(opts.stage || "").slice(0, 60),
      nowIso()
    );
  } catch {
    // non-fatal telemetry write
  }
}

export function revokeToken(jti: string, uid: string, expiresAtMs: number): void {
  if (!jti) return;
  const now = nowIso();
  const expMs = Math.max(Date.now(), Math.floor(expiresAtMs));
  db.prepare(
    `INSERT OR REPLACE INTO revoked_tokens (jti, uid, expires_at, revoked_at)
     VALUES (?, ?, ?, ?)`
  ).run(jti, uid || "", expMs, now);
  try {
    db.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE jti = ?").run(now, jti);
  } catch {
    // ignore
  }
  pruneExpiredRevokedTokens();
}

export function bumpUserTokenVersion(uid: string): void {
  const now = nowIso();
  db.prepare(
    "UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE uid = ?"
  ).run(now, uid);
  try {
    db.prepare(
      "UPDATE auth_sessions SET revoked_at = ? WHERE uid = ? AND COALESCE(revoked_at, '') = ''"
    ).run(now, uid);
  } catch {
    // ignore
  }
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now() || !parsed.uid || !parsed.email || !parsed.jti) {
      return null;
    }
    if (isTokenRevoked(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function extractRequestToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const devHeader = req.headers["x-prowessify-dev-token"];
  if (typeof devHeader === "string" && devHeader.trim()) {
    return devHeader.trim();
  }
  return parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
}

export function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers["x-forwarded-proto"] === "https";
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  ttlMs = SESSION_TTL_MS
): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.floor(ttlMs / 1000)}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttpsRequest(req)) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function requireCsrfOrBearer(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const hasBearer =
    typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ");
  const hasCustomHeader = req.headers["x-requested-with"] === "prowessify";
  const hasDevHeader = Boolean(req.headers["x-prowessify-dev-token"]);
  if (!hasBearer && !hasCustomHeader && !hasDevHeader) {
    res.status(403).json({ error: "Missing required request verification header." });
    return;
  }
  next();
}

export function loadActiveUserForPayload(
  payload: SessionPayload
): { ok: true; user: UserAccount } | { ok: false; status: number; error: string; code: string } {
  if (payload.isGuest && payload.uid === GUEST_EXPLORER_UID) {
    return { ok: true, user: buildGuestUserAccount() };
  }
  const row = db.prepare("SELECT * FROM users WHERE uid = ?").get(payload.uid) as
    | (Record<string, unknown> & { token_version?: number; deleted_at?: string })
    | undefined;
  if (!row || (typeof row.deleted_at === "string" && row.deleted_at.trim() !== "")) {
    return {
      ok: false,
      status: 401,
      error: "Session user no longer exists.",
      code: "ACCOUNT_NOT_FOUND",
    };
  }
  const account = mapUserRow(row);
  if (account.accountStatus === "disabled") {
    return {
      ok: false,
      status: 403,
      error: "This account has been disabled. Please contact your institution administrator.",
      code: "ACCOUNT_DISABLED",
    };
  }
  if (account.accountStatus !== "active") {
    return {
      ok: false,
      status: 403,
      error: "This account has been suspended. Please contact your institution administrator.",
      code: "ACCOUNT_SUSPENDED",
    };
  }
  const currentVersion = Number(row.token_version ?? 1);
  if (Number(payload.tokenVersion ?? 1) !== currentVersion) {
    return {
      ok: false,
      status: 401,
      error: "Session has been invalidated due to an account security change. Please sign in again.",
      code: "SESSION_REVOKED",
    };
  }
  return { ok: true, user: account };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractRequestToken(req);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const loaded = loadActiveUserForPayload(payload);
  if (!loaded.ok) {
    res.status(loaded.status).json({ error: loaded.error, code: loaded.code });
    return;
  }
  touchAuthSession(payload.jti);
  req.authUser = loaded.user;
  req.sessionPayload = payload;
  next();
}

export function requireVerifiedEmail(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (user.role === "platform_owner") {
    next();
    return;
  }
  if (user.emailVerified === false && user.phoneVerified !== true) {
    res.status(403).json({
      error: "Please verify your email address before performing this action.",
      code: "EMAIL_VERIFICATION_REQUIRED",
    });
    return;
  }
  next();
}

export function requireDeveloperAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    const user = req.authUser;
    const payload = req.sessionPayload;
    if (
      !user ||
      !payload ||
      user.email.toLowerCase() !== PLATFORM_OWNER_EMAIL.toLowerCase() ||
      user.role !== "platform_owner" ||
      !payload.mfaVerified
    ) {
      res.status(403).json({ error: "Verified Platform Owner MFA session required." });
      return;
    }
    next();
  });
}

export function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  return String(ip).slice(0, 80);
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  locked: boolean;
}

export function consumeRateLimit(opts: {
  key: string;
  maxAttempts: number;
  windowMs: number;
  lockoutMs?: number;
}): RateLimitResult {
  const now = Date.now();
  const row = db
    .prepare(
      "SELECT bucket_key, count, window_reset_at, locked_until FROM rate_limit_buckets WHERE bucket_key = ?"
    )
    .get(opts.key) as
    | { bucket_key: string; count: number; window_reset_at: number; locked_until: number }
    | undefined;

  if (row && Number(row.locked_until || 0) > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((Number(row.locked_until) - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds, locked: true };
  }

  let count = 0;
  let resetAt = now + opts.windowMs;
  if (row && Number(row.window_reset_at || 0) > now) {
    count = Number(row.count || 0);
    resetAt = Number(row.window_reset_at);
  }

  count += 1;

  if (count > opts.maxAttempts) {
    const lockedUntil = opts.lockoutMs ? now + opts.lockoutMs : resetAt;
    db.prepare(
      `INSERT OR REPLACE INTO rate_limit_buckets (bucket_key, count, window_reset_at, locked_until, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(opts.key, count, Math.max(resetAt, lockedUntil), lockedUntil, nowIso());
    const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      locked: Boolean(opts.lockoutMs),
    };
  }

  db.prepare(
    `INSERT OR REPLACE INTO rate_limit_buckets (bucket_key, count, window_reset_at, locked_until, updated_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(opts.key, count, resetAt, nowIso());

  return {
    allowed: true,
    remaining: Math.max(0, opts.maxAttempts - count),
    retryAfterSeconds: 0,
    locked: false,
  };
}

export function clearRateLimit(key: string): void {
  try {
    db.prepare("DELETE FROM rate_limit_buckets WHERE bucket_key = ?").run(key);
  } catch {
    // ignore
  }
}

export function getStudentById(studentId: string): StudentProfile | null {
  if (studentId === GUEST_SAMPLE_STUDENT_ID) {
    return { ...GUEST_SAMPLE_STUDENT };
  }
  const row = db.prepare("SELECT * FROM students WHERE id = ?").get(studentId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapStudentRow(row) : null;
}

export function canUserAccessStudent(user: UserAccount, student: StudentProfile): boolean {
  if (user.isGuest) {
    return student.id === GUEST_SAMPLE_STUDENT_ID && student.ownerUid === GUEST_EXPLORER_UID;
  }
  if (student.id === GUEST_SAMPLE_STUDENT_ID) {
    return false;
  }
  if (user.role === "platform_owner" || user.email.toLowerCase() === PLATFORM_OWNER_EMAIL) {
    return true;
  }
  if (student.ownerUid === user.uid) return true;
  if (student.linkedParentUids.includes(user.uid)) return true;
  if (student.linkedTeacherUids.includes(user.uid)) return true;
  if (
    (user.role === "teacher" || user.role === "school_admin" || user.role === "stakeholder") &&
    user.verificationStatus === "verified" &&
    Boolean(user.institutionId) &&
    Boolean(student.institutionId) &&
    user.institutionId === student.institutionId
  ) {
    return true;
  }
  return false;
}

export function isEducatorForStudent(user: UserAccount, student: StudentProfile): boolean {
  if (user.role === "platform_owner" || user.email.toLowerCase() === PLATFORM_OWNER_EMAIL) {
    return true;
  }
  if (user.role === "school_admin" && user.verificationStatus === "verified") {
    return (
      Boolean(user.institutionId) &&
      Boolean(student.institutionId) &&
      student.institutionId === user.institutionId
    );
  }
  if (user.role === "teacher") {
    if (student.linkedTeacherUids.includes(user.uid)) return true;
    if (
      user.verificationStatus === "verified" &&
      Boolean(user.institutionId) &&
      Boolean(student.institutionId) &&
      user.institutionId === student.institutionId
    ) {
      return true;
    }
  }
  return false;
}

export function isVerifiedEducatorForStudent(user: UserAccount, student: StudentProfile): boolean {
  if (user.role === "platform_owner" || user.email.toLowerCase() === PLATFORM_OWNER_EMAIL) {
    return true;
  }
  if (user.verificationStatus !== "verified") {
    return false;
  }
  return isEducatorForStudent(user, student);
}

export function canMutateStudentRecords(user: UserAccount, student: StudentProfile): boolean {
  if (user.isGuest || student.id === GUEST_SAMPLE_STUDENT_ID) return false;
  if (student.ownerUid === user.uid) return true;
  return isEducatorForStudent(user, student);
}

export function rejectGuestMutation(res: Response) {
  return res.status(403).json({
    error:
      "Guest Explorer mode is read-only. Create a free account or sign in to save your own records and changes.",
    code: "GUEST_READ_ONLY",
  });
}

export function hasGrantedParentalConsent(student: StudentProfile): boolean {
  return Boolean(student.parentalConsentVerified) && student.consentStatus === "granted";
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = String(input || "")
    .toUpperCase()
    .replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error("Invalid Base32 character in TOTP secret.");
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function buildTotpUri(params: {
  secret: string;
  accountEmail: string;
  issuer?: string;
}): string {
  const issuer = params.issuer || "Prowessify";
  const label = `${issuer}:${params.accountEmail}`;
  return `otpauth://totp/${encodeURIComponent(label)}?secret=${encodeURIComponent(params.secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpCode(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);
  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  windowSteps = 1,
  nowMs = Date.now()
): boolean {
  const normalized = String(submittedCode || "").replace(/[\s-]+/g, "");
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }
  const currentStep = Math.floor(nowMs / 30_000);
  const submittedBuf = Buffer.from(normalized, "utf8");
  let matched = false;
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const candidate = computeTotpCode(secretBase32, currentStep + delta);
    const candidateBuf = Buffer.from(candidate, "utf8");
    if (
      candidateBuf.length === submittedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, submittedBuf)
    ) {
      matched = true;
    }
  }
  return matched;
}

function deriveKeyFromMaterial(material: string): Buffer {
  return crypto.createHash("sha256").update(`prowessify-aes:${material}`).digest();
}

function getCandidateEncryptionKeys(): Array<{ key: Buffer; isPrimary: boolean }> {
  const candidates: Array<{ key: Buffer; isPrimary: boolean }> = [];
  const seen = new Set<string>();
  const addMaterial = (raw: string | null | undefined, isPrimary: boolean) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    candidates.push({ key: deriveKeyFromMaterial(trimmed), isPrimary });
  };

  addMaterial(getTotpEncryptionKey(), true);
  addMaterial(getPreviousTotpEncryptionKey(), false);
  addMaterial(getSessionSecret(), false);

  try {
    addMaterial(getLegacyDbSessionSecret(), false);
  } catch {
    // Ignore DB lookup fallback errors during early initialization
  }

  return candidates;
}

function deriveEncryptionKey(): Buffer {
  return deriveKeyFromMaterial(getTotpEncryptionKey());
}

export function encryptSensitiveValue(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptWithKeyStatus(payload: string): {
  plaintext: string | null;
  usedFallbackKey: boolean;
} {
  try {
    const parts = String(payload || "").split(".");
    if (parts.length !== 3) return { plaintext: null, usedFallbackKey: false };
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const encrypted = Buffer.from(parts[2], "base64url");
    for (const candidate of getCandidateEncryptionKeys()) {
      try {
        const decipher = crypto.createDecipheriv("aes-256-gcm", candidate.key, iv);
        decipher.setAuthTag(tag);
        const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
          "utf8"
        );
        return { plaintext, usedFallbackKey: !candidate.isPrimary };
      } catch {
        // Try next candidate rotation/legacy key
      }
    }
    return { plaintext: null, usedFallbackKey: false };
  } catch {
    return { plaintext: null, usedFallbackKey: false };
  }
}

export function decryptSensitiveValue(payload: string): string | null {
  return decryptWithKeyStatus(payload).plaintext;
}

export function reencryptSensitiveValueIfNeeded(payload: string): {
  plaintext: string | null;
  migratedCiphertext: string | null;
} {
  const res = decryptWithKeyStatus(payload);
  if (!res.plaintext) {
    return { plaintext: null, migratedCiphertext: null };
  }
  if (!res.usedFallbackKey) {
    return { plaintext: res.plaintext, migratedCiphertext: null };
  }
  return {
    plaintext: res.plaintext,
    migratedCiphertext: encryptSensitiveValue(res.plaintext),
  };
}


