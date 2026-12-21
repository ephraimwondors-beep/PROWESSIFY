import type { Express, Request, Response } from "express";
import {
  clip,
  createStudentRecord,
  db,
  formatTeacherMeta,
  hashSecret,
  insertAuditLog,
  mapUserRow,
  newId,
  nowIso,
  PLATFORM_OWNER_EMAIL,
  sanitizeHttpUrl,
  verifySecret,
} from "./db.ts";
import {
  getFirebaseIntegrationStatus,
  verifyFirebaseIdToken,
} from "./firebaseAuth.ts";
import {
  clearRateLimit,
  consumeRateLimit,
  getClientIp,
  getStudentById,
  recordAuthEvent,
  recordAuthSession,
  rejectGuestMutation,
  requireAuth,
  requireDeveloperAuth,
  revokeToken,
  SESSION_REMEMBER_ME_TTL_MS,
  SESSION_TTL_MS,
  setSessionCookie,
  signSessionToken,
  verifySessionToken,
  type AuthedRequest,
} from "./security.ts";
import { buildGuestUserAccount } from "./guestSample.ts";
import {
  parseStringArray,
  validateEmail,
  validatePasswordStrength,
} from "./validation.ts";
import type {
  AuthFunnelAnalyticsSummary,
  AuthProviderId,
  AuthSessionInfo,
  CurriculumSystem,
  LinkedSwitchAccount,
  LoginHistoryEvent,
  NotificationPreferences,
  OnboardingProfileData,
  PrivacyPreferences,
  SecurityAlertItem,
  TeacherLevel,
  UserAccount,
  UserRole,
  VerificationStatus,
} from "../src/types/prowessify.ts";

const ALLOWED_PUBLIC_ROLES = new Set<UserRole>([
  "student",
  "parent",
  "teacher",
  "school_admin",
  "stakeholder",
]);

function normalizeProviderId(raw: string | undefined): AuthProviderId {
  if (raw === "google.com") return "google.com";
  if (raw === "phone") return "phone";
  return "password";
}

function sanitizeAvatarValue(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (value.startsWith("data:image/")) {
    if (
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{16,160000}$/.test(value)
    ) {
      return value;
    }
    return "";
  }
  return sanitizeHttpUrl(value);
}

function splitDisplayName(
  firstNameInput: unknown,
  lastNameInput: unknown,
  displayNameInput: unknown,
  fallbackEmail?: string
): { firstName: string; lastName: string; displayName: string } {
  const f = clip(String(firstNameInput || ""), 50);
  const l = clip(String(lastNameInput || ""), 50);
  const d = clip(String(displayNameInput || ""), 100);
  if (f || l) {
    const joined = `${f} ${l}`.trim();
    return {
      firstName: f || joined.split(/\s+/)[0] || "Member",
      lastName: l,
      displayName: d || joined,
    };
  }
  if (d) {
    const parts = d.split(/\s+/);
    return {
      firstName: parts[0] || "Member",
      lastName: parts.slice(1).join(" "),
      displayName: d,
    };
  }
  const emailPrefix = String(fallbackEmail || "")
    .split("@")[0]
    .replace(/[._-]+/g, " ")
    .trim();
  const pretty = emailPrefix
    ? emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)
    : "Prowessify Learner";
  return { firstName: pretty, lastName: "", displayName: pretty };
}

function mergeProviders(existingJson: unknown, provider: AuthProviderId): string {
  let current: AuthProviderId[] = [];
  if (typeof existingJson === "string" && existingJson.trim()) {
    try {
      const parsed = JSON.parse(existingJson);
      if (Array.isArray(parsed)) {
        current = parsed.filter(
          (p): p is AuthProviderId => p === "password" || p === "google.com" || p === "phone"
        );
      }
    } catch {
      current = [];
    }
  }
  if (!current.includes(provider)) current.push(provider);
  return JSON.stringify(current);
}

function parseSessionExpiresMs(rememberMe: boolean): number {
  return Date.now() + (rememberMe ? SESSION_REMEMBER_ME_TTL_MS : SESSION_TTL_MS);
}

function issueUserSession(opts: {
  req: Request;
  res: Response;
  user: UserAccount;
  tokenVersion: number;
  providerId: AuthProviderId;
  rememberMe: boolean;
  mfaVerified?: boolean;
}): { token: string; jti: string } {
  const ttlMs = opts.rememberMe ? SESSION_REMEMBER_ME_TTL_MS : SESSION_TTL_MS;
  const token = signSessionToken(
    {
      uid: opts.user.uid,
      email: opts.user.email,
      role: opts.user.role,
      mfaVerified: Boolean(opts.mfaVerified),
      tokenVersion: opts.tokenVersion,
    },
    ttlMs
  );
  const decoded = verifySessionToken(token);
  const jti = decoded?.jti || newId();
  recordAuthSession({
    jti,
    uid: opts.user.uid,
    providerId: opts.providerId,
    req: opts.req,
    rememberMe: opts.rememberMe,
    expiresAtMs: decoded?.exp || Date.now() + ttlMs,
  });
  setSessionCookie(opts.req, opts.res, token, ttlMs);
  return { token, jti };
}

export function registerIdentityRoutes(app: Express): void {
  // --- FIREBASE CONFIGURATION & PUBLIC GUEST SHOWCASE ---
  app.get("/api/auth/firebase/config-status", (_req, res) => {
    return res.json(getFirebaseIntegrationStatus());
  });

  app.get("/api/public/guest-explore", (_req, res) => {
    const instCountRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM institutions WHERE status = 'verified'")
      .get() as { cnt?: number } | undefined;
    const learnerCountRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM students")
      .get() as { cnt?: number } | undefined;

    return res.json({
      guestMode: true,
      notice:
        "You are exploring PROWESSIFY in read-only Guest Mode with curated sample benchmarks. No real student records are exposed.",
      stats: {
        verifiedInstitutions: Number(instCountRow?.cnt || 0),
        trackedProfiles: Number(learnerCountRow?.cnt || 0),
        supportedCurricula: ["CBC", "8-4-4", "IGCSE", "IB", "National Standard"],
      },
      sampleLearner: {
        alias: "Amani K. (Sample Profile)",
        gradeLevel: "Grade 10 · CBC STEM Track",
        learningStyle: "Kinesthetic-Practical",
        holisticIndices: [
          { dimension: "Exam Mastery", score: 78 },
          { dimension: "Practical Problem-Solving", score: 92 },
          { dimension: "Leadership & Initiative", score: 86 },
          { dimension: "Creative Prototyping", score: 89 },
          { dimension: "Learning Consistency", score: 84 },
        ],
        samplePathways: [
          "Renewable Energy Systems Engineering",
          "Applied Agricultural Robotics",
          "Civic Technology & Data Design",
        ],
      },
      highlights: [
        "Adaptive learning paths with spaced repetition and prerequisite diagnostics",
        "Holistic potential profiling beyond exam averages",
        "Verified guardian link codes (PRW-) and consent ledger controls",
        "Role-tailored portals for Learners, Parents, Educators, School Admins, and Stakeholders",
      ],
    });
  });

  app.post("/api/auth/guest", (req, res) => {
    const ip = getClientIp(req);
    const rl = consumeRateLimit({
      key: `auth:guest:${ip}`,
      maxAttempts: 20,
      windowMs: 15 * 60_000,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        error: `Too many guest sandbox requests. Try again in ${rl.retryAfterSeconds}s.`,
      });
    }

    const guestUser = buildGuestUserAccount();
    const guestTtlMs = 1000 * 60 * 60 * 4;
    const token = signSessionToken(
      {
        uid: guestUser.uid,
        email: guestUser.email,
        role: guestUser.role,
        isGuest: true,
        mfaVerified: false,
        tokenVersion: 1,
      },
      guestTtlMs
    );
    setSessionCookie(req, res, token, guestTtlMs);
    recordAuthEvent({
      uid: guestUser.uid,
      email: guestUser.email,
      eventType: "GUEST_EXPLORER_ENTERED",
      providerId: "password",
      success: true,
      req,
    });
    return res.json({
      user: guestUser,
      token,
      guestMode: true,
    });
  });

  app.post("/api/auth/funnel", (req, res) => {
    const ip = getClientIp(req);
    const rl = consumeRateLimit({
      key: `auth:funnel:${ip}`,
      maxAttempts: 40,
      windowMs: 10 * 60_000,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: "Too many funnel events." });
    }
    const stage = clip(String(req.body?.stage || ""), 40);
    const providerId = normalizeProviderId(
      typeof req.body?.providerId === "string" ? req.body.providerId : undefined
    );
    const allowedStages = new Set([
      "started",
      "role_selected",
      "submitted",
      "created",
      "email_verified",
      "onboarding_completed",
      "abandoned",
    ]);
    if (!allowedStages.has(stage)) {
      return res.status(400).json({ error: "Unsupported funnel stage." });
    }
    recordAuthEvent({
      eventType: `FUNNEL_${stage.toUpperCase()}`,
      providerId,
      success: stage !== "abandoned",
      req,
      stage,
    });
    return res.json({ ok: true });
  });

  // --- FIREBASE ID TOKEN EXCHANGE (Login + First-Time Federated/Email Registration) ---
  app.post("/api/auth/firebase/exchange", async (req, res) => {
    const ip = getClientIp(req);
    const rl = consumeRateLimit({
      key: `auth:fb-exchange:${ip}`,
      maxAttempts: 25,
      windowMs: 15 * 60_000,
      lockoutMs: 10 * 60_000,
    });
    if (!rl.allowed) {
      recordAuthEvent({
        eventType: "FIREBASE_EXCHANGE_RATE_LIMITED",
        success: false,
        req,
        reason: "Rate limit triggered",
      });
      return res.status(429).json({
        error: `Too many authentication attempts. Try again in ${rl.retryAfterSeconds}s.`,
      });
    }

    const body = req.body ?? {};
    const idToken = String(body.idToken || "").trim();
    if (!idToken) {
      return res.status(400).json({ error: "Firebase ID token is required." });
    }

    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(idToken);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Invalid Firebase ID token.";
      const codeRaw =
        err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : "";
      const isExpired =
        codeRaw === "auth/id-token-expired" || /expired/i.test(msg);
      recordAuthEvent({
        eventType: "FIREBASE_TOKEN_REJECTED",
        success: false,
        req,
        reason: isExpired ? "expired_token" : "invalid_signature_or_claims",
      });
      return res.status(401).json({
        error: isExpired
          ? "Your Firebase sign-in session expired. Please sign in again."
          : "Authentication token could not be verified.",
        code: isExpired ? "FIREBASE_TOKEN_EXPIRED" : "INVALID_FIREBASE_TOKEN",
      });
    }

    if (!decoded.uid) {
      return res.status(401).json({ error: "Invalid Firebase identity subject." });
    }

    const providerId = normalizeProviderId(decoded.signInProvider);
    const rememberMe = Boolean(body.rememberMe);
    const now = nowIso();
    const resolvedEmail =
      decoded.email ||
      (decoded.phoneNumber
        ? `phone_${decoded.uid.slice(0, 12)}@phone.prowessify.local`
        : `fb_${decoded.uid.slice(0, 12)}@firebase.prowessify.local`);

    // 1. Existing user bound directly to this Firebase UID
    let row = db
      .prepare("SELECT * FROM users WHERE firebase_uid = ? LIMIT 1")
      .get(decoded.uid) as (Record<string, unknown> & { deleted_at?: string; token_version?: number }) | undefined;

    if (row && typeof row.deleted_at === "string" && row.deleted_at.trim() !== "") {
      return res.status(403).json({
        error: "This account has been deleted and can no longer be accessed.",
        code: "ACCOUNT_DELETED",
      });
    }

    // 2. Match by verified email (duplicate prevention without unsafe takeover)
    if (!row && decoded.email) {
      const byEmail = db
        .prepare("SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1")
        .get(decoded.email) as (Record<string, unknown> & { deleted_at?: string; firebase_uid?: string; token_version?: number }) | undefined;

      if (byEmail) {
        if (typeof byEmail.deleted_at === "string" && byEmail.deleted_at.trim() !== "") {
          return res.status(403).json({
            error: "This account has been deleted.",
            code: "ACCOUNT_DELETED",
          });
        }
        const existingFbUid = String(byEmail.firebase_uid || "").trim();
        if (existingFbUid && existingFbUid !== decoded.uid) {
          recordAuthEvent({
            uid: String(byEmail.uid),
            email: decoded.email,
            eventType: "DUPLICATE_IDENTITY_BLOCKED",
            providerId,
            success: false,
            req,
            reason: "firebase_uid_mismatch",
          });
          return res.status(409).json({
            error:
              "An account with this email already exists using a different sign-in identity. Sign in with your original method and link providers from Security Centre.",
            code: "DUPLICATE_IDENTITY_CONFLICT",
          });
        }
        if (!decoded.emailVerified) {
          return res.status(409).json({
            error:
              "An account with this email already exists. Verify your email or sign in with your password first to link your Firebase credential.",
            code: "ACCOUNT_EXISTS_UNVERIFIED",
          });
        }
        // Platform Owner identity can only bind if verified owner email already exists as platform_owner
        if (
          String(byEmail.role) === "platform_owner" &&
          decoded.email.toLowerCase() !== PLATFORM_OWNER_EMAIL.toLowerCase()
        ) {
          return res.status(403).json({ error: "Unauthorized identity binding." });
        }

        const mergedProviders = mergeProviders(byEmail.linked_providers_json, providerId);
        db.prepare(
          `UPDATE users
           SET firebase_uid = ?,
               email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
               phone_verified = CASE WHEN ? = 1 THEN 1 ELSE phone_verified END,
               photo_url = CASE WHEN COALESCE(photo_url, '') = '' THEN ? ELSE photo_url END,
               linked_providers_json = ?,
               updated_at = ?
           WHERE uid = ?`
        ).run(
          decoded.uid,
          decoded.emailVerified ? 1 : 0,
          decoded.phoneNumber || providerId === "phone" ? 1 : 0,
          sanitizeAvatarValue(decoded.picture),
          mergedProviders,
          now,
          String(byEmail.uid)
        );
        row = db
          .prepare("SELECT * FROM users WHERE uid = ?")
          .get(String(byEmail.uid)) as Record<string, unknown> & { token_version?: number };
      }
    }

    let isNewUser = false;

    // 3. First-time Firebase account creation
    if (!row) {
      if (resolvedEmail.toLowerCase() === PLATFORM_OWNER_EMAIL.toLowerCase()) {
        return res.status(403).json({
          error: "Reserved Platform Owner credential. Please authenticate via /developer.",
        });
      }

      const isRegistration = Boolean(body.isRegistration);
      if (isRegistration && (body.termsAccepted === false || body.privacyAccepted === false)) {
        return res.status(400).json({
          error: "You must accept the Terms of Service and Privacy Policy to create an account.",
        });
      }

      const rawCategory = String(body.category || "student").trim() as UserRole;
      if (!ALLOWED_PUBLIC_ROLES.has(rawCategory)) {
        return res.status(400).json({ error: "Please select a valid account category." });
      }
      const category: UserRole = rawCategory;

      // Never allow duplicate email if local account check raced
      const dupCheck = db
        .prepare("SELECT uid FROM users WHERE LOWER(email) = ? LIMIT 1")
        .get(resolvedEmail.toLowerCase());
      if (dupCheck) {
        return res.status(409).json({
          error: "An account with this email already exists.",
        });
      }

      const rawLinkCode =
        typeof body.linkCode === "string" ? body.linkCode.trim().toUpperCase() : "";
      let linkTargetStudentId = "";
      if (category === "parent" && rawLinkCode) {
        const linkRow = db
          .prepare(
            "SELECT student_id, expires_at, max_uses, uses_count, revoked FROM link_codes WHERE code = ?"
          )
          .get(rawLinkCode) as
          | {
              student_id?: string;
              expires_at?: string;
              max_uses?: number;
              uses_count?: number;
              revoked?: number;
            }
          | undefined;
        if (!linkRow?.student_id) {
          return res
            .status(404)
            .json({ error: "Invalid Link Code. Please verify the code with the learner." });
        }
        if (Number(linkRow.revoked || 0) === 1) {
          return res.status(410).json({ error: "This Link Code has been revoked." });
        }
        if (linkRow.expires_at && linkRow.expires_at < now) {
          return res.status(410).json({ error: "This Link Code has expired." });
        }
        if (Number(linkRow.uses_count || 0) >= Number(linkRow.max_uses || 5)) {
          return res.status(410).json({ error: "This Link Code has reached its maximum uses." });
        }
        linkTargetStudentId = linkRow.student_id;
      }

      const uid = newId();
      const { firstName, lastName, displayName } = splitDisplayName(
        body.firstName,
        body.lastName,
        body.displayName || decoded.name,
        resolvedEmail
      );

      let resolvedInstitutionId = clip(body.institutionId, 80);
      let resolvedInstitutionName = clip(body.institutionName, 120);

      if (category === "school_admin") {
        const instId = newId();
        db.prepare(
          `INSERT INTO institutions (
            id, name, type, region, country, school_code, status,
            departments_json, classes_json, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          instId,
          resolvedInstitutionName || "Registered School",
          "Secondary",
          clip(body.country, 80) || "Kenya",
          clip(body.country, 80) || "Kenya",
          clip(body.schoolRegistrationCode, 40),
          "pending",
          JSON.stringify(["Mathematics", "Sciences", "Languages", "Humanities"]),
          JSON.stringify(["Grade 9", "Grade 10", "Grade 11", "Grade 12"]),
          uid,
          now,
          now
        );
        resolvedInstitutionId = instId;
      } else if (resolvedInstitutionId) {
        const matched = db
          .prepare("SELECT id, name FROM institutions WHERE id = ? LIMIT 1")
          .get(resolvedInstitutionId) as { id?: string; name?: string } | undefined;
        if (!matched?.id) {
          return res.status(400).json({ error: "Selected institution does not exist." });
        }
        resolvedInstitutionName = matched.name || resolvedInstitutionName;
      } else if (resolvedInstitutionName) {
        const matched = db
          .prepare("SELECT id, name FROM institutions WHERE LOWER(name) = ? LIMIT 1")
          .get(resolvedInstitutionName.toLowerCase()) as { id?: string; name?: string } | undefined;
        if (matched?.id) {
          resolvedInstitutionId = matched.id;
          resolvedInstitutionName = matched.name || resolvedInstitutionName;
        }
      }

      const requiresVerification =
        category === "teacher" || category === "school_admin" || category === "stakeholder";
      const verificationStatus: VerificationStatus = requiresVerification ? "pending" : "verified";
      const teacherMeta =
        category === "teacher"
          ? formatTeacherMeta((Number(body.teacherLevel) || 1) as TeacherLevel)
          : { permissions: [] };

      const phoneVal = clip(body.phone || decoded.phoneNumber, 40);
      const emailVerifiedInt = decoded.emailVerified ? 1 : 0;
      const phoneVerifiedInt = decoded.phoneNumber || providerId === "phone" ? 1 : 0;
      const initialAccountState =
        !emailVerifiedInt && !phoneVerifiedInt
          ? "email_verification_pending"
          : category === "teacher" && verificationStatus === "pending"
            ? "pending_educator_verification"
            : (category === "school_admin" || category === "stakeholder") &&
                verificationStatus === "pending"
              ? "pending_institution_verification"
              : "active";

      db.prepare(
        `INSERT INTO users (
          uid, firebase_uid, email, password_hash, first_name, last_name, display_name, photo_url,
          role, account_status, account_state, verification_status, email_verified, phone_verified,
          linked_providers_json, onboarding_completed, institution_id, institution_name,
          teacher_level, teacher_designation, permissions_json, phone, country, date_of_birth,
          educational_level, class_grade, student_id_number, linked_student_hint,
          teaching_subjects, qualifications, admin_position, school_registration_code,
          preferred_language, accessibility_mode, theme_mode, terms_accepted_at, privacy_accepted_at,
          last_login_at, token_version, deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, '__FIREBASE_MANAGED__', ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?)`
      ).run(
        uid,
        decoded.uid,
        resolvedEmail.toLowerCase(),
        firstName,
        lastName,
        displayName,
        sanitizeAvatarValue(decoded.picture),
        category,
        initialAccountState,
        verificationStatus,
        emailVerifiedInt,
        phoneVerifiedInt,
        JSON.stringify([providerId]),
        resolvedInstitutionId,
        resolvedInstitutionName,
        teacherMeta.teacherLevel ?? null,
        teacherMeta.teacherDesignation || "",
        JSON.stringify(teacherMeta.permissions),
        phoneVal,
        clip(body.country, 80) || "Kenya",
        clip(body.dateOfBirth, 24),
        clip(body.educationalLevel, 60),
        clip(body.classGrade, 40),
        clip(body.studentIdNumber, 40),
        clip(body.linkedStudentHint, 120),
        clip(body.teachingSubjects, 160),
        clip(body.qualifications, 160),
        clip(body.adminPosition, 100),
        clip(body.schoolRegistrationCode, 40),
        body.language === "sw" || body.language === "fr" ? body.language : "en",
        body.accessibilityMode === "high-contrast" ||
          body.accessibilityMode === "dyslexia-friendly"
          ? body.accessibilityMode
          : "standard",
        body.themeMode === "dark" ? "dark" : "light",
        body.termsAccepted !== false ? now : "",
        body.privacyAccepted !== false ? now : "",
        now,
        now,
        now
      );

      if (category === "student") {
        createStudentRecord({
          ownerUid: uid,
          fullName: displayName,
          gradeLevel: clip(body.classGrade, 40) || "Grade 10",
          curriculum: (body.curriculum as CurriculumSystem) || "CBC",
          learningStyle: body.learningStyle || "Visual-Spatial",
          institutionId: resolvedInstitutionId,
          institutionName: resolvedInstitutionName || "Independent Learner",
          interests: ["Core Academics"],
          talents: ["Critical Thinking"],
          parentalConsentVerified: false,
        });
      } else if (category === "parent" && linkTargetStudentId) {
        const st = getStudentById(linkTargetStudentId);
        if (st) {
          const parents = Array.from(new Set([...st.linkedParentUids, uid]));
          db.prepare(
            "UPDATE students SET linked_parent_uids_json = ?, last_link_code_used = ?, updated_at = ? WHERE id = ?"
          ).run(JSON.stringify(parents), rawLinkCode, now, st.id);
          db.prepare(
            "UPDATE link_codes SET uses_count = COALESCE(uses_count, 0) + 1 WHERE code = ?"
          ).run(rawLinkCode);
        }
      }

      isNewUser = true;
      insertAuditLog({
        actorUid: uid,
        actorEmail: resolvedEmail,
        actorRole: category,
        action: "FIREBASE_USER_REGISTERED",
        targetType: "user",
        targetId: uid,
        details: `Registered ${category} via Firebase (${providerId}, verified=${decoded.emailVerified})`,
      });
      recordAuthEvent({
        uid,
        email: resolvedEmail,
        eventType: "USER_REGISTERED",
        providerId,
        success: true,
        req,
        stage: "created",
      });

      row = db
        .prepare("SELECT * FROM users WHERE uid = ?")
        .get(uid) as Record<string, unknown> & { token_version?: number };
    } else {
      // Existing user sign-in: keep provider list and verification status in sync
      const mergedProviders = mergeProviders(row.linked_providers_json, providerId);
      db.prepare(
        `UPDATE users
         SET email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
             phone_verified = CASE WHEN ? = 1 THEN 1 ELSE phone_verified END,
             linked_providers_json = ?,
             last_login_at = ?,
             updated_at = ?
         WHERE uid = ?`
      ).run(
        decoded.emailVerified ? 1 : 0,
        decoded.phoneNumber || providerId === "phone" ? 1 : 0,
        mergedProviders,
        now,
        now,
        String(row.uid)
      );
      row = db
        .prepare("SELECT * FROM users WHERE uid = ?")
        .get(String(row.uid)) as Record<string, unknown> & { token_version?: number };
    }

    const user = mapUserRow(row);
    if (user.accountStatus === "disabled") {
      recordAuthEvent({
        uid: user.uid,
        email: user.email,
        eventType: "LOGIN_BLOCKED_DISABLED",
        providerId,
        success: false,
        req,
        reason: "account_disabled",
      });
      return res.status(403).json({
        error: "This account has been disabled. Please contact your institution administrator.",
        code: "ACCOUNT_DISABLED",
      });
    }
    if (user.accountStatus !== "active") {
      recordAuthEvent({
        uid: user.uid,
        email: user.email,
        eventType: "LOGIN_BLOCKED_SUSPENDED",
        providerId,
        success: false,
        req,
        reason: "account_suspended",
      });
      return res.status(403).json({
        error: "This account has been suspended. Please contact your institution administrator.",
        code: "ACCOUNT_SUSPENDED",
      });
    }

    clearRateLimit(`auth:fb-exchange:${ip}`);
    const { token } = issueUserSession({
      req,
      res,
      user,
      tokenVersion: Number(row.token_version ?? 1),
      providerId,
      rememberMe,
      mfaVerified: false,
    });

    if (!isNewUser) {
      recordAuthEvent({
        uid: user.uid,
        email: user.email,
        eventType: "AUTH_LOGIN_SUCCESS",
        providerId,
        success: true,
        req,
      });
    }

    return res.status(isNewUser ? 201 : 200).json({
      user,
      token,
      isNewUser,
      mfaVerified: false,
    });
  });

  // --- SYNC EMAIL/PHONE VERIFICATION STATUS ---
  app.post("/api/auth/sync-verification", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const idToken = String(req.body?.idToken || "").trim();
    if (!idToken) {
      return res.status(400).json({ error: "Firebase ID token is required to sync verification." });
    }
    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(idToken);
    } catch {
      return res.status(401).json({ error: "Unable to verify Firebase credential." });
    }
    if (user.firebaseUid && decoded.uid !== user.firebaseUid) {
      return res.status(403).json({ error: "Firebase identity does not match current account." });
    }
    if (!user.firebaseUid && decoded.email && decoded.email !== user.email.toLowerCase()) {
      return res.status(403).json({ error: "Verified email does not match account email." });
    }

    const now = nowIso();
    const providerId = normalizeProviderId(decoded.signInProvider);
    const existingRow = db
      .prepare("SELECT linked_providers_json FROM users WHERE uid = ?")
      .get(user.uid) as { linked_providers_json?: string } | undefined;
    const mergedProviders = mergeProviders(existingRow?.linked_providers_json, providerId);

    db.prepare(
      `UPDATE users
       SET firebase_uid = COALESCE(NULLIF(firebase_uid, ''), ?),
           email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
           phone_verified = CASE WHEN ? = 1 THEN 1 ELSE phone_verified END,
           linked_providers_json = ?,
           account_state = CASE WHEN ? = 1 AND account_state = 'email_verification_pending' THEN 'active' ELSE account_state END,
           updated_at = ?
       WHERE uid = ?`
    ).run(
      decoded.uid,
      decoded.emailVerified ? 1 : 0,
      decoded.phoneNumber || providerId === "phone" ? 1 : 0,
      mergedProviders,
      decoded.emailVerified ? 1 : 0,
      now,
      user.uid
    );

    if (decoded.emailVerified && !user.emailVerified) {
      recordAuthEvent({
        uid: user.uid,
        email: user.email,
        eventType: "EMAIL_VERIFIED",
        providerId,
        success: true,
        req,
        stage: "email_verified",
      });
      insertAuditLog({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: user.role,
        action: "USER_EMAIL_VERIFIED",
        targetType: "user",
        targetId: user.uid,
        details: "Email address verified via Firebase authentication token",
      });
    }

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  // --- LINK & UNLINK SIGN-IN PROVIDERS ---
  app.post("/api/auth/providers/link", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const idToken = String(req.body?.idToken || "").trim();
    if (!idToken) {
      return res.status(400).json({ error: "Fresh Firebase ID token is required to link provider." });
    }
    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(idToken);
    } catch {
      return res.status(401).json({ error: "Firebase token verification failed." });
    }

    const conflict = db
      .prepare("SELECT uid FROM users WHERE firebase_uid = ? AND uid != ? LIMIT 1")
      .get(decoded.uid, user.uid) as { uid?: string } | undefined;
    if (conflict?.uid) {
      return res.status(409).json({
        error: "This sign-in provider is already linked to another PROWESSIFY account.",
      });
    }

    const explicitProvider =
      req.body?.providerId === "google.com" ||
      req.body?.providerId === "phone" ||
      req.body?.providerId === "password"
        ? (req.body.providerId as AuthProviderId)
        : normalizeProviderId(decoded.signInProvider);

    const existingRow = db
      .prepare("SELECT linked_providers_json FROM users WHERE uid = ?")
      .get(user.uid) as { linked_providers_json?: string } | undefined;
    const mergedProviders = mergeProviders(existingRow?.linked_providers_json, explicitProvider);

    const now = nowIso();
    db.prepare(
      `UPDATE users
       SET firebase_uid = COALESCE(NULLIF(firebase_uid, ''), ?),
           linked_providers_json = ?,
           email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
           phone_verified = CASE WHEN ? = 1 THEN 1 ELSE phone_verified END,
           phone = CASE WHEN COALESCE(phone, '') = '' AND ? != '' THEN ? ELSE phone END,
           updated_at = ?
       WHERE uid = ?`
    ).run(
      decoded.uid,
      mergedProviders,
      decoded.emailVerified ? 1 : 0,
      decoded.phoneNumber || explicitProvider === "phone" ? 1 : 0,
      decoded.phoneNumber || "",
      decoded.phoneNumber || "",
      now,
      user.uid
    );

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "AUTH_PROVIDER_LINKED",
      targetType: "user",
      targetId: user.uid,
      details: `Linked sign-in provider ${explicitProvider}`,
    });

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  app.post("/api/auth/providers/unlink", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const providerId = req.body?.providerId as AuthProviderId | undefined;
    if (providerId !== "password" && providerId !== "google.com" && providerId !== "phone") {
      return res.status(400).json({ error: "Invalid provider specified." });
    }
    const current = user.linkedProviders && user.linkedProviders.length > 0 ? user.linkedProviders : ["password"];
    const remaining = current.filter((p) => p !== providerId);
    if (remaining.length === 0) {
      return res.status(400).json({
        error: "You must keep at least one active sign-in method on your account.",
        code: "CANNOT_UNLINK_LAST_PROVIDER",
      });
    }

    db.prepare("UPDATE users SET linked_providers_json = ?, updated_at = ? WHERE uid = ?").run(
      JSON.stringify(remaining),
      nowIso(),
      user.uid
    );

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "AUTH_PROVIDER_UNLINKED",
      targetType: "user",
      targetId: user.uid,
      details: `Unlinked sign-in provider ${providerId}`,
    });

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  // --- PROGRESSIVE ONBOARDING & PROFILE SETTINGS ---
  app.patch("/api/auth/onboarding", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const skip = Boolean(body.skip);
    const complete = Boolean(body.completed);
    const now = nowIso();

    // Optional role update ONLY on brand-new unfinished onboarding for non-privileged public roles
    let nextRole = user.role;
    let nextVerification = user.verificationStatus;
    if (
      !user.onboardingCompleted &&
      user.role !== "platform_owner" &&
      typeof body.category === "string" &&
      ALLOWED_PUBLIC_ROLES.has(body.category as UserRole) &&
      body.category !== user.role
    ) {
      nextRole = body.category as UserRole;
      nextVerification =
        nextRole === "teacher" || nextRole === "school_admin" || nextRole === "stakeholder"
          ? "pending"
          : "verified";
    }

    const prevOnboarding = user.onboardingData || { completedSteps: [] };
    const mergedOnboarding: OnboardingProfileData = {
      completedSteps: Array.isArray(body.completedSteps)
        ? parseStringArray(body.completedSteps, 15, 50)
        : prevOnboarding.completedSteps || [],
      skippedAt: skip ? now : prevOnboarding.skippedAt,
      goalsFocus:
        typeof body.goalsFocus === "string"
          ? clip(body.goalsFocus, 180)
          : prevOnboarding.goalsFocus,
      careerInterests: Array.isArray(body.careerInterests)
        ? parseStringArray(body.careerInterests, 12, 60)
        : prevOnboarding.careerInterests,
      preferredSubjects: Array.isArray(body.preferredSubjects)
        ? parseStringArray(body.preferredSubjects, 12, 60)
        : prevOnboarding.preferredSubjects,
      relationshipToStudent:
        typeof body.relationshipToStudent === "string"
          ? clip(body.relationshipToStudent, 60)
          : prevOnboarding.relationshipToStudent,
      departmentFocus:
        typeof body.departmentFocus === "string"
          ? clip(body.departmentFocus, 80)
          : prevOnboarding.departmentFocus,
      stakeholderAffiliation:
        typeof body.stakeholderAffiliation === "string"
          ? clip(body.stakeholderAffiliation, 120)
          : prevOnboarding.stakeholderAffiliation,
    };

    const classGrade =
      typeof body.classGrade === "string" ? clip(body.classGrade, 40) : user.classGrade || "";
    const country = typeof body.country === "string" ? clip(body.country, 80) : user.country || "Kenya";
    const teachingSubjects =
      typeof body.teachingSubjects === "string"
        ? clip(body.teachingSubjects, 160)
        : user.teachingSubjects || "";
    const adminPosition =
      typeof body.adminPosition === "string"
        ? clip(body.adminPosition, 100)
        : user.adminPosition || "";

    let instId = user.institutionId || "";
    let instName = user.institutionName || "";
    if (typeof body.institutionId === "string" && body.institutionId.trim()) {
      const matched = db
        .prepare("SELECT id, name FROM institutions WHERE id = ? LIMIT 1")
        .get(clip(body.institutionId, 80)) as { id?: string; name?: string } | undefined;
      if (matched?.id) {
        instId = matched.id;
        instName = matched.name || instName;
      }
    } else if (typeof body.institutionName === "string" && body.institutionName.trim()) {
      instName = clip(body.institutionName, 120);
    }

    // Optional student link code during parent onboarding
    const rawLinkCode =
      typeof body.linkCode === "string" ? body.linkCode.trim().toUpperCase() : "";
    if (nextRole === "parent" && rawLinkCode) {
      const codeRow = db
        .prepare(
          "SELECT student_id, expires_at, max_uses, uses_count, revoked FROM link_codes WHERE code = ?"
        )
        .get(rawLinkCode) as
        | {
            student_id?: string;
            expires_at?: string;
            max_uses?: number;
            uses_count?: number;
            revoked?: number;
          }
        | undefined;
      if (!codeRow?.student_id) {
        return res.status(404).json({ error: "Invalid Link Code provided during onboarding." });
      }
      if (
        Number(codeRow.revoked || 0) === 1 ||
        (codeRow.expires_at && codeRow.expires_at < now) ||
        Number(codeRow.uses_count || 0) >= Number(codeRow.max_uses || 5)
      ) {
        return res.status(410).json({ error: "Provided Link Code is expired or revoked." });
      }
      const st = getStudentById(codeRow.student_id);
      if (st) {
        const nextParents = Array.from(new Set([...st.linkedParentUids, user.uid]));
        db.prepare(
          "UPDATE students SET linked_parent_uids_json = ?, last_link_code_used = ?, updated_at = ? WHERE id = ?"
        ).run(JSON.stringify(nextParents), rawLinkCode, now, st.id);
        db.prepare(
          "UPDATE link_codes SET uses_count = COALESCE(uses_count, 0) + 1 WHERE code = ?"
        ).run(rawLinkCode);
      }
    }

    db.prepare(
      `UPDATE users
       SET role = ?, verification_status = ?, onboarding_completed = ?, onboarding_data_json = ?,
           class_grade = ?, country = ?, teaching_subjects = ?, admin_position = ?,
           institution_id = ?, institution_name = ?, updated_at = ?
       WHERE uid = ?`
    ).run(
      nextRole,
      nextVerification,
      complete ? 1 : user.onboardingCompleted ? 1 : 0,
      JSON.stringify(mergedOnboarding),
      classGrade,
      country,
      teachingSubjects,
      adminPosition,
      instId,
      instName,
      now,
      user.uid
    );

    if (nextRole === "student") {
      const studentRow = db
        .prepare("SELECT id FROM students WHERE owner_uid = ? LIMIT 1")
        .get(user.uid) as { id?: string } | undefined;
      if (studentRow?.id) {
        db.prepare(
          `UPDATE students
           SET grade_level = COALESCE(NULLIF(?, ''), grade_level),
               curriculum = COALESCE(NULLIF(?, ''), curriculum),
               learning_style = COALESCE(NULLIF(?, ''), learning_style),
               institution_id = COALESCE(NULLIF(?, ''), institution_id),
               institution_name = COALESCE(NULLIF(?, ''), institution_name),
               interests_json = CASE WHEN ? != '[]' THEN ? ELSE interests_json END,
               updated_at = ?
           WHERE id = ?`
        ).run(
          classGrade,
          typeof body.curriculum === "string" ? clip(body.curriculum, 40) : "",
          typeof body.learningStyle === "string" ? clip(body.learningStyle, 50) : "",
          instId,
          instName,
          JSON.stringify(mergedOnboarding.preferredSubjects || []),
          JSON.stringify(mergedOnboarding.preferredSubjects || []),
          now,
          studentRow.id
        );
      } else {
        createStudentRecord({
          ownerUid: user.uid,
          fullName: user.displayName,
          gradeLevel: classGrade || "Grade 10",
          curriculum: (body.curriculum as CurriculumSystem) || "CBC",
          learningStyle: body.learningStyle || "Visual-Spatial",
          institutionId: instId,
          institutionName: instName || "Independent Learner",
          interests: mergedOnboarding.preferredSubjects || ["Core Academics"],
          talents: ["Critical Thinking"],
          parentalConsentVerified: false,
        });
      }
    }

    if (complete) {
      recordAuthEvent({
        uid: user.uid,
        email: user.email,
        eventType: "ONBOARDING_COMPLETED",
        success: true,
        req,
        stage: "onboarding_completed",
      });
    }

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  app.patch("/api/auth/profile", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const updates: string[] = [];
    const params: (string | number)[] = [];

    if (body.firstName !== undefined || body.lastName !== undefined || body.displayName !== undefined) {
      const names = splitDisplayName(
        body.firstName ?? user.firstName,
        body.lastName ?? user.lastName,
        body.displayName ?? `${body.firstName ?? user.firstName ?? ""} ${body.lastName ?? user.lastName ?? ""}`.trim(),
        user.email
      );
      updates.push("first_name = ?", "last_name = ?", "display_name = ?");
      params.push(names.firstName, names.lastName, names.displayName);
    }

    if (body.photoUrl !== undefined) {
      const cleanPhoto = sanitizeAvatarValue(body.photoUrl);
      if (body.photoUrl && !cleanPhoto) {
        return res.status(400).json({ error: "Invalid photo URL or unsupported image format." });
      }
      updates.push("photo_url = ?");
      params.push(cleanPhoto);
    }

    if (typeof body.country === "string") {
      updates.push("country = ?");
      params.push(clip(body.country, 80) || "Kenya");
    }
    if (typeof body.phone === "string") {
      updates.push("phone = ?");
      params.push(clip(body.phone, 40));
    }
    if (body.preferredLanguage === "en" || body.preferredLanguage === "sw" || body.preferredLanguage === "fr") {
      updates.push("preferred_language = ?");
      params.push(body.preferredLanguage);
    }
    if (
      body.accessibilityMode === "standard" ||
      body.accessibilityMode === "high-contrast" ||
      body.accessibilityMode === "dyslexia-friendly"
    ) {
      updates.push("accessibility_mode = ?");
      params.push(body.accessibilityMode);
    }
    if (body.themeMode === "light" || body.themeMode === "dark" || body.themeMode === "system") {
      updates.push("theme_mode = ?");
      params.push(body.themeMode);
    }

    if (body.notificationPrefs && typeof body.notificationPrefs === "object") {
      const p = body.notificationPrefs as Partial<NotificationPreferences>;
      const merged: NotificationPreferences = {
        emailProgressDigests: p.emailProgressDigests ?? user.notificationPrefs?.emailProgressDigests ?? true,
        securityAlerts: p.securityAlerts ?? user.notificationPrefs?.securityAlerts ?? true,
        guardianUpdates: p.guardianUpdates ?? user.notificationPrefs?.guardianUpdates ?? true,
        productAnnouncements: p.productAnnouncements ?? user.notificationPrefs?.productAnnouncements ?? false,
      };
      updates.push("notification_prefs_json = ?");
      params.push(JSON.stringify(merged));
    }

    if (body.privacyPrefs && typeof body.privacyPrefs === "object") {
      const p = body.privacyPrefs as Partial<PrivacyPreferences>;
      const merged: PrivacyPreferences = {
        directoryVisible: p.directoryVisible ?? user.privacyPrefs?.directoryVisible ?? false,
        allowBenchmarkComparisons: p.allowBenchmarkComparisons ?? user.privacyPrefs?.allowBenchmarkComparisons ?? true,
        sharePortfolioWithVerifiedEducators:
          p.sharePortfolioWithVerifiedEducators ??
          user.privacyPrefs?.sharePortfolioWithVerifiedEducators ??
          true,
      };
      updates.push("privacy_prefs_json = ?");
      params.push(JSON.stringify(merged));
    }

    if (updates.length > 0) {
      updates.push("updated_at = ?");
      params.push(nowIso(), user.uid);
      db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE uid = ?`).run(...params);
    }

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  // --- SECURITY CENTRE, SESSIONS, REAUTHENTICATION & PASSWORD CHANGE ---
  app.post("/api/auth/reauthenticate", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    if (typeof body.idToken === "string" && body.idToken.trim()) {
      try {
        const decoded = await verifyFirebaseIdToken(body.idToken.trim());
        if (user.firebaseUid && decoded.uid !== user.firebaseUid) {
          return res.status(403).json({ error: "Identity mismatch during reauthentication." });
        }
        return res.json({ verified: true, method: decoded.signInProvider, reauthenticatedAt: nowIso() });
      } catch {
        return res.status(401).json({ error: "Firebase reauthentication failed." });
      }
    }

    const password = String(body.password || "");
    if (!password) {
      return res.status(400).json({ error: "Password or recent Firebase credential is required." });
    }
    const row = db
      .prepare("SELECT password_hash FROM users WHERE uid = ?")
      .get(user.uid) as { password_hash?: string } | undefined;
    if (!row || !verifySecret(password, String(row.password_hash || ""))) {
      return res.status(401).json({ error: "Incorrect password." });
    }
    return res.json({ verified: true, method: "password", reauthenticatedAt: nowIso() });
  });

  app.post("/api/auth/change-password", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const currentPayload = req.sessionPayload!;
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");

    const row = db
      .prepare("SELECT password_hash, token_version FROM users WHERE uid = ?")
      .get(user.uid) as { password_hash?: string; token_version?: number } | undefined;
    if (!row || row.password_hash === "__FIREBASE_MANAGED__") {
      return res.status(400).json({
        error: "Password changes for Firebase accounts must be initiated via the Security Centre password reset or Firebase reauthentication flow.",
      });
    }
    if (!verifySecret(currentPassword, String(row.password_hash || ""))) {
      return res.status(401).json({ error: "Current password is incorrect." });
    }
    const pwCheck = validatePasswordStrength(newPassword, 8);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.error });
    }

    const now = nowIso();
    const nextVersion = Number(row.token_version ?? 1) + 1;
    db.prepare(
      `UPDATE users
       SET password_hash = ?, last_password_change_at = ?, token_version = ?, updated_at = ?
       WHERE uid = ?`
    ).run(hashSecret(pwCheck.value), now, nextVersion, now, user.uid);

    // Revoke all old sessions, then issue fresh current session
    db.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE uid = ? AND COALESCE(revoked_at, '') = ''").run(
      now,
      user.uid
    );
    revokeToken(currentPayload.jti, user.uid, currentPayload.exp);

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    const { token } = issueUserSession({
      req,
      res,
      user: updated,
      tokenVersion: nextVersion,
      providerId: "password",
      rememberMe: false,
      mfaVerified: Boolean(currentPayload.mfaVerified),
    });

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "USER_PASSWORD_CHANGED",
      targetType: "user",
      targetId: user.uid,
      details: "User updated password and rotated active session tokens",
    });
    recordAuthEvent({
      uid: user.uid,
      email: user.email,
      eventType: "PASSWORD_CHANGED",
      providerId: "password",
      success: true,
      req,
    });

    return res.json({ user: updated, token });
  });

  app.get("/api/auth/security-centre", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.isGuest) {
      return rejectGuestMutation(res);
    }
    const currentJti = req.sessionPayload?.jti || "";
    const now = nowIso();

    const sessionRows = db
      .prepare(
        `SELECT * FROM auth_sessions
         WHERE uid = ? AND COALESCE(revoked_at, '') = '' AND expires_at > ?
         ORDER BY last_active_at DESC
         LIMIT 20`
      )
      .all(user.uid, now) as Record<string, unknown>[];

    const activeSessions: AuthSessionInfo[] = sessionRows.map((r) => ({
      jti: String(r.jti),
      deviceLabel: String(r.device_label || "Web Browser"),
      browser: String(r.browser || "Browser"),
      os: String(r.os || "Device"),
      ipMasked: String(r.ip_masked || "masked"),
      providerId: String(r.provider_id || "password"),
      rememberMe: Number(r.remember_me ?? 0) === 1,
      isCurrent: String(r.jti) === currentJti,
      createdAt: String(r.created_at),
      lastActiveAt: String(r.last_active_at),
      expiresAt: String(r.expires_at),
    }));

    const historyRows = db
      .prepare(
        `SELECT * FROM auth_events
         WHERE uid = ?
         ORDER BY created_at DESC
         LIMIT 25`
      )
      .all(user.uid) as Record<string, unknown>[];

    const loginHistory: LoginHistoryEvent[] = historyRows.map((r) => ({
      id: String(r.id),
      eventType: String(r.event_type),
      providerId: String(r.provider_id || "password"),
      success: Number(r.success ?? 1) === 1,
      deviceSummary: String(r.device_summary || "Web Browser"),
      ipMasked: String(r.ip_masked || "masked"),
      reason: String(r.reason || "") || undefined,
      createdAt: String(r.created_at),
    }));

    const securityAlerts: SecurityAlertItem[] = [];
    if (!user.emailVerified && !user.phoneVerified) {
      securityAlerts.push({
        id: "alert-email-unverified",
        severity: "warning",
        title: "Email address not yet verified",
        description:
          "Verify your email to unlock sensitive actions, institution linking, and recovery protection.",
        actionLabel: "Verify Email",
      });
    }
    if ((user.linkedProviders || []).length <= 1) {
      securityAlerts.push({
        id: "alert-single-provider",
        severity: "info",
        title: "Add a backup sign-in method",
        description:
          "Link Google Sign-In or a verified phone number so you never lose access to your learning record.",
        actionLabel: "Link Provider",
      });
    }
    if (activeSessions.length > 3) {
      securityAlerts.push({
        id: "alert-many-sessions",
        severity: "warning",
        title: `${activeSessions.length} active device sessions detected`,
        description: "Review your signed-in browsers and revoke any device you no longer recognize.",
        actionLabel: "Revoke Other Sessions",
      });
    }
    if (user.role === "teacher" || user.role === "school_admin" || user.role === "stakeholder") {
      if (user.verificationStatus !== "verified") {
        securityAlerts.push({
          id: "alert-role-pending",
          severity: "info",
          title: "Institutional verification pending",
          description:
            "Student cohort records remain protected until your administrator or platform governance verifies your staff account.",
        });
      }
    }

    return res.json({
      user,
      activeSessions,
      loginHistory,
      securityAlerts,
      firebaseStatus: getFirebaseIntegrationStatus(),
    });
  });

  app.post("/api/auth/sessions/:jti/revoke", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const targetJti = clip(req.params.jti, 80);
    const sessionRow = db
      .prepare("SELECT jti, uid, expires_at FROM auth_sessions WHERE jti = ? LIMIT 1")
      .get(targetJti) as { jti?: string; uid?: string; expires_at?: string } | undefined;
    if (!sessionRow?.jti || sessionRow.uid !== user.uid) {
      return res.status(404).json({ error: "Session not found." });
    }
    const expMs = sessionRow.expires_at ? Date.parse(sessionRow.expires_at) : parseSessionExpiresMs(false);
    revokeToken(targetJti, user.uid, Number.isFinite(expMs) ? expMs : Date.now() + SESSION_TTL_MS);

    recordAuthEvent({
      uid: user.uid,
      email: user.email,
      eventType: "SESSION_REVOKED",
      success: true,
      req,
    });
    return res.json({ ok: true, revokedCurrent: targetJti === req.sessionPayload?.jti });
  });

  app.post("/api/auth/sessions/revoke-others", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const payload = req.sessionPayload!;
    const row = db
      .prepare("SELECT token_version FROM users WHERE uid = ?")
      .get(user.uid) as { token_version?: number } | undefined;
    const nextVersion = Number(row?.token_version ?? 1) + 1;
    const now = nowIso();

    db.prepare("UPDATE users SET token_version = ?, updated_at = ? WHERE uid = ?").run(
      nextVersion,
      now,
      user.uid
    );
    db.prepare(
      "UPDATE auth_sessions SET revoked_at = ? WHERE uid = ? AND COALESCE(revoked_at, '') = ''"
    ).run(now, user.uid);
    revokeToken(payload.jti, user.uid, payload.exp);

    const refreshedUser = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    const { token } = issueUserSession({
      req,
      res,
      user: refreshedUser,
      tokenVersion: nextVersion,
      providerId: refreshedUser.linkedProviders?.[0] || "password",
      rememberMe: false,
      mfaVerified: Boolean(payload.mfaVerified),
    });

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "OTHER_SESSIONS_REVOKED",
      targetType: "user",
      targetId: user.uid,
      details: "Signed out all other devices via token version rotation",
    });

    return res.json({ ok: true, token, user: refreshedUser });
  });

  // --- ACCOUNT SWITCHING (VERIFIED LINKS ONLY) ---
  app.get("/api/auth/linked-accounts", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.isGuest) {
      return rejectGuestMutation(res);
    }
    const linkRows = db
      .prepare(
        `SELECT primary_uid, linked_uid FROM user_account_links
         WHERE primary_uid = ? OR linked_uid = ?`
      )
      .all(user.uid, user.uid) as Array<{ primary_uid: string; linked_uid: string }>;

    const targetUids = new Set<string>([user.uid]);
    for (const r of linkRows) {
      if (r.primary_uid === user.uid) targetUids.add(r.linked_uid);
      if (r.linked_uid === user.uid) targetUids.add(r.primary_uid);
    }

    const accounts: LinkedSwitchAccount[] = [];
    for (const uid of targetUids) {
      const uRow = db
        .prepare(
          "SELECT uid, email, display_name, role, institution_name, verification_status, account_status, deleted_at FROM users WHERE uid = ? LIMIT 1"
        )
        .get(uid) as Record<string, unknown> | undefined;
      if (
        !uRow ||
        String(uRow.deleted_at || "").trim() !== "" ||
        String(uRow.account_status) !== "active" ||
        String(uRow.role) === "platform_owner"
      ) {
        continue;
      }
      accounts.push({
        uid: String(uRow.uid),
        email: String(uRow.email),
        displayName: String(uRow.display_name),
        role: String(uRow.role) as UserRole,
        institutionName: String(uRow.institution_name || ""),
        verificationStatus: String(uRow.verification_status) as VerificationStatus,
        isCurrent: String(uRow.uid) === user.uid,
      });
    }

    return res.json({ accounts });
  });

  app.post("/api/auth/linked-accounts", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === "platform_owner") {
      return res.status(403).json({ error: "Platform Owner cannot be linked for role switching." });
    }
    const emailCheck = validateEmail(req.body?.email);
    const password = String(req.body?.password || "");
    if (!emailCheck.ok || !password) {
      return res.status(400).json({ error: "Valid email and password for the target account are required." });
    }
    if (emailCheck.value === user.email.toLowerCase()) {
      return res.status(400).json({ error: "You are already signed into this account." });
    }
    if (emailCheck.value === PLATFORM_OWNER_EMAIL.toLowerCase()) {
      return res.status(403).json({ error: "Platform Owner accounts cannot be linked." });
    }

    const targetRow = db
      .prepare("SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1")
      .get(emailCheck.value) as (Record<string, unknown> & { password_hash?: string; deleted_at?: string }) | undefined;
    if (
      !targetRow ||
      String(targetRow.deleted_at || "").trim() !== "" ||
      !verifySecret(password, String(targetRow.password_hash || ""))
    ) {
      return res.status(401).json({ error: "Invalid credentials for target account." });
    }
    if (String(targetRow.role) === "platform_owner" || String(targetRow.account_status) !== "active") {
      return res.status(403).json({ error: "Target account is ineligible for linking." });
    }

    const targetUid = String(targetRow.uid);
    db.prepare(
      `INSERT OR IGNORE INTO user_account_links (id, primary_uid, linked_uid, relationship_label, verified_by_uid, created_at)
       VALUES (?, ?, ?, 'verified_multi_role', ?, ?)`
    ).run(newId(), user.uid, targetUid, user.uid, nowIso());

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "LINKED_SWITCH_ACCOUNT_ADDED",
      targetType: "user",
      targetId: targetUid,
      details: `Verified credential link added for account switching (${emailCheck.value})`,
    });

    return res.status(201).json({ ok: true, linkedUid: targetUid });
  });

  app.post("/api/auth/switch-account", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const payload = req.sessionPayload!;
    const targetUid = clip(req.body?.targetUid, 80);
    if (!targetUid) {
      return res.status(400).json({ error: "Target account UID is required." });
    }
    if (targetUid === user.uid) {
      return res.json({ user, token: verifySessionToken(req.headers.authorization?.slice(7)) });
    }

    const linkRow = db
      .prepare(
        `SELECT id FROM user_account_links
         WHERE (primary_uid = ? AND linked_uid = ?) OR (primary_uid = ? AND linked_uid = ?)
         LIMIT 1`
      )
      .get(user.uid, targetUid, targetUid, user.uid) as { id?: string } | undefined;

    if (!linkRow?.id) {
      return res.status(403).json({
        error: "Target account is not authorized for switching from this session.",
      });
    }

    const targetRow = db
      .prepare("SELECT * FROM users WHERE uid = ? LIMIT 1")
      .get(targetUid) as (Record<string, unknown> & { token_version?: number; deleted_at?: string }) | undefined;
    if (!targetRow || String(targetRow.deleted_at || "").trim() !== "") {
      return res.status(404).json({ error: "Target account no longer exists." });
    }
    const targetUser = mapUserRow(targetRow);
    if (targetUser.role === "platform_owner" || targetUser.accountStatus !== "active") {
      return res.status(403).json({ error: "Target account cannot be switched into." });
    }

    revokeToken(payload.jti, user.uid, payload.exp);
    const { token } = issueUserSession({
      req,
      res,
      user: targetUser,
      tokenVersion: Number(targetRow.token_version ?? 1),
      providerId: targetUser.linkedProviders?.[0] || "password",
      rememberMe: false,
      mfaVerified: false,
    });

    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "ACCOUNT_SWITCHED",
      targetType: "user",
      targetId: targetUser.uid,
      details: `Switched active workspace account to ${targetUser.role} (${targetUser.email})`,
    });

    return res.json({ user: targetUser, token });
  });

  // --- DELETION REQUEST / CANCEL (RECOVERABLE PRE-DELETION WORKFLOW) ---
  app.post("/api/auth/request-deletion", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role === "platform_owner") {
      return res.status(403).json({ error: "Platform Owner accounts cannot be deleted." });
    }
    const now = nowIso();
    db.prepare(
      "UPDATE users SET deletion_requested_at = ?, account_state = 'deletion_requested', updated_at = ? WHERE uid = ?"
    ).run(now, now, user.uid);
    insertAuditLog({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: "USER_DELETION_REQUESTED",
      targetType: "user",
      targetId: user.uid,
      details: "User scheduled account deletion request",
    });
    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  app.post("/api/auth/cancel-deletion", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const now = nowIso();
    db.prepare(
      "UPDATE users SET deletion_requested_at = '', account_state = 'active', updated_at = ? WHERE uid = ?"
    ).run(now, user.uid);
    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(user.uid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  // --- DEVELOPER AUTHENTICATION & FUNNEL ANALYTICS (PLATFORM OWNER ONLY) ---
  app.get("/api/developer/auth-analytics", requireDeveloperAuth, (_req, res) => {
    const userRows = db
      .prepare(
        `SELECT account_status, verification_status, email_verified, onboarding_completed, linked_providers_json
         FROM users WHERE COALESCE(deleted_at, '') = ''`
      )
      .all() as Array<{
      account_status: string;
      verification_status: string;
      email_verified: number;
      onboarding_completed: number;
      linked_providers_json: string;
    }>;

    const totalUsers = userRows.length;
    const verifiedUsers = userRows.filter((u) => u.verification_status === "verified").length;
    const emailVerifiedUsers = userRows.filter((u) => Number(u.email_verified) === 1).length;
    const pendingVerificationUsers = userRows.filter((u) => u.verification_status === "pending").length;
    const suspendedUsers = userRows.filter((u) => u.account_status === "suspended").length;
    const disabledUsers = userRows.filter((u) => u.account_status === "disabled").length;
    const onboardingCompletedUsers = userRows.filter((u) => Number(u.onboarding_completed) === 1).length;

    let providerPassword = 0;
    let providerGoogle = 0;
    let providerPhone = 0;
    for (const u of userRows) {
      const raw = String(u.linked_providers_json || '["password"]');
      if (raw.includes("password")) providerPassword += 1;
      if (raw.includes("google.com")) providerGoogle += 1;
      if (raw.includes("phone")) providerPhone += 1;
    }

    const activeSessionsRow = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM auth_sessions WHERE COALESCE(revoked_at, '') = '' AND expires_at > ?"
      )
      .get(nowIso()) as { cnt?: number } | undefined;

    const since24h = new Date(Date.now() - 86_400_000).toISOString();
    const recentLogins = db
      .prepare(
        `SELECT event_type, success FROM auth_events
         WHERE created_at >= ? AND event_type IN ('AUTH_LOGIN_SUCCESS', 'AUTH_LOGIN_FAILED', 'AUTH_LOGIN_LOCKOUT', 'FIREBASE_TOKEN_REJECTED')`
      )
      .all(since24h) as Array<{ event_type: string; success: number }>;

    const loginSuccesses24h = recentLogins.filter((e) => Number(e.success) === 1).length;
    const loginFailures24h = recentLogins.filter((e) => Number(e.success) === 0).length;
    const loginAttempts24h = recentLogins.length;
    const loginSuccessRatePct =
      loginAttempts24h > 0 ? Math.round((loginSuccesses24h / loginAttempts24h) * 100) : 100;
    const emailVerificationRatePct =
      totalUsers > 0 ? Math.round((emailVerifiedUsers / totalUsers) * 100) : 0;

    const countStage = (stage: string): number => {
      const r = db
        .prepare("SELECT COUNT(*) AS cnt FROM auth_events WHERE stage = ?")
        .get(stage) as { cnt?: number } | undefined;
      return Number(r?.cnt || 0);
    };

    const recentFailureRows = db
      .prepare(
        `SELECT id, event_type, provider_id, success, device_summary, ip_masked, reason, created_at
         FROM auth_events
         WHERE success = 0
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .all() as Record<string, unknown>[];

    const summary: AuthFunnelAnalyticsSummary = {
      totalUsers,
      verifiedUsers,
      emailVerifiedUsers,
      pendingVerificationUsers,
      suspendedUsers,
      disabledUsers,
      onboardingCompletedUsers,
      activeSessionsCount: Number(activeSessionsRow?.cnt || 0),
      loginAttempts24h,
      loginSuccesses24h,
      loginFailures24h,
      loginSuccessRatePct,
      emailVerificationRatePct,
      providerBreakdown: {
        password: providerPassword,
        google: providerGoogle,
        phone: providerPhone,
      },
      registrationFunnel: {
        started: Math.max(countStage("started"), totalUsers),
        submitted: Math.max(countStage("submitted"), totalUsers),
        accountCreated: Math.max(countStage("created"), totalUsers),
        emailVerified: Math.max(countStage("email_verified"), emailVerifiedUsers),
        onboardingCompleted: Math.max(countStage("onboarding_completed"), onboardingCompletedUsers),
      },
      recentFailuresAndAlerts: recentFailureRows.map((r) => ({
        id: String(r.id),
        eventType: String(r.event_type),
        providerId: String(r.provider_id || "password"),
        success: false,
        deviceSummary: String(r.device_summary || "Web Browser"),
        ipMasked: String(r.ip_masked || "masked"),
        reason: String(r.reason || "") || undefined,
        createdAt: String(r.created_at),
      })),
    };

    return res.json({ analytics: summary });
  });
}
