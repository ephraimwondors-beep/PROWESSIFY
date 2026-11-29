import crypto from "crypto";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import {
  buildAuthorizedUids,
  clip,
  computeHabitStreaks,
  createStudentRecord,
  db,
  formatTeacherMeta,
  getDeveloperConfig,
  getGlobalChallengesSnapshot,
  getGoalStreakCheckinsForStudent,
  getGrowthNewslettersForStudent,
  getOrCreateSessionSecret,
  getStudentSkillsForStudent,
  hashSecret,
  insertAuditLog,
  listPeerMentorshipPosts,
  listStudentSpotlightsForUser,
  listStudyCirclesForUser,
  mapAcademicRow,
  mapAiReportRow,
  mapAuditLogRow,
  mapCareerMilestoneRow,
  mapDailyHabitRow,
  mapExtracurricularRow,
  mapFeedbackRow,
  mapFocusSessionRow,
  mapGoalRow,
  mapGrowthNewsletterRow,
  mapInstitutionRow,
  mapMessageRow,
  mapPeerMentorshipRow,
  mapPortfolioRow,
  mapResourceRow,
  mapStudentRow,
  mapStudentSkillRow,
  mapUserRow,
  newId,
  nowIso,
  PLATFORM_OWNER_EMAIL,
  sanitizeHttpUrl,
  saveDeveloperConfig,
  verifySecret,
} from "./server/db.ts";
import {
  BLUEPRINT_LIMITS,
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type CareerMilestoneCategory,
  type CareerMilestoneStatus,
  type CareerMilestoneTask,
  type ChallengeCategory,
  type CurriculumSystem,
  type FocusSession,
  type HabitCategory,
  type MentorshipPostType,
  type MentorshipStatus,
  type SkillCategory,
  type SkillProficiency,
  type SpotlightCategory,
  type StudentProfile,
  type TeacherLevel,
  type UserAccount,
  type UserRole,
  type VerificationStatus,
} from "./src/types/prowessify.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  Number(process.env.DEFAULT_APP_PORT) ||
  (process.env.NGINX_PORT ? 3000 : Number(process.env.PORT) || 3000);
const SESSION_SECRET = getOrCreateSessionSecret();
const SESSION_COOKIE_NAME = "prowessify_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

interface SessionPayload {
  uid: string;
  email: string;
  role: UserRole;
  mfaVerified?: boolean;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: UserAccount;
  sessionPayload?: SessionPayload;
}

// Live in-memory AI telemetry for Developer Console AI Management
const aiTelemetry = {
  totalRequests: 0,
  analyzeRequests: 0,
  tutorRequests: 0,
  careerRequests: 0,
  transcribeRequests: 0,
  searchRequests: 0,
  videoRequests: 0,
  errorCount: 0,
  lastModelUsed: "gemini-4-hydrogen",
  recentErrors: [] as { timestamp: string; endpoint: string; message: string }[],
  recentLatencyMs: [] as number[],
};

const ALLOWED_CHAT_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-4-carbon",
  "gemini-4-neon",
  "gemini-3.1-flash-lite",
]);

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp3",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/mp4",
  "audio/aac",
]);

function signSessionToken(payload: Omit<SessionPayload, "exp">, ttlMs = SESSION_TTL_MS): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now() || !parsed.uid || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string | undefined {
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

function extractRequestToken(req: Request): string | undefined {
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

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers["x-forwarded-proto"] === "https";
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttpsRequest(req)) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function requireCsrfOrBearer(req: Request, res: Response, next: NextFunction): void {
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

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractRequestToken(req);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const row = db.prepare("SELECT * FROM users WHERE uid = ?").get(payload.uid) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(401).json({ error: "Session user no longer exists." });
    return;
  }
  const account = mapUserRow(row);
  req.authUser = account;
  req.sessionPayload = payload;
  next();
}

function requireDeveloperAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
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

function getStudentById(studentId: string): StudentProfile | null {
  const row = db.prepare("SELECT * FROM students WHERE id = ?").get(studentId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapStudentRow(row) : null;
}

function canUserAccessStudent(user: UserAccount, student: StudentProfile): boolean {
  if (user.role === "platform_owner" || user.email.toLowerCase() === PLATFORM_OWNER_EMAIL) {
    return true;
  }
  if (student.ownerUid === user.uid) return true;
  if (student.linkedParentUids.includes(user.uid)) return true;
  if (student.linkedTeacherUids.includes(user.uid)) return true;
  if (
    (user.role === "teacher" || user.role === "school_admin") &&
    user.verificationStatus === "verified" &&
    Boolean(user.institutionId) &&
    user.institutionId === student.institutionId
  ) {
    return true;
  }
  return false;
}

function isEducatorForStudent(user: UserAccount, student: StudentProfile): boolean {
  if (user.role === "platform_owner" || user.email.toLowerCase() === PLATFORM_OWNER_EMAIL) {
    return true;
  }
  if (user.role === "school_admin" && user.verificationStatus === "verified") {
    return !student.institutionId || student.institutionId === user.institutionId;
  }
  if (user.role === "teacher") {
    if (student.linkedTeacherUids.includes(user.uid)) return true;
    if (
      user.verificationStatus === "verified" &&
      Boolean(user.institutionId) &&
      user.institutionId === student.institutionId
    ) {
      return true;
    }
  }
  return false;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function seedCohortInDb(params: {
  uid: string;
  displayName: string;
  institutionId?: string;
  institutionName?: string;
}): { profileA: StudentProfile; profileB: StudentProfile } {
  const instName = params.institutionName || "Rift Valley STEM Academy";
  const profileA = createStudentRecord({
    ownerUid: params.uid,
    fullName: "Amara Kamau (Profile A)",
    gradeLevel: "Grade 10 / Form 2",
    curriculum: "CBC",
    learningStyle: "Analytical-Sequential",
    institutionId: params.institutionId || "",
    institutionName: instName,
    bio: "Strong theoretical test-taker excelling in structured written examinations; building hands-on prototyping and creative leadership confidence.",
    interests: ["Pure Mathematics", "Biochemistry", "Chess"],
    talents: ["Exam Precision", "Structured Note Synthesis"],
    accessibilityNeeds: [],
    parentalConsentVerified: true,
    linkedTeacherUids: [params.uid],
    cohortTag: "Blueprint Comparison A",
  });

  const profileB = createStudentRecord({
    ownerUid: params.uid,
    fullName: "Marcus Osei (Profile B)",
    gradeLevel: "Grade 10 / Form 2",
    curriculum: "8-4-4",
    learningStyle: "Kinesthetic-Practical",
    institutionId: params.institutionId || "",
    institutionName: instName,
    bio: "Hands-on systems builder and Robotics Captain who leads community solar repair workshops and thrives in lab practicals despite timed written test anxiety.",
    interests: ["Mechatronics", "Renewable Energy", "Debate & Leadership"],
    talents: ["Systems Problem-Solving", "Team Leadership", "Hardware Prototyping"],
    accessibilityNeeds: ["Extended Exam Reading Time"],
    parentalConsentVerified: true,
    linkedTeacherUids: [params.uid],
    cohortTag: "Blueprint Comparison B",
  });

  const now = nowIso();
  const insertAcad = db.prepare(
    `INSERT INTO academics (
      id, student_id, student_owner_uid, subject, title, assessment_type, curriculum_system,
      competency_band, score, max_score, percentage, term, recorded_at,
      entered_by_uid, entered_by_role, verified_by_teacher, teacher_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const acadA = [
    {
      subject: "Mathematics",
      title: "Term 1 Algebra & Calculus Exam",
      type: "Exam",
      score: 88,
      term: "2026 Term 1",
      date: "2026-03-15",
      band: "Exceeding Expectations",
    },
    {
      subject: "Chemistry",
      title: "Stoichiometry Written Paper",
      type: "Exam",
      score: 86,
      term: "2026 Term 1",
      date: "2026-03-22",
      band: "Exceeding Expectations",
    },
    {
      subject: "English Literature",
      title: "Analytical Essay Assessment",
      type: "Assignment",
      score: 84,
      term: "2026 Term 2",
      date: "2026-06-10",
      band: "Exceeding Expectations",
    },
    {
      subject: "Design & Technology",
      title: "Open-Ended Prototype Studio",
      type: "Project",
      score: 62,
      term: "2026 Term 2",
      date: "2026-07-04",
      band: "Approaching Expectations",
    },
  ];
  for (const r of acadA) {
    insertAcad.run(
      newId(),
      profileA.id,
      profileA.ownerUid,
      r.subject,
      r.title,
      r.type,
      "CBC",
      r.band,
      r.score,
      100,
      r.score,
      r.term,
      r.date,
      params.uid,
      "teacher",
      1,
      "Verified assessment record.",
      now,
      now
    );
  }

  const insertExtra = db.prepare(
    `INSERT INTO extracurriculars (
      id, student_id, student_owner_uid, title, category, role, achievement_level,
      hours_per_week, consistency_score, evidence_note, evidence_url, date_achieved,
      endorsed_by_teacher, entered_by_uid, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertExtra.run(
    newId(),
    profileA.id,
    profileA.ownerUid,
    "Academic Chess Society",
    "Clubs & Societies",
    "Member",
    "Participation",
    2,
    6,
    "Attends weekly tactical study sessions.",
    "",
    "2026-05-12",
    1,
    params.uid,
    now,
    now
  );

  const acadB = [
    {
      subject: "Mathematics",
      title: "Timed Mid-Term Written Exam",
      type: "Exam",
      score: 64,
      term: "2026 Term 1",
      date: "2026-03-14",
      band: "Meeting Expectations",
      note: "Strong conceptual grasp; loses marks on timed written pacing.",
    },
    {
      subject: "Physics",
      title: "Kinematics Theory Paper",
      type: "Exam",
      score: 67,
      term: "2026 Term 1",
      date: "2026-03-21",
      band: "Meeting Expectations",
      note: "Strong conceptual grasp; loses marks on timed written pacing.",
    },
    {
      subject: "Physics",
      title: "Term 2 Circuit Troubleshooting Lab",
      type: "Lab Practical",
      score: 94,
      term: "2026 Term 2",
      date: "2026-06-15",
      band: "Exceeding Expectations",
      note: "Exceptional hands-on diagnostic speed and circuit mastery.",
    },
    {
      subject: "History & Civics",
      title: "Term 2 Written Paper (Timed)",
      type: "Exam",
      score: 54,
      term: "2026 Term 2",
      date: "2026-07-02",
      band: "Approaching Expectations",
      note: "Strong conceptual grasp; loses marks on timed written pacing.",
    },
  ];
  for (const r of acadB) {
    insertAcad.run(
      newId(),
      profileB.id,
      profileB.ownerUid,
      r.subject,
      r.title,
      r.type,
      "8-4-4",
      r.band,
      r.score,
      100,
      r.score,
      r.term,
      r.date,
      params.uid,
      "teacher",
      1,
      r.note,
      now,
      now
    );
  }

  insertExtra.run(
    newId(),
    profileB.id,
    profileB.ownerUid,
    "Regional Robotics & Autonomous Rover Challenge",
    "STEM & Competitions",
    "Lead Engineer & Team Captain",
    "Regional Finalist",
    8,
    10,
    "Designed solar-assisted sensor array and led a 6-student team to 2nd place regionally.",
    "",
    "2026-06-20",
    1,
    params.uid,
    now,
    now
  );

  insertExtra.run(
    newId(),
    profileB.id,
    profileB.ownerUid,
    "Community Solar Lantern Repair Clinic",
    "Leadership",
    "Founder & Peer Mentor",
    "School Recognition",
    4,
    9,
    "Trained 14 younger students in soldering and battery safety.",
    "",
    "2026-08-11",
    1,
    params.uid,
    now,
    now
  );

  db.prepare(
    `INSERT INTO portfolio_items (
      id, student_id, student_owner_uid, title, item_type, summary,
      skills_demonstrated_json, artifact_url, issued_by, date_completed,
      verified_by_institution, created_by_uid, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    profileB.id,
    profileB.ownerUid,
    "Low-Cost Solar Micro-Grid Controller Prototype",
    "Project",
    "Arduino-based load balancer reducing battery degradation in rural classroom lighting kits.",
    JSON.stringify(["Embedded Systems", "Circuit Design", "Technical Leadership"]),
    "",
    instName,
    "2026-07-18",
    1,
    params.uid,
    now
  );

  db.prepare(
    `INSERT INTO goals (
      id, student_id, student_owner_uid, title, dimension, target_metric,
      progress, status, due_date, owner_uid, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    profileB.id,
    profileB.ownerUid,
    "Improve timed written exam pacing in History & Physics theory",
    "Academic Mastery",
    "Reach 75%+ on timed Term 3 theory papers",
    40,
    "Active",
    "2026-12-10",
    params.uid,
    now,
    now
  );

  db.prepare(
    `INSERT INTO feedback (
      id, student_id, student_owner_uid, author_uid, author_name, author_role,
      intervention_title, effectiveness_rating, outcome_summary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    profileB.id,
    profileB.ownerUid,
    params.uid,
    params.displayName || "Educator",
    "teacher",
    "20-minute structured outline drill before timed essays",
    4,
    "Helped structure arguments faster during mock sessions; continue practice weekly.",
    now
  );

  return { profileA, profileB };
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "15mb" }));

  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = new Set([
      "https://localhost",
      "http://localhost",
      "capacitor://localhost",
      "ionic://localhost",
    ]);
    const isLocalDesktopOrigin =
      typeof origin === "string" &&
      (/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || /^http:\/\/localhost:\d+$/.test(origin));
    if (origin && (allowedOrigins.has(origin) || isLocalDesktopOrigin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Requested-With, X-Prowessify-Dev-Token"
      );
      res.setHeader(
        "Access-Control-Expose-Headers",
        "Content-Length, Content-Disposition, Content-Type"
      );
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    const cfg = getDeveloperConfig();
    res.json({
      status: "ok",
      service: "prowessify-api",
      database: "sqlite",
      maintenanceMode: Boolean(cfg.maintenanceMode),
    });
  });

  app.get("/api/public/impact", (_req, res) => {
    const studentRow = db
      .prepare("SELECT COUNT(*) as total FROM students")
      .get() as { total: number };
    const institutionRow = db
      .prepare("SELECT COUNT(*) as total FROM institutions")
      .get() as { total: number };
    const artifactRow = db
      .prepare("SELECT COUNT(*) as total FROM portfolio_items")
      .get() as { total: number };

    res.json({
      activeStudents: Number(studentRow?.total ?? 0),
      partnerInstitutions: Number(institutionRow?.total ?? 0),
      verifiedArtifacts: Number(artifactRow?.total ?? 0),
    });
  });

  const ROADMAP_MILESTONE_KEYS = new Set([
    "v12-core",
    "win-exe-offline",
    "android-apk-sync",
    "bulk-knec-importer",
    "cross-platform-desktop",
    "scholarship-dossiers",
  ]);

  app.get("/api/public/roadmap-votes", (req, res) => {
    const rawVoterId = typeof req.query.voterId === "string" ? req.query.voterId.trim() : "";
    const voterId = /^[A-Za-z0-9_-]{8,64}$/.test(rawVoterId) ? rawVoterId : "";

    const rows = db
      .prepare("SELECT milestone_key, COUNT(*) as total FROM roadmap_votes GROUP BY milestone_key")
      .all() as Array<{ milestone_key: string; total: number }>;

    const counts: Record<string, number> = {};
    for (const key of ROADMAP_MILESTONE_KEYS) {
      counts[key] = 0;
    }
    for (const row of rows) {
      if (ROADMAP_MILESTONE_KEYS.has(row.milestone_key)) {
        counts[row.milestone_key] = Number(row.total ?? 0);
      }
    }

    let userVotes: string[] = [];
    if (voterId) {
      const votedRows = db
        .prepare("SELECT milestone_key FROM roadmap_votes WHERE voter_id = ?")
        .all(voterId) as Array<{ milestone_key: string }>;
      userVotes = votedRows
        .map((r) => r.milestone_key)
        .filter((k) => ROADMAP_MILESTONE_KEYS.has(k));
    }

    res.json({ counts, userVotes });
  });

  app.post("/api/public/roadmap-votes", (req, res) => {
    const milestoneKey =
      typeof req.body?.milestoneKey === "string" ? req.body.milestoneKey.trim() : "";
    const voterId = typeof req.body?.voterId === "string" ? req.body.voterId.trim() : "";

    if (!ROADMAP_MILESTONE_KEYS.has(milestoneKey)) {
      res.status(400).json({ error: "Invalid roadmap milestone key." });
      return;
    }
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(voterId)) {
      res.status(400).json({ error: "Valid voter identifier is required." });
      return;
    }

    const existing = db
      .prepare("SELECT 1 FROM roadmap_votes WHERE milestone_key = ? AND voter_id = ?")
      .get(milestoneKey, voterId);

    let voted = false;
    if (existing) {
      db.prepare("DELETE FROM roadmap_votes WHERE milestone_key = ? AND voter_id = ?").run(
        milestoneKey,
        voterId
      );
      voted = false;
    } else {
      db.prepare(
        "INSERT INTO roadmap_votes (milestone_key, voter_id, created_at) VALUES (?, ?, ?)"
      ).run(milestoneKey, voterId, nowIso());
      voted = true;
    }

    const countRow = db
      .prepare("SELECT COUNT(*) as total FROM roadmap_votes WHERE milestone_key = ?")
      .get(milestoneKey) as { total: number };

    res.json({
      milestoneKey,
      voted,
      count: Number(countRow?.total ?? 0),
    });
  });

  const ensureDownloadPackagesReady = () => {
    const downloadsDir = path.resolve(__dirname, "server/downloads");
    const packagesDir = path.resolve(__dirname, "server/packages");
    if (!fs.existsSync(downloadsDir)) {
      fs.mkdirSync(downloadsDir, { recursive: true });
    }

    const apkTarget = path.join(downloadsDir, "Prowessify.apk");
    if (!fs.existsSync(apkTarget) && fs.existsSync(packagesDir)) {
      const parts = fs
        .readdirSync(packagesDir)
        .filter((name) => /^apk\.part\d+$/.test(name))
        .sort();
      if (parts.length > 0) {
        const tmpApk = `${apkTarget}.tmp`;
        const fd = fs.openSync(tmpApk, "w");
        try {
          for (const part of parts) {
            const buf = fs.readFileSync(path.join(packagesDir, part));
            fs.writeSync(fd, buf);
          }
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(tmpApk, apkTarget);
      }
    }

    const exeTarget = path.join(downloadsDir, "Prowessify-Windows.exe");
    const exeSource = path.join(packagesDir, "Prowessify-Windows.exe");
    if (!fs.existsSync(exeTarget) && fs.existsSync(exeSource)) {
      fs.copyFileSync(exeSource, exeTarget);
    }
  };

  ensureDownloadPackagesReady();

  const sha256Cache = new Map<string, { sig: string; hash: string }>();
  const computeFileSha256 = (filePath: string, size: number, mtimeMs: number): string => {
    const sig = `${size}:${mtimeMs}`;
    const cached = sha256Cache.get(filePath);
    if (cached && cached.sig === sig) {
      return cached.hash;
    }
    const hash = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
    sha256Cache.set(filePath, { sig, hash });
    return hash;
  };

  const verifyApkPackage = (
    filePath: string
  ): { ready: boolean; sizeBytes: number; sha256: string } => {
    try {
      if (!fs.existsSync(filePath)) return { ready: false, sizeBytes: 0, sha256: "" };
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size < 1_000_000) {
        return { ready: false, sizeBytes: 0, sha256: "" };
      }
      const fd = fs.openSync(filePath, "r");
      try {
        const buf = Buffer.alloc(2);
        const bytesRead = fs.readSync(fd, buf, 0, 2, 0);
        if (bytesRead < 2 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
          return { ready: false, sizeBytes: 0, sha256: "" };
        }
      } finally {
        fs.closeSync(fd);
      }
      return {
        ready: true,
        sizeBytes: stat.size,
        sha256: computeFileSha256(filePath, stat.size, stat.mtimeMs),
      };
    } catch {
      return { ready: false, sizeBytes: 0, sha256: "" };
    }
  };

  const verifyWindowsExePackage = (
    filePath: string
  ): { ready: boolean; sizeBytes: number; sha256: string } => {
    try {
      if (!fs.existsSync(filePath)) return { ready: false, sizeBytes: 0, sha256: "" };
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size < 30_000) {
        return { ready: false, sizeBytes: 0, sha256: "" };
      }
      const fd = fs.openSync(filePath, "r");
      try {
        const header = Buffer.alloc(64);
        const bytesRead = fs.readSync(fd, header, 0, 64, 0);
        if (bytesRead < 64 || header[0] !== 0x4d || header[1] !== 0x5a) {
          return { ready: false, sizeBytes: 0, sha256: "" };
        }
        const peOffset = header.readUInt32LE(60);
        if (peOffset + 4 > stat.size) {
          return { ready: false, sizeBytes: 0, sha256: "" };
        }
        const peSig = Buffer.alloc(4);
        fs.readSync(fd, peSig, 0, 4, peOffset);
        if (peSig[0] !== 0x50 || peSig[1] !== 0x45 || peSig[2] !== 0x00 || peSig[3] !== 0x00) {
          return { ready: false, sizeBytes: 0, sha256: "" };
        }
      } finally {
        fs.closeSync(fd);
      }
      return {
        ready: true,
        sizeBytes: stat.size,
        sha256: computeFileSha256(filePath, stat.size, stat.mtimeMs),
      };
    } catch {
      return { ready: false, sizeBytes: 0, sha256: "" };
    }
  };

  app.get("/api/app/status", (_req, res) => {
    ensureDownloadPackagesReady();
    const apkPath = path.resolve(__dirname, "server/downloads/Prowessify.apk");
    const exePath = path.resolve(__dirname, "server/downloads/Prowessify-Windows.exe");
    const apk = verifyApkPackage(apkPath);
    const exe = verifyWindowsExePackage(exePath);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      version: "1.2.0",
      android: {
        ready: apk.ready,
        filename: "Prowessify.apk",
        sizeBytes: apk.sizeBytes,
        sha256: apk.sha256,
      },
      windows: {
        ready: exe.ready,
        filename: "Prowessify-Windows.exe",
        sizeBytes: exe.sizeBytes,
        sha256: exe.sha256,
      },
    });
  });

  app.get("/api/app/android-apk", (_req, res) => {
    ensureDownloadPackagesReady();
    const apkPath = path.resolve(__dirname, "server/downloads/Prowessify.apk");
    const apk = verifyApkPackage(apkPath);
    if (!apk.ready) {
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Android APK package is not ready yet." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Disposition");
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Length", String(apk.sizeBytes));
    res.setHeader("Content-Disposition", 'attachment; filename="Prowessify.apk"');
    res.sendFile(apkPath);
  });

  app.get("/api/app/windows-exe", (_req, res) => {
    ensureDownloadPackagesReady();
    const exePath = path.resolve(__dirname, "server/downloads/Prowessify-Windows.exe");
    const exe = verifyWindowsExePackage(exePath);
    if (!exe.ready) {
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "Windows executable is not ready yet." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Disposition");
    res.setHeader("Content-Type", "application/vnd.microsoft.portable-executable");
    res.setHeader("Content-Length", String(exe.sizeBytes));
    res.setHeader("Content-Disposition", 'attachment; filename="Prowessify-Windows.exe"');
    res.sendFile(exePath);
  });

  app.use("/api", requireCsrfOrBearer);

  // --- PUBLIC AUTH ENDPOINTS (Email / Password + SQLite) ---
  app.get("/api/auth/me", (req, res) => {
    const token = extractRequestToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: "Not authenticated." });
    }
    const row = db.prepare("SELECT * FROM users WHERE uid = ?").get(payload.uid) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return res.status(401).json({ error: "Account not found." });
    }
    const user = mapUserRow(row);
    return res.json({
      user,
      mfaVerified: Boolean(payload.mfaVerified),
      token,
    });
  });

  app.post("/api/auth/register", (req, res) => {
    try {
      const body = req.body ?? {};
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const displayName = clip(body.displayName, 100);
      const category = String(body.category || "") as UserRole;

      if (!email || !email.includes("@")) {
        return res.status(400).json({ error: "Please provide a valid email address." });
      }
      if (email === PLATFORM_OWNER_EMAIL.toLowerCase()) {
        return res.status(403).json({
          error: "Reserved Platform Owner credential. Please authenticate via /developer.",
        });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters long." });
      }
      if (!displayName) {
        return res.status(400).json({ error: "Full name is required." });
      }
      if (!["student", "parent", "teacher", "school_admin"].includes(category)) {
        return res.status(400).json({ error: "Please select a valid account category." });
      }

      const existing = db.prepare("SELECT uid FROM users WHERE LOWER(email) = ?").get(email);
      if (existing) {
        return res.status(409).json({
          error: "An account with this email already exists. Please switch to Log In.",
        });
      }

      const uid = newId();
      const now = nowIso();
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
      } else if (!resolvedInstitutionId && resolvedInstitutionName) {
        const matched = db
          .prepare("SELECT id, name FROM institutions WHERE LOWER(name) = ? LIMIT 1")
          .get(resolvedInstitutionName.toLowerCase()) as { id?: string; name?: string } | undefined;
        if (matched?.id) {
          resolvedInstitutionId = matched.id;
          resolvedInstitutionName = matched.name || resolvedInstitutionName;
        }
      }

      const requiresVerification = category === "teacher" || category === "school_admin";
      const verificationStatus: VerificationStatus = requiresVerification ? "pending" : "verified";
      const teacherMeta =
        category === "teacher"
          ? formatTeacherMeta((Number(body.teacherLevel) || 1) as TeacherLevel)
          : { permissions: [] };

      db.prepare(
        `INSERT INTO users (
          uid, email, password_hash, display_name, role, account_status, verification_status,
          institution_id, institution_name, teacher_level, teacher_designation,
          permissions_json, phone, country, date_of_birth, educational_level,
          class_grade, student_id_number, linked_student_hint, teaching_subjects,
          qualifications, admin_position, school_registration_code,
          preferred_language, accessibility_mode, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        uid,
        email,
        hashSecret(password),
        displayName,
        category,
        "active",
        verificationStatus,
        resolvedInstitutionId,
        resolvedInstitutionName,
        teacherMeta.teacherLevel ?? null,
        teacherMeta.teacherDesignation || "",
        JSON.stringify(teacherMeta.permissions),
        clip(body.phone, 40),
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
        body.accessibilityMode === "high-contrast" || body.accessibilityMode === "dyslexia-friendly"
          ? body.accessibilityMode
          : "standard",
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
      } else if (category === "parent" && typeof body.linkCode === "string" && body.linkCode.trim()) {
        const cleanCode = body.linkCode.trim().toUpperCase();
        const linkRow = db.prepare("SELECT student_id FROM link_codes WHERE code = ?").get(cleanCode) as
          | { student_id?: string }
          | undefined;
        if (linkRow?.student_id) {
          const st = getStudentById(linkRow.student_id);
          if (st) {
            const parents = Array.from(new Set([...st.linkedParentUids, uid]));
            db.prepare(
              "UPDATE students SET linked_parent_uids_json = ?, last_link_code_used = ?, updated_at = ? WHERE id = ?"
            ).run(JSON.stringify(parents), cleanCode, nowIso(), st.id);
          }
        }
      }

      const createdRow = db.prepare("SELECT * FROM users WHERE uid = ?").get(uid) as Record<
        string,
        unknown
      >;
      const user = mapUserRow(createdRow);
      const token = signSessionToken({ uid: user.uid, email: user.email, role: user.role });
      setSessionCookie(req, res, token);
      return res.status(201).json({ user, token });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Registration failed.";
      return res.status(500).json({ error: msg });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const row = db.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email) as
      | (Record<string, unknown> & { password_hash?: string })
      | undefined;
    if (!row || !verifySecret(password, String(row.password_hash || ""))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = mapUserRow(row);
    const token = signSessionToken({
      uid: user.uid,
      email: user.email,
      role: user.role,
      mfaVerified: false,
    });
    setSessionCookie(req, res, token);
    return res.json({ user, token });
  });

  app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.post("/api/auth/reset-password-request", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    // Self-hosted server without an external SMTP relay responds safely without leaking user existence
    return res.json({
      message:
        "If an account exists for that email, contact your Institution Administrator or Platform Owner to issue a password reset.",
    });
  });

  app.patch("/api/auth/preferences", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const nextLang = req.body?.preferredLanguage;
    const nextMode = req.body?.accessibilityMode;

    const updates: string[] = [];
    const params: (string | number)[] = [];
    if (nextLang === "en" || nextLang === "sw" || nextLang === "fr") {
      updates.push("preferred_language = ?");
      params.push(nextLang);
    }
    if (
      nextMode === "standard" ||
      nextMode === "high-contrast" ||
      nextMode === "dyslexia-friendly"
    ) {
      updates.push("accessibility_mode = ?");
      params.push(nextMode);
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

  // --- INSTITUTIONS ---
  app.get("/api/institutions", (_req, res) => {
    const rows = db.prepare("SELECT * FROM institutions ORDER BY name ASC").all() as Record<
      string,
      unknown
    >[];
    return res.json({ institutions: rows.map(mapInstitutionRow) });
  });

  app.post("/api/institutions", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const name = clip(body.name, 120);
    if (!name) return res.status(400).json({ error: "Institution name is required." });

    const isOwner = user.role === "platform_owner";
    const status = isOwner && body.status === "verified" ? "verified" : "pending";
    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO institutions (
        id, name, type, region, country, school_code, status,
        departments_json, classes_json, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      clip(body.type, 40) || "Secondary",
      clip(body.region, 80) || "Kenya",
      clip(body.country, 80) || "Kenya",
      clip(body.schoolCode, 40),
      status,
      JSON.stringify(["Mathematics", "Sciences", "Languages", "Humanities"]),
      JSON.stringify(["Grade 9", "Grade 10", "Grade 11", "Grade 12"]),
      user.uid,
      now,
      now
    );

    if (isOwner) {
      insertAuditLog({
        actorUid: user.uid,
        actorEmail: user.email,
        action: "INSTITUTION_REGISTERED",
        targetType: "institution",
        targetId: id,
        details: `Registered ${status} institution ${name}`,
      });
    }

    const created = mapInstitutionRow(
      db.prepare("SELECT * FROM institutions WHERE id = ?").get(id) as Record<string, unknown>
    );
    return res.status(201).json({ institution: created });
  });

  app.patch("/api/institutions/:id/structure", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = req.params.id;
    if (
      user.role !== "platform_owner" &&
      !(
        (user.role === "school_admin" || (user.role === "teacher" && (user.teacherLevel || 1) >= 5)) &&
        user.verificationStatus === "verified" &&
        user.institutionId === instId
      )
    ) {
      return res.status(403).json({ error: "Only verified institution leaders may edit structure." });
    }
    const existing = db.prepare("SELECT * FROM institutions WHERE id = ?").get(instId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: "Institution not found." });

    const departments = Array.isArray(req.body?.departments)
      ? req.body.departments.slice(0, 25).map((d: unknown) => clip(String(d), 80)).filter(Boolean)
      : JSON.parse(String(existing.departments_json || "[]"));
    const classes = Array.isArray(req.body?.classes)
      ? req.body.classes.slice(0, 40).map((c: unknown) => clip(String(c), 80)).filter(Boolean)
      : JSON.parse(String(existing.classes_json || "[]"));

    db.prepare(
      "UPDATE institutions SET departments_json = ?, classes_json = ?, updated_at = ? WHERE id = ?"
    ).run(JSON.stringify(departments), JSON.stringify(classes), nowIso(), instId);

    const updated = mapInstitutionRow(
      db.prepare("SELECT * FROM institutions WHERE id = ?").get(instId) as Record<string, unknown>
    );
    return res.json({ institution: updated });
  });

  app.get("/api/institutions/:id/users", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = req.params.id;
    const isOwner = user.role === "platform_owner";
    const isInstitutionLeader =
      user.verificationStatus === "verified" &&
      user.institutionId === instId &&
      (user.role === "school_admin" || (user.role === "teacher" && (user.teacherLevel || 1) >= 5));

    if (!isOwner && !isInstitutionLeader) {
      return res.status(403).json({ error: "Insufficient permissions to list institutional staff." });
    }
    const rows = db
      .prepare("SELECT * FROM users WHERE institution_id = ? ORDER BY created_at DESC")
      .all(instId) as Record<string, unknown>[];
    return res.json({ users: rows.map(mapUserRow) });
  });

  app.patch("/api/institutions/staff/:uid", requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetUid = req.params.uid;
    const targetRow = db.prepare("SELECT * FROM users WHERE uid = ?").get(targetUid) as
      | Record<string, unknown>
      | undefined;
    if (!targetRow) return res.status(404).json({ error: "Staff account not found." });
    const target = mapUserRow(targetRow);

    const isPrincipal =
      actor.role === "teacher" &&
      (actor.teacherLevel || 1) === 5 &&
      actor.verificationStatus === "verified";
    const isSchoolAdmin = actor.role === "school_admin" && actor.verificationStatus === "verified";
    if (!isPrincipal && !isSchoolAdmin && actor.role !== "platform_owner") {
      return res.status(403).json({ error: "Only verified Principals or School Admins can govern staff." });
    }
    if (
      actor.role !== "platform_owner" &&
      (!actor.institutionId || target.institutionId !== actor.institutionId)
    ) {
      return res.status(403).json({ error: "Cross-institution governance is not permitted." });
    }
    if (target.role === "platform_owner" || target.uid === actor.uid) {
      return res.status(403).json({ error: "Cannot modify this account from institutional portal." });
    }

    const updates: string[] = [];
    const params: (string | number)[] = [];
    const { verificationStatus, teacherLevel, department, assignedClass } = req.body ?? {};

    if (verificationStatus === "verified" || verificationStatus === "pending" || verificationStatus === "rejected") {
      updates.push("verification_status = ?");
      params.push(verificationStatus);
    }
    if (teacherLevel !== undefined && target.role === "teacher") {
      const numericLvl = Number(teacherLevel) as TeacherLevel;
      if (numericLvl >= 1 && numericLvl <= 5) {
        if (isPrincipal && numericLvl >= 5) {
          return res.status(403).json({ error: "Principals can assign teacher levels 1 through 4." });
        }
        const meta = formatTeacherMeta(numericLvl);
        updates.push("teacher_level = ?", "teacher_designation = ?", "permissions_json = ?");
        params.push(numericLvl, meta.teacherDesignation || "", JSON.stringify(meta.permissions));
      }
    }
    if (typeof department === "string") {
      updates.push("department = ?");
      params.push(clip(department, 80));
    }
    if (typeof assignedClass === "string") {
      updates.push("assigned_class = ?");
      params.push(clip(assignedClass, 60));
    }

    if (updates.length > 0) {
      updates.push("updated_at = ?");
      params.push(nowIso(), targetUid);
      db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE uid = ?`).run(...params);

      insertAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "INSTITUTION_STAFF_UPDATED",
        targetType: "user",
        targetId: targetUid,
        details: `Updated staff verification/level`,
      });
    }

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(targetUid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  // --- STUDENTS & HOLISTIC RECORDS ---
  app.get("/api/students", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rows = db.prepare("SELECT * FROM students ORDER BY updated_at DESC").all() as Record<
      string,
      unknown
    >[];
    const accessible = rows.map(mapStudentRow).filter((st) => canUserAccessStudent(user, st));
    return res.json({ students: accessible });
  });

  app.post("/api/students", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const linkedTeachers =
      user.role === "teacher" ? [user.uid] : Array.isArray(body.linkedTeacherUids) ? body.linkedTeacherUids : [];
    const created = createStudentRecord({
      ownerUid: user.uid,
      fullName: body.fullName || user.displayName,
      gradeLevel: body.gradeLevel || user.classGrade || "Grade 10",
      curriculum: body.curriculum || "CBC",
      learningStyle: body.learningStyle || "Visual-Spatial",
      institutionId: body.institutionId || user.institutionId || "",
      institutionName: body.institutionName || user.institutionName || "Independent Learner",
      bio: body.bio,
      interests: Array.isArray(body.interests) ? body.interests : undefined,
      talents: Array.isArray(body.talents) ? body.talents : undefined,
      accessibilityNeeds: Array.isArray(body.accessibilityNeeds) ? body.accessibilityNeeds : undefined,
      parentalConsentVerified: Boolean(body.parentalConsentVerified),
      linkedTeacherUids: linkedTeachers,
      cohortTag: body.cohortTag,
    });
    return res.status(201).json({ student: created });
  });

  app.post("/api/students/link", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const cleanCode = String(req.body?.code || "").trim().toUpperCase();
    const linkAs = req.body?.linkAs === "teacher" ? "teacher" : "parent";
    if (!cleanCode) return res.status(400).json({ error: "Link code is required." });

    if (linkAs === "teacher" && user.role !== "teacher" && user.role !== "school_admin" && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only educators can link as teacher." });
    }

    const codeRow = db.prepare("SELECT student_id FROM link_codes WHERE code = ?").get(cleanCode) as
      | { student_id?: string }
      | undefined;
    if (!codeRow?.student_id) {
      return res.status(404).json({ error: "Invalid Link Code. Please verify the PRW-XXXXXX code." });
    }
    const student = getStudentById(codeRow.student_id);
    if (!student) {
      return res.status(404).json({ error: "Student profile no longer exists." });
    }

    if (linkAs === "parent") {
      const nextParents = Array.from(new Set([...student.linkedParentUids, user.uid])).slice(0, 20);
      db.prepare(
        "UPDATE students SET linked_parent_uids_json = ?, last_link_code_used = ?, updated_at = ? WHERE id = ?"
      ).run(JSON.stringify(nextParents), cleanCode, nowIso(), student.id);
    } else {
      const nextTeachers = Array.from(new Set([...student.linkedTeacherUids, user.uid])).slice(0, 20);
      db.prepare(
        "UPDATE students SET linked_teacher_uids_json = ?, last_link_code_used = ?, updated_at = ? WHERE id = ?"
      ).run(JSON.stringify(nextTeachers), cleanCode, nowIso(), student.id);
    }

    return res.json({ studentName: student.fullName, studentId: student.id });
  });

  app.patch("/api/students/:id", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }

    const body = req.body ?? {};
    const updates: string[] = [];
    const params: (string | number)[] = [];

    if (typeof body.curriculum === "string") {
      updates.push("curriculum = ?");
      params.push(clip(body.curriculum, 40));
    }
    if (typeof body.learningStyle === "string") {
      updates.push("learning_style = ?");
      params.push(clip(body.learningStyle, 50));
    }
    if (typeof body.bio === "string") {
      updates.push("bio = ?");
      params.push(clip(body.bio, BLUEPRINT_LIMITS.BIO_MAX));
    }
    if (Array.isArray(body.interests)) {
      updates.push("interests_json = ?");
      params.push(JSON.stringify(body.interests.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX)));
    }
    if (Array.isArray(body.talents)) {
      updates.push("talents_json = ?");
      params.push(JSON.stringify(body.talents.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX)));
    }
    if (Array.isArray(body.accessibilityNeeds)) {
      updates.push("accessibility_needs_json = ?");
      params.push(JSON.stringify(body.accessibilityNeeds.slice(0, 6)));
    }
    if (
      body.attendanceRate !== undefined &&
      isEducatorForStudent(user, student)
    ) {
      const rate = Math.max(0, Math.min(100, Math.round(Number(body.attendanceRate))));
      updates.push("attendance_rate = ?");
      params.push(rate);
    }

    if (updates.length > 0) {
      updates.push("updated_at = ?");
      params.push(nowIso(), student.id);
      db.prepare(`UPDATE students SET ${updates.join(", ")} WHERE id = ?`).run(...params);
    }

    return res.json({ student: getStudentById(student.id) });
  });

  app.patch("/api/students/:id/consent", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    const isLinkedParent =
      student.linkedParentUids.includes(user.uid) ||
      (user.role === "parent" && canUserAccessStudent(user, student)) ||
      user.role === "platform_owner";
    if (!isLinkedParent) {
      return res.status(403).json({ error: "Only a linked Parent/Guardian can update parental consent." });
    }
    const verified = Boolean(req.body?.verified);
    db.prepare(
      "UPDATE students SET parental_consent_verified = ?, updated_at = ? WHERE id = ?"
    ).run(verified ? 1 : 0, nowIso(), student.id);
    return res.json({ student: getStudentById(student.id) });
  });

  app.get("/api/students/:id/bundle", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }

    const academics = (
      db
        .prepare("SELECT * FROM academics WHERE student_id = ? ORDER BY recorded_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapAcademicRow(r, student));

    const extracurriculars = (
      db
        .prepare("SELECT * FROM extracurriculars WHERE student_id = ? ORDER BY date_achieved DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapExtracurricularRow(r, student));

    const goals = (
      db
        .prepare("SELECT * FROM goals WHERE student_id = ? ORDER BY created_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapGoalRow(r, student));

    const habits = (
      db
        .prepare("SELECT * FROM daily_habits WHERE student_id = ? ORDER BY created_at ASC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapDailyHabitRow(r, student));

    const careerMilestones = (
      db
        .prepare("SELECT * FROM career_milestones WHERE student_id = ? ORDER BY target_date ASC, created_at ASC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapCareerMilestoneRow(r, student));

    const focusSessions = (
      db
        .prepare("SELECT * FROM focus_sessions WHERE student_id = ? ORDER BY completed_at DESC, created_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapFocusSessionRow(r, student));

    const portfolioItems = (
      db
        .prepare("SELECT * FROM portfolio_items WHERE student_id = ? ORDER BY date_completed DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapPortfolioRow(r, student));

    const messages = (
      db
        .prepare("SELECT * FROM messages WHERE student_id = ? ORDER BY created_at ASC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapMessageRow(r, student));

    const feedback = (
      db
        .prepare("SELECT * FROM feedback WHERE student_id = ? ORDER BY created_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapFeedbackRow(r, student));

    const aiReports = (
      db
        .prepare("SELECT * FROM ai_reports WHERE student_id = ? ORDER BY created_at DESC")
        .all(student.id) as Record<string, unknown>[]
    ).map((r) => mapAiReportRow(r, student));

    const goalStreakCheckins = getGoalStreakCheckinsForStudent(student.id);
    const skills = getStudentSkillsForStudent(student.id);
    const newsletters = getGrowthNewslettersForStudent(student.id);

    return res.json({
      academics,
      extracurriculars,
      goals,
      habits,
      goalStreakCheckins,
      skills,
      newsletters,
      careerMilestones,
      focusSessions,
      portfolioItems,
      messages,
      feedback,
      aiReports,
    });
  });

  app.post("/api/students/:id/academics", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to log academic records for this student." });
    }
    const body = req.body ?? {};
    const score = Number(body.score || 0);
    const maxScore = Math.max(1, Number(body.maxScore || 100));
    const percentage = Math.min(100, Math.max(0, Math.round((score / maxScore) * 100)));
    const educator = isEducatorForStudent(user, student) && student.ownerUid !== user.uid;
    const id = newId();
    const now = nowIso();

    db.prepare(
      `INSERT INTO academics (
        id, student_id, student_owner_uid, subject, title, assessment_type, curriculum_system,
        competency_band, score, max_score, percentage, term, recorded_at,
        entered_by_uid, entered_by_role, verified_by_teacher, teacher_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      clip(body.subject, BLUEPRINT_LIMITS.SUBJECT_MAX) || "Mathematics",
      clip(body.title, BLUEPRINT_LIMITS.TITLE_MAX) || "Assessment",
      clip(body.assessmentType, 40) || "Exam",
      clip(body.curriculumSystem, 40) || student.curriculum,
      clip(body.competencyBand, 40) || "Meeting Expectations",
      score,
      maxScore,
      percentage,
      clip(body.term, BLUEPRINT_LIMITS.TERM_MAX) || "2026 Term 2",
      clip(body.recordedAt, 24) || now.slice(0, 10),
      user.uid,
      educator ? (user.role === "school_admin" || user.role === "platform_owner" ? "admin" : "teacher") : "student",
      educator ? 1 : 0,
      educator ? clip(body.teacherNotes, BLUEPRINT_LIMITS.NOTES_MAX) : "",
      now,
      now
    );

    return res.status(201).json({ id });
  });

  app.patch("/api/students/:id/academics/:recId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only educators may verify academic records." });
    }
    const verified = req.body?.verified !== false;
    const notes = clip(req.body?.teacherNotes, BLUEPRINT_LIMITS.NOTES_MAX);
    db.prepare(
      "UPDATE academics SET verified_by_teacher = ?, teacher_notes = ?, updated_at = ? WHERE id = ? AND student_id = ?"
    ).run(verified ? 1 : 0, notes, nowIso(), req.params.recId, student.id);
    return res.json({ ok: true });
  });

  app.delete("/api/students/:id/academics/:recId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM academics WHERE id = ? AND student_id = ?").run(
      req.params.recId,
      student.id
    );
    return res.json({ ok: true });
  });

  app.post("/api/students/:id/extracurriculars", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const body = req.body ?? {};
    const educator = isEducatorForStudent(user, student) && student.ownerUid !== user.uid;
    const id = newId();
    const now = nowIso();

    db.prepare(
      `INSERT INTO extracurriculars (
        id, student_id, student_owner_uid, title, category, role, achievement_level,
        hours_per_week, consistency_score, evidence_note, evidence_url, date_achieved,
        endorsed_by_teacher, entered_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      clip(body.title, BLUEPRINT_LIMITS.TITLE_MAX) || "Activity",
      clip(body.category, 50) || "STEM & Competitions",
      clip(body.role, 80) || "Participant",
      clip(body.achievementLevel, 50) || "Participation",
      Math.max(0, Math.min(60, Number(body.hoursPerWeek || 0))),
      Math.max(1, Math.min(10, Math.round(Number(body.consistencyScore || 7)))),
      clip(body.evidenceNote, BLUEPRINT_LIMITS.EVIDENCE_NOTE_MAX),
      sanitizeHttpUrl(body.evidenceUrl),
      clip(body.dateAchieved, 24) || now.slice(0, 10),
      educator ? 1 : 0,
      user.uid,
      now,
      now
    );

    return res.status(201).json({ id });
  });

  app.patch("/api/students/:id/extracurriculars/:actId/endorse", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only educators may endorse extracurricular activities." });
    }
    const endorsed = req.body?.endorsed !== false;
    db.prepare(
      "UPDATE extracurriculars SET endorsed_by_teacher = ?, updated_at = ? WHERE id = ? AND student_id = ?"
    ).run(endorsed ? 1 : 0, nowIso(), req.params.actId, student.id);
    return res.json({ ok: true });
  });

  app.delete("/api/students/:id/extracurriculars/:actId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM extracurriculars WHERE id = ? AND student_id = ?").run(
      req.params.actId,
      student.id
    );
    return res.json({ ok: true });
  });

  app.post("/api/students/:id/portfolio", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const body = req.body ?? {};
    const educator = isEducatorForStudent(user, student) && student.ownerUid !== user.uid;
    const id = newId();
    const now = nowIso();
    const skills = Array.isArray(body.skillsDemonstrated)
      ? body.skillsDemonstrated.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX).map((s: unknown) => clip(String(s), 40)).filter(Boolean)
      : [];

    db.prepare(
      `INSERT INTO portfolio_items (
        id, student_id, student_owner_uid, title, item_type, summary,
        skills_demonstrated_json, artifact_url, issued_by, date_completed,
        verified_by_institution, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      clip(body.title, BLUEPRINT_LIMITS.TITLE_MAX) || "Portfolio Artifact",
      clip(body.itemType, 40) || "Project",
      clip(body.summary, BLUEPRINT_LIMITS.EVIDENCE_NOTE_MAX),
      JSON.stringify(skills),
      sanitizeHttpUrl(body.artifactUrl),
      clip(body.issuedBy, 100) || student.institutionName || "School Innovation Lab",
      clip(body.dateCompleted, 24) || now.slice(0, 10),
      educator ? 1 : 0,
      user.uid,
      now
    );

    return res.status(201).json({ id });
  });

  app.patch("/api/students/:id/portfolio/:itemId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only educators may verify portfolio artifacts." });
    }
    const verified = req.body?.verified !== false;
    db.prepare(
      "UPDATE portfolio_items SET verified_by_institution = ? WHERE id = ? AND student_id = ?"
    ).run(verified ? 1 : 0, req.params.itemId, student.id);
    return res.json({ ok: true });
  });

  app.delete("/api/students/:id/portfolio/:itemId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM portfolio_items WHERE id = ? AND student_id = ?").run(
      req.params.itemId,
      student.id
    );
    return res.json({ ok: true });
  });

  app.post("/api/students/:id/skills", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to document skills for this student." });
    }

    const body = req.body ?? {};
    const name = clip(body.name, 80);
    if (!name) {
      return res.status(400).json({ error: "Skill name is required." });
    }
    const category: SkillCategory = body.category === "Soft Skill" ? "Soft Skill" : "Technical";
    const rawProf = String(body.proficiency || "Proficient");
    const proficiency: SkillProficiency =
      rawProf === "Developing" ||
      rawProf === "Proficient" ||
      rawProf === "Advanced" ||
      rawProf === "Mastery"
        ? rawProf
        : "Proficient";
    const evidenceTitle = clip(body.evidenceTitle, 120);
    const rawEvidenceUrl = clip(body.evidenceUrl, BLUEPRINT_LIMITS.URL_MAX);
    const evidenceUrl = rawEvidenceUrl ? sanitizeHttpUrl(rawEvidenceUrl) : "";
    if (rawEvidenceUrl && !evidenceUrl) {
      return res.status(400).json({ error: "Evidence URL must start with http:// or https://." });
    }
    const evidenceNote = clip(body.evidenceNote, 300);

    const id = newId();
    const now = nowIso();
    const educator = isEducatorForStudent(user, student);

    db.prepare(
      `INSERT INTO student_skills (
        id, student_id, student_owner_uid, name, category, proficiency,
        evidence_title, evidence_url, evidence_note, verified_by_teacher,
        created_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      name,
      category,
      proficiency,
      evidenceTitle,
      evidenceUrl,
      evidenceNote,
      educator ? 1 : 0,
      user.uid,
      now,
      now
    );

    const created = db
      .prepare("SELECT * FROM student_skills WHERE id = ? AND student_id = ?")
      .get(id, student.id) as Record<string, unknown>;
    return res.status(201).json({ skill: mapStudentSkillRow(created) });
  });

  app.patch("/api/students/:id/skills/:skillId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to update skills for this student." });
    }

    const existing = db
      .prepare("SELECT * FROM student_skills WHERE id = ? AND student_id = ?")
      .get(req.params.skillId, student.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return res.status(404).json({ error: "Skill record not found." });
    }

    const body = req.body ?? {};
    const rawProf = String(body.proficiency ?? existing.proficiency);
    const proficiency: SkillProficiency =
      rawProf === "Developing" ||
      rawProf === "Proficient" ||
      rawProf === "Advanced" ||
      rawProf === "Mastery"
        ? rawProf
        : "Proficient";
    const evidenceTitle =
      body.evidenceTitle !== undefined
        ? clip(body.evidenceTitle, 120)
        : String(existing.evidence_title || "");
    let evidenceUrl = String(existing.evidence_url || "");
    if (body.evidenceUrl !== undefined) {
      const rawUrl = clip(body.evidenceUrl, BLUEPRINT_LIMITS.URL_MAX);
      evidenceUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : "";
      if (rawUrl && !evidenceUrl) {
        return res.status(400).json({ error: "Evidence URL must start with http:// or https://." });
      }
    }
    const evidenceNote =
      body.evidenceNote !== undefined
        ? clip(body.evidenceNote, 300)
        : String(existing.evidence_note || "");

    db.prepare(
      `UPDATE student_skills
       SET proficiency = ?, evidence_title = ?, evidence_url = ?, evidence_note = ?, updated_at = ?
       WHERE id = ? AND student_id = ?`
    ).run(
      proficiency,
      evidenceTitle,
      evidenceUrl,
      evidenceNote,
      nowIso(),
      req.params.skillId,
      student.id
    );

    const updated = db
      .prepare("SELECT * FROM student_skills WHERE id = ? AND student_id = ?")
      .get(req.params.skillId, student.id) as Record<string, unknown>;
    return res.json({ skill: mapStudentSkillRow(updated) });
  });

  app.patch("/api/students/:id/skills/:skillId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only educators may verify documented skills." });
    }
    const verified = req.body?.verified !== false;
    db.prepare(
      "UPDATE student_skills SET verified_by_teacher = ?, updated_at = ? WHERE id = ? AND student_id = ?"
    ).run(verified ? 1 : 0, nowIso(), req.params.skillId, student.id);
    const updated = db
      .prepare("SELECT * FROM student_skills WHERE id = ? AND student_id = ?")
      .get(req.params.skillId, student.id) as Record<string, unknown> | undefined;
    if (!updated) return res.status(404).json({ error: "Skill record not found." });
    return res.json({ skill: mapStudentSkillRow(updated) });
  });

  app.delete("/api/students/:id/skills/:skillId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM student_skills WHERE id = ? AND student_id = ?").run(
      req.params.skillId,
      student.id
    );
    return res.json({ ok: true });
  });

  app.post("/api/students/:id/goals", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const body = req.body ?? {};
    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO goals (
        id, student_id, student_owner_uid, title, dimension, target_metric,
        progress, status, due_date, owner_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      clip(body.title, BLUEPRINT_LIMITS.GOAL_TITLE_MAX) || "Learning Goal",
      clip(body.dimension, 50) || "Academic Mastery",
      clip(body.targetMetric, 140),
      0,
      "Active",
      clip(body.dueDate, 24) || now.slice(0, 10),
      user.uid,
      now,
      now
    );
    return res.status(201).json({ id });
  });

  app.patch("/api/students/:id/goals/:goalId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const progress = Math.max(0, Math.min(100, Math.round(Number(req.body?.progress || 0))));
    const status = progress >= 100 ? "Completed" : "Active";
    const now = nowIso();
    db.prepare(
      "UPDATE goals SET progress = ?, status = ?, updated_at = ? WHERE id = ? AND student_id = ?"
    ).run(progress, status, now, req.params.goalId, student.id);

    // Automatically record today's goal check-in when forward progress is logged
    if (progress > 0) {
      const todayIso = now.slice(0, 10);
      const existing = db
        .prepare("SELECT goal_ids_json, note FROM goal_streak_checkins WHERE student_id = ? AND checkin_date = ?")
        .get(student.id, todayIso) as { goal_ids_json?: string; note?: string } | undefined;
      let goalIds: string[] = [];
      if (existing?.goal_ids_json) {
        try {
          const parsed = JSON.parse(existing.goal_ids_json);
          if (Array.isArray(parsed)) goalIds = parsed.map(String);
        } catch {
          goalIds = [];
        }
      }
      if (!goalIds.includes(req.params.goalId)) {
        goalIds.push(req.params.goalId);
      }
      db.prepare(
        `INSERT INTO goal_streak_checkins (student_id, checkin_date, goal_ids_json, note, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(student_id, checkin_date) DO UPDATE SET
           goal_ids_json = excluded.goal_ids_json,
           updated_at = excluded.updated_at`
      ).run(student.id, todayIso, JSON.stringify(goalIds.slice(0, 20)), existing?.note || "", now);
    }

    return res.json({ ok: true });
  });

  app.delete("/api/students/:id/goals/:goalId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    db.prepare("DELETE FROM goals WHERE id = ? AND student_id = ?").run(
      req.params.goalId,
      student.id
    );
    return res.json({ ok: true });
  });

  app.post("/api/students/:id/goal-streak/toggle", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to update goal streak check-ins for this student." });
    }

    const body = req.body ?? {};
    const now = nowIso();
    const rawDate = typeof body.date === "string" ? body.date.trim() : now.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return res.status(400).json({ error: "Date must be formatted as YYYY-MM-DD." });
    }
    const maxAllowedDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    if (rawDate > maxAllowedDate) {
      return res.status(400).json({ error: "Cannot log goal completion for a future date." });
    }

    const existing = db
      .prepare("SELECT * FROM goal_streak_checkins WHERE student_id = ? AND checkin_date = ?")
      .get(student.id, rawDate) as Record<string, unknown> | undefined;

    const shouldComplete =
      typeof body.completed === "boolean" ? body.completed : !Boolean(existing);

    if (!shouldComplete) {
      db.prepare("DELETE FROM goal_streak_checkins WHERE student_id = ? AND checkin_date = ?").run(
        student.id,
        rawDate
      );
      return res.json({ goalStreakCheckins: getGoalStreakCheckinsForStudent(student.id) });
    }

    const goalIds = Array.isArray(body.goalIds)
      ? body.goalIds
          .map((id: unknown) => clip(String(id ?? ""), 120))
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const note = clip(body.note, 200);

    db.prepare(
      `INSERT INTO goal_streak_checkins (student_id, checkin_date, goal_ids_json, note, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(student_id, checkin_date) DO UPDATE SET
         goal_ids_json = excluded.goal_ids_json,
         note = excluded.note,
         updated_at = excluded.updated_at`
    ).run(student.id, rawDate, JSON.stringify(goalIds), note, now);

    return res.json({ goalStreakCheckins: getGoalStreakCheckinsForStudent(student.id) });
  });

  const ALLOWED_HABIT_CATEGORIES = new Set<HabitCategory>([
    "Academic Focus",
    "Reading & Research",
    "Creative Practice",
    "Wellness & Balance",
    "Leadership & Service",
  ]);

  app.post("/api/students/:id/habits", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to create daily habits for this student." });
    }
    const body = req.body ?? {};
    const title = clip(body.title, 100);
    if (!title) {
      return res.status(400).json({ error: "Habit title is required." });
    }
    const rawCategory = String(body.category || "Academic Focus") as HabitCategory;
    const category: HabitCategory = ALLOWED_HABIT_CATEGORIES.has(rawCategory)
      ? rawCategory
      : "Academic Focus";
    const cueOrTime = clip(body.cueOrTime, 60) || "Daily";
    const targetDaysPerWeek = Math.max(
      1,
      Math.min(7, Math.round(Number(body.targetDaysPerWeek || 5)))
    );

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO daily_habits (
        id, student_id, student_owner_uid, title, category, cue_or_time,
        target_days_per_week, completed_dates_json, created_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      title,
      category,
      cueOrTime,
      targetDaysPerWeek,
      JSON.stringify([]),
      user.uid,
      now,
      now
    );

    const created = db
      .prepare("SELECT * FROM daily_habits WHERE id = ? AND student_id = ?")
      .get(id, student.id) as Record<string, unknown>;
    return res.status(201).json({ habit: mapDailyHabitRow(created, student) });
  });

  app.patch("/api/students/:id/habits/:habitId/toggle", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to update daily habits for this student." });
    }

    const habitRow = db
      .prepare("SELECT * FROM daily_habits WHERE id = ? AND student_id = ?")
      .get(req.params.habitId, student.id) as Record<string, unknown> | undefined;
    if (!habitRow) {
      return res.status(404).json({ error: "Daily habit not found." });
    }

    const rawDate =
      typeof req.body?.date === "string" ? req.body.date.trim() : nowIso().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return res.status(400).json({ error: "Date must be formatted as YYYY-MM-DD." });
    }

    let existingDates: string[] = [];
    try {
      const parsed = JSON.parse(String(habitRow.completed_dates_json || "[]"));
      if (Array.isArray(parsed)) existingDates = parsed.map(String);
    } catch {
      existingDates = [];
    }

    const dateSet = new Set(existingDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    const shouldComplete =
      typeof req.body?.completed === "boolean" ? req.body.completed : !dateSet.has(rawDate);

    if (shouldComplete) {
      dateSet.add(rawDate);
    } else {
      dateSet.delete(rawDate);
    }

    // Keep up to the most recent 180 check-in dates bounded
    const { completedDates } = computeHabitStreaks(Array.from(dateSet));
    const boundedDates = completedDates.slice(-180);

    db.prepare(
      "UPDATE daily_habits SET completed_dates_json = ?, updated_at = ? WHERE id = ? AND student_id = ?"
    ).run(JSON.stringify(boundedDates), nowIso(), req.params.habitId, student.id);

    const updated = db
      .prepare("SELECT * FROM daily_habits WHERE id = ? AND student_id = ?")
      .get(req.params.habitId, student.id) as Record<string, unknown>;
    return res.json({ habit: mapDailyHabitRow(updated, student) });
  });

  app.delete("/api/students/:id/habits/:habitId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to delete daily habits for this student." });
    }
    db.prepare("DELETE FROM daily_habits WHERE id = ? AND student_id = ?").run(
      req.params.habitId,
      student.id
    );
    return res.json({ ok: true });
  });

  const ALLOWED_CAREER_MILESTONE_CATEGORIES = new Set<CareerMilestoneCategory>([
    "Skill & Certification",
    "Job Shadowing & Mentorship",
    "Internship & Volunteering",
    "University & Scholarship Prep",
    "Capstone Project",
  ]);

  const ALLOWED_CAREER_MILESTONE_STATUSES = new Set<CareerMilestoneStatus>([
    "Planned",
    "In Progress",
    "Completed",
  ]);

  const sanitizeMilestoneTasks = (raw: unknown): CareerMilestoneTask[] => {
    if (!Array.isArray(raw)) return [];
    const out: CareerMilestoneTask[] = [];
    for (const item of raw.slice(0, 15)) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const title = clip(String(obj.title ?? ""), 140);
      if (!title) continue;
      out.push({
        id: clip(String(obj.id ?? ""), 32) || newId(),
        title,
        completed: Boolean(obj.completed),
      });
    }
    return out;
  };

  app.post("/api/students/:id/career-milestones", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to create career milestones for this student." });
    }

    const body = req.body ?? {};
    const title = clip(body.title, 120);
    if (!title) {
      return res.status(400).json({ error: "Milestone title is required." });
    }

    const careerTrack = clip(body.careerTrack, 80) || "General Pathway";
    const rawCat = String(body.category || "Skill & Certification") as CareerMilestoneCategory;
    const category: CareerMilestoneCategory = ALLOWED_CAREER_MILESTONE_CATEGORIES.has(rawCat)
      ? rawCat
      : "Skill & Certification";
    const rawTarget = typeof body.targetDate === "string" ? body.targetDate.trim() : "";
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawTarget)
      ? rawTarget
      : new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    const tasks = sanitizeMilestoneTasks(body.tasks);
    const derivedTaskProgress =
      tasks.length > 0
        ? Math.round((tasks.filter((t) => t.completed).length / tasks.length) * 100)
        : 0;
    const progress =
      body.progress !== undefined
        ? Math.max(0, Math.min(100, Math.round(Number(body.progress || 0))))
        : derivedTaskProgress;
    const rawStatus = String(body.status || (progress >= 100 ? "Completed" : progress > 0 ? "In Progress" : "Planned")) as CareerMilestoneStatus;
    const status: CareerMilestoneStatus =
      progress >= 100
        ? "Completed"
        : ALLOWED_CAREER_MILESTONE_STATUSES.has(rawStatus)
          ? rawStatus
          : "Planned";
    const notes = clip(body.notes, 500);
    const evidenceUrl = sanitizeHttpUrl(body.evidenceUrl);

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO career_milestones (
        id, student_id, student_owner_uid, title, career_track, category, target_date,
        progress, status, notes, evidence_url, tasks_json, created_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      title,
      careerTrack,
      category,
      targetDate,
      progress,
      status,
      notes,
      evidenceUrl,
      JSON.stringify(tasks),
      user.uid,
      now,
      now
    );

    const created = db
      .prepare("SELECT * FROM career_milestones WHERE id = ? AND student_id = ?")
      .get(id, student.id) as Record<string, unknown>;
    return res.status(201).json({ milestone: mapCareerMilestoneRow(created, student) });
  });

  app.patch("/api/students/:id/career-milestones/:milestoneId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to update career milestones for this student." });
    }

    const existing = db
      .prepare("SELECT * FROM career_milestones WHERE id = ? AND student_id = ?")
      .get(req.params.milestoneId, student.id) as Record<string, unknown> | undefined;
    if (!existing) {
      return res.status(404).json({ error: "Career milestone not found." });
    }

    const body = req.body ?? {};
    const hasTasksUpdate = Array.isArray(body.tasks);
    const nextTasks = hasTasksUpdate
      ? sanitizeMilestoneTasks(body.tasks)
      : mapCareerMilestoneRow(existing, student).tasks || [];

    const nextProgress =
      body.progress !== undefined
        ? Math.max(0, Math.min(100, Math.round(Number(body.progress))))
        : hasTasksUpdate && nextTasks.length > 0
          ? Math.round((nextTasks.filter((t) => t.completed).length / nextTasks.length) * 100)
          : Number(existing.progress || 0);

    let nextStatus: CareerMilestoneStatus = String(existing.status || "Planned") as CareerMilestoneStatus;
    if (nextProgress >= 100) {
      nextStatus = "Completed";
    } else if (
      typeof body.status === "string" &&
      ALLOWED_CAREER_MILESTONE_STATUSES.has(body.status as CareerMilestoneStatus)
    ) {
      nextStatus = body.status as CareerMilestoneStatus;
    } else if (body.progress !== undefined || (hasTasksUpdate && nextTasks.length > 0)) {
      nextStatus = nextProgress > 0 ? "In Progress" : "Planned";
    }

    const nextNotes = body.notes !== undefined ? clip(body.notes, 500) : String(existing.notes || "");
    const nextEvidence =
      body.evidenceUrl !== undefined
        ? sanitizeHttpUrl(body.evidenceUrl)
        : String(existing.evidence_url || "");
    const nextTargetDate =
      typeof body.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.targetDate.trim())
        ? body.targetDate.trim()
        : String(existing.target_date);

    db.prepare(
      `UPDATE career_milestones
       SET progress = ?, status = ?, notes = ?, evidence_url = ?, target_date = ?, tasks_json = ?, updated_at = ?
       WHERE id = ? AND student_id = ?`
    ).run(
      nextProgress,
      nextStatus,
      nextNotes,
      nextEvidence,
      nextTargetDate,
      JSON.stringify(nextTasks),
      nowIso(),
      req.params.milestoneId,
      student.id
    );

    const updated = db
      .prepare("SELECT * FROM career_milestones WHERE id = ? AND student_id = ?")
      .get(req.params.milestoneId, student.id) as Record<string, unknown>;
    return res.json({ milestone: mapCareerMilestoneRow(updated, student) });
  });

  app.delete("/api/students/:id/career-milestones/:milestoneId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to delete career milestones for this student." });
    }
    db.prepare("DELETE FROM career_milestones WHERE id = ? AND student_id = ?").run(
      req.params.milestoneId,
      student.id
    );
    return res.json({ ok: true });
  });

  // --- PEER-LED STUDY CIRCLES ---
  app.get("/api/study-circles", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    return res.json({ circles: listStudyCirclesForUser(user.uid) });
  });

  app.post("/api/study-circles", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const name = clip(body.name, 100);
    if (!name) {
      return res.status(400).json({ error: "Study circle name is required." });
    }
    const subject = clip(body.subject, 60) || "General Studies";
    const curriculum = clip(body.curriculum, 40) || "All Curricula";
    const meetingCadence = clip(body.meetingCadence, 80) || "Weekly · Sat 10:00 AM";
    const description = clip(body.description, 400) || `Peer study circle focused on ${subject}.`;
    const maxMembers = Math.max(2, Math.min(30, Math.round(Number(body.maxMembers || 16))));
    const focusTags: string[] = Array.isArray(body.focusTags)
      ? body.focusTags
          .slice(0, 8)
          .map((t: unknown) => clip(String(t), 32))
          .filter(Boolean)
      : [];

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO study_circles (
        id, name, subject, curriculum, focus_tags_json, meeting_cadence,
        description, max_members, created_by_uid, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      subject,
      curriculum,
      JSON.stringify(focusTags),
      meetingCadence,
      description,
      maxMembers,
      user.uid,
      clip(user.displayName, 80) || "Student Lead",
      now
    );

    db.prepare(
      `INSERT INTO study_circle_members (circle_id, user_uid, display_name, role, joined_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, user.uid, clip(user.displayName, 80) || "Student Lead", "lead", now);

    const created = listStudyCirclesForUser(user.uid).find((c) => c.id === id);
    return res.status(201).json({ circle: created });
  });

  app.post("/api/study-circles/:circleId/join", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const circleRow = db
      .prepare("SELECT id, max_members FROM study_circles WHERE id = ?")
      .get(req.params.circleId) as { id?: string; max_members?: number } | undefined;
    if (!circleRow?.id) {
      return res.status(404).json({ error: "Study circle not found." });
    }

    const existingMember = db
      .prepare("SELECT 1 FROM study_circle_members WHERE circle_id = ? AND user_uid = ?")
      .get(circleRow.id, user.uid);
    if (!existingMember) {
      const countRow = db
        .prepare("SELECT COUNT(*) AS count FROM study_circle_members WHERE circle_id = ?")
        .get(circleRow.id) as { count: number };
      const cap = Math.max(2, Math.min(30, Number(circleRow.max_members || 16)));
      if ((countRow?.count ?? 0) >= cap) {
        return res.status(409).json({ error: "This study circle has reached capacity." });
      }
      db.prepare(
        `INSERT INTO study_circle_members (circle_id, user_uid, display_name, role, joined_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(circleRow.id, user.uid, clip(user.displayName, 80) || "Student Peer", "member", nowIso());
    }

    const updated = listStudyCirclesForUser(user.uid).find((c) => c.id === circleRow.id);
    return res.json({ circle: updated });
  });

  app.delete("/api/study-circles/:circleId/join", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const circleRow = db
      .prepare("SELECT id FROM study_circles WHERE id = ?")
      .get(req.params.circleId) as { id?: string } | undefined;
    if (!circleRow?.id) {
      return res.status(404).json({ error: "Study circle not found." });
    }
    db.prepare("DELETE FROM study_circle_members WHERE circle_id = ? AND user_uid = ?").run(
      circleRow.id,
      user.uid
    );
    const updated = listStudyCirclesForUser(user.uid).find((c) => c.id === circleRow.id);
    return res.json({ circle: updated });
  });

  app.delete("/api/study-circles/:circleId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const circleRow = db
      .prepare("SELECT id, created_by_uid FROM study_circles WHERE id = ?")
      .get(req.params.circleId) as { id?: string; created_by_uid?: string } | undefined;
    if (!circleRow?.id) {
      return res.status(404).json({ error: "Study circle not found." });
    }
    if (circleRow.created_by_uid !== user.uid && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only the circle creator may remove this study circle." });
    }
    db.prepare("DELETE FROM study_circles WHERE id = ?").run(circleRow.id);
    return res.json({ ok: true });
  });

  // --- Peer Mentorship Module ---
  app.get("/api/peer-mentorship", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    return res.json({ posts: listPeerMentorshipPosts(user.uid) });
  });

  app.post("/api/peer-mentorship", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const postType: MentorshipPostType = body.postType === "request" ? "request" : "offer";
    const subject = clip(body.subject, BLUEPRINT_LIMITS.SUBJECT_MAX);
    const curriculum = clip(body.curriculum || "All Curricula", 40) || "All Curricula";
    const topicSummary = clip(body.topicSummary, BLUEPRINT_LIMITS.NOTES_MAX);
    const availability = clip(body.availability, 80) || "Flexible · After school";

    if (!subject || !topicSummary) {
      return res
        .status(400)
        .json({ error: "Subject and topic summary are required for mentorship posts." });
    }

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO peer_mentorship_posts (
        id, post_type, subject, curriculum, topic_summary, availability,
        author_uid, author_name, partner_uid, partner_name, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      postType,
      subject,
      curriculum,
      topicSummary,
      availability,
      user.uid,
      clip(user.displayName, 80) || "Learner",
      "",
      "",
      "Open",
      now,
      now
    );

    const row = db
      .prepare("SELECT * FROM peer_mentorship_posts WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return res.status(201).json({ post: mapPeerMentorshipRow(row, user.uid) });
  });

  app.post("/api/peer-mentorship/:postId/accept", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const row = db
      .prepare("SELECT * FROM peer_mentorship_posts WHERE id = ?")
      .get(req.params.postId) as Record<string, unknown> | undefined;
    if (!row) {
      return res.status(404).json({ error: "Mentorship post not found." });
    }
    if (String(row.author_uid) === user.uid) {
      return res.status(400).json({ error: "You cannot match with your own mentorship post." });
    }
    if (String(row.status) !== "Open") {
      return res.status(409).json({ error: "This mentorship post is already matched or completed." });
    }

    const now = nowIso();
    db.prepare(
      `UPDATE peer_mentorship_posts
       SET partner_uid = ?, partner_name = ?, status = 'Matched', updated_at = ?
       WHERE id = ?`
    ).run(user.uid, clip(user.displayName, 80) || "Peer Learner", now, String(row.id));

    const updated = db
      .prepare("SELECT * FROM peer_mentorship_posts WHERE id = ?")
      .get(String(row.id)) as Record<string, unknown>;
    return res.json({ post: mapPeerMentorshipRow(updated, user.uid) });
  });

  app.patch("/api/peer-mentorship/:postId/status", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const row = db
      .prepare("SELECT * FROM peer_mentorship_posts WHERE id = ?")
      .get(req.params.postId) as Record<string, unknown> | undefined;
    if (!row) {
      return res.status(404).json({ error: "Mentorship post not found." });
    }
    const isParticipant =
      String(row.author_uid) === user.uid ||
      (String(row.partner_uid) !== "" && String(row.partner_uid) === user.uid);
    if (!isParticipant && user.role !== "platform_owner") {
      return res
        .status(403)
        .json({ error: "Only the post author or matched peer may update mentorship status." });
    }

    const requested = String(req.body?.status ?? "");
    const nextStatus: MentorshipStatus =
      requested === "Completed" ? "Completed" : requested === "Open" ? "Open" : "Matched";
    if (nextStatus === "Matched" && !String(row.partner_uid)) {
      return res.status(400).json({ error: "Cannot set status to Matched without a matched peer." });
    }

    const nextPartnerUid = nextStatus === "Open" ? "" : String(row.partner_uid);
    const nextPartnerName = nextStatus === "Open" ? "" : String(row.partner_name);
    db.prepare(
      `UPDATE peer_mentorship_posts
       SET status = ?, partner_uid = ?, partner_name = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, nextPartnerUid, nextPartnerName, nowIso(), String(row.id));

    const updated = db
      .prepare("SELECT * FROM peer_mentorship_posts WHERE id = ?")
      .get(String(row.id)) as Record<string, unknown>;
    return res.json({ post: mapPeerMentorshipRow(updated, user.uid) });
  });

  app.delete("/api/peer-mentorship/:postId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const row = db
      .prepare("SELECT id, author_uid FROM peer_mentorship_posts WHERE id = ?")
      .get(req.params.postId) as { id?: string; author_uid?: string } | undefined;
    if (!row?.id) {
      return res.status(404).json({ error: "Mentorship post not found." });
    }
    if (row.author_uid !== user.uid && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only the post author may delete this mentorship post." });
    }
    db.prepare("DELETE FROM peer_mentorship_posts WHERE id = ?").run(row.id);
    return res.json({ ok: true });
  });

  // --- Deep Work Focus Timer Sessions ---
  app.post("/api/students/:id/focus-sessions", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to log focus sessions for this student." });
    }

    const body = req.body ?? {};
    const subject = clip(body.subject, 80) || "General Study";
    const sessionLabel = clip(body.sessionLabel, 140) || `${subject} Deep Work`;
    const durationMinutes = Math.max(1, Math.min(180, Math.round(Number(body.durationMinutes || 25))));
    const rawMode = String(body.sessionMode ?? "25m Focus");
    const sessionMode: FocusSession["sessionMode"] =
      rawMode === "50m Deep Block" || rawMode === "Custom" ? rawMode : "25m Focus";
    const completedAt = clip(body.completedAt, 40) || nowIso();

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO focus_sessions (
        id, student_id, student_owner_uid, subject, session_label,
        duration_minutes, session_mode, completed_at, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      subject,
      sessionLabel,
      durationMinutes,
      sessionMode,
      completedAt,
      user.uid,
      now
    );

    const created = db
      .prepare("SELECT * FROM focus_sessions WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return res.status(201).json({ session: mapFocusSessionRow(created, student) });
  });

  app.delete("/api/students/:id/focus-sessions/:sessionId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized." });
    }
    const existing = db
      .prepare("SELECT id FROM focus_sessions WHERE id = ? AND student_id = ?")
      .get(req.params.sessionId, student.id) as { id?: string } | undefined;
    if (!existing?.id) {
      return res.status(404).json({ error: "Focus session not found." });
    }
    db.prepare("DELETE FROM focus_sessions WHERE id = ? AND student_id = ?").run(
      req.params.sessionId,
      student.id
    );
    return res.json({ ok: true });
  });

  // --- Student Spotlight Community Recognition ---
  const VALID_SPOTLIGHT_CATS: SpotlightCategory[] = [
    "Academic Breakthrough",
    "STEM & Engineering",
    "Leadership & Community",
    "Creative & Arts",
    "Athletics & Resilience",
  ];

  app.get("/api/student-spotlights", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    return res.json({ spotlights: listStudentSpotlightsForUser(user.uid) });
  });

  app.post("/api/student-spotlights", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const title = clip(body.title, BLUEPRINT_LIMITS.TITLE_MAX);
    const summary = clip(body.summary, BLUEPRINT_LIMITS.NOTES_MAX);
    const impactMetric = clip(body.impactMetric, 120);
    const curriculum = clip(body.curriculum || "All Curricula", 40) || "All Curricula";
    const rawCat = String(body.category ?? "");
    const category: SpotlightCategory = VALID_SPOTLIGHT_CATS.includes(rawCat as SpotlightCategory)
      ? (rawCat as SpotlightCategory)
      : "STEM & Engineering";
    const rawUrl = String(body.artifactUrl ?? "").trim();
    const artifactUrl = sanitizeHttpUrl(rawUrl);
    if (rawUrl && !artifactUrl) {
      return res.status(400).json({ error: "Project link must be a valid http(s) URL." });
    }
    if (!title || !summary || !impactMetric) {
      return res
        .status(400)
        .json({ error: "Title, achievement highlight, and summary are required." });
    }

    const canNominatePeer =
      user.role === "teacher" || user.role === "school_admin" || user.role === "platform_owner";
    const studentName =
      canNominatePeer && clip(body.studentName, 80)
        ? clip(body.studentName, 80)
        : clip(user.displayName, 80) || "Prowessify Learner";

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO student_spotlights (
        id, title, category, curriculum, summary, impact_metric, artifact_url,
        student_name, submitted_by_uid, featured, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      title,
      category,
      curriculum,
      summary,
      impactMetric,
      artifactUrl,
      studentName,
      user.uid,
      0,
      now
    );

    const created = listStudentSpotlightsForUser(user.uid).find((s) => s.id === id);
    return res.status(201).json({ spotlight: created });
  });

  app.post("/api/student-spotlights/:spotlightId/applaud", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare("SELECT id FROM student_spotlights WHERE id = ?")
      .get(req.params.spotlightId) as { id?: string } | undefined;
    if (!existing?.id) {
      return res.status(404).json({ error: "Student spotlight not found." });
    }

    const already = db
      .prepare("SELECT 1 AS ok FROM student_spotlight_applause WHERE spotlight_id = ? AND user_uid = ?")
      .get(existing.id, user.uid) as { ok?: number } | undefined;

    if (already?.ok) {
      db.prepare("DELETE FROM student_spotlight_applause WHERE spotlight_id = ? AND user_uid = ?").run(
        existing.id,
        user.uid
      );
    } else {
      db.prepare(
        "INSERT OR IGNORE INTO student_spotlight_applause (spotlight_id, user_uid, created_at) VALUES (?, ?, ?)"
      ).run(existing.id, user.uid, nowIso());
    }

    const updated = listStudentSpotlightsForUser(user.uid).find((s) => s.id === existing.id);
    return res.json({ spotlight: updated });
  });

  app.delete("/api/student-spotlights/:spotlightId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare("SELECT id, submitted_by_uid FROM student_spotlights WHERE id = ?")
      .get(req.params.spotlightId) as { id?: string; submitted_by_uid?: string } | undefined;
    if (!existing?.id) {
      return res.status(404).json({ error: "Student spotlight not found." });
    }
    if (existing.submitted_by_uid !== user.uid && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only the submitter may remove this spotlight." });
    }
    db.prepare("DELETE FROM student_spotlights WHERE id = ?").run(existing.id);
    return res.json({ ok: true });
  });

  // --- Global Challenges & Friendly Leaderboard ---
  const VALID_CHALLENGE_CATS: ChallengeCategory[] = [
    "Academic Sprint",
    "Deep Work",
    "STEM & Problem Solving",
    "Reading & Communication",
    "Community & Habits",
  ];

  app.get("/api/global-challenges", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    return res.json(getGlobalChallengesSnapshot(user.uid));
  });

  app.post("/api/global-challenges", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (
      user.role !== "teacher" &&
      user.role !== "school_admin" &&
      user.role !== "platform_owner"
    ) {
      return res
        .status(403)
        .json({ error: "Only educators and administrators can publish new weekly missions." });
    }
    const body = req.body ?? {};
    const title = clip(body.title, BLUEPRINT_LIMITS.TITLE_MAX);
    const description = clip(body.description, BLUEPRINT_LIMITS.NOTES_MAX);
    const weekLabel = clip(body.weekLabel, 40) || "Weekly Mission";
    const unitLabel = clip(body.unitLabel, 24) || "tasks";
    const targetValue = Math.max(1, Math.min(500, Math.round(Number(body.targetValue || 5))));
    const xpReward = Math.max(25, Math.min(300, Math.round(Number(body.xpReward || 100))));
    const endsAt =
      clip(body.endsAt, 20) || new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const rawCat = String(body.category ?? "");
    const category: ChallengeCategory = VALID_CHALLENGE_CATS.includes(rawCat as ChallengeCategory)
      ? (rawCat as ChallengeCategory)
      : "Academic Sprint";

    if (!title || !description) {
      return res.status(400).json({ error: "Mission title and description are required." });
    }

    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO global_challenges (
        id, title, category, week_label, unit_label, target_value, xp_reward,
        description, ends_at, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      title,
      category,
      weekLabel,
      unitLabel,
      targetValue,
      xpReward,
      description,
      endsAt,
      user.uid,
      now
    );

    return res.status(201).json(getGlobalChallengesSnapshot(user.uid));
  });

  app.post("/api/global-challenges/:challengeId/join", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const challenge = db
      .prepare("SELECT id FROM global_challenges WHERE id = ?")
      .get(req.params.challengeId) as { id?: string } | undefined;
    if (!challenge?.id) {
      return res.status(404).json({ error: "Challenge not found." });
    }

    db.prepare(
      `INSERT OR IGNORE INTO global_challenge_entries (
        challenge_id, user_uid, display_name, progress_value, completed, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(challenge.id, user.uid, clip(user.displayName, 80) || "Learner", 0, 0, nowIso());

    return res.json(getGlobalChallengesSnapshot(user.uid));
  });

  app.patch(
    "/api/global-challenges/:challengeId/progress",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const challenge = db
        .prepare("SELECT id, target_value FROM global_challenges WHERE id = ?")
        .get(req.params.challengeId) as { id?: string; target_value?: number } | undefined;
      if (!challenge?.id) {
        return res.status(404).json({ error: "Challenge not found." });
      }

      const targetValue = Math.max(1, Number(challenge.target_value || 1));
      const rawProgress = Number(req.body?.progressValue);
      if (!Number.isFinite(rawProgress)) {
        return res.status(400).json({ error: "A valid progress number is required." });
      }
      const nextProgress = Math.max(0, Math.min(targetValue, Math.round(rawProgress)));
      const completed = nextProgress >= targetValue ? 1 : 0;
      const now = nowIso();
      const displayName = clip(user.displayName, 80) || "Learner";

      db.prepare(
        `INSERT INTO global_challenge_entries (
          challenge_id, user_uid, display_name, progress_value, completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(challenge_id, user_uid) DO UPDATE SET
          display_name = excluded.display_name,
          progress_value = excluded.progress_value,
          completed = excluded.completed,
          updated_at = excluded.updated_at`
      ).run(challenge.id, user.uid, displayName, nextProgress, completed, now);

      return res.json(getGlobalChallengesSnapshot(user.uid));
    }
  );

  app.post("/api/students/:id/starter-sample", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (student.ownerUid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to populate starter data for this student." });
    }

    const existingCount = db
      .prepare("SELECT COUNT(*) AS count FROM academics WHERE student_id = ?")
      .get(student.id) as { count: number };
    if (existingCount.count > 0) {
      return res.status(409).json({ error: "This student profile already has academic records." });
    }

    const now = nowIso();
    const insertAcad = db.prepare(
      `INSERT INTO academics (
        id, student_id, student_owner_uid, subject, title, assessment_type, curriculum_system,
        competency_band, score, max_score, percentage, term, recorded_at,
        entered_by_uid, entered_by_role, verified_by_teacher, teacher_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const starterAcademics = [
      {
        subject: "Mathematics",
        title: "Term 1 Diagnostic & Applied Reasoning",
        type: "Exam",
        band: "Meeting Expectations",
        score: 76,
        term: "2026 Term 1",
        date: "2026-03-14",
      },
      {
        subject: "Integrated Science",
        title: "Hands-On Inquiry & Lab Report",
        type: "Lab Practical",
        band: "Exceeding Expectations",
        score: 88,
        term: "2026 Term 1",
        date: "2026-03-22",
      },
      {
        subject: "English & Literature",
        title: "Structured Argument Essay",
        type: "Assignment",
        band: "Meeting Expectations",
        score: 79,
        term: "2026 Term 2",
        date: "2026-07-04",
      },
      {
        subject: "Computer Studies",
        title: "Community Prototype Design Rubric",
        type: "Project",
        band: "Exceeding Expectations",
        score: 91,
        term: "2026 Term 2",
        date: "2026-07-18",
      },
    ];

    for (const a of starterAcademics) {
      insertAcad.run(
        newId(),
        student.id,
        student.ownerUid,
        a.subject,
        a.title,
        a.type,
        student.curriculum || "CBC",
        a.band,
        a.score,
        100,
        a.score,
        a.term,
        a.date,
        user.uid,
        "student",
        0,
        "",
        now,
        now
      );
    }

    db.prepare(
      `INSERT INTO extracurriculars (
        id, student_id, student_owner_uid, title, category, role, achievement_level,
        hours_per_week, consistency_score, evidence_note, evidence_url, date_achieved,
        endorsed_by_teacher, entered_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      student.ownerUid,
      "STEM Makers & Applied Science Club",
      "STEM & Competitions",
      "Project Coordinator",
      "School Recognition",
      4,
      8,
      "Coordinated weekly peer prototyping sprints and documented experiment logs.",
      "",
      "2026-07-12",
      0,
      user.uid,
      now,
      now
    );

    db.prepare(
      `INSERT INTO extracurriculars (
        id, student_id, student_owner_uid, title, category, role, achievement_level,
        hours_per_week, consistency_score, evidence_note, evidence_url, date_achieved,
        endorsed_by_teacher, entered_by_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      student.ownerUid,
      "Peer Study Circle & Debate Society",
      "Leadership",
      "Discussion Lead",
      "School Recognition",
      3,
      9,
      "Facilitated weekly structured revision discussions across STEM and humanities.",
      "",
      "2026-06-28",
      0,
      user.uid,
      now,
      now
    );

    db.prepare(
      `INSERT INTO portfolio_items (
        id, student_id, student_owner_uid, title, item_type, summary,
        skills_demonstrated_json, artifact_url, issued_by, date_completed,
        verified_by_institution, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      student.ownerUid,
      "Applied Science & Data Modeling Starter Project",
      "Project",
      "Documented hypothesis, structured experiment metrics, and practical presentation slides.",
      JSON.stringify(["Scientific Method", "Data Analysis", "Technical Presentation"]),
      "",
      student.institutionName || "Independent Learner",
      "2026-07-20",
      0,
      user.uid,
      now
    );

    const existingSkills = db
      .prepare("SELECT COUNT(*) AS count FROM student_skills WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingSkills?.count ?? 0) === 0) {
      const insertSkill = db.prepare(
        `INSERT INTO student_skills (
          id, student_id, student_owner_uid, name, category, proficiency,
          evidence_title, evidence_url, evidence_note, verified_by_teacher,
          created_by_uid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertSkill.run(
        newId(),
        student.id,
        student.ownerUid,
        "Python & Quantitative Data Modeling",
        "Technical",
        "Advanced",
        "Applied Science Notebook & Dataset Charts",
        "https://github.com",
        "Cleaned experimental lab CSV datasets and plotted trendlines for Term 2 science fair.",
        0,
        user.uid,
        now,
        now
      );
      insertSkill.run(
        newId(),
        student.id,
        student.ownerUid,
        "Structured Presentation & Peer Coaching",
        "Soft Skill",
        "Proficient",
        "STEM Debate & Peer Study Circle Facilitation",
        "https://docs.google.com",
        "Led 25-minute peer revision briefings and structured Q&A summaries for classmates.",
        0,
        user.uid,
        now,
        now
      );
    }

    const starterGoalId = newId();
    db.prepare(
      `INSERT INTO goals (
        id, student_id, student_owner_uid, title, dimension, target_metric,
        progress, status, due_date, owner_uid, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      starterGoalId,
      student.id,
      student.ownerUid,
      "Build consistent weekly revision and applied lab portfolio",
      "Academic Mastery",
      "Complete 4 verified practical rubrics above 80%",
      30,
      "Active",
      "2026-12-15",
      user.uid,
      now,
      now
    );

    const existingStreakCount = db
      .prepare("SELECT COUNT(*) AS count FROM goal_streak_checkins WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingStreakCount?.count ?? 0) === 0) {
      const insertStreak = db.prepare(
        `INSERT OR IGNORE INTO goal_streak_checkins (
          student_id, checkin_date, goal_ids_json, note, updated_at
        ) VALUES (?, ?, ?, ?, ?)`
      );
      for (const offset of [-3, -2, -1, 0]) {
        const dIso = new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
        insertStreak.run(
          student.id,
          dIso,
          JSON.stringify([starterGoalId]),
          offset === 0 ? "Reviewed lab rubric and completed daily revision target" : "Met daily goal block",
          now
        );
      }
    }

    const existingHabits = db
      .prepare("SELECT COUNT(*) AS count FROM daily_habits WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingHabits?.count ?? 0) === 0) {
      const todayIso = now.slice(0, 10);
      const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const twoDaysAgoIso = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
      const insertHabit = db.prepare(
        `INSERT INTO daily_habits (
          id, student_id, student_owner_uid, title, category, cue_or_time,
          target_days_per_week, completed_dates_json, created_by_uid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertHabit.run(
        newId(),
        student.id,
        student.ownerUid,
        "25 min focused problem-solving sprint",
        "Academic Focus",
        "After school",
        5,
        JSON.stringify([twoDaysAgoIso, yesterdayIso]),
        user.uid,
        now,
        now
      );
      insertHabit.run(
        newId(),
        student.id,
        student.ownerUid,
        "Read 15 pages beyond class notes",
        "Reading & Research",
        "Evening",
        6,
        JSON.stringify([twoDaysAgoIso, yesterdayIso, todayIso]),
        user.uid,
        now,
        now
      );
    }

    const existingMilestones = db
      .prepare("SELECT COUNT(*) AS count FROM career_milestones WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingMilestones?.count ?? 0) === 0) {
      const plus30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
      const plus90 = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
      const insertMilestone = db.prepare(
        `INSERT INTO career_milestones (
          id, student_id, student_owner_uid, title, career_track, category, target_date,
          progress, status, notes, evidence_url, tasks_json, created_by_uid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertMilestone.run(
        newId(),
        student.id,
        student.ownerUid,
        "Complete foundational data modeling & Python notebook badge",
        "Applied Engineering & Data Science",
        "Skill & Certification",
        plus30,
        67,
        "In Progress",
        "Completed modules 1-3; preparing capstone data exploration notebook.",
        "",
        JSON.stringify([
          { id: newId(), title: "Finish modules 1–3 data wrangling exercises", completed: true },
          { id: newId(), title: "Publish clean exploratory analysis charts", completed: true },
          { id: newId(), title: "Submit capstone notebook for mentor review", completed: false },
        ]),
        user.uid,
        now,
        now
      );
      insertMilestone.run(
        newId(),
        student.id,
        student.ownerUid,
        "Arrange 1-day job shadow with university lab or local engineer",
        "Applied Engineering & Data Science",
        "Job Shadowing & Mentorship",
        plus90,
        0,
        "Planned",
        "Prepare 5 informational interview questions on university prerequisites.",
        "",
        JSON.stringify([
          { id: newId(), title: "Shortlist 3 local engineering mentors or university labs", completed: false },
          { id: newId(), title: "Draft 5 informational interview questions", completed: false },
          { id: newId(), title: "Log reflection summary after shadow day", completed: false },
        ]),
        user.uid,
        now,
        now
      );
    }

    const existingFocus = db
      .prepare("SELECT COUNT(*) AS count FROM focus_sessions WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingFocus?.count ?? 0) === 0) {
      const yesterdayAt = new Date(Date.now() - 86_400_000).toISOString();
      const insertFocus = db.prepare(
        `INSERT INTO focus_sessions (
          id, student_id, student_owner_uid, subject, session_label,
          duration_minutes, session_mode, completed_at, created_by_uid, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertFocus.run(
        newId(),
        student.id,
        student.ownerUid,
        "Mathematics",
        "Functions & Problem Set Practice",
        25,
        "25m Focus",
        yesterdayAt,
        user.uid,
        now
      );
      insertFocus.run(
        newId(),
        student.id,
        student.ownerUid,
        "Computer Studies",
        "Algorithm Tracing & Pseudocode Drill",
        25,
        "25m Focus",
        now,
        user.uid,
        now
      );
    }

    const existingNewsletters = db
      .prepare("SELECT COUNT(*) AS count FROM growth_newsletters WHERE student_id = ?")
      .get(student.id) as { count: number };
    if ((existingNewsletters?.count ?? 0) === 0) {
      const weekLabel = `Week of ${now.slice(0, 10)}`;
      db.prepare(
        `INSERT INTO growth_newsletters (
          id, student_id, week_label, headline, editorial_summary,
          milestones_json, top_skills_json, recommendations_json,
          weekly_metrics_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId(),
        student.id,
        weekLabel,
        `${student.fullName.split(" ")[0]}'s Weekly Growth Dispatch: Building Lab & STEM Momentum`,
        `You combined steady problem-solving sprints with documented technical and leadership skills this week. Keep chaining focused 25-minute blocks to turn your recent momentum into Term 3 mastery.`,
        JSON.stringify([
          "Logged 50 minutes of Deep Work across Mathematics and Computer Studies",
          "Maintained a 4-day Goal Streak on your Applied Lab Portfolio goal",
          "60% progress on foundational Data Modeling & Python notebook badge",
        ]),
        JSON.stringify([
          "Python & Quantitative Data Modeling (Advanced)",
          "Structured Presentation & Peer Coaching (Proficient)",
          "Mathematics Problem Solving & Algorithmic Tracing",
        ]),
        JSON.stringify([
          "Schedule two 25-minute Focus Timer blocks on Physics Practicals using visual diagrams to boost hands-on accuracy.",
          "Attach a brief reflection note to your next lab dataset notebook in Skills Portfolio before teacher review.",
          "Practice explaining one calculus or computer science concept aloud in Study Circles to reinforce retention.",
        ]),
        JSON.stringify({
          deepWorkHours: 0.8,
          goalStreakDays: 4,
          goalsCompletedCount: 0,
          skillsDocumentedCount: 2,
        }),
        now
      );
    }

    return res.status(201).json({ ok: true });
  });

  app.post("/api/students/:id/messages", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const id = newId();
    db.prepare(
      `INSERT INTO messages (
        id, student_id, student_owner_uid, sender_uid, sender_name, sender_role, topic, body, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      user.uid,
      user.displayName,
      user.role,
      clip(req.body?.topic, 100) || "Progress Update",
      clip(req.body?.body, BLUEPRINT_LIMITS.MESSAGE_BODY_MAX),
      nowIso()
    );
    return res.status(201).json({ id });
  });

  app.post("/api/students/:id/feedback", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const id = newId();
    db.prepare(
      `INSERT INTO feedback (
        id, student_id, student_owner_uid, author_uid, author_name, author_role,
        intervention_title, effectiveness_rating, outcome_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      user.uid,
      user.displayName,
      user.role,
      clip(req.body?.interventionTitle, 140),
      Math.max(1, Math.min(5, Math.round(Number(req.body?.effectivenessRating || 4)))),
      clip(req.body?.outcomeSummary, BLUEPRINT_LIMITS.FEEDBACK_SUMMARY_MAX),
      nowIso()
    );
    return res.status(201).json({ id });
  });

  app.post("/api/students/:id/ai-reports", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const r = req.body ?? {};
    const id = newId();
    db.prepare(
      `INSERT INTO ai_reports (
        id, student_id, student_owner_uid, generated_by_uid, audience,
        overall_potential_index, academic_index, practical_creative_index,
        leadership_social_index, consistency_index, learning_style_insight,
        executive_summary, learning_patterns_json, recurring_weaknesses_json,
        anomalies_detected_json, predicted_difficulties_json, hidden_strengths_json,
        personalized_strategies_json, recommended_careers_json, parent_teacher_guidance,
        advisory_disclaimer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      student.ownerUid,
      user.uid,
      r.audience === "parent" || r.audience === "teacher" ? r.audience : "student",
      Math.min(100, Math.max(0, Math.round(Number(r.overallPotentialIndex || 0)))),
      Math.min(100, Math.max(0, Math.round(Number(r.academicIndex || 0)))),
      Math.min(100, Math.max(0, Math.round(Number(r.practicalCreativeIndex || 0)))),
      Math.min(100, Math.max(0, Math.round(Number(r.leadershipSocialIndex || 0)))),
      Math.min(100, Math.max(0, Math.round(Number(r.consistencyIndex || 0)))),
      clip(r.learningStyleInsight, 600),
      clip(r.executiveSummary, 2000),
      JSON.stringify((r.learningPatterns || []).slice(0, 8).map((s: unknown) => clip(String(s), 280))),
      JSON.stringify((r.recurringWeaknesses || []).slice(0, 8).map((s: unknown) => clip(String(s), 280))),
      JSON.stringify((r.anomaliesDetected || []).slice(0, 6).map((s: unknown) => clip(String(s), 280))),
      JSON.stringify((r.predictedDifficulties || []).slice(0, 6).map((s: unknown) => clip(String(s), 280))),
      JSON.stringify((r.hiddenStrengths || []).slice(0, 8).map((s: unknown) => clip(String(s), 280))),
      JSON.stringify((r.personalizedStrategies || []).slice(0, 8).map((s: unknown) => clip(String(s), 300))),
      JSON.stringify((r.recommendedCareers || []).slice(0, 6).map((s: unknown) => clip(String(s), 200))),
      clip(r.parentTeacherGuidance, 1500),
      clip(
        r.advisoryDisclaimer ||
          "AI analyses are advisory recommendations designed to support human mentors and should not be treated as definitive judgments.",
        400
      ),
      nowIso()
    );
    return res.status(201).json({ id });
  });

  // --- EDUCATIONAL RESOURCE LIBRARY ---
  app.get("/api/resources", requireAuth, (_req, res) => {
    const rows = db.prepare("SELECT * FROM resources ORDER BY created_at DESC").all() as Record<
      string,
      unknown
    >[];
    return res.json({ resources: rows.map(mapResourceRow) });
  });

  app.post("/api/resources", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== "teacher" && user.role !== "school_admin" && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only educators and admins may publish resources." });
    }
    const body = req.body ?? {};
    const id = newId();
    db.prepare(
      `INSERT INTO resources (
        id, title, subject, curriculum, resource_type, grade_band,
        summary, content_markdown, offline_ready, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      clip(body.title, 140),
      clip(body.subject, 60),
      clip(body.curriculum, 30) || "CBC",
      clip(body.resourceType, 40) || "Study Notes",
      clip(body.gradeBand, 40) || "Grade 10",
      clip(body.summary, BLUEPRINT_LIMITS.RESOURCE_SUMMARY_MAX),
      clip(body.contentMarkdown, BLUEPRINT_LIMITS.RESOURCE_CONTENT_MAX),
      body.offlineReady === false ? 0 : 1,
      user.uid,
      nowIso()
    );
    return res.status(201).json({ id });
  });

  app.post("/api/seed-cohort", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== "teacher" && user.role !== "school_admin" && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Only educators and admins can load sample cohorts." });
    }
    const seeded = seedCohortInDb({
      uid: user.uid,
      displayName: user.displayName,
      institutionId: user.institutionId,
      institutionName: user.institutionName,
    });
    return res.status(201).json({ seeded: [seeded.profileA.id, seeded.profileB.id] });
  });

  // --- PRIVATE DEVELOPER CONSOLE ENDPOINTS (Platform Owner Only) ---
  app.get("/api/developer/bootstrap-status", (_req, res) => {
    const owner = db
      .prepare("SELECT uid FROM users WHERE LOWER(email) = ? OR role = 'platform_owner' LIMIT 1")
      .get(PLATFORM_OWNER_EMAIL.toLowerCase()) as { uid?: string } | undefined;
    const cfg = getDeveloperConfig();
    return res.json({
      ownerEmail: PLATFORM_OWNER_EMAIL,
      needsBootstrap: !owner,
      hasMfaPin: Boolean(cfg.mfaPinHash),
    });
  });

  app.post("/api/developer/bootstrap", (req, res) => {
    const existingOwner = db
      .prepare("SELECT uid FROM users WHERE LOWER(email) = ? OR role = 'platform_owner' LIMIT 1")
      .get(PLATFORM_OWNER_EMAIL.toLowerCase());
    if (existingOwner) {
      return res.status(409).json({
        error: "Platform Owner account is already initialized. Please sign in normally.",
      });
    }

    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const mfaPin = String(req.body?.mfaPin || "");
    if (email !== PLATFORM_OWNER_EMAIL.toLowerCase()) {
      return res.status(403).json({ error: "Only the designated Platform Owner email can claim setup." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Owner password must be at least 8 characters." });
    }
    if (mfaPin.length < 6) {
      return res.status(400).json({ error: "Developer Console MFA PIN must be at least 6 characters." });
    }

    const uid = "owner_" + newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO users (
        uid, email, password_hash, display_name, role, account_status, verification_status,
        permissions_json, country, preferred_language, accessibility_mode, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid,
      email,
      hashSecret(password),
      "Prowessify Platform Owner",
      "platform_owner",
      "active",
      "verified",
      JSON.stringify(["super_admin_full_control"]),
      "Kenya",
      "en",
      "standard",
      now,
      now
    );

    saveDeveloperConfig({
      mfaPinHash: hashSecret(mfaPin),
      aiModel: "gemini-4-hydrogen",
      aiAdvisoryThreshold: 65,
      maintenanceMode: false,
    });

    insertAuditLog({
      actorUid: uid,
      actorEmail: email,
      action: "PLATFORM_OWNER_BOOTSTRAPPED",
      targetType: "user",
      targetId: uid,
      details: "Initialized Platform Owner credentials and MFA PIN",
    });

    const user = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(uid) as Record<string, unknown>
    );
    const token = signSessionToken(
      { uid: user.uid, email: user.email, role: user.role, mfaVerified: true },
      1000 * 60 * 60 * 4
    );
    setSessionCookie(req, res, token);
    return res.status(201).json({ user, token });
  });

  app.post("/api/developer/login", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (email !== PLATFORM_OWNER_EMAIL.toLowerCase()) {
      return res.status(403).json({
        error: "Access denied. Only the designated Platform Owner account may access this console.",
      });
    }
    const row = db.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email) as
      | (Record<string, unknown> & { password_hash?: string })
      | undefined;
    if (!row || !verifySecret(password, String(row.password_hash || ""))) {
      return res.status(401).json({ error: "Invalid Platform Owner credentials." });
    }
    const user = mapUserRow(row);
    const token = signSessionToken({
      uid: user.uid,
      email: user.email,
      role: user.role,
      mfaVerified: false,
    });
    setSessionCookie(req, res, token);
    const cfg = getDeveloperConfig();
    return res.json({
      user,
      token,
      hasMfaPin: Boolean(cfg.mfaPinHash),
    });
  });

  app.post("/api/developer/setup-pin", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.email.toLowerCase() !== PLATFORM_OWNER_EMAIL.toLowerCase() || user.role !== "platform_owner") {
      return res.status(403).json({ error: "Platform Owner authorization required." });
    }
    const cfg = getDeveloperConfig();
    if (cfg.mfaPinHash) {
      return res.status(409).json({ error: "MFA PIN is already configured. Please verify your existing PIN." });
    }
    const pin = String(req.body?.pin || "");
    if (pin.length < 6) {
      return res.status(400).json({ error: "Developer Console MFA PIN must be at least 6 characters." });
    }
    saveDeveloperConfig({ mfaPinHash: hashSecret(pin) });
    const token = signSessionToken(
      { uid: user.uid, email: user.email, role: user.role, mfaVerified: true },
      1000 * 60 * 60 * 4
    );
    setSessionCookie(req, res, token);
    return res.json({ verified: true, token });
  });

  app.post("/api/developer/verify-mfa", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.email.toLowerCase() !== PLATFORM_OWNER_EMAIL.toLowerCase() || user.role !== "platform_owner") {
      return res.status(403).json({ error: "Unauthorized platform owner identity." });
    }
    const pin = String(req.body?.pin || "");
    if (!pin) return res.status(400).json({ error: "MFA verification PIN is required." });

    const cfg = getDeveloperConfig();
    if (!cfg.mfaPinHash) {
      return res.status(400).json({ error: "MFA PIN not configured yet." });
    }
    if (!verifySecret(pin, cfg.mfaPinHash)) {
      return res.status(401).json({ error: "Invalid MFA security PIN." });
    }

    const token = signSessionToken(
      { uid: user.uid, email: user.email, role: user.role, mfaVerified: true },
      1000 * 60 * 60 * 4
    );
    setSessionCookie(req, res, token);
    return res.json({ verified: true, token });
  });

  app.get("/api/developer/config", requireDeveloperAuth, (_req, res) => {
    const cfg = getDeveloperConfig();
    return res.json({
      config: {
        aiModel: cfg.aiModel,
        aiAdvisoryThreshold: cfg.aiAdvisoryThreshold,
        maintenanceMode: cfg.maintenanceMode,
        lastBackupAt: cfg.lastBackupAt,
        hasMfaPin: Boolean(cfg.mfaPinHash),
      },
    });
  });

  app.patch("/api/developer/config", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const body = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof body.aiModel === "string") patch.aiModel = clip(body.aiModel, 60);
    if (body.aiAdvisoryThreshold !== undefined) {
      patch.aiAdvisoryThreshold = Math.max(30, Math.min(95, Number(body.aiAdvisoryThreshold)));
    }
    if (body.maintenanceMode !== undefined) {
      patch.maintenanceMode = Boolean(body.maintenanceMode);
    }
    const updated = saveDeveloperConfig(patch);
    insertAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: "SYSTEM_CONFIG_UPDATED",
      targetType: "systemConfig",
      targetId: "developerSecurity",
      details: JSON.stringify(patch),
    });
    return res.json({
      config: {
        aiModel: updated.aiModel,
        aiAdvisoryThreshold: updated.aiAdvisoryThreshold,
        maintenanceMode: updated.maintenanceMode,
        hasMfaPin: Boolean(updated.mfaPinHash),
      },
    });
  });

  app.get("/api/developer/users", requireDeveloperAuth, (_req, res) => {
    const rows = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all() as Record<
      string,
      unknown
    >[];
    return res.json({ users: rows.map(mapUserRow) });
  });

  app.patch("/api/developer/users/:uid", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetUid = req.params.uid;
    const row = db.prepare("SELECT * FROM users WHERE uid = ?").get(targetUid) as
      | Record<string, unknown>
      | undefined;
    if (!row) return res.status(404).json({ error: "User not found." });

    const body = req.body ?? {};
    const updates: string[] = [];
    const params: (string | number)[] = [];

    if (body.accountStatus === "active" || body.accountStatus === "suspended") {
      updates.push("account_status = ?");
      params.push(body.accountStatus);
    }
    if (
      body.verificationStatus === "verified" ||
      body.verificationStatus === "pending" ||
      body.verificationStatus === "rejected"
    ) {
      updates.push("verification_status = ?");
      params.push(body.verificationStatus);
    }
    if (["student", "parent", "teacher", "school_admin", "platform_owner"].includes(body.role)) {
      updates.push("role = ?");
      params.push(body.role);
    }
    if (body.teacherLevel !== undefined) {
      const lvl = Number(body.teacherLevel) as TeacherLevel;
      if (lvl >= 1 && lvl <= 5) {
        updates.push("teacher_level = ?", "teacher_designation = ?", "permissions_json = ?");
        params.push(
          lvl,
          TEACHER_LEVEL_LABELS[lvl],
          JSON.stringify(TEACHER_LEVEL_PERMISSIONS[lvl] || [])
        );
      }
    }
    if (typeof body.institutionId === "string") {
      updates.push("institution_id = ?");
      params.push(clip(body.institutionId, 80));
    }
    if (typeof body.institutionName === "string") {
      updates.push("institution_name = ?");
      params.push(clip(body.institutionName, 120));
    }

    if (updates.length > 0) {
      updates.push("updated_at = ?");
      params.push(nowIso(), targetUid);
      db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE uid = ?`).run(...params);
      insertAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: "USER_GOVERNANCE_UPDATE",
        targetType: "user",
        targetId: targetUid,
        details: `Developer updated ${Object.keys(body).join(", ")}`,
      });
    }

    const updated = mapUserRow(
      db.prepare("SELECT * FROM users WHERE uid = ?").get(targetUid) as Record<string, unknown>
    );
    return res.json({ user: updated });
  });

  app.patch("/api/developer/institutions/:id/status", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const instId = req.params.id;
    const status = req.body?.status;
    if (!["pending", "verified", "suspended"].includes(status)) {
      return res.status(400).json({ error: "Invalid institution status." });
    }
    db.prepare("UPDATE institutions SET status = ?, updated_at = ? WHERE id = ?").run(
      status,
      nowIso(),
      instId
    );
    insertAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: `INSTITUTION_${String(status).toUpperCase()}`,
      targetType: "institution",
      targetId: instId,
      details: `Changed institution status to ${status}`,
    });
    return res.json({ ok: true });
  });

  app.get("/api/developer/audit-logs", requireDeveloperAuth, (_req, res) => {
    const rows = db
      .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200")
      .all() as Record<string, unknown>[];
    return res.json({ auditLogs: rows.map(mapAuditLogRow) });
  });

  app.get("/api/developer/telemetry", requireDeveloperAuth, (_req, res) => {
    const avgLatency =
      aiTelemetry.recentLatencyMs.length > 0
        ? Math.round(
            aiTelemetry.recentLatencyMs.reduce((a, b) => a + b, 0) /
              aiTelemetry.recentLatencyMs.length
          )
        : 0;
    return res.json({
      ...aiTelemetry,
      averageLatencyMs: avgLatency,
      serverUptimeSeconds: Math.round(process.uptime()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // --- GEMINI AI ENDPOINTS (Server-Side Proxy) ---
  // 1. AI Holistic Development Analysis Engine
  app.post("/api/ai/analyze", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.analyzeRequests += 1;
    try {
      const { student, academics, extracurriculars, goals, portfolioItems, audience, language, modelOverride } =
        req.body ?? {};
      if (!student || !student.fullName) {
        return res.status(400).json({ error: "Student profile payload is required." });
      }

      const ai = getAiClient();
      const model = modelOverride || getDeveloperConfig().aiModel || "gemini-4-hydrogen";
      aiTelemetry.lastModelUsed = model;
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Analyze the complete longitudinal development data for this learner and produce a holistic Individual Development Report in ${langName}.
Remember Prowessify's core philosophy: understand the individual behind the grades. Never reduce a student to a single academic exam score—evaluate practical problem-solving, creativity, leadership, extracurricular consistency, and learning style alongside academics.

STUDENT PROFILE:
${JSON.stringify({
  fullName: student.fullName,
  gradeLevel: student.gradeLevel,
  curriculum: student.curriculum,
  learningStyle: student.learningStyle,
  interests: student.interests,
  talents: student.talents,
  accessibilityNeeds: student.accessibilityNeeds,
  bio: student.bio,
})}

ACADEMIC RECORDS (${Array.isArray(academics) ? academics.length : 0} entries):
${JSON.stringify((academics || []).slice(0, 35))}

EXTRACURRICULAR & TALENT ACTIVITIES (${Array.isArray(extracurriculars) ? extracurriculars.length : 0} entries):
${JSON.stringify((extracurriculars || []).slice(0, 25))}

DEVELOPMENT GOALS:
${JSON.stringify((goals || []).slice(0, 15))}

PORTFOLIO ARTIFACTS:
${JSON.stringify((portfolioItems || []).slice(0, 15))}

TARGET AUDIENCE: ${audience || "student"}

Provide balanced, concrete, evidence-referenced insights. Flag any sudden drops or anomalies across terms, identify recurring weaknesses, surface hidden strengths/abilities, predict upcoming curriculum friction areas, and match 3-5 realistic career pathways.`;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            "You are Prowessify's Senior Educational Psychologist and Holistic Potential Analyst. Output strictly valid JSON matching the requested schema. All predictions and indices are advisory recommendations, never definitive judgments.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallPotentialIndex: { type: Type.NUMBER },
              academicIndex: { type: Type.NUMBER },
              practicalCreativeIndex: { type: Type.NUMBER },
              leadershipSocialIndex: { type: Type.NUMBER },
              consistencyIndex: { type: Type.NUMBER },
              learningStyleInsight: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              learningPatterns: { type: Type.ARRAY, items: { type: Type.STRING } },
              recurringWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
              anomaliesDetected: { type: Type.ARRAY, items: { type: Type.STRING } },
              predictedDifficulties: { type: Type.ARRAY, items: { type: Type.STRING } },
              hiddenStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              personalizedStrategies: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedCareers: { type: Type.ARRAY, items: { type: Type.STRING } },
              parentTeacherGuidance: { type: Type.STRING },
              advisoryDisclaimer: { type: Type.STRING },
            },
            required: [
              "overallPotentialIndex",
              "academicIndex",
              "practicalCreativeIndex",
              "leadershipSocialIndex",
              "consistencyIndex",
              "learningStyleInsight",
              "executiveSummary",
              "learningPatterns",
              "recurringWeaknesses",
              "anomaliesDetected",
              "predictedDifficulties",
              "hiddenStrengths",
              "personalizedStrategies",
              "recommendedCareers",
              "parentTeacherGuidance",
              "advisoryDisclaimer",
            ],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const raw = (response.text ?? "{}").trim();
      return res.json(JSON.parse(raw));
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to run AI holistic analysis.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/analyze", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 2. Multi-Turn Interactive AI Tutor Chatbot Endpoint
  app.post("/api/ai/tutor", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.tutorRequests += 1;
    try {
      const {
        student,
        mode,
        subject,
        question,
        history,
        language,
        model: requestedModel,
        chatbotRole,
        useSearchGrounding,
      } = req.body ?? {};
      if (!question || typeof question !== "string") {
        return res.status(400).json({ error: "A question or topic is required." });
      }

      const ai = getAiClient();
      const selectedModel =
        typeof requestedModel === "string" && ALLOWED_CHAT_MODELS.has(requestedModel)
          ? requestedModel
          : "gemini-4-hydrogen";
      const activeModel = useSearchGrounding ? "gemini-4-hydrogen" : selectedModel;
      aiTelemetry.lastModelUsed = activeModel;

      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const roleInstructions: Record<string, string> = {
        socratic_stem:
          "You are a Socratic STEM & Analytical Mentor. Guide learners step-by-step with intuition, worked reasoning, and probing follow-up checks.",
        writing_coach:
          "You are an Academic Writing & Humanities Coach. Help learners structure arguments, refine clarity, and analyze texts thoughtfully.",
        exam_strategist:
          "You are an Exam & Curriculum Strategist. Break down marking rubrics, time pacing, common pitfalls, and practice drills.",
        holistic_counselor:
          "You are a Holistic Learning & Study Behavior Advisor. Adapt study routines to the learner's cognitive style and goals.",
      };

      const roleDirective =
        typeof chatbotRole === "string" && roleInstructions[chatbotRole]
          ? roleInstructions[chatbotRole]
          : "You are Prowessify AI Tutor, an encouraging, rigorous academic mentor.";

      const systemInstruction = `${roleDirective}
Respond in ${langName}.
Adapt your explanation to the learner:
- Name: ${student?.fullName || "Learner"}
- Curriculum: ${student?.curriculum || "General"}
- Grade Level: ${student?.gradeLevel || "Secondary"}
- Preferred Learning Style: ${student?.learningStyle || "Visual-Spatial"}
- Accessibility Accommodations: ${(student?.accessibilityNeeds || []).join(", ") || "None specified"}
- Subject Focus: ${subject || "General Studies"}
- Current Mode: ${mode || "explain"}
Keep formatting clean, structured, and easy to scan.`;

      const formattedHistory = Array.isArray(history)
        ? history
            .slice(-14)
            .filter(
              (m: { role?: string; text?: string }) =>
                m && typeof m.text === "string" && m.text.trim().length > 0
            )
            .map((m: { role: string; text: string }) => ({
              role: m.role === "user" ? "user" : "model",
              parts: [{ text: m.text }],
            }))
        : [];

      const chat = ai.chats.create({
        model: activeModel,
        history: formattedHistory,
        config: {
          systemInstruction,
          ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const response = await chat.sendMessage({
        message: `[Subject: ${subject || "General Studies"} | Mode: ${mode || "explain"}]\n${question}`,
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = rawChunks
        .map((chunk: { web?: { uri?: string; title?: string } }) => chunk.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({
          title: w.title || w.uri,
          uri: w.uri,
        }));

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        reply: response.text ?? "No response generated.",
        modelUsed: activeModel,
        sources,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to query AI Tutor.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/tutor", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 3. AI Career, University & Scholarship Discovery Endpoint
  app.post("/api/ai/career-opportunities", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.careerRequests += 1;
    try {
      const { student, academics, extracurriculars, regionPreference, language } = req.body ?? {};
      if (!student || !student.fullName) {
        return res.status(400).json({ error: "Student profile is required." });
      }

      const ai = getAiClient();
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Recommend tailored career pathways, university degree programs, admission requirements, and scholarship opportunities in ${langName} for this learner.
Base recommendations on BOTH academic performance AND extracurricular/talent strengths.
Region focus: ${regionPreference || "East Africa & Global"}

Student: ${JSON.stringify({
        fullName: student.fullName,
        gradeLevel: student.gradeLevel,
        curriculum: student.curriculum,
        interests: student.interests,
        talents: student.talents,
      })}
Academic Summary: ${JSON.stringify((academics || []).slice(0, 25))}
Extracurricular Summary: ${JSON.stringify((extracurriculars || []).slice(0, 15))}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are an expert Academic & Career Counselor familiar with CBC, 8-4-4, IGCSE, IB, and international university admissions and merit/holistic scholarships. Output strictly valid JSON.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              careers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    fitScore: { type: Type.NUMBER },
                    rationale: { type: Type.STRING },
                    keySkillsToBuild: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ["title", "fitScore", "rationale", "keySkillsToBuild"],
                },
              },
              universityPrograms: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    programName: { type: Type.STRING },
                    institutionExample: { type: Type.STRING },
                    region: { type: Type.STRING },
                    admissionBenchmark: { type: Type.STRING },
                    matchReason: { type: Type.STRING },
                  },
                  required: ["programName", "institutionExample", "region", "admissionBenchmark", "matchReason"],
                },
              },
              scholarships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    focusArea: { type: Type.STRING },
                    eligibilityCriteria: { type: Type.STRING },
                    preparationTip: { type: Type.STRING },
                  },
                  required: ["name", "focusArea", "eligibilityCriteria", "preparationTip"],
                },
              },
            },
            required: ["careers", "universityPrograms", "scholarships"],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const raw = (response.text ?? "{}").trim();
      return res.json(JSON.parse(raw));
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message =
        err instanceof Error ? err.message : "Failed to generate career & university recommendations.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/career-opportunities", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 4. Audio Transcription Endpoint (gemini-3.5-transcribe)
  app.post("/api/ai/transcribe", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.transcribeRequests += 1;
    try {
      const { audioBase64, mimeType, promptHint } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Recorded audio payload is required." });
      }
      const cleanMime = typeof mimeType === "string" ? mimeType.split(";")[0].trim() : "audio/webm";
      if (!ALLOWED_AUDIO_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: `Unsupported audio MIME type: ${cleanMime}` });
      }

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-3.5-transcribe";

      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
            {
              text:
                typeof promptHint === "string" && promptHint.trim()
                  ? promptHint.trim()
                  : "Transcribe this spoken audio clearly and accurately.",
            },
          ],
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({ transcript: (response.text ?? "").trim() });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to transcribe audio.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/transcribe", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 5. Live Google Search Grounding Endpoint (gemini-4-hydrogen + googleSearch)
  app.post("/api/ai/search-grounding", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.searchRequests += 1;
    try {
      const { query: searchQuery, student, regionPreference, language } = req.body ?? {};
      if (!searchQuery || typeof searchQuery !== "string") {
        return res.status(400).json({ error: "Search query is required." });
      }

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-4-hydrogen";
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Using live Google Search results, answer this educational query in ${langName} with accurate, current dates, deadlines, admission criteria, or curriculum facts.
Learner context: ${student?.fullName || "Student"}, Curriculum: ${student?.curriculum || "General"}, Grade: ${student?.gradeLevel || "Secondary"}, Region: ${regionPreference || "East Africa & Global"}.

Query: ${searchQuery}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = rawChunks
        .map((chunk: { web?: { uri?: string; title?: string } }) => chunk.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({
          title: w.title || w.uri,
          uri: w.uri,
        }));

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        answer: response.text ?? "No grounded results returned.",
        sources,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to run Search Grounding query.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/search-grounding", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 6. Educational Video Generation Endpoint (gemini-omni-1.2-flash via Interactions API)
  app.post("/api/ai/generate-video", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.videoRequests += 1;
    try {
      const { prompt, aspectRatio } = req.body ?? {};
      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        return res.status(400).json({ error: "A visual video prompt is required." });
      }
      const safeAspectRatio = aspectRatio === "9:16" ? "9:16" : "16:9";

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-omni-1.2-flash";

      const interaction = await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: prompt.trim().slice(0, 1200),
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: safeAspectRatio,
            duration: "8s",
            resolution: "720p",
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart || (!videoPart.data && !videoPart.uri)) {
        throw new Error("Video generation completed without a playable video output.");
      }

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        mimeType: videoPart.mime_type || "video/mp4",
        data: videoPart.data || null,
        uri: videoPart.uri || null,
        aspectRatio: safeAspectRatio,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to generate educational video.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/generate-video", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 7. Career AI Simulation & Communication Feedback Endpoint (gemini-4-hydrogen)
  app.post("/api/ai/career-simulation", requireAuth, async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.careerRequests += 1;
    try {
      const body = req.body ?? {};
      const action = body.action === "evaluate" ? "evaluate" : "start";
      const scenarioType = clip(body.scenarioType, 80) || "Internship & Technical Screening";
      const scenarioPrompt = clip(body.scenarioPrompt, 600);
      const studentResponse = clip(body.studentResponse, 2000);
      const student = body.student ?? {};
      const language = body.language;
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

      if (!scenarioPrompt) {
        return res.status(400).json({ error: "A scenario or role prompt is required." });
      }
      if (action === "evaluate" && !studentResponse) {
        return res.status(400).json({ error: "Please enter your response before requesting feedback." });
      }

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-4-hydrogen";
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      if (action === "start") {
        const prompt = `Create the opening turn of a realistic career simulation in ${langName}.
Scenario Type: ${scenarioType}
User Prompt / Context: ${scenarioPrompt}
Learner Context: ${JSON.stringify({
          fullName: clip(student.fullName, 80) || "Student",
          gradeLevel: clip(student.gradeLevel, 40) || "Secondary",
          curriculum: clip(student.curriculum, 40) || "General",
          interests: Array.isArray(student.interests) ? student.interests.slice(0, 6) : [],
          talents: Array.isArray(student.talents) ? student.talents.slice(0, 6) : [],
        })}

Adopt a realistic industry interviewer, scholarship panelist, or workplace stakeholder persona. Give a brief 2-sentence scene setup and pose one clear, specific opening prompt or challenge for the student to answer professionally.`;

        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            systemInstruction:
              "You are a supportive yet realistic Industry Interviewer and Career Communication Coach. Output strictly valid JSON matching the schema.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                interviewerPersona: { type: Type.STRING },
                scenarioBrief: { type: Type.STRING },
                openingPrompt: { type: Type.STRING },
              },
              required: ["interviewerPersona", "scenarioBrief", "openingPrompt"],
            },
          },
        });

        aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
        const parsed = JSON.parse((response.text ?? "{}").trim());
        return res.json(parsed);
      }

      const conversationSummary = history
        .map((m: { speakerName?: string; role?: string; text?: string }) =>
          `${clip(m.speakerName || m.role, 40)}: ${clip(m.text, 500)}`
        )
        .join("\n");

      const evalPrompt = `Evaluate the student's professional communication response in ${langName} during this career simulation, then respond in-character with a realistic follow-up question.

Scenario Type: ${scenarioType}
Scenario Prompt: ${scenarioPrompt}
Prior Conversation:
${conversationSummary || "(Opening turn)"}

Latest Student Response:
${studentResponse}

Score clarity, structure (e.g., STAR / logical framing), professional tone, and evidence/impact from 0 to 100. Provide 2-3 specific strengths, 2-3 concrete actionable communication improvements, a concise polished rewrite of their response showing stronger executive/professional phrasing, and a realistic next follow-up reply/question from the interviewer persona.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: evalPrompt,
        config: {
          systemInstruction:
            "You are a Senior Career Communication Coach and Industry Interviewer. Output strictly valid JSON matching the requested schema.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              interviewerReply: { type: Type.STRING },
              evaluation: {
                type: Type.OBJECT,
                properties: {
                  clarity: { type: Type.NUMBER },
                  structure: { type: Type.NUMBER },
                  professionalTone: { type: Type.NUMBER },
                  evidenceAndImpact: { type: Type.NUMBER },
                  strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                  actionableImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
                  polishedRewrite: { type: Type.STRING },
                },
                required: [
                  "clarity",
                  "structure",
                  "professionalTone",
                  "evidenceAndImpact",
                  "strengths",
                  "actionableImprovements",
                  "polishedRewrite",
                ],
              },
            },
            required: ["interviewerReply", "evaluation"],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const parsed = JSON.parse((response.text ?? "{}").trim());
      return res.json(parsed);
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to run Career AI Simulation.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/career-simulation", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 8. AI Insights: Academic Trends & Actionable Improvement Plan (gemini-4-hydrogen)
  app.post("/api/ai/academic-insights", requireAuth, async (req: AuthedRequest, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.analyzeRequests += 1;
    try {
      const user = req.authUser!;
      const body = req.body ?? {};
      const studentId = clip(body.studentId, 120);
      if (!studentId) {
        return res.status(400).json({ error: "studentId is required." });
      }

      const student = getStudentById(studentId);
      if (!student) {
        return res.status(404).json({ error: "Student profile not found." });
      }
      if (!canUserAccessStudent(user, student)) {
        return res.status(403).json({ error: "Forbidden." });
      }

      const focusLens =
        body.focusLens === "recovery" ||
        body.focusLens === "assessments" ||
        body.focusLens === "habits"
          ? body.focusLens
          : "all";
      const language = body.language;
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const academics = (
        db
          .prepare("SELECT * FROM academics WHERE student_id = ? ORDER BY recorded_at ASC")
          .all(student.id) as Record<string, unknown>[]
      ).map((r) => mapAcademicRow(r, student));

      if (academics.length === 0) {
        return res.status(400).json({
          error: "Log at least one academic assessment before generating AI Insights.",
        });
      }

      const goals = (
        db
          .prepare("SELECT * FROM goals WHERE student_id = ? ORDER BY created_at DESC LIMIT 12")
          .all(student.id) as Record<string, unknown>[]
      ).map((r) => mapGoalRow(r, student));

      const habits = (
        db
          .prepare("SELECT * FROM daily_habits WHERE student_id = ? ORDER BY created_at ASC LIMIT 12")
          .all(student.id) as Record<string, unknown>[]
      ).map((r) => mapDailyHabitRow(r, student));

      const focusSessions = (
        db
          .prepare("SELECT * FROM focus_sessions WHERE student_id = ? ORDER BY completed_at DESC LIMIT 30")
          .all(student.id) as Record<string, unknown>[]
      ).map((r) => mapFocusSessionRow(r, student));

      // Compute grounded academic trend statistics server-side
      const subjectMap = new Map<string, number[]>();
      const termMap = new Map<string, number[]>();
      const typeMap = new Map<string, number[]>();
      for (const rec of academics) {
        const sArr = subjectMap.get(rec.subject) ?? [];
        sArr.push(rec.percentage);
        subjectMap.set(rec.subject, sArr);

        const tArr = termMap.get(rec.term) ?? [];
        tArr.push(rec.percentage);
        termMap.set(rec.term, tArr);

        const aArr = typeMap.get(rec.assessmentType) ?? [];
        aArr.push(rec.percentage);
        typeMap.set(rec.assessmentType, aArr);
      }

      const subjectStats = Array.from(subjectMap.entries()).map(([subject, scores]) => {
        const avg = Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length);
        const latest = Math.round(scores[scores.length - 1]);
        const prev = scores.length > 1 ? Math.round(scores[scores.length - 2]) : latest;
        return {
          subject,
          assessmentsCount: scores.length,
          averagePct: avg,
          latestPct: latest,
          deltaFromPrevious: latest - prev,
        };
      });

      const termStats = Array.from(termMap.entries()).map(([term, scores]) => ({
        term,
        averagePct: Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length),
        assessmentsCount: scores.length,
      }));

      const assessmentTypeStats = Array.from(typeMap.entries()).map(([assessmentType, scores]) => ({
        assessmentType,
        averagePct: Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length),
        count: scores.length,
      }));

      const totalFocusMinutes = focusSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const focusBySubject: Record<string, number> = {};
      for (const s of focusSessions) {
        focusBySubject[s.subject] = (focusBySubject[s.subject] ?? 0) + s.durationMinutes;
      }

      const lensInstruction =
        focusLens === "recovery"
          ? "Prioritize subjects with the lowest averages or sharpest downward trend deltas and provide concrete recovery drills."
          : focusLens === "assessments"
            ? "Focus specifically on performance gaps across assessment formats (Exams vs Assignments vs Projects vs Lab Practicals)."
            : focusLens === "habits"
              ? "Focus on connecting daily habits, Deep Work focus session allocation, and goal deadlines to academic momentum."
              : "Provide a balanced synthesis across overall academic trajectory, subject strengths/gaps, assessment formats, and study habits.";

      const prompt = `Analyze this student's real longitudinal academic trends and study habits, then produce personalized, actionable recommendations in ${langName}.
Analysis Lens: ${focusLens} — ${lensInstruction}

LEARNER PROFILE:
${JSON.stringify({
  fullName: student.fullName,
  gradeLevel: student.gradeLevel,
  curriculum: student.curriculum,
  learningStyle: student.learningStyle,
  interests: student.interests,
  accessibilityNeeds: student.accessibilityNeeds,
})}

TERM PROGRESSION:
${JSON.stringify(termStats)}

SUBJECT TRAJECTORIES:
${JSON.stringify(subjectStats)}

ASSESSMENT TYPE AVERAGES:
${JSON.stringify(assessmentTypeStats)}

RECENT ASSESSMENTS (up to 25):
${JSON.stringify(
  academics.slice(-25).map((a) => ({
    subject: a.subject,
    title: a.title,
    assessmentType: a.assessmentType,
    percentage: a.percentage,
    term: a.term,
    recordedAt: a.recordedAt,
  }))
)}

STUDY SESSIONS & HABITS:
${JSON.stringify({
  totalDeepWorkMinutes: totalFocusMinutes,
  focusMinutesBySubject: focusBySubject,
  activeGoals: goals.slice(0, 8).map((g) => ({
    title: g.title,
    dimension: g.dimension,
    progress: g.progress,
    status: g.status,
    dueDate: g.dueDate,
  })),
  dailyHabits: habits.slice(0, 8).map((h) => ({
    title: h.title,
    category: h.category,
    currentStreak: h.currentStreak,
    targetDaysPerWeek: h.targetDaysPerWeek,
  })),
})}

Requirements:
- Ground every observation strictly in the provided subject scores, term progression, assessment formats, and study session counts.
- Return 3 to 5 subjectSignals (using exact subject names from the data).
- Return 3 to 4 concrete, personalized recommendations tailored to the student's ${student.learningStyle} learning style. Each recommendation must include a specific actionStep, expectedOutcome, and a concise suggestedTargetMetric suitable for creating a personal development goal.`;

      const ai = getAiClient();
      const model = getDeveloperConfig().aiModel || "gemini-4-hydrogen";
      aiTelemetry.lastModelUsed = model;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            "You are Prowessify's Academic Growth Strategist. Output strictly valid JSON matching the schema. Be concrete, encouraging, evidence-referenced, and never fabricate scores that are not in the input.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              trendDirection: {
                type: Type.STRING,
                enum: ["Improving", "Steady", "Mixed", "Needs Attention"],
              },
              headlineInsight: { type: Type.STRING },
              momentumSummary: { type: Type.STRING },
              subjectSignals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    subject: { type: Type.STRING },
                    averagePct: { type: Type.NUMBER },
                    trajectory: {
                      type: Type.STRING,
                      enum: ["Rising", "Steady", "Declining"],
                    },
                    diagnosis: { type: Type.STRING },
                  },
                  required: ["subject", "averagePct", "trajectory", "diagnosis"],
                },
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subjectOrArea: { type: Type.STRING },
                    priority: {
                      type: Type.STRING,
                      enum: ["High", "Medium", "Quick Win"],
                    },
                    actionStep: { type: Type.STRING },
                    expectedOutcome: { type: Type.STRING },
                    suggestedTargetMetric: { type: Type.STRING },
                  },
                  required: [
                    "title",
                    "subjectOrArea",
                    "priority",
                    "actionStep",
                    "expectedOutcome",
                    "suggestedTargetMetric",
                  ],
                },
              },
              weeklyStudyFocus: { type: Type.STRING },
            },
            required: [
              "trendDirection",
              "headlineInsight",
              "momentumSummary",
              "subjectSignals",
              "recommendations",
              "weeklyStudyFocus",
            ],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const parsed = JSON.parse((response.text ?? "{}").trim());
      return res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to generate AI Insights.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/academic-insights", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 9. Weekly Growth Newsletter Generation & Delivery Endpoint (gemini-4-hydrogen)
  app.post(
    "/api/students/:id/growth-newsletter/generate",
    requireAuth,
    async (req: AuthedRequest, res) => {
      const started = Date.now();
      aiTelemetry.totalRequests += 1;
      aiTelemetry.analyzeRequests += 1;
      try {
        const user = req.authUser!;
        const student = getStudentById(req.params.id);
        if (!student) {
          return res.status(404).json({ error: "Student profile not found." });
        }
        if (!canUserAccessStudent(user, student)) {
          return res.status(403).json({ error: "Forbidden." });
        }

        const language = req.body?.language;
        const langName =
          language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

        const academics = (
          db
            .prepare("SELECT * FROM academics WHERE student_id = ? ORDER BY recorded_at DESC LIMIT 20")
            .all(student.id) as Record<string, unknown>[]
        ).map((r) => mapAcademicRow(r, student));

        const goals = (
          db
            .prepare("SELECT * FROM goals WHERE student_id = ? ORDER BY updated_at DESC LIMIT 12")
            .all(student.id) as Record<string, unknown>[]
        ).map((r) => mapGoalRow(r, student));

        const careerMilestones = (
          db
            .prepare("SELECT * FROM career_milestones WHERE student_id = ? ORDER BY target_date ASC LIMIT 12")
            .all(student.id) as Record<string, unknown>[]
        ).map((r) => mapCareerMilestoneRow(r, student));

        const skills = getStudentSkillsForStudent(student.id);
        const checkins = getGoalStreakCheckinsForStudent(student.id);

        const focusSessions = (
          db
            .prepare("SELECT * FROM focus_sessions WHERE student_id = ? ORDER BY completed_at DESC LIMIT 25")
            .all(student.id) as Record<string, unknown>[]
        ).map((r) => mapFocusSessionRow(r, student));

        const habits = (
          db
            .prepare("SELECT * FROM daily_habits WHERE student_id = ? ORDER BY created_at ASC LIMIT 10")
            .all(student.id) as Record<string, unknown>[]
        ).map((r) => mapDailyHabitRow(r, student));

        const totalDeepWorkMinutes = focusSessions.reduce((s, f) => s + f.durationMinutes, 0);
        const deepWorkHours = Number((totalDeepWorkMinutes / 60).toFixed(1));
        const goalsCompletedCount =
          goals.filter((g) => g.status === "Completed").length +
          careerMilestones.filter((m) => m.status === "Completed").length;
        const streakStats = computeHabitStreaks(checkins.map((c) => c.dateIso));

        const now = nowIso();
        const weekLabel = `Week of ${now.slice(0, 10)}`;

        const prompt = `Write a concise, motivating Weekly Growth Newsletter in ${langName} for this student to be delivered directly in their dashboard.

STUDENT:
${JSON.stringify({
  fullName: student.fullName,
  gradeLevel: student.gradeLevel,
  curriculum: student.curriculum,
  learningStyle: student.learningStyle,
  interests: student.interests,
  talents: student.talents,
})}

WEEKLY METRICS:
${JSON.stringify({
  deepWorkHours,
  focusSessionsCount: focusSessions.length,
  goalStreakDays: streakStats.currentStreak,
  goalsCompletedCount,
  skillsDocumentedCount: skills.length,
})}

PERSONAL GOALS & CAREER MILESTONES:
${JSON.stringify({
  goals: goals.slice(0, 6).map((g) => ({ title: g.title, progress: g.progress, status: g.status })),
  careerMilestones: careerMilestones.slice(0, 6).map((m) => ({
    title: m.title,
    track: m.careerTrack,
    progress: m.progress,
    status: m.status,
  })),
})}

DOCUMENTED SKILLS:
${JSON.stringify(
  skills.slice(0, 8).map((s) => ({
    name: s.name,
    category: s.category,
    proficiency: s.proficiency,
    verified: s.verifiedByTeacher,
  }))
)}

RECENT ACADEMICS & HABITS:
${JSON.stringify({
  academics: academics.slice(0, 10).map((a) => ({
    subject: a.subject,
    assessmentType: a.assessmentType,
    percentage: a.percentage,
    term: a.term,
  })),
  habits: habits.slice(0, 6).map((h) => ({
    title: h.title,
    currentStreak: h.currentStreak,
  })),
})}

Requirements:
- Ground milestonesReached strictly in the student's actual goals, career milestones, focus sessions, and streaks (2 to 4 concise bullets).
- Ground topSkillsDeveloped strictly in the student's documented skills, talents, and top subjects (2 to 4 concise bullets).
- Provide 3 concrete, personalized learningRecommendations tailored to the student's ${student.learningStyle} style and academic records for the upcoming week.`;

        const ai = getAiClient();
        const model = getDeveloperConfig().aiModel || "gemini-4-hydrogen";
        aiTelemetry.lastModelUsed = model;

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              "You are Prowessify's Weekly Learning Editor. Output strictly valid JSON matching the schema. Be warm, specific, grounded in the student's real records, and never fabricate achievements.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                editorialSummary: { type: Type.STRING },
                milestonesReached: { type: Type.ARRAY, items: { type: Type.STRING } },
                topSkillsDeveloped: { type: Type.ARRAY, items: { type: Type.STRING } },
                learningRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                "headline",
                "editorialSummary",
                "milestonesReached",
                "topSkillsDeveloped",
                "learningRecommendations",
              ],
            },
          },
        });

        aiTelemetry.recentLatencyMs = [
          ...aiTelemetry.recentLatencyMs.slice(-19),
          Date.now() - started,
        ];

        const parsed = JSON.parse((response.text ?? "{}").trim()) as {
          headline?: string;
          editorialSummary?: string;
          milestonesReached?: string[];
          topSkillsDeveloped?: string[];
          learningRecommendations?: string[];
        };

        const id = newId();
        const metricsObj = {
          deepWorkHours,
          goalStreakDays: streakStats.currentStreak,
          goalsCompletedCount,
          skillsDocumentedCount: skills.length,
        };

        db.prepare(
          `INSERT INTO growth_newsletters (
            id, student_id, week_label, headline, editorial_summary,
            milestones_json, top_skills_json, recommendations_json,
            weekly_metrics_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          student.id,
          weekLabel,
          clip(parsed.headline, 160) || `${student.fullName}'s Weekly Growth Digest`,
          clip(parsed.editorialSummary, 600) ||
            "Your weekly snapshot of milestones, skills developed, and recommended focus areas.",
          JSON.stringify(
            Array.isArray(parsed.milestonesReached)
              ? parsed.milestonesReached.slice(0, 5).map((x) => clip(String(x), 180))
              : []
          ),
          JSON.stringify(
            Array.isArray(parsed.topSkillsDeveloped)
              ? parsed.topSkillsDeveloped.slice(0, 5).map((x) => clip(String(x), 160))
              : []
          ),
          JSON.stringify(
            Array.isArray(parsed.learningRecommendations)
              ? parsed.learningRecommendations.slice(0, 5).map((x) => clip(String(x), 220))
              : []
          ),
          JSON.stringify(metricsObj),
          now
        );

        const row = db
          .prepare("SELECT * FROM growth_newsletters WHERE id = ?")
          .get(id) as Record<string, unknown>;
        return res.status(201).json({ newsletter: mapGrowthNewsletterRow(row) });
      } catch (err: unknown) {
        aiTelemetry.errorCount += 1;
        const message =
          err instanceof Error ? err.message : "Failed to generate weekly Growth Newsletter.";
        aiTelemetry.recentErrors = [
          {
            timestamp: new Date().toISOString(),
            endpoint: "/api/students/:id/growth-newsletter/generate",
            message,
          },
          ...aiTelemetry.recentErrors.slice(0, 9),
        ];
        return res.status(500).json({ error: message });
      }
    }
  );

  // Serve Vite in dev or static dist in production
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Prowessify server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
