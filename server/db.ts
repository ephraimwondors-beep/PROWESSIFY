import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { DatabaseSync } from "node:sqlite";
import { initializePhase2To7Schema } from "./expansionSchema.ts";
import { initializeIntelligenceSchema } from "./intelligence/schema.ts";
import {
  BLUEPRINT_LIMITS,
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type AcademicRecord,
  type AccessibilityMode,
  type AccountState,
  type AccountStatus,
  type AiDataSufficiency,
  type AiDevelopmentReport,
  type AiReportReviewStatus,
  type AuditLog,
  type AuthProviderId,
  type CareerMilestone,
  type CareerMilestoneCategory,
  type CareerMilestoneStatus,
  type CareerMilestoneTask,
  type ChallengeCategory,
  type ChallengeLeaderboardEntry,
  type CommunicationMessage,
  type ConsentStatus,
  type CurriculumSystem,
  type DailyHabit,
  type DevelopmentGoal,
  type ExtracurricularActivity,
  type FocusSession,
  type GlobalChallenge,
  type GoalStreakCheckin,
  type GrowthNewsletter,
  type GrowthNewsletterMetrics,
  type HabitCategory,
  type Institution,
  type InterventionFeedback,
  type LearningResource,
  type LearningStyleType,
  type MentorshipPostType,
  type MentorshipStatus,
  type NotificationPreferences,
  type OnboardingProfileData,
  type ParentalConsentRecord,
  type PeerMentorshipPost,
  type PortfolioItem,
  type PrivacyPreferences,
  type SkillCategory,
  type SkillProficiency,
  type SpotlightCategory,
  type StudentProfile,
  type StudentSkill,
  type StudentSpotlight,
  type StudyCircle,
  type SupportedLanguage,
  type SystemConfig,
  type TeacherLevel,
  type ThemePreference,
  type UserAccount,
  type UserRole,
  type VerificationStatus,
} from "../src/types/prowessify.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

export const PLATFORM_OWNER_EMAIL = "ephraimwondors@gmail.com";

export function sanitizeRuntimeDirectory(
  resolvedDir: string,
  fallbackDir: string,
  envName: string
): string {
  if (process.env.ALLOW_UNSAFE_DATABASE_PATH === "true") {
    return path.resolve(resolvedDir);
  }
  const normalized = path.resolve(resolvedDir);
  const tmpDir = path.resolve(os.tmpdir());
  if (normalized === tmpDir || normalized.startsWith(tmpDir + path.sep)) {
    return normalized;
  }
  const repoDataDir = path.resolve(ROOT_DIR, "data");
  if (normalized === repoDataDir || normalized.startsWith(repoDataDir + path.sep)) {
    return normalized;
  }
  if (normalized === ROOT_DIR || normalized.startsWith(ROOT_DIR + path.sep)) {
    console.warn(
      `[db] Unsafe ${envName} "${normalized}" inside repository root redirected to "${fallbackDir}".`
    );
    return fallbackDir;
  }
  return normalized;
}

export function resolveDataDirectory(): string {
  const defaultDir = path.resolve(ROOT_DIR, "data");
  const configured =
    process.env.DATA_DIR?.trim() || process.env.PROWESSIFY_DATA_DIR?.trim();
  if (configured) {
    const resolved = path.isAbsolute(configured)
      ? path.resolve(configured)
      : path.resolve(ROOT_DIR, configured);
    return sanitizeRuntimeDirectory(resolved, defaultDir, "DATA_DIR");
  }
  return defaultDir;
}

const PROTECTED_REPO_SUBDIRS = [
  "src",
  "server",
  "public",
  "scripts",
  "tests",
  "docs",
  "android",
  "electron",
  ".github",
  ".githooks",
];

export function validateDatabaseStoragePath(resolvedPath: string): void {
  if (process.env.ALLOW_UNSAFE_DATABASE_PATH === "true") return;
  const normalized = path.resolve(resolvedPath);
  const tmpDir = path.resolve(os.tmpdir());
  if (normalized === tmpDir || normalized.startsWith(tmpDir + path.sep)) {
    return;
  }
  const parentDir = path.dirname(normalized);
  if (parentDir === ROOT_DIR) {
    throw new Error(
      `Refusing to place SQLite database directly in repository root (${normalized}). Use DATA_DIR/prowessify.db or a runtime directory.`
    );
  }
  for (const sub of PROTECTED_REPO_SUBDIRS) {
    const blockedPrefix = path.resolve(ROOT_DIR, sub);
    if (
      normalized === blockedPrefix ||
      normalized.startsWith(blockedPrefix + path.sep)
    ) {
      throw new Error(
        `Refusing to place SQLite database inside tracked source directory (${normalized}).`
      );
    }
  }
}

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    const resolved = path.isAbsolute(configured)
      ? path.resolve(configured)
      : path.resolve(ROOT_DIR, configured);
    try {
      validateDatabaseStoragePath(resolved);
      return resolved;
    } catch (err) {
      const safeFallback = path.join(resolveDataDirectory(), "prowessify.db");
      console.warn(
        `[db] Unsafe DATABASE_PATH "${configured}" redirected to "${safeFallback}": ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return safeFallback;
    }
  }
  return path.join(resolveDataDirectory(), "prowessify.db");
}

export function resolveBackupDirectory(): string {
  const activeDb = getActiveDatabasePath();
  const tmpDir = path.resolve(os.tmpdir());
  const tmpBackups = path.join(tmpDir, "prowessify-backups");
  const defaultBackups = path.join(resolveDataDirectory(), "backups");
  const configured = process.env.DB_BACKUP_DIR?.trim();
  const candidate = configured
    ? sanitizeRuntimeDirectory(
        path.isAbsolute(configured) ? path.resolve(configured) : path.resolve(ROOT_DIR, configured),
        defaultBackups,
        "DB_BACKUP_DIR"
      )
    : activeDb.startsWith(tmpDir + path.sep)
      ? tmpBackups
      : defaultBackups;

  if (probeWritableDir(candidate)) {
    return candidate;
  }
  return tmpBackups;
}

function probeWritableDir(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    fs.accessSync(dirPath, fs.constants.W_OK | fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function canWriteSqliteTarget(targetPath: string): boolean {
  if (!probeWritableDir(path.dirname(targetPath))) return false;
  try {
    for (const candidate of [targetPath, `${targetPath}-wal`, `${targetPath}-shm`]) {
      if (fs.existsSync(candidate)) {
        fs.accessSync(candidate, fs.constants.R_OK | fs.constants.W_OK);
      }
    }
    return true;
  } catch {
    return false;
  }
}

function openWritableSqliteDatabase(): {
  instance: DatabaseSync;
  activePath: string;
  usedFallbackTmp: boolean;
} {
  const preferredPath = resolveDatabasePath();
  const tryOpen = (candidatePath: string): DatabaseSync => {
    fs.mkdirSync(path.dirname(candidatePath), { recursive: true });
    const instance = new DatabaseSync(candidatePath);
    try {
      instance.exec("PRAGMA journal_mode = WAL;");
    } catch {
      instance.exec("PRAGMA journal_mode = DELETE;");
    }
    instance.exec("PRAGMA foreign_keys = ON;");
    instance.exec("PRAGMA busy_timeout = 5000;");
    return instance;
  };

  if (canWriteSqliteTarget(preferredPath)) {
    try {
      return {
        instance: tryOpen(preferredPath),
        activePath: preferredPath,
        usedFallbackTmp: false,
      };
    } catch (err) {
      console.warn(
        `[db] Failed to open SQLite database at "${preferredPath}" (${
          err instanceof Error ? err.message : String(err)
        }); falling back to writable runtime directory.`
      );
    }
  } else {
    console.warn(
      `[db] Database directory/file at "${preferredPath}" is not writable by uid=${
        typeof process.getuid === "function" ? process.getuid() : "process"
      }; falling back to writable runtime directory.`
    );
  }

  const fallbackPath = path.join(os.tmpdir(), "prowessify-runtime", "prowessify.db");
  fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
  if (!fs.existsSync(fallbackPath) && fs.existsSync(preferredPath)) {
    try {
      fs.copyFileSync(preferredPath, fallbackPath);
      if (fs.existsSync(`${preferredPath}-wal`)) {
        fs.copyFileSync(`${preferredPath}-wal`, `${fallbackPath}-wal`);
      }
    } catch (err) {
      console.warn(
        `[db] Could not copy database to fallback path "${fallbackPath}":`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return {
    instance: tryOpen(fallbackPath),
    activePath: fallbackPath,
    usedFallbackTmp: true,
  };
}

const openedDb = openWritableSqliteDatabase();
const dbPath = openedDb.activePath;
const usingFallbackTmpStorage = openedDb.usedFallbackTmp;

export function getActiveDatabasePath(): string {
  return dbPath;
}

export function isUsingFallbackTmpStorage(): boolean {
  return usingFallbackTmpStorage;
}

export const db = openedDb.instance;

function safeFileSize(filePath: string): number {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile()
      ? fs.statSync(filePath).size
      : 0;
  } catch {
    return 0;
  }
}

export function checkpointDatabaseWal(
  mode: "PASSIVE" | "TRUNCATE" = "PASSIVE"
): { mode: "PASSIVE" | "TRUNCATE"; busy: number; logFrames: number; checkpointedFrames: number } {
  const safeMode = mode === "TRUNCATE" ? "TRUNCATE" : "PASSIVE";
  const row = db
    .prepare(`PRAGMA wal_checkpoint(${safeMode});`)
    .get() as { busy?: number; log?: number; checkpointed?: number } | undefined;
  return {
    mode: safeMode,
    busy: Number(row?.busy ?? 0),
    logFrames: Number(row?.log ?? 0),
    checkpointedFrames: Number(row?.checkpointed ?? 0),
  };
}

// Automatically checkpoint large WAL logs cleanly on startup without blocking readers
if (safeFileSize(`${dbPath}-wal`) > 64 * 1024 * 1024) {
  try {
    checkpointDatabaseWal("PASSIVE");
  } catch (err) {
    console.warn(
      "[db] Startup WAL checkpoint skipped:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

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
  token_version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT DEFAULT '',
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
  expires_at TEXT DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 5,
  uses_count INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  issued_by_uid TEXT DEFAULT '',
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
  model_used TEXT DEFAULT '',
  input_summary_json TEXT DEFAULT '{}',
  data_sufficiency TEXT DEFAULT 'moderate',
  limitations_json TEXT DEFAULT '[]',
  review_status TEXT NOT NULL DEFAULT 'pending_review',
  reviewed_by_uid TEXT DEFAULT '',
  reviewed_by_name TEXT DEFAULT '',
  reviewed_at TEXT DEFAULT '',
  reviewer_notes TEXT DEFAULT '',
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
  actor_role TEXT DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  context_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roadmap_votes (
  milestone_key TEXT NOT NULL,
  voter_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (milestone_key, voter_id)
);

CREATE TABLE IF NOT EXISTS daily_habits (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  cue_or_time TEXT DEFAULT '',
  target_days_per_week INTEGER NOT NULL DEFAULT 5,
  completed_dates_json TEXT NOT NULL DEFAULT '[]',
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS career_milestones (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  career_track TEXT NOT NULL,
  category TEXT NOT NULL,
  target_date TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Planned',
  notes TEXT DEFAULT '',
  evidence_url TEXT DEFAULT '',
  tasks_json TEXT NOT NULL DEFAULT '[]',
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS study_circles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  focus_tags_json TEXT NOT NULL DEFAULT '[]',
  meeting_cadence TEXT NOT NULL,
  description TEXT NOT NULL,
  max_members INTEGER NOT NULL DEFAULT 16,
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS study_circle_members (
  circle_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TEXT NOT NULL,
  PRIMARY KEY (circle_id, user_uid),
  FOREIGN KEY (circle_id) REFERENCES study_circles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS peer_mentorship_posts (
  id TEXT PRIMARY KEY,
  post_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  topic_summary TEXT NOT NULL,
  availability TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  partner_uid TEXT NOT NULL DEFAULT '',
  partner_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  subject TEXT NOT NULL,
  session_label TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  session_mode TEXT NOT NULL DEFAULT '25m Focus',
  completed_at TEXT NOT NULL,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS student_spotlights (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  summary TEXT NOT NULL,
  impact_metric TEXT NOT NULL,
  artifact_url TEXT NOT NULL DEFAULT '',
  student_name TEXT NOT NULL,
  submitted_by_uid TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_spotlight_applause (
  spotlight_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (spotlight_id, user_uid),
  FOREIGN KEY (spotlight_id) REFERENCES student_spotlights(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS global_challenges (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  week_label TEXT NOT NULL,
  unit_label TEXT NOT NULL,
  target_value INTEGER NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 100,
  description TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS global_challenge_entries (
  challenge_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  display_name TEXT NOT NULL,
  progress_value INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (challenge_id, user_uid),
  FOREIGN KEY (challenge_id) REFERENCES global_challenges(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS goal_streak_checkins (
  student_id TEXT NOT NULL,
  checkin_date TEXT NOT NULL,
  goal_ids_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, checkin_date),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS student_skills (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Technical',
  proficiency TEXT NOT NULL DEFAULT 'Proficient',
  evidence_title TEXT NOT NULL DEFAULT '',
  evidence_url TEXT NOT NULL DEFAULT '',
  evidence_note TEXT NOT NULL DEFAULT '',
  verified_by_teacher INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS growth_newsletters (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  week_label TEXT NOT NULL,
  headline TEXT NOT NULL,
  editorial_summary TEXT NOT NULL,
  milestones_json TEXT NOT NULL DEFAULT '[]',
  top_skills_json TEXT NOT NULL DEFAULT '[]',
  recommendations_json TEXT NOT NULL DEFAULT '[]',
  weekly_metrics_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_at TEXT NOT NULL,
  resolved_by_uid TEXT DEFAULT '',
  resolved_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_reset_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parental_consents (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  parent_uid TEXT NOT NULL,
  parent_email TEXT DEFAULT '',
  status TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consent_method TEXT NOT NULL,
  note TEXT DEFAULT '',
  granted_at TEXT DEFAULT '',
  withdrawn_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_users_institution ON users(institution_id);
CREATE INDEX IF NOT EXISTS idx_students_owner ON students(owner_uid);
CREATE INDEX IF NOT EXISTS idx_students_institution ON students(institution_id);
CREATE INDEX IF NOT EXISTS idx_students_inst_updated ON students(institution_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_academics_student ON academics(student_id);
CREATE INDEX IF NOT EXISTS idx_academics_student_date ON academics(student_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_extracurriculars_student ON extracurriculars(student_id);
CREATE INDEX IF NOT EXISTS idx_goals_student ON goals(student_id);
CREATE INDEX IF NOT EXISTS idx_daily_habits_student ON daily_habits(student_id);
CREATE INDEX IF NOT EXISTS idx_career_milestones_student ON career_milestones(student_id);
CREATE INDEX IF NOT EXISTS idx_study_circle_members_user ON study_circle_members(user_uid);
CREATE INDEX IF NOT EXISTS idx_peer_mentorship_status ON peer_mentorship_posts(status);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_student ON focus_sessions(student_id);
CREATE INDEX IF NOT EXISTS idx_student_spotlights_created ON student_spotlights(created_at);
CREATE INDEX IF NOT EXISTS idx_global_challenges_created ON global_challenges(created_at);
CREATE INDEX IF NOT EXISTS idx_global_challenge_entries_user ON global_challenge_entries(user_uid);
CREATE INDEX IF NOT EXISTS idx_goal_streak_student ON goal_streak_checkins(student_id);
CREATE INDEX IF NOT EXISTS idx_student_skills_student ON student_skills(student_id);
CREATE INDEX IF NOT EXISTS idx_growth_newsletters_student ON growth_newsletters(student_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_email ON password_reset_requests(email, status);
CREATE INDEX IF NOT EXISTS idx_portfolio_student ON portfolio_items(student_id);
CREATE INDEX IF NOT EXISTS idx_messages_student ON messages(student_id);
CREATE INDEX IF NOT EXISTS idx_feedback_student ON feedback(student_id);
CREATE INDEX IF NOT EXISTS idx_ai_reports_student ON ai_reports(student_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parental_consents_student ON parental_consents(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_link_codes_student ON link_codes(student_id, revoked);

CREATE TABLE IF NOT EXISTS knowledge_notes (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  topic_key TEXT DEFAULT '',
  content_markdown TEXT NOT NULL,
  summary TEXT DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_links (
  student_id TEXT NOT NULL,
  source_note_id TEXT NOT NULL,
  target_note_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (student_id, source_note_id, target_note_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (source_note_id) REFERENCES knowledge_notes(id) ON DELETE CASCADE,
  FOREIGN KEY (target_note_id) REFERENCES knowledge_notes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS spaced_repetition_cards (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  source_note_id TEXT DEFAULT '',
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  topic_key TEXT DEFAULT '',
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  hint TEXT DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days INTEGER NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_rating TEXT DEFAULT '',
  last_reviewed_at TEXT DEFAULT '',
  next_review_at TEXT NOT NULL,
  review_history_count INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_topics (
  topic_key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  grade_band TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  estimated_minutes INTEGER NOT NULL DEFAULT 25,
  summary TEXT NOT NULL,
  diagnostic_prompt TEXT NOT NULL,
  diagnostic_options_json TEXT NOT NULL,
  correct_option_index INTEGER NOT NULL DEFAULT 0,
  diagnostic_explanation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS learning_topic_prerequisites (
  topic_key TEXT NOT NULL,
  prerequisite_key TEXT NOT NULL,
  PRIMARY KEY (topic_key, prerequisite_key),
  FOREIGN KEY (topic_key) REFERENCES learning_topics(topic_key) ON DELETE CASCADE,
  FOREIGN KEY (prerequisite_key) REFERENCES learning_topics(topic_key) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_path_progress (
  student_id TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  priority_rank INTEGER NOT NULL DEFAULT 50,
  student_pinned INTEGER NOT NULL DEFAULT 0,
  educator_note TEXT DEFAULT '',
  updated_by_uid TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, topic_key),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (topic_key) REFERENCES learning_topics(topic_key) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS diagnostic_attempts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  topic_title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  selected_option_index INTEGER NOT NULL,
  is_correct INTEGER NOT NULL,
  confidence_level TEXT NOT NULL,
  calibration_bucket TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS error_journal_entries (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  attempt_id TEXT DEFAULT '',
  topic_key TEXT DEFAULT '',
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  what_happened TEXT NOT NULL,
  root_cause TEXT DEFAULT '',
  correction_strategy TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_knowledge_notes_student ON knowledge_notes(student_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sr_cards_student_due ON spaced_repetition_cards(student_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_diagnostics_student ON diagnostic_attempts(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_journal_student ON error_journal_entries(student_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS concept_explanations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  topic_key TEXT DEFAULT '',
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  concept TEXT NOT NULL,
  complexity_level TEXT NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  intuitive_explanation TEXT NOT NULL,
  step_by_step_json TEXT NOT NULL DEFAULT '[]',
  advanced_treatment TEXT NOT NULL,
  visual_analogy TEXT NOT NULL,
  follow_up_question TEXT DEFAULT '',
  follow_up_answer TEXT DEFAULT '',
  model_used TEXT NOT NULL,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS generated_questions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  topic_key TEXT DEFAULT '',
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  question_type TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  correct_answer TEXT NOT NULL,
  explanation TEXT NOT NULL,
  marking_criteria_json TEXT NOT NULL DEFAULT '[]',
  source_origin TEXT NOT NULL DEFAULT 'ai_generated',
  teacher_approved INTEGER NOT NULL DEFAULT 0,
  approved_by_uid TEXT DEFAULT '',
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS question_attempts (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_answer TEXT NOT NULL,
  is_correct INTEGER,
  self_score_pct INTEGER NOT NULL DEFAULT 0,
  educator_feedback TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (question_id) REFERENCES generated_questions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS critical_thinking_submissions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  scenario_key TEXT NOT NULL,
  scenario_title TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  identified_assumption TEXT NOT NULL,
  evidence_evaluation TEXT NOT NULL,
  justified_conclusion TEXT NOT NULL,
  rubric_score_pct INTEGER NOT NULL DEFAULT 0,
  reasoning_strengths_json TEXT NOT NULL DEFAULT '[]',
  improvement_areas_json TEXT NOT NULL DEFAULT '[]',
  educator_observation TEXT DEFAULT '',
  reviewed_by_uid TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS problem_solving_submissions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_owner_uid TEXT NOT NULL,
  problem_key TEXT NOT NULL,
  problem_title TEXT NOT NULL,
  subject TEXT NOT NULL,
  problem_statement_notes TEXT NOT NULL,
  available_info TEXT NOT NULL,
  strategy_selected TEXT NOT NULL,
  working_steps TEXT NOT NULL,
  final_outcome TEXT NOT NULL,
  strategy_score_pct INTEGER NOT NULL DEFAULT 0,
  execution_score_pct INTEGER NOT NULL DEFAULT 0,
  process_feedback TEXT NOT NULL,
  educator_observation TEXT DEFAULT '',
  reviewed_by_uid TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_concept_explanations_student ON concept_explanations(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generated_questions_student ON generated_questions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_question_attempts_student ON question_attempts(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_critical_thinking_student ON critical_thinking_submissions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_problem_solving_student ON problem_solving_submissions(student_id, created_at DESC);
`);

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  if (!cols.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

ensureColumn("career_milestones", "tasks_json", "TEXT NOT NULL DEFAULT '[]'");
ensureColumn("users", "token_version", "INTEGER NOT NULL DEFAULT 1");
ensureColumn("users", "deleted_at", "TEXT DEFAULT ''");
ensureColumn("link_codes", "expires_at", "TEXT DEFAULT ''");
ensureColumn("link_codes", "max_uses", "INTEGER NOT NULL DEFAULT 5");
ensureColumn("link_codes", "uses_count", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("link_codes", "revoked", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("link_codes", "issued_by_uid", "TEXT DEFAULT ''");
ensureColumn("ai_reports", "model_used", "TEXT DEFAULT ''");
ensureColumn("ai_reports", "input_summary_json", "TEXT DEFAULT '{}'");
ensureColumn("ai_reports", "data_sufficiency", "TEXT DEFAULT 'moderate'");
ensureColumn("ai_reports", "limitations_json", "TEXT DEFAULT '[]'");
ensureColumn("ai_reports", "review_status", "TEXT NOT NULL DEFAULT 'pending_review'");
ensureColumn("ai_reports", "reviewed_by_uid", "TEXT DEFAULT ''");
ensureColumn("ai_reports", "reviewed_by_name", "TEXT DEFAULT ''");
ensureColumn("ai_reports", "reviewed_at", "TEXT DEFAULT ''");
ensureColumn("ai_reports", "reviewer_notes", "TEXT DEFAULT ''");
ensureColumn("audit_logs", "actor_role", "TEXT DEFAULT ''");
ensureColumn("audit_logs", "context_json", "TEXT DEFAULT '{}'");

// Firebase Authentication & Identity Management schema extensions
ensureColumn("users", "firebase_uid", "TEXT DEFAULT ''");
ensureColumn("users", "first_name", "TEXT DEFAULT ''");
ensureColumn("users", "last_name", "TEXT DEFAULT ''");
ensureColumn("users", "photo_url", "TEXT DEFAULT ''");
ensureColumn("users", "email_verified", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "phone_verified", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "linked_providers_json", "TEXT NOT NULL DEFAULT '[\"password\"]'");
ensureColumn("users", "onboarding_completed", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "onboarding_data_json", "TEXT NOT NULL DEFAULT '{}'");
ensureColumn("users", "notification_prefs_json", "TEXT NOT NULL DEFAULT '{}'");
ensureColumn("users", "privacy_prefs_json", "TEXT NOT NULL DEFAULT '{}'");
ensureColumn("users", "theme_mode", "TEXT NOT NULL DEFAULT 'light'");
ensureColumn("users", "account_state", "TEXT NOT NULL DEFAULT 'active'");
ensureColumn("users", "last_login_at", "TEXT DEFAULT ''");
ensureColumn("users", "last_password_change_at", "TEXT DEFAULT ''");
ensureColumn("users", "terms_accepted_at", "TEXT DEFAULT ''");
ensureColumn("users", "privacy_accepted_at", "TEXT DEFAULT ''");
ensureColumn("users", "deletion_requested_at", "TEXT DEFAULT ''");
ensureColumn("users", "suspended_reason", "TEXT DEFAULT ''");

db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
  ON users(firebase_uid)
  WHERE COALESCE(firebase_uid, '') != '';

CREATE TABLE IF NOT EXISTS auth_sessions (
  jti TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  provider_id TEXT NOT NULL DEFAULT 'password',
  device_label TEXT NOT NULL DEFAULT 'Web Browser',
  browser TEXT DEFAULT '',
  os TEXT DEFAULT '',
  ip_masked TEXT DEFAULT '',
  remember_me INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  revoked_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_uid ON auth_sessions(uid, last_active_at DESC);

CREATE TABLE IF NOT EXISTS auth_events (
  id TEXT PRIMARY KEY,
  uid TEXT DEFAULT '',
  email_hash TEXT DEFAULT '',
  event_type TEXT NOT NULL,
  provider_id TEXT DEFAULT 'password',
  success INTEGER NOT NULL DEFAULT 1,
  device_summary TEXT DEFAULT '',
  ip_masked TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  stage TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_events_uid ON auth_events(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_events_type ON auth_events(event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS user_account_links (
  id TEXT PRIMARY KEY,
  primary_uid TEXT NOT NULL,
  linked_uid TEXT NOT NULL,
  relationship_label TEXT DEFAULT 'linked_profile',
  verified_by_uid TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(primary_uid, linked_uid),
  FOREIGN KEY (primary_uid) REFERENCES users(uid) ON DELETE CASCADE,
  FOREIGN KEY (linked_uid) REFERENCES users(uid) ON DELETE CASCADE
);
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

export function getLegacyDbSessionSecret(): string | null {
  const existing = db
    .prepare("SELECT value_json FROM system_config WHERE key = ?")
    .get("internalSessionSecret") as { value_json?: string } | undefined;
  if (existing?.value_json) {
    try {
      const parsed = JSON.parse(existing.value_json) as { secret?: string };
      if (parsed.secret) return parsed.secret;
    } catch {
      return null;
    }
  }
  return null;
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

function parseMilestoneTasks(raw: unknown): CareerMilestoneTask[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const tasks: CareerMilestoneTask[] = [];
    for (const entry of parsed.slice(0, 15)) {
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as Record<string, unknown>;
      const title = clip(String(obj.title ?? ""), 140);
      if (!title) continue;
      tasks.push({
        id: clip(String(obj.id ?? ""), 32) || newId(),
        title,
        completed: Boolean(obj.completed),
      });
    }
    return tasks;
  } catch {
    return [];
  }
}

export const LINK_CODE_TTL_DAYS = 14;
export const DEFAULT_LINK_CODE_MAX_USES = 5;

export function generateLinkCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 8; i++) {
    suffix += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return `PRW-${suffix}`;
}

export function defaultLinkCodeExpiryIso(): string {
  return new Date(Date.now() + LINK_CODE_TTL_DAYS * 86_400_000).toISOString();
}

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  emailProgressDigests: true,
  securityAlerts: true,
  guardianUpdates: true,
  productAnnouncements: false,
};

const DEFAULT_PRIVACY_PREFS: PrivacyPreferences = {
  directoryVisible: false,
  allowBenchmarkComparisons: true,
  sharePortfolioWithVerifiedEducators: true,
};

function safeParseObject<T extends object>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return { ...fallback };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ...fallback, ...(parsed as Partial<T>) };
    }
    return { ...fallback };
  } catch {
    return { ...fallback };
  }
}

export function deriveAccountState(row: Record<string, unknown>): AccountState {
  if (typeof row.deleted_at === "string" && row.deleted_at.trim() !== "") {
    return "deletion_completed";
  }
  if (typeof row.deletion_requested_at === "string" && row.deletion_requested_at.trim() !== "") {
    return "deletion_requested";
  }
  const status = String(row.account_status || "active");
  if (status === "disabled") return "disabled";
  if (status === "suspended") return "suspended";

  const role = String(row.role || "student");
  const verification = String(row.verification_status || "verified");
  const emailVerified = Number(row.email_verified ?? 0) === 1;
  const phoneVerified = Number(row.phone_verified ?? 0) === 1;
  const storedState = String(row.account_state || "");

  if (storedState === "consent_withdrawn") return "consent_withdrawn";
  if (storedState === "consent_pending") return "consent_pending";
  if (role === "teacher" && verification === "pending") return "pending_educator_verification";
  if ((role === "school_admin" || role === "stakeholder") && verification === "pending") {
    return "pending_institution_verification";
  }
  if (!emailVerified && !phoneVerified && storedState === "email_verification_pending") {
    return "email_verification_pending";
  }
  return "active";
}

export function mapUserRow(row: Record<string, unknown>): UserAccount {
  const fullName = String(row.display_name || "").trim();
  const splitParts = fullName ? fullName.split(/\s+/) : [];
  const firstName = String(row.first_name || "").trim() || splitParts[0] || "";
  const lastName = String(row.last_name || "").trim() || splitParts.slice(1).join(" ") || "";
  const providersRaw = parseJsonArray(row.linked_providers_json).filter(
    (p): p is AuthProviderId => p === "password" || p === "google.com" || p === "phone"
  );
  const themeRaw = String(row.theme_mode || "light");
  const themeMode: ThemePreference =
    themeRaw === "dark" || themeRaw === "system" ? themeRaw : "light";

  return {
    uid: String(row.uid),
    firebaseUid: String(row.firebase_uid || "") || undefined,
    email: String(row.email),
    firstName,
    lastName,
    displayName: fullName || `${firstName} ${lastName}`.trim() || "Prowessify Member",
    photoUrl: String(row.photo_url || "") || undefined,
    role: String(row.role) as UserRole,
    accountStatus: String(row.account_status) as AccountStatus,
    accountState: deriveAccountState(row),
    verificationStatus: String(row.verification_status) as VerificationStatus,
    emailVerified: Number(row.email_verified ?? 0) === 1,
    phoneVerified: Number(row.phone_verified ?? 0) === 1,
    linkedProviders: providersRaw.length > 0 ? providersRaw : ["password"],
    onboardingCompleted: Number(row.onboarding_completed ?? 0) === 1,
    onboardingData: safeParseObject<OnboardingProfileData>(row.onboarding_data_json, {
      completedSteps: [],
    }),
    notificationPrefs: safeParseObject<NotificationPreferences>(
      row.notification_prefs_json,
      DEFAULT_NOTIFICATION_PREFS
    ),
    privacyPrefs: safeParseObject<PrivacyPreferences>(row.privacy_prefs_json, DEFAULT_PRIVACY_PREFS),
    themeMode,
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
    preferredLanguage: String(row.preferred_language || "en") as SupportedLanguage,
    accessibilityMode: String(row.accessibility_mode || "standard") as AccessibilityMode,
    tokenVersion: Number(row.token_version ?? 1),
    lastLoginAt: String(row.last_login_at || "") || undefined,
    lastPasswordChangeAt: String(row.last_password_change_at || "") || undefined,
    termsAcceptedAt: String(row.terms_accepted_at || "") || undefined,
    privacyAcceptedAt: String(row.privacy_accepted_at || "") || undefined,
    deletionRequestedAt: String(row.deletion_requested_at || "") || undefined,
    suspendedReason: String(row.suspended_reason || "") || undefined,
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

export function mapParentalConsentRow(row: Record<string, unknown>): ParentalConsentRecord {
  const rawStatus = String(row.status || "pending");
  const status: ConsentStatus =
    rawStatus === "granted" ||
    rawStatus === "withdrawn" ||
    rawStatus === "invalid" ||
    rawStatus === "pending"
      ? rawStatus
      : "pending";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    parentUid: String(row.parent_uid),
    parentEmail: String(row.parent_email || ""),
    status,
    consentVersion: String(row.consent_version || "v2026.1"),
    consentMethod: String(row.consent_method || "guardian_portal"),
    note: String(row.note || ""),
    grantedAt: String(row.granted_at || ""),
    withdrawnAt: String(row.withdrawn_at || ""),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getLatestParentalConsent(studentId: string): ParentalConsentRecord | null {
  const row = db
    .prepare(
      "SELECT * FROM parental_consents WHERE student_id = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get(studentId) as Record<string, unknown> | undefined;
  return row ? mapParentalConsentRow(row) : null;
}

export function getParentalConsentHistory(studentId: string): ParentalConsentRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM parental_consents WHERE student_id = ? ORDER BY created_at DESC LIMIT 25"
    )
    .all(studentId) as Record<string, unknown>[];
  return rows.map(mapParentalConsentRow);
}

export function recordParentalConsent(params: {
  studentId: string;
  parentUid: string;
  parentEmail?: string;
  status: ConsentStatus;
  consentVersion?: string;
  consentMethod?: string;
  note?: string;
}): ParentalConsentRecord {
  const id = newId();
  const now = nowIso();
  const grantedAt = params.status === "granted" ? now : "";
  const withdrawnAt = params.status === "withdrawn" ? now : "";
  const consentVersion = clip(params.consentVersion, 32) || "v2026.1";
  const consentMethod = clip(params.consentMethod, 60) || "guardian_portal";
  const note = clip(params.note, 300);

  db.prepare(
    `INSERT INTO parental_consents (
      id, student_id, parent_uid, parent_email, status, consent_version,
      consent_method, note, granted_at, withdrawn_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.studentId,
    params.parentUid,
    clip(params.parentEmail, 160),
    params.status,
    consentVersion,
    consentMethod,
    note,
    grantedAt,
    withdrawnAt,
    now,
    now
  );

  db.prepare(
    "UPDATE students SET parental_consent_verified = ?, updated_at = ? WHERE id = ?"
  ).run(params.status === "granted" ? 1 : 0, now, params.studentId);

  const row = db
    .prepare("SELECT * FROM parental_consents WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapParentalConsentRow(row);
}

export function mapStudentRow(row: Record<string, unknown>): StudentProfile {
  const studentId = String(row.id);
  const latestConsent = getLatestParentalConsent(studentId);
  const parentalConsentVerified = latestConsent
    ? latestConsent.status === "granted"
    : Boolean(row.parental_consent_verified);
  const consentStatus: ConsentStatus = latestConsent
    ? latestConsent.status
    : parentalConsentVerified
      ? "granted"
      : "pending";
  const linkRow = db
    .prepare(
      "SELECT expires_at, revoked FROM link_codes WHERE code = ? LIMIT 1"
    )
    .get(String(row.link_code || "")) as { expires_at?: string; revoked?: number } | undefined;

  return {
    id: studentId,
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
    parentalConsentVerified,
    consentStatus,
    linkCodeExpiresAt: linkRow?.revoked ? "" : String(linkRow?.expires_at || ""),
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

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return utc.toISOString().slice(0, 10);
}

export function computeHabitStreaks(
  rawDates: string[],
  referenceDateIso = new Date().toISOString().slice(0, 10)
): { completedDates: string[]; currentStreak: number; bestStreak: number } {
  const validDates = Array.from(
    new Set(rawDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();

  if (validDates.length === 0) {
    return { completedDates: [], currentStreak: 0, bestStreak: 0 };
  }

  const dateSet = new Set(validDates);

  let bestStreak = 0;
  let running = 0;
  let prevDate = "";
  for (const d of validDates) {
    if (prevDate && shiftIsoDate(prevDate, 1) === d) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevDate = d;
  }

  // Current streak is active if completed today or yesterday, counting backwards consecutively
  let currentStreak = 0;
  const yesterdayIso = shiftIsoDate(referenceDateIso, -1);
  let cursor = dateSet.has(referenceDateIso)
    ? referenceDateIso
    : dateSet.has(yesterdayIso)
      ? yesterdayIso
      : "";

  while (cursor && dateSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftIsoDate(cursor, -1);
  }

  return { completedDates: validDates, currentStreak, bestStreak };
}

export function mapDailyHabitRow(row: Record<string, unknown>, student: StudentProfile): DailyHabit {
  const parsedDates = parseJsonArray(row.completed_dates_json);
  const { completedDates, currentStreak, bestStreak } = computeHabitStreaks(parsedDates);
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    title: String(row.title),
    category: (String(row.category) as HabitCategory) || "Academic Focus",
    cueOrTime: String(row.cue_or_time || ""),
    targetDaysPerWeek: Math.max(1, Math.min(7, Number(row.target_days_per_week || 5))),
    completedDates,
    currentStreak,
    bestStreak,
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getGoalStreakCheckinsForStudent(studentId: string): GoalStreakCheckin[] {
  const rows = db
    .prepare(
      "SELECT * FROM goal_streak_checkins WHERE student_id = ? ORDER BY checkin_date ASC"
    )
    .all(studentId) as Record<string, unknown>[];
  return rows.map((row) => ({
    studentId: String(row.student_id),
    dateIso: String(row.checkin_date),
    goalIds: parseJsonArray(row.goal_ids_json),
    note: String(row.note || ""),
    updatedAt: String(row.updated_at || ""),
  }));
}

export function mapStudentSkillRow(row: Record<string, unknown>): StudentSkill {
  const rawCat = String(row.category || "Technical");
  const category: SkillCategory = rawCat === "Soft Skill" ? "Soft Skill" : "Technical";
  const rawProf = String(row.proficiency || "Proficient");
  const proficiency: SkillProficiency =
    rawProf === "Developing" ||
    rawProf === "Proficient" ||
    rawProf === "Advanced" ||
    rawProf === "Mastery"
      ? rawProf
      : "Proficient";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    name: String(row.name),
    category,
    proficiency,
    evidenceTitle: String(row.evidence_title || ""),
    evidenceUrl: String(row.evidence_url || ""),
    evidenceNote: String(row.evidence_note || ""),
    verifiedByTeacher: Number(row.verified_by_teacher) === 1,
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

export function getStudentSkillsForStudent(studentId: string): StudentSkill[] {
  const rows = db
    .prepare("SELECT * FROM student_skills WHERE student_id = ? ORDER BY created_at DESC")
    .all(studentId) as Record<string, unknown>[];
  return rows.map(mapStudentSkillRow);
}

export function mapGrowthNewsletterRow(row: Record<string, unknown>): GrowthNewsletter {
  let weeklyMetrics: GrowthNewsletterMetrics = {
    deepWorkHours: 0,
    goalStreakDays: 0,
    goalsCompletedCount: 0,
    skillsDocumentedCount: 0,
  };
  try {
    const parsed = JSON.parse(String(row.weekly_metrics_json || "{}"));
    if (parsed && typeof parsed === "object") {
      weeklyMetrics = {
        deepWorkHours: Number(parsed.deepWorkHours || 0),
        goalStreakDays: Number(parsed.goalStreakDays || 0),
        goalsCompletedCount: Number(parsed.goalsCompletedCount || 0),
        skillsDocumentedCount: Number(parsed.skillsDocumentedCount || 0),
      };
    }
  } catch {
    // keep defaults
  }

  return {
    id: String(row.id),
    studentId: String(row.student_id),
    weekLabel: String(row.week_label),
    headline: String(row.headline),
    editorialSummary: String(row.editorial_summary),
    milestonesReached: parseJsonArray(row.milestones_json),
    topSkillsDeveloped: parseJsonArray(row.top_skills_json),
    learningRecommendations: parseJsonArray(row.recommendations_json),
    weeklyMetrics,
    createdAt: String(row.created_at || ""),
  };
}

export function getGrowthNewslettersForStudent(studentId: string): GrowthNewsletter[] {
  const rows = db
    .prepare(
      "SELECT * FROM growth_newsletters WHERE student_id = ? ORDER BY created_at DESC LIMIT 12"
    )
    .all(studentId) as Record<string, unknown>[];
  return rows.map(mapGrowthNewsletterRow);
}

export function mapCareerMilestoneRow(
  row: Record<string, unknown>,
  student: StudentProfile
): CareerMilestone {
  const progress = Math.max(0, Math.min(100, Math.round(Number(row.progress || 0))));
  const rawStatus = String(row.status || "Planned") as CareerMilestoneStatus;
  const status: CareerMilestoneStatus =
    progress >= 100
      ? "Completed"
      : rawStatus === "In Progress" || rawStatus === "Completed" || rawStatus === "Planned"
        ? rawStatus
        : "Planned";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    title: String(row.title),
    careerTrack: String(row.career_track || "General Pathway"),
    category: (String(row.category) as CareerMilestoneCategory) || "Skill & Certification",
    targetDate: String(row.target_date),
    progress,
    status,
    notes: String(row.notes || ""),
    evidenceUrl: String(row.evidence_url || ""),
    tasks: parseMilestoneTasks(row.tasks_json),
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listStudyCirclesForUser(viewerUid: string): StudyCircle[] {
  const circles = db
    .prepare("SELECT * FROM study_circles ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];

  const members = db
    .prepare("SELECT circle_id, user_uid, display_name FROM study_circle_members ORDER BY joined_at ASC")
    .all() as Array<{ circle_id: string; user_uid: string; display_name: string }>;

  const membersByCircle = new Map<string, Array<{ user_uid: string; display_name: string }>>();
  for (const m of members) {
    const arr = membersByCircle.get(m.circle_id) ?? [];
    arr.push(m);
    membersByCircle.set(m.circle_id, arr);
  }

  return circles.map((row) => {
    const id = String(row.id);
    const circleMembers = membersByCircle.get(id) ?? [];
    const createdByUid = String(row.created_by_uid);
    return {
      id,
      name: String(row.name),
      subject: String(row.subject),
      curriculum: String(row.curriculum),
      focusTags: parseJsonArray(row.focus_tags_json),
      meetingCadence: String(row.meeting_cadence),
      description: String(row.description),
      maxMembers: Math.max(2, Math.min(30, Number(row.max_members || 16))),
      memberCount: circleMembers.length,
      memberNames: circleMembers.map((m) => m.display_name),
      isMember: circleMembers.some((m) => m.user_uid === viewerUid),
      isLead: createdByUid === viewerUid,
      createdByUid,
      createdByName: String(row.created_by_name),
      createdAt: String(row.created_at),
    };
  });
}

export function mapPeerMentorshipRow(
  row: Record<string, unknown>,
  viewerUid: string
): PeerMentorshipPost {
  const authorUid = String(row.author_uid);
  const partnerUid = String(row.partner_uid ?? "");
  return {
    id: String(row.id),
    postType: (String(row.post_type) === "request" ? "request" : "offer") as MentorshipPostType,
    subject: String(row.subject),
    curriculum: String(row.curriculum),
    topicSummary: String(row.topic_summary),
    availability: String(row.availability),
    authorUid,
    authorName: String(row.author_name),
    partnerUid,
    partnerName: String(row.partner_name ?? ""),
    status: (
      ["Open", "Matched", "Completed"].includes(String(row.status))
        ? String(row.status)
        : "Open"
    ) as MentorshipStatus,
    isAuthor: authorUid === viewerUid,
    isPartner: Boolean(partnerUid) && partnerUid === viewerUid,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listPeerMentorshipPosts(viewerUid: string): PeerMentorshipPost[] {
  const rows = db
    .prepare("SELECT * FROM peer_mentorship_posts ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map((row) => mapPeerMentorshipRow(row, viewerUid));
}

export function mapFocusSessionRow(
  row: Record<string, unknown>,
  student: StudentProfile
): FocusSession {
  const modeRaw = String(row.session_mode ?? "25m Focus");
  const sessionMode: FocusSession["sessionMode"] =
    modeRaw === "50m Deep Block" || modeRaw === "Custom" ? modeRaw : "25m Focus";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    authorizedUids: buildAuthorizedUids(student),
    subject: String(row.subject),
    sessionLabel: String(row.session_label),
    durationMinutes: Math.max(1, Math.min(180, Number(row.duration_minutes || 25))),
    sessionMode,
    completedAt: String(row.completed_at),
    createdByUid: String(row.created_by_uid),
    createdAt: String(row.created_at),
  };
}

const VALID_SPOTLIGHT_CATEGORIES: SpotlightCategory[] = [
  "Academic Breakthrough",
  "STEM & Engineering",
  "Leadership & Community",
  "Creative & Arts",
  "Athletics & Resilience",
];

export function listStudentSpotlightsForUser(viewerUid: string): StudentSpotlight[] {
  const rows = db
    .prepare("SELECT * FROM student_spotlights ORDER BY featured DESC, created_at DESC")
    .all() as Record<string, unknown>[];
  const applauseRows = db
    .prepare("SELECT spotlight_id, user_uid FROM student_spotlight_applause")
    .all() as Array<{ spotlight_id: string; user_uid: string }>;

  const applauseBySpotlight = new Map<string, Set<string>>();
  for (const r of applauseRows) {
    const set = applauseBySpotlight.get(r.spotlight_id) ?? new Set<string>();
    set.add(r.user_uid);
    applauseBySpotlight.set(r.spotlight_id, set);
  }

  return rows
    .map((row) => {
      const id = String(row.id);
      const rawCat = String(row.category ?? "");
      const category: SpotlightCategory = VALID_SPOTLIGHT_CATEGORIES.includes(
        rawCat as SpotlightCategory
      )
        ? (rawCat as SpotlightCategory)
        : "STEM & Engineering";
      const submittedByUid = String(row.submitted_by_uid);
      const voters = applauseBySpotlight.get(id) ?? new Set<string>();
      return {
        id,
        title: String(row.title),
        category,
        curriculum: String(row.curriculum),
        summary: String(row.summary),
        impactMetric: String(row.impact_metric),
        artifactUrl: sanitizeHttpUrl(String(row.artifact_url ?? "")),
        studentName: String(row.student_name),
        submittedByUid,
        featured: Boolean(Number(row.featured)),
        applauseCount: voters.size,
        hasApplauded: voters.has(viewerUid),
        isOwner: submittedByUid === viewerUid,
        createdAt: String(row.created_at),
      };
    })
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      if (b.applauseCount !== a.applauseCount) return b.applauseCount - a.applauseCount;
      return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
    });
}

const VALID_CHALLENGE_CATEGORIES: ChallengeCategory[] = [
  "Academic Sprint",
  "Deep Work",
  "STEM & Problem Solving",
  "Reading & Communication",
  "Community & Habits",
];

export function getGlobalChallengesSnapshot(viewerUid: string): {
  challenges: GlobalChallenge[];
  leaderboard: ChallengeLeaderboardEntry[];
} {
  const challengeRows = db
    .prepare("SELECT * FROM global_challenges ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  const entryRows = db
    .prepare("SELECT * FROM global_challenge_entries")
    .all() as Array<{
    challenge_id: string;
    user_uid: string;
    display_name: string;
    progress_value: number;
    completed: number;
  }>;

  const challengeMetaMap = new Map<
    string,
    { targetValue: number; xpReward: number }
  >();
  const entriesByChallenge = new Map<string, typeof entryRows>();

  for (const c of challengeRows) {
    challengeMetaMap.set(String(c.id), {
      targetValue: Math.max(1, Number(c.target_value || 1)),
      xpReward: Math.max(25, Number(c.xp_reward || 100)),
    });
  }

  for (const e of entryRows) {
    const arr = entriesByChallenge.get(e.challenge_id) ?? [];
    arr.push(e);
    entriesByChallenge.set(e.challenge_id, arr);
  }

  const challenges: GlobalChallenge[] = challengeRows.map((row) => {
    const id = String(row.id);
    const rawCat = String(row.category ?? "");
    const category: ChallengeCategory = VALID_CHALLENGE_CATEGORIES.includes(
      rawCat as ChallengeCategory
    )
      ? (rawCat as ChallengeCategory)
      : "Academic Sprint";
    const targetValue = Math.max(1, Number(row.target_value || 1));
    const xpReward = Math.max(25, Number(row.xp_reward || 100));
    const entries = entriesByChallenge.get(id) ?? [];
    const mine = entries.find((e) => e.user_uid === viewerUid);

    return {
      id,
      title: String(row.title),
      category,
      weekLabel: String(row.week_label),
      unitLabel: String(row.unit_label),
      targetValue,
      xpReward,
      description: String(row.description),
      endsAt: String(row.ends_at),
      participantCount: entries.length,
      myProgress: mine ? Math.min(targetValue, Math.max(0, Number(mine.progress_value || 0))) : 0,
      myCompleted: Boolean(mine && (Number(mine.completed) === 1 || mine.progress_value >= targetValue)),
      isJoined: Boolean(mine),
      createdByUid: String(row.created_by_uid),
      createdAt: String(row.created_at),
    };
  });

  const userTotals = new Map<
    string,
    {
      userUid: string;
      displayName: string;
      totalXp: number;
      completedChallenges: number;
      totalProgressUnits: number;
    }
  >();

  for (const e of entryRows) {
    const meta = challengeMetaMap.get(e.challenge_id);
    if (!meta) continue;
    const clampedProgress = Math.min(meta.targetValue, Math.max(0, Number(e.progress_value || 0)));
    const isCompleted = Number(e.completed) === 1 || clampedProgress >= meta.targetValue;
    const earnedXp = isCompleted
      ? meta.xpReward
      : Math.round((clampedProgress / meta.targetValue) * meta.xpReward * 0.75);

    const existing = userTotals.get(e.user_uid) ?? {
      userUid: e.user_uid,
      displayName: e.display_name,
      totalXp: 0,
      completedChallenges: 0,
      totalProgressUnits: 0,
    };
    existing.totalXp += earnedXp;
    existing.completedChallenges += isCompleted ? 1 : 0;
    existing.totalProgressUnits += clampedProgress;
    userTotals.set(e.user_uid, existing);
  }

  const leaderboard: ChallengeLeaderboardEntry[] = Array.from(userTotals.values())
    .sort((a, b) => {
      if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
      if (b.completedChallenges !== a.completedChallenges) {
        return b.completedChallenges - a.completedChallenges;
      }
      return b.totalProgressUnits - a.totalProgressUnits;
    })
    .slice(0, 15)
    .map((entry, idx) => ({
      rank: idx + 1,
      userUid: entry.userUid,
      displayName: entry.displayName,
      totalXp: entry.totalXp,
      completedChallenges: entry.completedChallenges,
      totalProgressUnits: entry.totalProgressUnits,
      isCurrentUser: entry.userUid === viewerUid,
    }));

  return { challenges, leaderboard };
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
  let inputSummary: Record<string, unknown> | undefined;
  try {
    const parsed = JSON.parse(String(row.input_summary_json || "{}"));
    if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
      inputSummary = parsed as Record<string, unknown>;
    }
  } catch {
    inputSummary = undefined;
  }
  const rawSufficiency = String(row.data_sufficiency || "moderate");
  const dataSufficiency: AiDataSufficiency =
    rawSufficiency === "insufficient" ||
    rawSufficiency === "limited" ||
    rawSufficiency === "moderate" ||
    rawSufficiency === "rich"
      ? rawSufficiency
      : "moderate";
  const rawReview = String(row.review_status || "pending_review");
  const reviewStatus: AiReportReviewStatus =
    rawReview === "accepted" || rawReview === "rejected" || rawReview === "pending_review"
      ? rawReview
      : "pending_review";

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
    modelUsed: String(row.model_used || ""),
    dataSufficiency,
    limitations: parseJsonArray(row.limitations_json),
    inputSummary,
    reviewStatus,
    reviewedByUid: String(row.reviewed_by_uid || ""),
    reviewedByName: String(row.reviewed_by_name || ""),
    reviewedAt: String(row.reviewed_at || ""),
    reviewerNotes: String(row.reviewer_notes || ""),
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
  let context: Record<string, unknown> | undefined;
  try {
    const parsed = JSON.parse(String(row.context_json || "{}"));
    if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
      context = parsed as Record<string, unknown>;
    }
  } catch {
    context = undefined;
  }
  return {
    id: String(row.id),
    actorUid: String(row.actor_uid),
    actorEmail: String(row.actor_email),
    actorRole: String(row.actor_role || ""),
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    details: String(row.details),
    context,
    createdAt: String(row.created_at),
  };
}

export function insertAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  context?: Record<string, unknown>;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_uid, actor_email, actor_role, action, target_type, target_id, details, context_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId(),
    params.actorUid,
    clip(params.actorEmail, 160),
    clip(params.actorRole, 40),
    clip(params.action, 120),
    clip(params.targetType, 60),
    clip(params.targetId, 128),
    clip(params.details, 600),
    JSON.stringify(params.context ?? {}),
    nowIso()
  );
}

export function getDeveloperConfig(): SystemConfig {
  const row = db
    .prepare("SELECT value_json, updated_at FROM system_config WHERE key = ?")
    .get("developerSecurity") as { value_json?: string; updated_at?: string } | undefined;
  if (!row?.value_json) {
    return {
      aiModel: "prowessify-edu-core-v1",
      aiAdvisoryThreshold: 65,
      maintenanceMode: false,
    };
  }
  try {
    const parsed = JSON.parse(row.value_json) as SystemConfig;
    const normalizedModel =
      parsed.aiModel && parsed.aiModel.toLowerCase().includes("gemini")
        ? "prowessify-edu-core-v1"
        : parsed.aiModel || "prowessify-edu-core-v1";
    return {
      ...parsed,
      aiModel: normalizedModel,
      updatedAt: row.updated_at,
    };
  } catch {
    return {
      aiModel: "prowessify-edu-core-v1",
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

export function allocateUniqueLinkCode(): string {
  let code = generateLinkCode();
  for (let i = 0; i < 8; i++) {
    const exists = db.prepare("SELECT 1 FROM link_codes WHERE code = ?").get(code);
    if (!exists) return code;
    code = generateLinkCode();
  }
  return `PRW-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

export function rotateStudentLinkCode(
  studentId: string,
  ownerUid: string,
  issuedByUid: string
): { code: string; expiresAt: string } {
  const now = nowIso();
  const expiresAt = defaultLinkCodeExpiryIso();
  const nextCode = allocateUniqueLinkCode();
  db.prepare("UPDATE link_codes SET revoked = 1 WHERE student_id = ?").run(studentId);
  db.prepare(
    `INSERT INTO link_codes (code, student_id, owner_uid, expires_at, max_uses, uses_count, revoked, issued_by_uid, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(nextCode, studentId, ownerUid, expiresAt, DEFAULT_LINK_CODE_MAX_USES, issuedByUid, now);
  db.prepare("UPDATE students SET link_code = ?, updated_at = ? WHERE id = ?").run(
    nextCode,
    now,
    studentId
  );
  return { code: nextCode, expiresAt };
}

export function revokeStudentLinkCodes(studentId: string): void {
  db.prepare("UPDATE link_codes SET revoked = 1 WHERE student_id = ?").run(studentId);
  db.prepare("UPDATE students SET updated_at = ? WHERE id = ?").run(nowIso(), studentId);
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
  const code = allocateUniqueLinkCode();
  const now = nowIso();
  const expiresAt = defaultLinkCodeExpiryIso();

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
    `INSERT INTO link_codes (code, student_id, owner_uid, expires_at, max_uses, uses_count, revoked, issued_by_uid, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(code, id, params.ownerUid, expiresAt, DEFAULT_LINK_CODE_MAX_USES, params.ownerUid, now);

  if (params.parentalConsentVerified) {
    recordParentalConsent({
      studentId: id,
      parentUid: params.ownerUid,
      status: "granted",
      consentVersion: "v2026.1",
      consentMethod: "cohort_seed",
      note: "Demo comparison cohort consent initialized.",
    });
  }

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

  // Seed default peer-led study circles if empty
  const circleCount = db.prepare("SELECT COUNT(*) AS count FROM study_circles").get() as {
    count: number;
  };
  if (circleCount.count === 0) {
    const now = nowIso();
    const insertCircle = db.prepare(
      `INSERT INTO study_circles (
        id, name, subject, curriculum, focus_tags_json, meeting_cadence,
        description, max_members, created_by_uid, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertMember = db.prepare(
      `INSERT INTO study_circle_members (circle_id, user_uid, display_name, role, joined_at)
       VALUES (?, ?, ?, ?, ?)`
    );

    const starterCircles = [
      {
        id: "circle-applied-math",
        name: "Applied Calculus & Problem Solving Guild",
        subject: "Mathematics",
        curriculum: "All Curricula",
        focusTags: ["Mathematics", "Problem Solving", "Critical Thinking", "Past Papers"],
        meetingCadence: "Wed & Sat · 4:30 PM",
        description:
          "Peer-led walkthroughs of multi-step algebra, trigonometry, and calculus problems with timed challenge sprints.",
        maxMembers: 16,
        leadUid: "seed-peer-amina",
        leadName: "Amina W.",
        peers: ["Amina W.", "Brian K.", "Faith N."],
      },
      {
        id: "circle-stem-makers",
        name: "Integrated Science & Robotics Lab Circle",
        subject: "Integrated Science",
        curriculum: "CBC",
        focusTags: ["Applied Sciences", "Physics", "Robotics", "Lab Practicals"],
        meetingCadence: "Thu · 5:00 PM",
        description:
          "Design inquiry experiments, compare lab hypotheses, and critique science fair prototypes before rubric grading.",
        maxMembers: 14,
        leadUid: "seed-peer-david",
        leadName: "David O.",
        peers: ["David O.", "Mercy T.", "Kevin M."],
      },
      {
        id: "circle-debate-writing",
        name: "Structured Argument & Literature Circle",
        subject: "English & Literature",
        curriculum: "All Curricula",
        focusTags: ["Leadership", "Debate", "Essay Craft", "Communication"],
        meetingCadence: "Tue · 4:00 PM",
        description:
          "Peer essay feedback swaps, persuasive speaking drills, and analytical breakdown of set texts.",
        maxMembers: 12,
        leadUid: "seed-peer-zainab",
        leadName: "Zainab H.",
        peers: ["Zainab H.", "Samuel R."],
      },
      {
        id: "circle-code-design",
        name: "Computer Studies & Civic Tech Builders",
        subject: "Computer Studies",
        curriculum: "IGCSE",
        focusTags: ["Computer Studies", "Coding", "Design & Innovation", "Projects"],
        meetingCadence: "Sat · 10:30 AM",
        description:
          "Weekly build-and-demo sessions covering algorithms, Python notebooks, and student portfolio projects.",
        maxMembers: 18,
        leadUid: "seed-peer-ian",
        leadName: "Ian M.",
        peers: ["Ian M.", "Chloe W.", "Tariq A."],
      },
    ];

    for (const c of starterCircles) {
      insertCircle.run(
        c.id,
        c.name,
        c.subject,
        c.curriculum,
        JSON.stringify(c.focusTags),
        c.meetingCadence,
        c.description,
        c.maxMembers,
        c.leadUid,
        c.leadName,
        now
      );
      c.peers.forEach((peerName, idx) => {
        insertMember.run(
          c.id,
          idx === 0 ? c.leadUid : `${c.leadUid}-m${idx}`,
          peerName,
          idx === 0 ? "lead" : "member",
          now
        );
      });
    }
  }

  const mentorshipCount = db
    .prepare("SELECT COUNT(*) AS count FROM peer_mentorship_posts")
    .get() as { count: number };
  if (mentorshipCount.count === 0) {
    const now = nowIso();
    const insertMentorship = db.prepare(
      `INSERT INTO peer_mentorship_posts (
        id, post_type, subject, curriculum, topic_summary, availability,
        author_uid, author_name, partner_uid, partner_name, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const starterMentorships = [
      {
        id: "mentor-offer-math",
        postType: "offer",
        subject: "Mathematics",
        curriculum: "CBC",
        topicSummary:
          "Happy to mentor peers on algebraic word problems, functions, and exam pacing strategies.",
        availability: "Tue & Thu · 5:00 PM",
        authorUid: "seed-mentor-amara",
        authorName: "Amara K.",
      },
      {
        id: "mentor-offer-cs",
        postType: "offer",
        subject: "Computer Studies",
        curriculum: "IGCSE",
        topicSummary:
          "Offering 1-on-1 code walkthroughs for Python loops, pseudocode tracing, and portfolio demos.",
        availability: "Sat · 11:00 AM",
        authorUid: "seed-mentor-ian",
        authorName: "Ian M.",
      },
      {
        id: "mentor-req-physics",
        postType: "request",
        subject: "Integrated Science",
        curriculum: "CBC",
        topicSummary:
          "Looking for a peer mentor to review mechanics graphs, lab write-up structure, and error analysis.",
        availability: "Mon & Wed · 4:30 PM",
        authorUid: "seed-mentee-faith",
        authorName: "Faith N.",
      },
      {
        id: "mentor-req-essays",
        postType: "request",
        subject: "English & Literature",
        curriculum: "All Curricula",
        topicSummary:
          "Seeking feedback partner for argumentative essay thesis statements and timed comprehension drills.",
        availability: "Fri · 4:00 PM",
        authorUid: "seed-mentee-david",
        authorName: "David O.",
      },
    ];

    for (const m of starterMentorships) {
      insertMentorship.run(
        m.id,
        m.postType,
        m.subject,
        m.curriculum,
        m.topicSummary,
        m.availability,
        m.authorUid,
        m.authorName,
        "",
        "",
        "Open",
        now,
        now
      );
    }
  }

  const spotlightCount = db
    .prepare("SELECT COUNT(*) AS count FROM student_spotlights")
    .get() as { count: number };
  if (spotlightCount.count === 0) {
    const now = nowIso();
    const insertSpotlight = db.prepare(
      `INSERT INTO student_spotlights (
        id, title, category, curriculum, summary, impact_metric, artifact_url,
        student_name, submitted_by_uid, featured, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertApplause = db.prepare(
      "INSERT OR IGNORE INTO student_spotlight_applause (spotlight_id, user_uid, created_at) VALUES (?, ?, ?)"
    );

    const starterSpotlights = [
      {
        id: "spotlight-solar-water-sensor",
        title: "Low-Cost Solar Soil & Rainwater Telemetry Kit",
        category: "STEM & Engineering",
        curriculum: "CBC",
        summary:
          "Built a solar-powered microcontroller sensor array that logs school garden soil moisture and alerts student agriculture clubs before crops stress.",
        impactMetric: "1st Place · Regional Science & Engineering Fair",
        studentName: "Amara K.",
        submittedByUid: "seed-spotlight-amara",
        featured: 1,
        applauseUids: ["seed-peer-1", "seed-peer-2", "seed-peer-3", "seed-peer-4", "seed-peer-5"],
      },
      {
        id: "spotlight-peer-literacy-drive",
        title: "Weekend Junior Reading & Essay Coaching Circle",
        category: "Leadership & Community",
        curriculum: "All Curricula",
        summary:
          "Organized 8 Saturday peer-coaching clinics helping Grade 7 learners build structured argument outlines and reading fluency.",
        impactMetric: "34 younger peers coached · 92% rubric pass rate",
        studentName: "Zainab H.",
        submittedByUid: "seed-spotlight-zainab",
        featured: 0,
        applauseUids: ["seed-peer-1", "seed-peer-2", "seed-peer-3"],
      },
      {
        id: "spotlight-civic-data-notebook",
        title: "Open-Data Local Transit & Commute Time Study",
        category: "Academic Breakthrough",
        curriculum: "IGCSE",
        summary:
          "Collected 200+ anonymous student commute samples and modeled peak school-gate arrival times using Python visual notebooks.",
        impactMetric: "Presented to School Operations Committee",
        studentName: "Ian M.",
        submittedByUid: "seed-spotlight-ian",
        featured: 0,
        applauseUids: ["seed-peer-1", "seed-peer-4"],
      },
    ];

    for (const s of starterSpotlights) {
      insertSpotlight.run(
        s.id,
        s.title,
        s.category,
        s.curriculum,
        s.summary,
        s.impactMetric,
        "",
        s.studentName,
        s.submittedByUid,
        s.featured,
        now
      );
      for (const uid of s.applauseUids) {
        insertApplause.run(s.id, uid, now);
      }
    }
  }

  const challengeCount = db
    .prepare("SELECT COUNT(*) AS count FROM global_challenges")
    .get() as { count: number };
  if (challengeCount.count === 0) {
    const now = nowIso();
    const endsAt = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);
    const insertChallenge = db.prepare(
      `INSERT INTO global_challenges (
        id, title, category, week_label, unit_label, target_value, xp_reward,
        description, ends_at, created_by_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertEntry = db.prepare(
      `INSERT OR IGNORE INTO global_challenge_entries (
        challenge_id, user_uid, display_name, progress_value, completed, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`
    );

    const starterChallenges = [
      {
        id: "challenge-weekly-deep-work",
        title: "Deep Work 100-Minute Focus Sprint",
        category: "Deep Work",
        weekLabel: "Weekly Mission · Nov W4",
        unitLabel: "mins",
        targetValue: 100,
        xpReward: 150,
        description:
          "Complete four 25-minute Pomodoro study blocks across any subject this week without distractions.",
      },
      {
        id: "challenge-weekly-math-drills",
        title: "Applied Problem Solving: 15 Structured Solutions",
        category: "STEM & Problem Solving",
        weekLabel: "Weekly Mission · Nov W4",
        unitLabel: "problems",
        targetValue: 15,
        xpReward: 140,
        description:
          "Work through 15 multi-step math, physics, or coding problems showing every intermediate reasoning step.",
      },
      {
        id: "challenge-weekly-reading-synthesis",
        title: "Critical Reading & Synthesis: 40 Pages",
        category: "Reading & Communication",
        weekLabel: "Weekly Mission · Nov W4",
        unitLabel: "pages",
        targetValue: 40,
        xpReward: 120,
        description:
          "Read 40 pages of literature, science journals, or curriculum extension notes and summarize key takeaways.",
      },
      {
        id: "challenge-weekly-peer-boost",
        title: "Community Mentor & Habit Streak Mission",
        category: "Community & Habits",
        weekLabel: "Weekly Mission · Nov W4",
        unitLabel: "actions",
        targetValue: 5,
        xpReward: 110,
        description:
          "Complete 5 positive actions: check in on daily habits, join a study circle session, or applaud a peer spotlight.",
      },
    ];

    for (const c of starterChallenges) {
      insertChallenge.run(
        c.id,
        c.title,
        c.category,
        c.weekLabel,
        c.unitLabel,
        c.targetValue,
        c.xpReward,
        c.description,
        endsAt,
        "system-seed",
        now
      );
    }

    const seedLeaderboard = [
      { cid: "challenge-weekly-deep-work", uid: "seed-peer-amara", name: "Amara K.", val: 100, done: 1 },
      { cid: "challenge-weekly-math-drills", uid: "seed-peer-amara", name: "Amara K.", val: 15, done: 1 },
      { cid: "challenge-weekly-peer-boost", uid: "seed-peer-amara", name: "Amara K.", val: 4, done: 0 },
      { cid: "challenge-weekly-deep-work", uid: "seed-peer-ian", name: "Ian M.", val: 100, done: 1 },
      { cid: "challenge-weekly-math-drills", uid: "seed-peer-ian", name: "Ian M.", val: 11, done: 0 },
      { cid: "challenge-weekly-reading-synthesis", uid: "seed-peer-zainab", name: "Zainab H.", val: 40, done: 1 },
      { cid: "challenge-weekly-peer-boost", uid: "seed-peer-zainab", name: "Zainab H.", val: 5, done: 1 },
      { cid: "challenge-weekly-deep-work", uid: "seed-peer-faith", name: "Faith N.", val: 75, done: 0 },
      { cid: "challenge-weekly-reading-synthesis", uid: "seed-peer-faith", name: "Faith N.", val: 28, done: 0 },
    ];

    for (const row of seedLeaderboard) {
      insertEntry.run(row.cid, row.uid, row.name, row.val, row.done, now);
    }
  }

  // Optional automated platform_owner bootstrap when DEVELOPER_ADMIN_PASSWORD is supplied via environment secret
  const rawAdminPass = process.env.DEVELOPER_ADMIN_PASSWORD?.trim();
  const envAdminPass =
    rawAdminPass && rawAdminPass !== "6767" && rawAdminPass !== "676767" ? rawAdminPass : "";
  const existingOwner = db
    .prepare("SELECT uid FROM users WHERE LOWER(email) = ? OR role = 'platform_owner' LIMIT 1")
    .get(PLATFORM_OWNER_EMAIL.toLowerCase()) as { uid?: string } | undefined;

  if (!existingOwner && envAdminPass.length >= 8) {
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

initializePhase2To7Schema(db);
initializeIntelligenceSchema(db);
bootstrapInitialDatabaseData();

export function getDatabaseStorageMetrics() {
  const activeDbPath = getActiveDatabasePath();
  const backupDir = resolveBackupDirectory();
  const mainFileBytes = safeFileSize(activeDbPath);
  const walFileBytes = safeFileSize(`${activeDbPath}-wal`);
  const shmFileBytes = safeFileSize(`${activeDbPath}-shm`);
  const totalActiveBytes = mainFileBytes + walFileBytes + shmFileBytes;
  const totalActiveMb = Number((totalActiveBytes / (1024 * 1024)).toFixed(2));
  const rawThresholdEnv = process.env.DB_WARNING_THRESHOLD_MB?.trim();
  const rawThresholdMb =
    rawThresholdEnv && rawThresholdEnv !== "6767" && rawThresholdEnv !== "676767"
      ? Number(rawThresholdEnv)
      : 512;
  const warningThresholdMb =
    Number.isFinite(rawThresholdMb) && rawThresholdMb > 0 ? rawThresholdMb : 512;

  let backupCount = 0;
  let backupTotalBytes = 0;
  let latestBackupAt: string | null = null;
  let latestBackupBytes = 0;
  if (fs.existsSync(backupDir)) {
    const backups = fs
      .readdirSync(backupDir)
      .filter((name) => name.endsWith(".db"))
      .map((name) => {
        const full = path.join(backupDir, name);
        const st = fs.statSync(full);
        return { name, st };
      })
      .filter((entry) => entry.st.isFile())
      .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
    backupCount = backups.length;
    for (const b of backups) {
      backupTotalBytes += b.st.size;
    }
    if (backups.length > 0) {
      latestBackupAt = new Date(backups[0].st.mtimeMs).toISOString();
      latestBackupBytes = backups[0].st.size;
    }
  }

  let journalMode = "wal";
  try {
    const jm = db.prepare("PRAGMA journal_mode;").get() as { journal_mode?: string } | undefined;
    if (jm?.journal_mode) journalMode = String(jm.journal_mode);
  } catch {
    // ignore
  }

  const repoLocalDataDir = path.resolve(ROOT_DIR, "data");
  const isInsideRepoLocalData =
    activeDbPath === repoLocalDataDir ||
    activeDbPath.startsWith(repoLocalDataDir + path.sep);
  const tmpDir = path.resolve(os.tmpdir());
  const isInTmpFallback =
    usingFallbackTmpStorage ||
    activeDbPath.startsWith(tmpDir + path.sep);
  const hasExternalDataDir = Boolean(
    process.env.DATA_DIR?.trim() ||
      process.env.PROWESSIFY_DATA_DIR?.trim() ||
      (process.env.DATABASE_PATH?.trim() && !isInsideRepoLocalData && !isInTmpFallback)
  );
  const ephemeralStorageRisk = (isInsideRepoLocalData || isInTmpFallback) && !hasExternalDataDir;

  return {
    databaseBasename: path.basename(activeDbPath),
    usingExternalVolume: hasExternalDataDir,
    ephemeralStorageRisk,
    ephemeralStorageNote: usingFallbackTmpStorage
      ? "Preferred ./data directory was not writable by container user; SQLite fell back to ephemeral OS temp storage. Mount a writable persistent volume at DATA_DIR (/data) for production persistence."
      : ephemeralStorageRisk
        ? "SQLite is stored in local ./data inside the app directory. Containerized or serverless hosts without a mounted persistent volume reset this directory on redeploy."
        : "Database path points outside repository ./data.",
    journalMode,
    mainFileBytes,
    walFileBytes,
    shmFileBytes,
    totalActiveBytes,
    totalActiveMb,
    warningThresholdMb,
    warningExceeded: totalActiveMb >= warningThresholdMb,
    walCheckpointRecommended: walFileBytes >= 32 * 1024 * 1024,
    backupCount,
    backupTotalBytes,
    latestBackupAt,
    latestBackupBytes,
  };
}

export function createVerifiedDatabaseBackup(outputPath?: string): {
  backupPath: string;
  bytes: number;
  integrity: string;
  createdAt: string;
} {
  const backupDir = resolveBackupDirectory();
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = outputPath
    ? path.resolve(outputPath)
    : path.join(backupDir, `prowessify-backup-${stamp}.db`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
  const escaped = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);

  const verifyDb = new DatabaseSync(target, { readOnly: true });
  try {
    const row = verifyDb
      .prepare("PRAGMA integrity_check")
      .get() as { integrity_check?: string } | undefined;
    const integrity = String(row?.integrity_check || "");
    if (integrity.toLowerCase() !== "ok") {
      throw new Error(`Backup verification failed: ${integrity}`);
    }
    const createdAt = nowIso();
    saveDeveloperConfig({ lastBackupAt: createdAt });
    return {
      backupPath: target,
      bytes: fs.statSync(target).size,
      integrity,
      createdAt,
    };
  } finally {
    verifyDb.close();
  }
}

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
