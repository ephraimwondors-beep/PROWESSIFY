import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { DatabaseSync } from "node:sqlite";
import {
  BLUEPRINT_LIMITS,
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type AcademicRecord,
  type AccessibilityMode,
  type AccountStatus,
  type AiDevelopmentReport,
  type AuditLog,
  type CommunicationMessage,
  type CurriculumSystem,
  type DevelopmentGoal,
  type ExtracurricularActivity,
  type Institution,
  type InterventionFeedback,
  type LearningResource,
  type LearningStyleType,
  type PortfolioItem,
  type StudentProfile,
  type SupportedLanguage,
  type SystemConfig,
  type TeacherLevel,
  type UserAccount,
  type UserRole,
  type VerificationStatus,
} from "../src/types/prowessify.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

export const PLATFORM_OWNER_EMAIL = "ephraimwondors@gmail.com";

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(ROOT_DIR, configured);
  }
  return path.resolve(ROOT_DIR, "data", "prowessify.db");
}

const dbPath = resolveDatabasePath();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active',
  verification_status TEXT NOT NULL DEFAULT 'verified',
  institution_id TEXT DEFAULT '',
  institution_name TEXT DEFAULT '',
  teacher_level INTEGER,
  teacher_designation TEXT DEFAULT '',
  department TEXT DEFAULT '',
  assigned_class TEXT DEFAULT '',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  phone TEXT DEFAULT '',
  country TEXT DEFAULT 'Kenya',
  date_of_birth TEXT DEFAULT '',
  educational_level TEXT DEFAULT '',
  class_grade TEXT DEFAULT '',
  student_id_number TEXT DEFAULT '',
  linked_student_hint TEXT DEFAULT '',
  teaching_subjects TEXT DEFAULT '',
  qualifications TEXT DEFAULT '',
  admin_position TEXT DEFAULT '',
  school_registration_code TEXT DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'en',
  accessibility_mode TEXT NOT NULL DEFAULT 'standard',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  region TEXT NOT NULL,
  country TEXT DEFAULT 'Kenya',
  school_code TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  departments_json TEXT NOT NULL DEFAULT '[]',
  classes_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  full_name TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  learning_style TEXT NOT NULL,
  institution_id TEXT DEFAULT '',
  institution_name TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  interests_json TEXT NOT NULL DEFAULT '[]',
  talents_json TEXT NOT NULL DEFAULT '[]',
  accessibility_needs_json TEXT NOT NULL DEFAULT '[]',
  parental_consent_verified INTEGER NOT NULL DEFAULT 0,
  xp_points INTEGER NOT NULL DEFAULT 0,
  streak_days INTEGER NOT NULL DEFAULT 1,
  earned_milestones_json TEXT NOT NULL DEFAULT '[]',
  link_code TEXT NOT NULL UNIQUE,
  last_link_code_used TEXT DEFAULT '',
  linked_parent_uids_json TEXT NOT NULL DEFAULT '[]',
  linked_teacher_uids_json TEXT NOT NULL DEFAULT '[]',
  cohort_tag TEXT DEFAULT '',
  attendance_rate INTEGER NOT NULL DEFAULT 96,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS link_codes (
  code TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS academics (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  assessment_type TEXT NOT NULL,
  curriculum_system TEXT NOT NULL,
  competency_band TEXT NOT NULL,
  score REAL NOT NULL,
  max_score REAL NOT NULL,
  percentage INTEGER NOT NULL,
  term TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  entered_by_uid TEXT NOT NULL,
  entered_by_role TEXT NOT NULL,
  verified_by_teacher INTEGER NOT NULL DEFAULT 0,
  teacher_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS extracurriculars (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  role TEXT NOT NULL,
  achievement_level TEXT NOT NULL,
  hours_per_week REAL NOT NULL DEFAULT 0,
  consistency_score INTEGER NOT NULL DEFAULT 7,
  evidence_note TEXT DEFAULT '',
  evidence_url TEXT DEFAULT '',
  date_achieved TEXT NOT NULL,
  endorsed_by_teacher INTEGER NOT NULL DEFAULT 0,
  entered_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  dimension TEXT NOT NULL,
  target_metric TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active',
  due_date TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS portfolio_items (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  item_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  skills_demonstrated_json TEXT NOT NULL DEFAULT '[]',
  artifact_url TEXT DEFAULT '',
  issued_by TEXT NOT NULL,
  date_completed TEXT NOT NULL,
  verified_by_institution INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  intervention_title TEXT NOT NULL,
  effectiveness_rating INTEGER NOT NULL,
  outcome_summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  generated_by_uid TEXT NOT NULL,
  audience TEXT NOT NULL,
  overall_potential_index INTEGER NOT NULL,
  academic_index INTEGER NOT NULL,
  practical_creative_index INTEGER NOT NULL,
  leadership_social_index INTEGER NOT NULL,
  consistency_index INTEGER NOT NULL,
  learning_style_insight TEXT DEFAULT '',
  executive_summary TEXT NOT NULL,
  learning_patterns_json TEXT NOT NULL DEFAULT '[]',
  recurring_weaknesses_json TEXT NOT NULL DEFAULT '[]',
  anomalies_detected_json TEXT NOT NULL DEFAULT '[]',
  predicted_difficulties_json TEXT NOT NULL DEFAULT '[]',
  hidden_strengths_json TEXT NOT NULL DEFAULT '[]',
  personalized_strategies_json TEXT NOT NULL DEFAULT '[]',
  recommended_careers_json TEXT NOT NULL DEFAULT '[]',
  parent_teacher_guidance TEXT NOT NULL,
  advisory_disclaimer TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  grade_band TEXT NOT NULL,
  summary TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  offline_ready INTEGER NOT NULL DEFAULT 1,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_institution ON users(institution_id);
CREATE INDEX IF NOT EXISTS idx_students_owner ON students(owner_uid);
CREATE INDEX IF NOT EXISTS idx_students_institution ON students(institution_id);
CREATE INDEX IF NOT EXISTS idx_academics_student ON academics(student_id);
CREATE INDEX IF NOT EXISTS idx_extracurriculars_student ON extracurriculars(student_id);
CREATE INDEX IF NOT EXISTS idx_goals_student ON goals(student_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_student ON portfolio_items(student_id);
CREATE INDEX IF NOT EXISTS idx_messages_student ON messages(student_id);
CREATE INDEX IF NOT EXISTS idx_feedback_student ON feedback(student_id);
CREATE INDEX IF NOT EXISTS idx_ai_reports_student ON ai_reports(student_id);
`);

export function clip(value: string | undefined | null, max: number): string {
  return (value ?? "").trim().slice(0, max);
}

export function sanitizeHttpUrl(rawUrl: string | undefined | null): string {
  const trimmed = (rawUrl ?? "").trim().slice(0, BLUEPRINT_LIMITS.URL_MAX);
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function hashSecret(secretValue: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(secretValue, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecret(secretValue: string, storedHash: string | undefined): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, hexHash] = storedHash.split(":");
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(secretValue, salt, 64);
  const storedBuf = Buffer.from(hexHash, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function getOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  const existing = db
    .prepare("SELECT value_json FROM system_config WHERE key = ?")
    .get("internalSessionSecret") as { value_json?: string } | undefined;
  if (existing?.value_json) {
    try {
      const parsed = JSON.parse(existing.value_json) as { secret?: string };
      if (parsed.secret) return parsed.secret;
    } catch {
      // regenerate
    }
  }
  const secret = crypto.randomBytes(32).toString("hex");
  db.prepare(
    "INSERT OR REPLACE INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)"
  ).run("internalSessionSecret", JSON.stringify({ secret }), nowIso());
  return secret;
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function generateLinkCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return `PRW-${suffix}`;
}

export function mapUserRow(row: Record<string, unknown>): UserAccount {
  return {
    uid: String(row.uid),
    email: String(row.email),
    displayName: String(row.display_name),
    role: String(row.role) as UserRole,
    accountStatus: String(row.account_status) as AccountStatus,
    verificationStatus: String(row.verification_status) as VerificationStatus,
    institutionId: String(row.institution_id || ""),
    institutionName: String(row.institution_name || ""),
    teacherLevel:
      row.teacher_level !== null && row.teacher_level !== undefined
        ? (Number(row.teacher_level) as TeacherLevel)
        : undefined,
    teacherDesignation: String(row.teacher_designation || ""),
    department: String(row.department || ""),
    assignedClass: String(row.assigned_class || ""),
    permissions: parseJsonArray(row.permissions_json),
    phone: String(row.phone || ""),
    country: String(row.country || "Kenya"),
    dateOfBirth: String(row.date_of_birth || ""),
    educationalLevel: String(row.educational_level || ""),
    classGrade: String(row.class_grade || ""),
    studentIdNumber: String(row.student_id_number || ""),
    linkedStudentHint: String(row.linked_student_hint || ""),
    teachingSubjects: String(row.teaching_subjects || ""),
    qualifications: String(row.qualifications || ""),
    adminPosition: String(row.admin_position || ""),
    schoolRegistrationCode: String(row.school_registration_code || ""),
    preferredLanguage: (String(row.preferred_language || "en") as SupportedLanguage),
    accessibilityMode: (String(row.accessibility_mode || "standard") as AccessibilityMode),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapInstitutionRow(row: Record<string, unknown>): Institution {
  return {
    id: String(row.id),
    name: String(row.name),
    type: String(row.type) as Institution["type"],
    region: String(row.region),
    country: String(row.country || "Kenya"),
    schoolCode: String(row.school_code || ""),
    status: String(row.status) as Institution["status"],
    departments: parseJsonArray(row.departments_json),
    classes: parseJsonArray(row.classes_json),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapStudentRow(row: Record<string, unknown>): StudentProfile {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    fullName: String(row.full_name),
    gradeLevel: String(row.grade_level),
    curriculum: String(row.curriculum) as CurriculumSystem,
    learningStyle: String(row.learning_style) as LearningStyleType,
    institutionId: String(row.institution_id || ""),
    institutionName: String(row.institution_name || ""),
    bio: String(row.bio || ""),
    interests: parseJsonArray(row.interests_json),
    talents: parseJsonArray(row.talents_json),
    accessibilityNeeds: parseJsonArray(row.accessibility_needs_json),
    parentalConsentVerified: Boolean(row.parental_consent_verified),
    xpPoints: Number(row.xp_points || 0),
    streakDays: Number(row.streak_days || 1),
    earnedMilestones: parseJsonArray(row.earned_milestones_json),
    linkCode: String(row.link_code),
    lastLinkCodeUsed: String(row.last_link_code_used || ""),
    linkedParentUids: parseJsonArray(row.linked_parent_uids_json),
    linkedTeacherUids: parseJsonArray(row.linked_teacher_uids_json),
    cohortTag: String(row.cohort_tag || ""),
    attendanceRate: Number(row.attendance_rate ?? 96),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function buildAuthorizedUids(student: StudentProfile): string[] {
  return Array.from(
    new Set([student.ownerUid, ...student.linkedParentUids, ...student.linkedTeacherUids])
  );
}

export function mapAcademicRow(row: Record<string, unknown>, student: StudentProfile): AcademicRecord {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    subject: String(row.subject),
    title: String(row.title),
    assessmentType: String(row.assessment_type) as AcademicRecord["assessmentType"],
    curriculumSystem: String(row.curriculum_system) as CurriculumSystem,
    competencyBand: String(row.competency_band) as AcademicRecord["competencyBand"],
    score: Number(row.score),
    maxScore: Number(row.max_score),
    percentage: Number(row.percentage),
    term: String(row.term),
    recordedAt: String(row.recorded_at),
    enteredByUid: String(row.entered_by_uid),
    enteredByRole: String(row.entered_by_role) as AcademicRecord["enteredByRole"],
    verifiedByTeacher: Boolean(row.verified_by_teacher),
    teacherNotes: String(row.teacher_notes || ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapExtracurricularRow(
  row: Record<string, unknown>,
  student: StudentProfile
): ExtracurricularActivity {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    title: String(row.title),
    category: String(row.category) as ExtracurricularActivity["category"],
    role: String(row.role),
    achievementLevel: String(row.achievement_level) as ExtracurricularActivity["achievementLevel"],
    hoursPerWeek: Number(row.hours_per_week),
    consistencyScore: Number(row.consistency_score),
    evidenceNote: String(row.evidence_note || ""),
    evidenceUrl: String(row.evidence_url || ""),
    dateAchieved: String(row.date_achieved),
    endorsedByTeacher: Boolean(row.endorsed_by_teacher),
    enteredByUid: String(row.entered_by_uid),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapGoalRow(row: Record<string, unknown>, student: StudentProfile): DevelopmentGoal {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    title: String(row.title),
    dimension: String(row.dimension) as DevelopmentGoal["dimension"],
    targetMetric: String(row.target_metric),
    progress: Number(row.progress),
    status: String(row.status) as DevelopmentGoal["status"],
    dueDate: String(row.due_date),
    ownerUid: String(row.owner_uid),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPortfolioRow(
  row: Record<string, unknown>,
  student: StudentProfile
): PortfolioItem {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    title: String(row.title),
    itemType: String(row.item_type) as PortfolioItem["itemType"],
    summary: String(row.summary),
    skillsDemonstrated: parseJsonArray(row.skills_demonstrated_json),
    artifactUrl: String(row.artifact_url || ""),
    issuedBy: String(row.issued_by),
    dateCompleted: String(row.date_completed),
    verifiedByInstitution: Boolean(row.verified_by_institution),
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at),
  };
}

export function mapMessageRow(
  row: Record<string, unknown>,
  student: StudentProfile
): CommunicationMessage {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    senderUid: String(row.sender_uid),
    senderName: String(row.sender_name),
    senderRole: String(row.sender_role) as UserRole,
    topic: String(row.topic),
    body: String(row.body),
    createdAt: String(row.created_at),
  };
}

export function mapFeedbackRow(
  row: Record<string, unknown>,
  student: StudentProfile
): InterventionFeedback {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    authorUid: String(row.author_uid),
    authorName: String(row.author_name),
    authorRole: String(row.author_role) as UserRole,
    interventionTitle: String(row.intervention_title),
    effectivenessRating: Number(row.effectiveness_rating),
    outcomeSummary: String(row.outcome_summary),
    createdAt: String(row.created_at),
  };
}

export function mapAiReportRow(
  row: Record<string, unknown>,
  student: StudentProfile
): AiDevelopmentReport {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    generatedByUid: String(row.generated_by_uid),
    audience: String(row.audience) as AiDevelopmentReport["audience"],
    overallPotentialIndex: Number(row.overall_potential_index),
    academicIndex: Number(row.academic_index),
    practicalCreativeIndex: Number(row.practical_creative_index),
    leadershipSocialIndex: Number(row.leadership_social_index),
    consistencyIndex: Number(row.consistency_index),
    learningStyleInsight: String(row.learning_style_insight || ""),
    executiveSummary: String(row.executive_summary),
    learningPatterns: parseJsonArray(row.learning_patterns_json),
    recurringWeaknesses: parseJsonArray(row.recurring_weaknesses_json),
    anomaliesDetected: parseJsonArray(row.anomalies_detected_json),
    predictedDifficulties: parseJsonArray(row.predicted_difficulties_json),
    hiddenStrengths: parseJsonArray(row.hidden_strengths_json),
    personalizedStrategies: parseJsonArray(row.personalized_strategies_json),
    recommendedCareers: parseJsonArray(row.recommended_careers_json),
    parentTeacherGuidance: String(row.parent_teacher_guidance),
    advisoryDisclaimer: String(row.advisory_disclaimer),
    createdAt: String(row.created_at),
  };
}

export function mapResourceRow(row: Record<string, unknown>): LearningResource {
  return {
    id: String(row.id),
    title: String(row.title),
    subject: String(row.subject),
    curriculum: String(row.curriculum) as LearningResource["curriculum"],
    resourceType: String(row.resource_type) as LearningResource["resourceType"],
    gradeBand: String(row.grade_band),
    summary: String(row.summary),
    contentMarkdown: String(row.content_markdown),
    offlineReady: Boolean(row.offline_ready),
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at),
  };
}

export function mapAuditLogRow(row: Record<string, unknown>): AuditLog {
  return {
    id: String(row.id),
    actorUid: String(row.actor_uid),
    actorEmail: String(row.actor_email),
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    details: String(row.details),
    createdAt: String(row.created_at),
  };
}

export function insertAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_uid, actor_email, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    params.actorUid,
    clip(params.actorEmail, 160),
    clip(params.action, 120),
    clip(params.targetType, 60),
    clip(params.targetId, 128),
    clip(params.details, 600),
    nowIso()
  );
}

export function getDeveloperConfig(): SystemConfig {
  const row = db
    .prepare("SELECT value_json, updated_at FROM system_config WHERE key = ?")
    .get("developerSecurity") as { value_json?: string; updated_at?: string } | undefined;
  if (!row?.value_json) {
    return {
      aiModel: "gemini-4-hydrogen",
      aiAdvisoryThreshold: 65,
      maintenanceMode: false,
    };
  }
  try {
    const parsed = JSON.parse(row.value_json) as SystemConfig;
    return {
      ...parsed,
      updatedAt: row.updated_at,
    };
  } catch {
    return {
      aiModel: "gemini-4-hydrogen",
      aiAdvisoryThreshold: 65,
      maintenanceMode: false,
    };
  }
}

export function saveDeveloperConfig(patch: Partial<SystemConfig>): SystemConfig {
  const current = getDeveloperConfig();
  const merged: SystemConfig = {
    ...current,
    ...patch,
    updatedAt: nowIso(),
  };
  db.prepare(
    "INSERT OR REPLACE INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)"
  ).run("developerSecurity", JSON.stringify(merged), nowIso());
  return merged;
}

export function createStudentRecord(params: {
  ownerUid: string;
  fullName: string;
  gradeLevel: string;
  curriculum: CurriculumSystem;
  learningStyle: LearningStyleType;
  institutionId?: string;
  institutionName?: string;
  bio?: string;
  interests?: string[];
  talents?: string[];
  accessibilityNeeds?: string[];
  parentalConsentVerified?: boolean;
  linkedTeacherUids?: string[];
  cohortTag?: string;
}): StudentProfile {
  const id = newId();
  let code = generateLinkCode();
  for (let i = 0; i < 6; i++) {
    const exists = db.prepare("SELECT 1 FROM link_codes WHERE code = ?").get(code);
    if (!exists) break;
    code = generateLinkCode();
  }
  const now = nowIso();
  db.prepare(
    `INSERT INTO students (
      id, owner_uid, full_name, grade_level, curriculum, learning_style,
      institution_id, institution_name, bio, interests_json, talents_json,
      accessibility_needs_json, parental_consent_verified, xp_points, streak_days,
      earned_milestones_json, link_code, last_link_code_used, linked_parent_uids_json,
      linked_teacher_uids_json, cohort_tag, attendance_rate, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.ownerUid,
    clip(params.fullName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || "Student Learner",
    clip(params.gradeLevel, 40) || "Grade 10",
    params.curriculum || "CBC",
    params.learningStyle || "Visual-Spatial",
    clip(params.institutionId, 80),
    clip(params.institutionName, 120) || "Independent Learner",
    clip(params.bio, BLUEPRINT_LIMITS.BIO_MAX),
    JSON.stringify((params.interests || ["Applied Sciences"]).slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX)),
    JSON.stringify((params.talents || ["Problem Solving"]).slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX)),
    JSON.stringify((params.accessibilityNeeds || []).slice(0, 6)),
    params.parentalConsentVerified ? 1 : 0,
    120,
    3,
    JSON.stringify(["profile-initialized"]),
    code,
    "",
    JSON.stringify([]),
    JSON.stringify((params.linkedTeacherUids || []).slice(0, 20)),
    clip(params.cohortTag, 60),
    96,
    now,
    now
  );

  db.prepare(
    "INSERT INTO link_codes (code, student_id, owner_uid, created_at) VALUES (?, ?, ?, ?)"
  ).run(code, id, params.ownerUid, now);

  const created = db.prepare("SELECT * FROM students WHERE id = ?").get(id) as Record<
    string,
    unknown
  >;
  return mapStudentRow(created);
}

export function bootstrapInitialDatabaseData(): void {
  // Seed baseline verified institutions if empty so public registrants can select a school
  const instCount = db.prepare("SELECT COUNT(*) AS count FROM institutions").get() as {
    count: number;
  };
  if (instCount.count === 0) {
    const now = nowIso();
    const initialInsts = [
      {
        id: "inst-rift-valley-stem",
        name: "Rift Valley STEM Academy",
        type: "Secondary",
        region: "Nakuru",
        country: "Kenya",
        schoolCode: "RVSA-2026",
        departments: ["Mathematics", "Applied Sciences", "Engineering & Robotics", "Humanities"],
        classes: ["Grade 10 North", "Grade 10 South", "Form 2 East", "Form 3 West"],
      },
      {
        id: "inst-nairobi-leadership",
        name: "Nairobi International Leadership School",
        type: "High School",
        region: "Nairobi",
        country: "Kenya",
        schoolCode: "NILS-1042",
        departments: ["STEM", "Creative Arts", "Social Leadership", "Languages"],
        classes: ["Grade 9", "Grade 10", "Grade 11", "Grade 12"],
      },
    ];
    const insertInst = db.prepare(
      `INSERT INTO institutions (
        id, name, type, region, country, school_code, status,
        departments_json, classes_json, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const inst of initialInsts) {
      insertInst.run(
        inst.id,
        inst.name,
        inst.type,
        inst.region,
        inst.country,
        inst.schoolCode,
        "verified",
        JSON.stringify(inst.departments),
        JSON.stringify(inst.classes),
        "system",
        now,
        now
      );
    }
  }

  // Seed default learning resources if empty
  const resCount = db.prepare("SELECT COUNT(*) AS count FROM resources").get() as { count: number };
  if (resCount.count === 0) {
    const now = nowIso();
    const insertRes = db.prepare(
      `INSERT INTO resources (
        id, title, subject, curriculum, resource_type, grade_band,
        summary, content_markdown, offline_ready, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const defaults = [
      {
        title: "CBC Grade 10 Integrated Science: Competency Rubric & Lab Guide",
        subject: "Physics & Applied Science",
        curriculum: "CBC",
        resourceType: "Study Notes",
        gradeBand: "Grade 10",
        summary: "Structured guide connecting inquiry-based practicals with CBC competency bands.",
        contentMarkdown:
          "### Key Competency Objectives\n1. Formulate testable hypotheses from real community observations.\n2. Document experimental variables, error margins, and safety checks.\n3. Translate findings into a practical prototype or community presentation.",
      },
      {
        title: "8-4-4 Physics & Mathematics Timed Paper Pacing Past Paper Set",
        subject: "Mathematics",
        curriculum: "8-4-4",
        resourceType: "Past Paper",
        gradeBand: "Form 2 - Form 4",
        summary: "Annotated Section A & B revision problems with time-budget checkpoints for kinesthetic learners.",
        contentMarkdown:
          "### Pacing Strategy\n- Spend max 40 minutes on Section A short-response items.\n- Sketch physical diagrams before writing algebraic equations in Section B.\n- Reserve 10 minutes for unit verification.",
      },
      {
        title: "Creative Problem-Solving & Design Thinking Studio Workbook",
        subject: "Design & Innovation",
        curriculum: "General",
        resourceType: "Practice Set",
        gradeBand: "Secondary",
        summary: "Open-ended challenges for strong exam-takers seeking practical creative fluency.",
        contentMarkdown:
          "### Studio Exercise\nTake a textbook formula you scored 90%+ on and build a 3-step physical or community use-case where constraints force an imperfect trade-off.",
      },
    ];
    for (const r of defaults) {
      insertRes.run(
        newId(),
        r.title,
        r.subject,
        r.curriculum,
        r.resourceType,
        r.gradeBand,
        r.summary,
        r.contentMarkdown,
        1,
        "system",
        now
      );
    }
  }

  // Optional automated platform_owner bootstrap when DEVELOPER_ADMIN_PASSWORD is supplied via environment secret
  const envAdminPass = process.env.DEVELOPER_ADMIN_PASSWORD?.trim();
  const existingOwner = db
    .prepare("SELECT uid FROM users WHERE LOWER(email) = ? OR role = 'platform_owner' LIMIT 1")
    .get(PLATFORM_OWNER_EMAIL.toLowerCase()) as { uid?: string } | undefined;

  if (!existingOwner && envAdminPass && envAdminPass.length >= 8) {
    const uid = "owner_" + newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO users (
        uid, email, password_hash, display_name, role, account_status, verification_status,
        permissions_json, country, preferred_language, accessibility_mode, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid,
      PLATFORM_OWNER_EMAIL.toLowerCase(),
      hashSecret(envAdminPass),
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
  }
}

bootstrapInitialDatabaseData();

export function formatTeacherMeta(level: TeacherLevel | undefined): {
  teacherLevel?: TeacherLevel;
  teacherDesignation?: string;
  permissions: string[];
} {
  if (!level) return { permissions: [] };
  return {
    teacherLevel: level,
    teacherDesignation: TEACHER_LEVEL_LABELS[level],
    permissions: TEACHER_LEVEL_PERMISSIONS[level] || TEACHER_LEVEL_PERMISSIONS[1],
  };
}
