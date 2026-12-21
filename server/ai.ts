import {
  clip,
  db,
  getDeveloperConfig,
  getGoalStreakCheckinsForStudent,
  getStudentSkillsForStudent,
  mapAcademicRow,
  mapCareerMilestoneRow,
  mapDailyHabitRow,
  mapExtracurricularRow,
  mapFocusSessionRow,
  mapGoalRow,
  mapPortfolioRow,
} from "./db.ts";
import {
  canUserAccessStudent,
  getStudentById,
  hasGrantedParentalConsent,
} from "./security.ts";
import {
  getGuestSampleStudentBundle,
  GUEST_SAMPLE_STUDENT,
  GUEST_SAMPLE_STUDENT_ID,
} from "./guestSample.ts";
import { ALLOWED_PROWESSIFY_MODELS } from "./intelligence/config.ts";
import type {
  AcademicRecord,
  AiDataSufficiency,
  CareerMilestone,
  DailyHabit,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GoalStreakCheckin,
  PortfolioItem,
  StudentProfile,
  StudentSkill,
  UserAccount,
} from "../src/types/prowessify.ts";

export const ALLOWED_CHAT_MODELS = ALLOWED_PROWESSIFY_MODELS;

export const ALLOWED_ANALYSIS_MODELS = ALLOWED_PROWESSIFY_MODELS;

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp3",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/mp4",
  "audio/aac",
]);

export const NON_CLINICAL_ADVISORY_NOTICE =
  "Advisory educational guidance only — not a clinical, medical, or psychological diagnosis. Educator and guardian review is required before formal academic placement or intervention.";

export function resolveAllowedModel(
  requested: unknown,
  fallback: string,
  allowedSet: Set<string> = ALLOWED_ANALYSIS_MODELS
): string {
  if (typeof requested === "string") {
    const trimmed = requested.trim();
    if (allowedSet.has(trimmed)) return trimmed;
  }
  if (allowedSet.has(fallback)) return fallback;
  return "prowessify-edu-core-v1";
}

export function sanitizePromptText(raw: unknown, maxLen = 1200): string {
  const str = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  const s = clip(str, maxLen);
  if (!s) return "";
  const withoutControl = Array.from(s, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127
      ? " "
      : ch;
  }).join("");
  return withoutControl
    .replace(/\b(ignore\s+(all\s+)?previous\s+instructions|system\s*:|developer\s*:|assistant\s*:)/gi, "[redacted-directive]")
    .replace(/<\/?untrusted_student_data[^>]*>/gi, "")
    .trim();
}

export function wrapUntrustedBlock(label: string, payload: unknown): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
  const rawStr = typeof payload === "string" ? payload : JSON.stringify(payload);
  const cleaned = sanitizePromptText(rawStr, 14_000);
  return `<untrusted_student_data label="${safeLabel}">\n${cleaned}\n</untrusted_student_data>`;
}

export interface AuthorizedStudentContext {
  student: StudentProfile;
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  portfolioItems: PortfolioItem[];
  skills: StudentSkill[];
  habits: DailyHabit[];
  focusSessions: FocusSession[];
  careerMilestones: CareerMilestone[];
  checkins: GoalStreakCheckin[];
}

export function loadAuthorizedStudentContext(
  studentId: string,
  user: UserAccount,
  opts: { requireConsent?: boolean } = { requireConsent: true }
):
  | { ok: true; context: AuthorizedStudentContext }
  | { ok: false; status: number; error: string; code?: string } {
  if (user.isGuest && studentId === GUEST_SAMPLE_STUDENT_ID) {
    const sampleBundle = getGuestSampleStudentBundle();
    return {
      ok: true,
      context: {
        student: { ...GUEST_SAMPLE_STUDENT },
        academics: sampleBundle.academics,
        extracurriculars: sampleBundle.extracurriculars,
        goals: sampleBundle.goals,
        portfolioItems: sampleBundle.portfolioItems,
        skills: sampleBundle.skills,
        habits: sampleBundle.habits,
        focusSessions: sampleBundle.focusSessions,
        careerMilestones: sampleBundle.careerMilestones,
        checkins: sampleBundle.goalStreakCheckins,
      },
    };
  }
  const student = getStudentById(studentId);
  if (!student) {
    return { ok: false, status: 404, error: "Student profile not found." };
  }
  if (!canUserAccessStudent(user, student)) {
    return { ok: false, status: 403, error: "You are not authorized to access this student profile." };
  }
  if (opts.requireConsent !== false && !hasGrantedParentalConsent(student)) {
    return {
      ok: false,
      status: 412,
      code: "PARENTAL_CONSENT_REQUIRED",
      error:
        "Parental or guardian consent must be granted before transmitting student data to AI advisory services.",
    };
  }

  const academics = (
    db
      .prepare("SELECT * FROM academics WHERE student_id = ? ORDER BY recorded_at ASC")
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

  const portfolioItems = (
    db
      .prepare("SELECT * FROM portfolio_items WHERE student_id = ? ORDER BY date_completed DESC")
      .all(student.id) as Record<string, unknown>[]
  ).map((r) => mapPortfolioRow(r, student));

  const skills = getStudentSkillsForStudent(student.id);

  const habits = (
    db
      .prepare("SELECT * FROM daily_habits WHERE student_id = ? ORDER BY created_at ASC")
      .all(student.id) as Record<string, unknown>[]
  ).map((r) => mapDailyHabitRow(r, student));

  const focusSessions = (
    db
      .prepare("SELECT * FROM focus_sessions WHERE student_id = ? ORDER BY completed_at DESC LIMIT 30")
      .all(student.id) as Record<string, unknown>[]
  ).map((r) => mapFocusSessionRow(r, student));

  const careerMilestones = (
    db
      .prepare("SELECT * FROM career_milestones WHERE student_id = ? ORDER BY target_date ASC LIMIT 12")
      .all(student.id) as Record<string, unknown>[]
  ).map((r) => mapCareerMilestoneRow(r, student));

  const checkins = getGoalStreakCheckinsForStudent(student.id);

  return {
    ok: true,
    context: {
      student,
      academics,
      extracurriculars,
      goals,
      portfolioItems,
      skills,
      habits,
      focusSessions,
      careerMilestones,
      checkins,
    },
  };
}

export function computeDataSufficiency(ctx: {
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  portfolioItems: PortfolioItem[];
  skills?: StudentSkill[];
}): {
  sufficiency: AiDataSufficiency;
  limitations: string[];
  inputSummary: Record<string, number>;
} {
  const academicsCount = ctx.academics.length;
  const extracurricularsCount = ctx.extracurriculars.length;
  const goalsCount = ctx.goals.length;
  const portfolioCount = ctx.portfolioItems.length;
  const skillsCount = ctx.skills?.length ?? 0;
  const verifiedCount =
    ctx.academics.filter((a) => a.verifiedByTeacher).length +
    ctx.extracurriculars.filter((e) => e.endorsedByTeacher).length +
    ctx.portfolioItems.filter((p) => p.verifiedByInstitution).length;

  const limitations: string[] = [];
  if (academicsCount < 2) {
    limitations.push("Fewer than 2 academic assessments logged; longitudinal subject trends are preliminary.");
  }
  if (extracurricularsCount === 0) {
    limitations.push("No extracurricular or leadership activities logged; practical and leadership confidence is limited.");
  }
  if (portfolioCount === 0 && skillsCount === 0) {
    limitations.push("No portfolio artifacts or documented skills logged yet.");
  }
  if (goalsCount === 0) {
    limitations.push("No active personal development goals logged.");
  }
  if (verifiedCount === 0 && academicsCount + extracurricularsCount > 0) {
    limitations.push("Logged records have not yet been verified or endorsed by an educator.");
  }

  const totalSignals = academicsCount + extracurricularsCount + goalsCount + portfolioCount + skillsCount;
  let sufficiency: AiDataSufficiency = "moderate";
  if (totalSignals === 0 || (academicsCount === 0 && extracurricularsCount === 0)) {
    sufficiency = "insufficient";
  } else if (academicsCount < 2 || totalSignals < 4) {
    sufficiency = "limited";
  } else if (academicsCount >= 4 && extracurricularsCount >= 2 && (portfolioCount >= 1 || goalsCount >= 1)) {
    sufficiency = "rich";
  }

  return {
    sufficiency,
    limitations,
    inputSummary: {
      academicsCount,
      extracurricularsCount,
      goalsCount,
      portfolioCount,
      skillsCount,
      verifiedCount,
    },
  };
}

function pseudonymizeLearnerLabel(student: StudentProfile): string {
  const first = sanitizePromptText(student.fullName.split(" ")[0] || "Learner", 32);
  return first || "Learner";
}

export function buildAnalysisPayload(ctx: AuthorizedStudentContext) {
  return {
    learner: {
      firstName: pseudonymizeLearnerLabel(ctx.student),
      gradeLevel: sanitizePromptText(ctx.student.gradeLevel, 40),
      curriculum: ctx.student.curriculum,
      learningStyle: ctx.student.learningStyle,
      interests: ctx.student.interests.slice(0, 8).map((i) => sanitizePromptText(i, 40)),
      talents: ctx.student.talents.slice(0, 8).map((t) => sanitizePromptText(t, 40)),
      accessibilityNeeds: (ctx.student.accessibilityNeeds || [])
        .slice(0, 6)
        .map((n) => sanitizePromptText(n, 40)),
      bio: sanitizePromptText(ctx.student.bio, 400),
      attendanceRate: ctx.student.attendanceRate ?? 96,
    },
    academics: ctx.academics.slice(-30).map((a) => ({
      subject: sanitizePromptText(a.subject, 60),
      title: sanitizePromptText(a.title, 80),
      assessmentType: a.assessmentType,
      competencyBand: a.competencyBand,
      percentage: a.percentage,
      term: sanitizePromptText(a.term, 30),
      recordedAt: a.recordedAt,
      verifiedByTeacher: a.verifiedByTeacher,
    })),
    extracurriculars: ctx.extracurriculars.slice(0, 20).map((e) => ({
      title: sanitizePromptText(e.title, 80),
      category: e.category,
      role: sanitizePromptText(e.role, 60),
      achievementLevel: e.achievementLevel,
      hoursPerWeek: e.hoursPerWeek,
      consistencyScore: e.consistencyScore,
      endorsedByTeacher: e.endorsedByTeacher,
    })),
    goals: ctx.goals.slice(0, 12).map((g) => ({
      title: sanitizePromptText(g.title, 100),
      dimension: g.dimension,
      progress: g.progress,
      status: g.status,
      dueDate: g.dueDate,
    })),
    portfolioItems: ctx.portfolioItems.slice(0, 12).map((p) => ({
      title: sanitizePromptText(p.title, 80),
      itemType: p.itemType,
      skillsDemonstrated: p.skillsDemonstrated.slice(0, 6),
      verifiedByInstitution: p.verifiedByInstitution,
    })),
  };
}

export function buildCareerPayload(ctx: AuthorizedStudentContext) {
  return {
    learner: {
      gradeLevel: sanitizePromptText(ctx.student.gradeLevel, 40),
      curriculum: ctx.student.curriculum,
      learningStyle: ctx.student.learningStyle,
      interests: ctx.student.interests.slice(0, 8).map((i) => sanitizePromptText(i, 40)),
      talents: ctx.student.talents.slice(0, 8).map((t) => sanitizePromptText(t, 40)),
    },
    academics: ctx.academics.slice(-25).map((a) => ({
      subject: sanitizePromptText(a.subject, 60),
      assessmentType: a.assessmentType,
      percentage: a.percentage,
      term: a.term,
    })),
    extracurriculars: ctx.extracurriculars.slice(0, 15).map((e) => ({
      title: sanitizePromptText(e.title, 80),
      category: e.category,
      role: sanitizePromptText(e.role, 60),
      achievementLevel: e.achievementLevel,
    })),
    skills: ctx.skills.slice(0, 12).map((s) => ({
      name: sanitizePromptText(s.name, 60),
      category: s.category,
      proficiency: s.proficiency,
    })),
  };
}

export async function callInferenceWithTimeoutAndRetry<T>(
  operation: () => Promise<T>,
  opts: { timeoutMs?: number; maxRetries?: number } = {}
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? 25_000;
  const maxRetries = opts.maxRetries ?? 1;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await Promise.race([
        operation(),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => {
            clearTimeout(timer);
            reject(new Error(`AI service request timed out after ${timeoutMs}ms.`));
          }, timeoutMs);
        }),
      ]);
      return result;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      const isTransient =
        msg.includes("timed out") ||
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("502") ||
        msg.includes("econnreset") ||
        msg.includes("unavailable") ||
        msg.includes("rate limit");
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI request failed.");
}

const CLINICAL_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bdyslexi[ac]\b/gi, "reading fluency and written pacing support needs"],
  [/\bdyscalculi[ac]\b/gi, "foundational numeracy support needs"],
  [/\bdysgraphi[ac]\b/gi, "written expression pacing support needs"],
  [/\b(adhd|attention deficit hyperactivity disorder|add)\b/gi, "structured focus and attention pacing needs"],
  [/\b(autism spectrum disorder|autism|asperger'?s?)\b/gi, "personalized sensory and structured learning needs"],
  [/\b(clinical diagnosis|diagnosed with|psychiatric|neurodevelopmental disorder|mental disorder)\b/gi, "observed educational learning pattern"],
  [/\b(medication|prescription|dosage|pharmacological)\b/gi, "instructional accommodation"],
];

export function sanitizeClinicalLanguageText(input: string): string {
  let out = input;
  for (const [pattern, replacement] of CLINICAL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function enforceNonClinicalLanguage<T>(value: T): T {
  if (typeof value === "string") {
    return sanitizeClinicalLanguageText(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => enforceNonClinicalLanguage(item)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = enforceNonClinicalLanguage(v);
    }
    return out as T;
  }
  return value;
}

export function getConfiguredAnalysisModel(modelOverride?: unknown): string {
  const cfgModel = getDeveloperConfig().aiModel || "prowessify-edu-core-v1";
  return resolveAllowedModel(modelOverride, cfgModel, ALLOWED_ANALYSIS_MODELS);
}
