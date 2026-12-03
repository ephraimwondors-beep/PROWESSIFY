import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { clip, db, insertAuditLog, newId, nowIso } from "./db.ts";
import {
  CITIZENSHIP_MEDIA_SCENARIOS,
  COGNITIVE_PUZZLES,
  CURIOSITY_BRIEFS_SEED,
  buildGrowthAndMasteryBundle,
  evaluateCitizenshipScenario,
  evaluateKnowledgeTransfer,
  validateExternalIntegrationUrl,
} from "./expansionEngines.ts";
import {
  canMutateStudentRecords,
  canUserAccessStudent,
  getStudentById,
  requireAuth,
  requireDeveloperAuth,
  type AuthedRequest,
} from "./security.ts";
import { parseStringArray } from "./validation.ts";
import type {
  AbExperimentConfig,
  AccountLifecycleSummary,
  AssessmentRubric,
  ClassAssignment,
  ClassKnowledgeGapSummary,
  CurriculumOutcome,
  DataQualitySnapshot,
  DeveloperApiKeySummary,
  DeveloperEcosystemBundle,
  EquityInsightsSummary,
  FeatureFlagConfig,
  InstitutionalIntegrationConfig,
  InstitutionalProgramme,
  InstitutionalSuiteBundle,
  LearningDifficultyAlert,
  LessonVersion,
  LivePollSession,
  MarketplaceListing,
  PlatformAnalyticsSnapshot,
  ResearchHypothesis,
  SchoolResourceBooking,
  SchoolResourceItem,
  SystemIncident,
  TeacherCpdRecord,
  TeachingExperiment,
  UserAccount,
} from "../src/types/prowessify.ts";

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseFiniteNumber(raw: unknown, min: number, max: number): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function parseAllowedEnum<T extends string>(raw: unknown, allowed: Set<T>): T | null {
  if (typeof raw !== "string") return null;
  const val = raw.trim() as T;
  return allowed.has(val) ? val : null;
}

function logAudit(user: UserAccount, action: string, targetType: string, targetId: string, details: string): void {
  insertAuditLog({
    actorUid: user.uid,
    actorEmail: user.email,
    actorRole: user.role,
    action,
    targetType,
    targetId,
    details,
  });
}

// SSE subscriber pool for F63 Live Classroom Polling
const pollStreamClients = new Set<{ institutionId: string; res: Response }>();

function broadcastPollUpdate(institutionId: string): void {
  const payload = JSON.stringify({ type: "poll_update", institutionId, at: nowIso() });
  for (const client of pollStreamClients) {
    if (!institutionId || !client.institutionId || client.institutionId === institutionId) {
      try {
        client.res.write(`data: ${payload}\n\n`);
      } catch {
        pollStreamClients.delete(client);
      }
    }
  }
}

function isVerifiedSchoolStaff(user: UserAccount, targetInstitutionId?: string): boolean {
  if (user.role === "platform_owner") return true;
  if (user.verificationStatus !== "verified") return false;
  if (user.role !== "teacher" && user.role !== "school_admin") return false;
  if (targetInstitutionId && user.institutionId && user.institutionId !== targetInstitutionId) {
    return false;
  }
  return Boolean(user.institutionId);
}

function resolveUserInstitutionScope(user: UserAccount, requestedInstitutionId?: string): string {
  if (user.role === "platform_owner" && requestedInstitutionId) {
    return requestedInstitutionId;
  }
  if (user.institutionId) return user.institutionId;
  if (user.role === "student") {
    const row = db
      .prepare("SELECT institution_id FROM students WHERE owner_uid = ? LIMIT 1")
      .get(user.uid) as { institution_id?: string } | undefined;
    return String(row?.institution_id || "");
  }
  return "";
}

function syncDifficultyAlertsForInstitution(institutionId: string): void {
  const stuSql = institutionId
    ? "SELECT id, full_name FROM students WHERE institution_id = ?"
    : "SELECT id, full_name FROM students LIMIT 20";
  const students = (
    institutionId ? db.prepare(stuSql).all(institutionId) : db.prepare(stuSql).all()
  ) as Array<{ id: string; full_name: string }>;

  const now = nowIso();
  for (const st of students) {
    const clusters = db
      .prepare(
        `SELECT subject, COUNT(*) AS cnt FROM error_journal_entries WHERE student_id = ? AND resolved = 0 GROUP BY subject HAVING cnt >= 2`
      )
      .all(st.id) as Array<{ subject: string; cnt: number }>;

    for (const c of clusters) {
      const existing = db
        .prepare("SELECT id FROM learning_difficulty_alerts WHERE student_id = ? AND subject = ?")
        .get(st.id, c.subject) as { id?: string } | undefined;
      const summary = `${c.cnt} unresolved reflections recorded in ${c.subject} (check prerequisite foundations and worked examples).`;
      if (existing?.id) {
        db.prepare(
          "UPDATE learning_difficulty_alerts SET evidence_count = ?, pattern_summary = ? WHERE id = ?"
        ).run(c.cnt, summary, existing.id);
      } else {
        db.prepare(
          `INSERT INTO learning_difficulty_alerts (id, student_id, student_name, subject, pattern_summary, evidence_count, intervention_status, educator_action_note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'open', '', ?)`
        ).run(newId(), st.id, st.full_name, c.subject, summary, c.cnt, now);
      }
    }
  }
}

function loadInstitutionalSuiteBundle(user: UserAccount, institutionId: string): InstitutionalSuiteBundle {
  syncDifficultyAlertsForInstitution(institutionId);

  const outcomeRows = db.prepare("SELECT * FROM curriculum_outcomes ORDER BY outcome_code ASC").all() as Array<Record<string, unknown>>;
  const outcomes: CurriculumOutcome[] = outcomeRows.map((r) => {
    const cov = institutionId
      ? (db
          .prepare("SELECT covered, evidence_note FROM curriculum_coverage WHERE outcome_id = ? AND institution_id = ?")
          .get(String(r.id), institutionId) as { covered?: number; evidence_note?: string } | undefined)
      : undefined;
    return {
      id: String(r.id),
      curriculum: String(r.curriculum) as CurriculumOutcome["curriculum"],
      subject: String(r.subject),
      gradeBand: String(r.grade_band),
      outcomeCode: String(r.outcome_code),
      description: String(r.description),
      covered: Boolean(cov?.covered),
      evidenceNote: String(cov?.evidence_note || ""),
    };
  });

  const lessons: LessonVersion[] = (
    db
      .prepare("SELECT * FROM lesson_versions WHERE institution_id = ? ORDER BY updated_at DESC LIMIT 40")
      .all(institutionId) as Array<Record<string, unknown>>
  )
    .filter((r) => user.role !== "student" || String(r.status) === "published")
    .map((r) => ({
      id: String(r.id),
      title: String(r.title),
      subject: String(r.subject),
      curriculum: String(r.curriculum) as LessonVersion["curriculum"],
      versionNumber: Number(r.version_number),
      status: String(r.status) as LessonVersion["status"],
      sourceOrigin: String(r.source_origin) as LessonVersion["sourceOrigin"],
      contentMarkdown: String(r.content_markdown),
      authorName: String(r.author_name),
      updatedAt: String(r.updated_at),
    }));

  const rubrics: AssessmentRubric[] = (
    db
      .prepare("SELECT * FROM assessment_rubrics WHERE institution_id = ? ORDER BY created_at DESC LIMIT 30")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    subject: String(r.subject),
    criteria: parseJsonSafe<AssessmentRubric["criteria"]>(r.criteria_json, []),
    createdByName: String(r.created_by_name),
    createdAt: String(r.created_at),
  }));

  const myStudentRow =
    user.role === "student"
      ? (db.prepare("SELECT id FROM students WHERE owner_uid = ? LIMIT 1").get(user.uid) as { id?: string } | undefined)
      : undefined;

  const assignments: ClassAssignment[] = (
    db
      .prepare("SELECT * FROM class_assignments WHERE institution_id = ? ORDER BY created_at DESC LIMIT 30")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => {
    const aId = String(r.id);
    const subCnt = (
      db.prepare("SELECT COUNT(*) AS cnt FROM assignment_submissions WHERE assignment_id = ?").get(aId) as { cnt: number }
    ).cnt;
    const mySubRow = myStudentRow?.id
      ? (db
          .prepare("SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ? LIMIT 1")
          .get(aId, myStudentRow.id) as Record<string, unknown> | undefined)
      : undefined;
    return {
      id: aId,
      title: String(r.title),
      subject: String(r.subject),
      curriculum: String(r.curriculum) as ClassAssignment["curriculum"],
      dueDate: String(r.due_date),
      rubricId: r.rubric_id ? String(r.rubric_id) : undefined,
      instructions: String(r.instructions),
      teacherName: String(r.teacher_name),
      submissionCount: subCnt,
      mySubmission: mySubRow
        ? {
            id: String(mySubRow.id),
            assignmentId: String(mySubRow.assignment_id),
            studentId: String(mySubRow.student_id),
            studentName: String(mySubRow.student_name),
            submissionText: String(mySubRow.submission_text),
            extensionRequestedUntil: mySubRow.extension_requested_until
              ? String(mySubRow.extension_requested_until)
              : undefined,
            scorePct:
              mySubRow.score_pct !== null && mySubRow.score_pct !== undefined
                ? Number(mySubRow.score_pct)
                : undefined,
            rubricBreakdownJson: parseJsonSafe<Record<string, number>>(mySubRow.rubric_breakdown_json, {}),
            educatorFeedback: String(mySubRow.educator_feedback || ""),
            status: String(mySubRow.status) as "submitted" | "extension_requested" | "graded",
            submittedAt: String(mySubRow.submitted_at),
          }
        : undefined,
      createdAt: String(r.created_at),
    };
  });

  const livePolls: LivePollSession[] = (
    db
      .prepare("SELECT * FROM live_poll_sessions WHERE institution_id = ? ORDER BY created_at DESC LIMIT 20")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => {
    const pId = String(r.id);
    const options = parseJsonSafe<string[]>(r.options_json, []);
    const tallies = options.map(() => 0);
    const responses = db
      .prepare("SELECT selected_index FROM live_poll_responses WHERE poll_id = ?")
      .all(pId) as Array<{ selected_index: number }>;
    for (const resp of responses) {
      const idx = Number(resp.selected_index);
      if (idx >= 0 && idx < tallies.length) tallies[idx] += 1;
    }
    return {
      id: pId,
      questionPrompt: String(r.question_prompt),
      options,
      isActive: Boolean(r.is_active),
      createdByName: String(r.created_by_name),
      tallies,
      totalResponses: responses.length,
      createdAt: String(r.created_at),
    };
  });

  const teachingExperiments: TeachingExperiment[] =
    user.role === "student"
      ? []
      : (
          db
            .prepare("SELECT * FROM teaching_experiments WHERE institution_id = ? ORDER BY created_at DESC LIMIT 20")
            .all(institutionId) as Array<Record<string, unknown>>
        ).map((r) => ({
          id: String(r.id),
          title: String(r.title),
          hypothesis: String(r.hypothesis),
          strategyUsed: String(r.strategy_used),
          cohortObservation: String(r.cohort_observation),
          confoundingFactors: String(r.confounding_factors),
          conclusion: String(r.conclusion || ""),
          educatorName: String(r.educator_name),
          createdAt: String(r.created_at),
        }));

  const instStudents = (
    institutionId
      ? db.prepare("SELECT id FROM students WHERE institution_id = ?").all(institutionId)
      : []
  ) as Array<{ id: string }>;
  const instStudentSet = new Set(instStudents.map((s) => s.id));

  const difficultyAlerts: LearningDifficultyAlert[] =
    user.role === "student"
      ? []
      : (
          db.prepare("SELECT * FROM learning_difficulty_alerts ORDER BY created_at DESC LIMIT 50").all() as Array<Record<string, unknown>>
        )
          .filter((r) => !institutionId || instStudentSet.has(String(r.student_id)))
          .map((r) => ({
            id: String(r.id),
            studentId: String(r.student_id),
            studentName: String(r.student_name),
            subject: String(r.subject),
            patternSummary: String(r.pattern_summary),
            evidenceCount: Number(r.evidence_count),
            interventionStatus: String(r.intervention_status) as LearningDifficultyAlert["interventionStatus"],
            educatorActionNote: String(r.educator_action_note || ""),
            createdAt: String(r.created_at),
          }));

  // F66: Class Knowledge Gaps aggregated across institutional students
  const topics = db
    .prepare("SELECT topic_key, title, subject FROM learning_topics ORDER BY order_index ASC")
    .all() as Array<{ topic_key: string; title: string; subject: string }>;

  const classKnowledgeGaps: ClassKnowledgeGapSummary[] =
    user.role === "student"
      ? []
      : topics.map((t) => {
          const attempts = (
            db
              .prepare("SELECT student_id, is_correct, calibration_bucket FROM diagnostic_attempts WHERE topic_key = ?")
              .all(t.topic_key) as Array<{ student_id: string; is_correct: number; calibration_bucket: string }>
          ).filter((a) => !institutionId || instStudentSet.has(a.student_id));
          const uniqueStudents = new Set(attempts.map((a) => a.student_id)).size;
          const gapCount = attempts.filter((a) => !a.is_correct).length;
          const calibrated = attempts.filter((a) => a.calibration_bucket === "well_calibrated").length;
          return {
            topicKey: t.topic_key,
            topicTitle: t.title,
            subject: t.subject,
            studentsTested: uniqueStudents,
            gapCount,
            avgConfidenceAccuracyPct: attempts.length > 0 ? Math.round((calibrated / attempts.length) * 100) : 0,
          };
        });

  const schoolResources: SchoolResourceItem[] = (
    db
      .prepare("SELECT * FROM school_resources_inventory WHERE institution_id = ? ORDER BY item_name ASC")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    institutionId: String(r.institution_id),
    itemName: String(r.item_name),
    category: String(r.category) as SchoolResourceItem["category"],
    quantityTotal: Number(r.quantity_total),
    quantityAvailable: Number(r.quantity_available),
    locationNote: String(r.location_note || ""),
  }));

  const resourceBookings: SchoolResourceBooking[] = (
    db
      .prepare("SELECT * FROM school_resource_bookings WHERE institution_id = ? ORDER BY booking_date DESC LIMIT 25")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    resourceId: String(r.resource_id),
    resourceName: String(r.resource_name),
    bookedByName: String(r.booked_by_name),
    bookingDate: String(r.booking_date),
    purpose: String(r.purpose),
    status: String(r.status) as SchoolResourceBooking["status"],
  }));

  const programmes: InstitutionalProgramme[] = (
    db
      .prepare("SELECT * FROM institutional_programmes WHERE institution_id = ? ORDER BY updated_at DESC")
      .all(institutionId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    institutionId: String(r.institution_id),
    programmeName: String(r.programme_name),
    objective: String(r.objective),
    participantsCount: Number(r.participants_count),
    outcomeSummary: String(r.outcome_summary || ""),
    status: String(r.status) as InstitutionalProgramme["status"],
    updatedAt: String(r.updated_at),
  }));

  const cpdRecords: TeacherCpdRecord[] =
    user.role === "student"
      ? []
      : (
          db
            .prepare("SELECT * FROM teacher_cpd_records WHERE institution_id = ? ORDER BY completed_date DESC LIMIT 30")
            .all(institutionId) as Array<Record<string, unknown>>
        ).map((r) => ({
          id: String(r.id),
          teacherUid: String(r.teacher_uid),
          teacherName: String(r.teacher_name),
          institutionId: String(r.institution_id || ""),
          workshopTitle: String(r.workshop_title),
          hoursCompleted: Number(r.hours_completed),
          reflectionNotes: String(r.reflection_notes),
          verifiedByAdmin: Boolean(r.verified_by_admin),
          completedDate: String(r.completed_date),
        }));

  // F60: Equity Insights Summary (aggregated)
  const lowBwCount = Array.from(instStudentSet).filter((sid) => {
    const row = db
      .prepare("SELECT low_bandwidth_mode FROM student_accessibility_prefs WHERE student_id = ?")
      .get(sid) as { low_bandwidth_mode?: number } | undefined;
    return Boolean(row?.low_bandwidth_mode);
  }).length;
  const coveredCount = outcomes.filter((o) => o.covered).length;
  const equityInsights: EquityInsightsSummary = {
    totalStudents: instStudentSet.size,
    lowBandwidthAdoptionCount: lowBwCount,
    missingAccommodationsCount: instStudentSet.size > 0
      ? (
          db
            .prepare("SELECT COUNT(*) AS cnt FROM students WHERE institution_id = ? AND (accessibility_needs_json = '[]' OR accessibility_needs_json = '')")
            .get(institutionId) as { cnt: number }
        ).cnt
      : 0,
    resourceAvailabilityGapSubjects: Array.from(new Set(classKnowledgeGaps.filter((g) => g.gapCount > 0).map((g) => g.subject))),
    curriculumCoveragePct: outcomes.length > 0 ? Math.round((coveredCount / outcomes.length) * 100) : 0,
  };

  return {
    outcomes,
    lessons,
    rubrics,
    assignments,
    livePolls,
    teachingExperiments,
    difficultyAlerts,
    classKnowledgeGaps,
    schoolResources,
    resourceBookings,
    programmes,
    cpdRecords,
    equityInsights,
  };
}

function loadDeveloperEcosystemBundle(): DeveloperEcosystemBundle {
  const marketplaceListings: MarketplaceListing[] = (
    db.prepare("SELECT * FROM marketplace_listings ORDER BY created_at DESC LIMIT 40").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    resourceId: r.resource_id ? String(r.resource_id) : undefined,
    title: String(r.title),
    authorName: String(r.author_name),
    institutionName: String(r.institution_name || ""),
    licenseType: String(r.license_type) as MarketplaceListing["licenseType"],
    priceKes: Number(r.price_kes),
    versionTag: String(r.version_tag),
    moderationStatus: String(r.moderation_status) as MarketplaceListing["moderationStatus"],
    moderatorNote: String(r.moderator_note || ""),
    createdAt: String(r.created_at),
  }));

  const integrations: InstitutionalIntegrationConfig[] = (
    db.prepare("SELECT * FROM institutional_integrations ORDER BY institution_name ASC LIMIT 40").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    institutionId: String(r.institution_id),
    institutionName: String(r.institution_name),
    providerType: String(r.provider_type) as InstitutionalIntegrationConfig["providerType"],
    endpointUrl: String(r.endpoint_url),
    status: String(r.status) as InstitutionalIntegrationConfig["status"],
    lastValidatedAt: r.last_validated_at ? String(r.last_validated_at) : undefined,
    setupInstructions: String(r.setup_instructions),
  }));

  const apiKeys: DeveloperApiKeySummary[] = (
    db
      .prepare("SELECT id, label, key_prefix, scopes_json, status, last_used_at, created_at FROM developer_api_keys ORDER BY created_at DESC LIMIT 30")
      .all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    label: String(r.label),
    keyPrefix: String(r.key_prefix),
    scopes: parseJsonSafe<string[]>(r.scopes_json, []),
    status: String(r.status) as DeveloperApiKeySummary["status"],
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
    createdAt: String(r.created_at),
  }));

  const featureFlags: FeatureFlagConfig[] = (
    db.prepare("SELECT * FROM feature_flags ORDER BY flag_key ASC").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    flagKey: String(r.flag_key),
    description: String(r.description),
    enabled: Boolean(r.enabled),
    rolloutPercentage: Number(r.rollout_percentage),
    targetInstitutions: parseJsonSafe<string[]>(r.target_institutions_json, []),
    updatedAt: String(r.updated_at),
  }));

  const experiments: AbExperimentConfig[] = (
    db.prepare("SELECT * FROM ab_experiments ORDER BY created_at DESC").all() as Array<Record<string, unknown>>
  ).map((r) => {
    const key = String(r.experiment_key);
    const countA = (
      db.prepare("SELECT COUNT(*) AS cnt FROM ab_assignments WHERE experiment_key = ? AND assigned_variant = 'A'").get(key) as { cnt: number }
    ).cnt;
    const countB = (
      db.prepare("SELECT COUNT(*) AS cnt FROM ab_assignments WHERE experiment_key = ? AND assigned_variant = 'B'").get(key) as { cnt: number }
    ).cnt;
    return {
      id: String(r.id),
      experimentKey: key,
      title: String(r.title),
      linkedFlagKey: String(r.linked_flag_key),
      variantA: String(r.variant_a),
      variantB: String(r.variant_b),
      variantACount: countA,
      variantBCount: countB,
      ethicalGuardrailNote: String(r.ethical_guardrail_note),
      status: String(r.status) as AbExperimentConfig["status"],
      createdAt: String(r.created_at),
    };
  });

  const incidents: SystemIncident[] = (
    db.prepare("SELECT * FROM system_incidents ORDER BY opened_at DESC LIMIT 30").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    severity: String(r.severity) as SystemIncident["severity"],
    status: String(r.status) as SystemIncident["status"],
    publicSummary: String(r.public_summary),
    internalNotes: String(r.internal_notes || ""),
    openedAt: String(r.opened_at),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : undefined,
  }));

  const hypotheses: ResearchHypothesis[] = (
    db.prepare("SELECT * FROM research_hypotheses ORDER BY updated_at DESC LIMIT 30").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    hypothesisStatement: String(r.hypothesis_statement),
    stage: String(r.stage) as ResearchHypothesis["stage"],
    linkedRoadmapVotes: Number(r.linked_roadmap_votes),
    findingsSummary: String(r.findings_summary || ""),
    updatedAt: String(r.updated_at),
  }));

  // F97: Data Quality Scan
  const integrityRow = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
  const totalStudents = (db.prepare("SELECT COUNT(*) AS cnt FROM students").get() as { cnt: number }).cnt;
  const studentsMissingConsent = (
    db.prepare("SELECT COUNT(*) AS cnt FROM students WHERE parental_consent_verified = 0").get() as { cnt: number }
  ).cnt;
  const unverifiedEducators = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('teacher', 'school_admin') AND verification_status = 'pending' AND (deleted_at IS NULL OR deleted_at = '')")
      .get() as { cnt: number }
  ).cnt;
  const orphanRecordsCount = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM academics WHERE student_id NOT IN (SELECT id FROM students)")
      .get() as { cnt: number }
  ).cnt;
  const duplicateEmailCount = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM (SELECT LOWER(email) AS em FROM users GROUP BY LOWER(email) HAVING COUNT(*) > 1)")
      .get() as { cnt: number }
  ).cnt;

  const dataQuality: DataQualitySnapshot = {
    checkedAt: nowIso(),
    sqliteIntegrity: String(integrityRow?.integrity_check || "ok"),
    totalStudents,
    studentsMissingConsent,
    unverifiedEducators,
    orphanRecordsCount,
    duplicateEmailCount,
  };

  // F94: Platform Analytics
  const totalUsers = (
    db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL OR deleted_at = ''").get() as { cnt: number }
  ).cnt;
  const totalAcademics = (db.prepare("SELECT COUNT(*) AS cnt FROM academics").get() as { cnt: number }).cnt;
  const totalPbl = (db.prepare("SELECT COUNT(*) AS cnt FROM pbl_projects").get() as { cnt: number }).cnt;
  const totalNotes = (db.prepare("SELECT COUNT(*) AS cnt FROM knowledge_notes").get() as { cnt: number }).cnt;
  const totalPort = (db.prepare("SELECT COUNT(*) AS cnt FROM portfolio_items").get() as { cnt: number }).cnt;
  const activeInstitutions = (
    db.prepare("SELECT COUNT(*) AS cnt FROM institutions WHERE status = 'approved'").get() as { cnt: number }
  ).cnt;

  const roleRows = db
    .prepare("SELECT role, COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL OR deleted_at = '' GROUP BY role")
    .all() as Array<{ role: string; cnt: number }>;
  const roleBreakdown: Record<string, number> = {};
  for (const r of roleRows) roleBreakdown[r.role] = Number(r.cnt);

  const dailyRows = db
    .prepare(
      "SELECT substr(created_at, 1, 10) AS dt, COUNT(*) AS cnt FROM users GROUP BY substr(created_at, 1, 10) ORDER BY dt DESC LIMIT 7"
    )
    .all() as Array<{ dt: string; cnt: number }>;

  const analytics: PlatformAnalyticsSnapshot = {
    totalUsers,
    totalStudents,
    totalAcademics,
    totalLearningArtifacts: totalNotes + totalPbl + totalPort,
    activeInstitutions,
    roleBreakdown,
    dailySignupsLast7Days: dailyRows.map((d) => ({ date: d.dt, count: Number(d.cnt) })).reverse(),
  };

  // F99 Lifecycle summary
  const activeAccounts = (
    db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE account_status = 'active' AND (deleted_at IS NULL OR deleted_at = '')").get() as { cnt: number }
  ).cnt;
  const suspendedAccounts = (
    db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE account_status = 'suspended'").get() as { cnt: number }
  ).cnt;
  const softDeletedAccounts = (
    db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE deleted_at IS NOT NULL AND deleted_at != ''").get() as { cnt: number }
  ).cnt;
  const pendingResetsCount = (
    db.prepare("SELECT COUNT(*) AS cnt FROM password_reset_requests WHERE status = 'pending'").get() as { cnt: number }
  ).cnt;

  const lifecycle: AccountLifecycleSummary = {
    activeAccounts,
    suspendedAccounts,
    softDeletedAccounts,
    pendingResetsCount,
  };

  return {
    marketplaceListings,
    integrations,
    apiKeys,
    featureFlags,
    experiments,
    incidents,
    hypotheses,
    dataQuality,
    analytics,
    lifecycle,
  };
}

export function registerPhase5To7Routes(app: Express): void {
  // ================= PHASE 5: INSTITUTIONAL & CLASSROOM INTELLIGENCE =================

  app.get("/api/institutional/suite", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const reqInstId = typeof req.query.institutionId === "string" ? clip(req.query.institutionId, 64) : undefined;
    if (reqInstId && user.role !== "platform_owner" && user.institutionId !== reqInstId) {
      return res.status(403).json({ error: "Cross-institution data access is strictly prohibited." });
    }
    const instId = resolveUserInstitutionScope(user, reqInstId);
    if (!instId && user.role !== "platform_owner") {
      return res.status(403).json({ error: "An institution membership is required to access Institutional Suite." });
    }
    return res.json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F61: Curriculum Coverage Toggle
  app.patch("/api/institutional/outcomes/:outcomeId/coverage", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user, typeof req.body?.institutionId === "string" ? req.body.institutionId : undefined);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator or school admin access required." });
    }
    const covered = Boolean(req.body?.covered);
    const evidenceNote = clip(req.body?.evidenceNote, 300);
    db.prepare(
      `INSERT OR REPLACE INTO curriculum_coverage (outcome_id, institution_id, teacher_uid, covered, evidence_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(req.params.outcomeId, instId, user.uid, covered ? 1 : 0, evidenceNote, nowIso());
    return res.json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F62: Lesson Resource Authoring Studio (versioned + provenance)
  app.post("/api/institutional/lessons", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified school educator required to author lessons." });
    }
    const title = clip(req.body?.title, 140);
    const subject = clip(req.body?.subject, 60);
    const curriculum = clip(req.body?.curriculum, 30) || "CBC";
    const status = parseAllowedEnum(req.body?.status, new Set(["draft", "published"] as const)) ?? "draft";
    const sourceOrigin =
      parseAllowedEnum(req.body?.sourceOrigin, new Set(["educator_authored", "ai_assisted_reviewed"] as const)) ??
      "educator_authored";
    const contentMarkdown = clip(req.body?.contentMarkdown, 8000);
    if (!title || !subject || !contentMarkdown) {
      return res.status(400).json({ error: "Lesson title, subject, and Markdown content are required." });
    }
    const prior = (
      db
        .prepare("SELECT MAX(version_number) AS max_v FROM lesson_versions WHERE institution_id = ? AND LOWER(title) = LOWER(?)")
        .get(instId, title) as { max_v?: number | null }
    ).max_v;

    db.prepare(
      `INSERT INTO lesson_versions (id, institution_id, title, subject, curriculum, version_number, status, source_origin, content_markdown, author_uid, author_name, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      instId,
      title,
      subject,
      curriculum,
      Number(prior || 0) + 1,
      status,
      sourceOrigin,
      contentMarkdown,
      user.uid,
      user.displayName,
      nowIso()
    );
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F64: Assessment Rubric Builder
  app.post("/api/institutional/rubrics", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator required to create rubrics." });
    }
    const title = clip(req.body?.title, 140);
    const subject = clip(req.body?.subject, 60);
    const rawCriteria = Array.isArray(req.body?.criteria) ? req.body.criteria : [];
    const criteria: AssessmentRubric["criteria"] = [];
    for (const c of rawCriteria.slice(0, 8)) {
      if (!c || typeof c !== "object") continue;
      const obj = c as Record<string, unknown>;
      const name = clip(String(obj.name ?? ""), 80);
      const weightPct = parseFiniteNumber(obj.weightPct, 1, 100) ?? 25;
      const descriptor = clip(String(obj.descriptor ?? ""), 240);
      if (name) criteria.push({ name, weightPct, descriptor });
    }
    if (!title || !subject || criteria.length === 0) {
      return res.status(400).json({ error: "Rubric title, subject, and at least one weighted criterion are required." });
    }
    db.prepare(
      `INSERT INTO assessment_rubrics (id, institution_id, title, subject, criteria_json, created_by_uid, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), instId, title, subject, JSON.stringify(criteria), user.uid, user.displayName, nowIso());
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F65: Assignments, Submissions, Extensions & Rubric Grading
  app.post("/api/institutional/assignments", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator required to distribute assignments." });
    }
    const title = clip(req.body?.title, 140);
    const subject = clip(req.body?.subject, 60);
    const curriculum = clip(req.body?.curriculum, 30) || "CBC";
    const dueDate = clip(req.body?.dueDate, 30);
    const rubricId = clip(req.body?.rubricId, 48);
    const instructions = clip(req.body?.instructions, 1200);
    if (!title || !subject || !dueDate || !instructions) {
      return res.status(400).json({ error: "Title, subject, due date, and instructions are required." });
    }
    db.prepare(
      `INSERT INTO class_assignments (id, institution_id, title, subject, curriculum, due_date, rubric_id, instructions, teacher_uid, teacher_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), instId, title, subject, curriculum, dueDate, rubricId, instructions, user.uid, user.displayName, nowIso());
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  app.get("/api/institutional/assignments/:assignmentId/submissions", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const assign = db.prepare("SELECT institution_id FROM class_assignments WHERE id = ?").get(req.params.assignmentId) as
      | { institution_id: string }
      | undefined;
    if (!assign) return res.status(404).json({ error: "Assignment not found." });
    if (!isVerifiedSchoolStaff(user, assign.institution_id)) {
      return res.status(403).json({ error: "Cross-institution or unauthorized submission access blocked." });
    }
    const rows = db
      .prepare("SELECT * FROM assignment_submissions WHERE assignment_id = ? ORDER BY submitted_at DESC")
      .all(req.params.assignmentId) as Array<Record<string, unknown>>;
    return res.json({
      submissions: rows.map((r) => ({
        id: String(r.id),
        assignmentId: String(r.assignment_id),
        studentId: String(r.student_id),
        studentName: String(r.student_name),
        submissionText: String(r.submission_text),
        extensionRequestedUntil: r.extension_requested_until ? String(r.extension_requested_until) : undefined,
        scorePct: r.score_pct !== null && r.score_pct !== undefined ? Number(r.score_pct) : undefined,
        educatorFeedback: String(r.educator_feedback || ""),
        status: String(r.status),
        submittedAt: String(r.submitted_at),
      })),
    });
  });

  app.post("/api/institutional/assignments/:assignmentId/submit", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const assign = db.prepare("SELECT id, institution_id FROM class_assignments WHERE id = ?").get(req.params.assignmentId) as
      | { id: string; institution_id: string }
      | undefined;
    if (!assign) return res.status(404).json({ error: "Assignment not found." });

    const studentId = clip(req.body?.studentId, 64);
    const student = studentId
      ? getStudentById(studentId)
      : (() => {
          const row = db.prepare("SELECT id FROM students WHERE owner_uid = ? LIMIT 1").get(user.uid) as { id?: string } | undefined;
          return row?.id ? getStudentById(row.id) : null;
        })();

    if (!student || !canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Student profile authorization required." });
    }
    if (assign.institution_id && student.institutionId !== assign.institution_id && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Assignment belongs to a different school." });
    }
    const submissionText = clip(req.body?.submissionText, 6000);
    const extensionRequestedUntil = clip(req.body?.extensionRequestedUntil, 30);
    if (!submissionText && !extensionRequestedUntil) {
      return res.status(400).json({ error: "Provide submission content or a deadline extension request." });
    }
    const status = extensionRequestedUntil && !submissionText ? "extension_requested" : "submitted";
    db.prepare(
      `INSERT INTO assignment_submissions (id, assignment_id, student_id, student_name, submission_text, extension_requested_until, educator_feedback, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)`
    ).run(
      newId(),
      assign.id,
      student.id,
      student.fullName,
      submissionText || "(Extension requested)",
      extensionRequestedUntil,
      status,
      nowIso()
    );
    return res.status(201).json(loadInstitutionalSuiteBundle(user, assign.institution_id));
  });

  app.patch("/api/institutional/submissions/:submissionId/grade", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const subRow = db
      .prepare(
        `SELECT s.*, a.institution_id FROM assignment_submissions s
         JOIN class_assignments a ON a.id = s.assignment_id WHERE s.id = ?`
      )
      .get(req.params.submissionId) as (Record<string, unknown> & { institution_id: string }) | undefined;
    if (!subRow) return res.status(404).json({ error: "Submission not found." });
    if (!isVerifiedSchoolStaff(user, subRow.institution_id)) {
      return res.status(403).json({ error: "Verified institutional educator access required to grade submissions." });
    }
    const scorePct = parseFiniteNumber(req.body?.scorePct, 0, 100);
    const educatorFeedback = clip(req.body?.educatorFeedback, 600);
    if (scorePct === null || !educatorFeedback) {
      return res.status(400).json({ error: "Provide numeric score (0-100) and constructive feedback." });
    }
    db.prepare(
      "UPDATE assignment_submissions SET score_pct = ?, educator_feedback = ?, status = 'graded' WHERE id = ?"
    ).run(Math.round(scorePct), educatorFeedback, req.params.submissionId);
    return res.json({ ok: true, scorePct: Math.round(scorePct) });
  });

  // F63: Live Classroom Polls + SSE Stream
  app.get("/api/institutional/polls/stream", requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.write(`data: ${JSON.stringify({ type: "connected", institutionId: instId })}\n\n`);

    const client = { institutionId: instId, res };
    pollStreamClients.add(client);
    req.on("close", () => {
      pollStreamClients.delete(client);
    });
  });

  app.post("/api/institutional/polls", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator required to start live classroom polls." });
    }
    const questionPrompt = clip(req.body?.questionPrompt, 240);
    const options = parseStringArray(req.body?.options, 6, 120);
    if (!questionPrompt || options.length < 2) {
      return res.status(400).json({ error: "Provide a poll prompt and at least 2 answer options." });
    }
    db.prepare(
      `INSERT INTO live_poll_sessions (id, institution_id, question_prompt, options_json, is_active, created_by_uid, created_by_name, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(newId(), instId, questionPrompt, JSON.stringify(options), user.uid, user.displayName, nowIso());
    broadcastPollUpdate(instId);
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  app.post("/api/institutional/polls/:pollId/vote", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const poll = db.prepare("SELECT * FROM live_poll_sessions WHERE id = ?").get(req.params.pollId) as
      | Record<string, unknown>
      | undefined;
    if (!poll) return res.status(404).json({ error: "Poll not found." });
    const instId = String(poll.institution_id || "");
    const userInst = resolveUserInstitutionScope(user);
    if (instId && userInst && instId !== userInst && user.role !== "platform_owner") {
      return res.status(403).json({ error: "Cannot vote in another institution's classroom poll." });
    }
    if (!poll.is_active) return res.status(400).json({ error: "This classroom poll has closed." });

    const options = parseJsonSafe<string[]>(poll.options_json, []);
    const selectedIndex = parseFiniteNumber(req.body?.selectedIndex, 0, Math.max(0, options.length - 1));
    if (selectedIndex === null) return res.status(400).json({ error: "Valid option index is required." });

    db.prepare(
      `INSERT OR REPLACE INTO live_poll_responses (poll_id, responder_uid, selected_index, created_at) VALUES (?, ?, ?, ?)`
    ).run(req.params.pollId, user.uid, Math.round(selectedIndex), nowIso());
    broadcastPollUpdate(instId);
    return res.json(loadInstitutionalSuiteBundle(user, instId));
  });

  app.patch("/api/institutional/polls/:pollId/close", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const poll = db.prepare("SELECT institution_id FROM live_poll_sessions WHERE id = ?").get(req.params.pollId) as
      | { institution_id: string }
      | undefined;
    if (!poll) return res.status(404).json({ error: "Poll not found." });
    if (!isVerifiedSchoolStaff(user, poll.institution_id)) {
      return res.status(403).json({ error: "Verified educator access required." });
    }
    db.prepare("UPDATE live_poll_sessions SET is_active = 0 WHERE id = ?").run(req.params.pollId);
    broadcastPollUpdate(poll.institution_id);
    return res.json(loadInstitutionalSuiteBundle(user, poll.institution_id));
  });

  // F67: Teaching Strategy Experiment Tracker
  app.post("/api/institutional/experiments", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator access required." });
    }
    const title = clip(req.body?.title, 140);
    const hypothesis = clip(req.body?.hypothesis, 300);
    const strategyUsed = clip(req.body?.strategyUsed, 240);
    const cohortObservation = clip(req.body?.cohortObservation, 400);
    const confoundingFactors = clip(req.body?.confoundingFactors, 300);
    const conclusion = clip(req.body?.conclusion, 400);
    if (!title || !hypothesis || !strategyUsed || !cohortObservation || !confoundingFactors) {
      return res.status(400).json({ error: "Complete experiment title, hypothesis, strategy, observation, and confounding factors." });
    }
    db.prepare(
      `INSERT INTO teaching_experiments (id, institution_id, title, hypothesis, strategy_used, cohort_observation, confounding_factors, conclusion, educator_uid, educator_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), instId, title, hypothesis, strategyUsed, cohortObservation, confoundingFactors, conclusion, user.uid, user.displayName, nowIso());
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F19: Learning Difficulty Pattern Alert Intervention Update
  app.patch("/api/institutional/difficulty-alerts/:alertId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const alertRow = db.prepare("SELECT student_id FROM learning_difficulty_alerts WHERE id = ?").get(req.params.alertId) as
      | { student_id: string }
      | undefined;
    if (!alertRow) return res.status(404).json({ error: "Alert not found." });
    const student = getStudentById(alertRow.student_id);
    if (!student || !isVerifiedSchoolStaff(user, student.institutionId)) {
      return res.status(403).json({ error: "Verified educator within institution required." });
    }
    const interventionStatus =
      parseAllowedEnum(req.body?.interventionStatus, new Set(["open", "educator_reviewing", "supported"] as const)) ??
      "educator_reviewing";
    const educatorActionNote = clip(req.body?.educatorActionNote, 400);
    db.prepare(
      "UPDATE learning_difficulty_alerts SET intervention_status = ?, educator_action_note = ? WHERE id = ?"
    ).run(interventionStatus, educatorActionNote, req.params.alertId);
    return res.json(loadInstitutionalSuiteBundle(user, student.institutionId || resolveUserInstitutionScope(user)));
  });

  // F68: School Resources Inventory & Bookings
  app.post("/api/institutional/resources", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified institutional staff required." });
    }
    const itemName = clip(req.body?.itemName, 140);
    const category =
      parseAllowedEnum(req.body?.category, new Set(["lab_kit", "textbook_set", "device_cart", "library_room"] as const)) ??
      "lab_kit";
    const quantityTotal = parseFiniteNumber(req.body?.quantityTotal ?? 1, 1, 5000) ?? 1;
    const locationNote = clip(req.body?.locationNote, 160);
    if (!itemName) return res.status(400).json({ error: "Item name is required." });

    db.prepare(
      `INSERT INTO school_resources_inventory (id, institution_id, item_name, category, quantity_total, quantity_available, location_note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), instId, itemName, category, Math.round(quantityTotal), Math.round(quantityTotal), locationNote);
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  app.post("/api/institutional/resources/:resourceId/book", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const item = db.prepare("SELECT * FROM school_resources_inventory WHERE id = ?").get(req.params.resourceId) as
      | Record<string, unknown>
      | undefined;
    if (!item) return res.status(404).json({ error: "Resource item not found." });
    const instId = String(item.institution_id);
    if (!isVerifiedSchoolStaff(user, instId)) {
      return res.status(403).json({ error: "Verified school staff access required to reserve resources." });
    }
    if (Number(item.quantity_available) <= 0) {
      return res.status(400).json({ error: "No remaining units available to book." });
    }
    const bookingDate = clip(req.body?.bookingDate, 30) || nowIso().slice(0, 10);
    const purpose = clip(req.body?.purpose, 200);
    if (!purpose) return res.status(400).json({ error: "Provide class booking purpose." });

    db.prepare(
      `INSERT INTO school_resource_bookings (id, resource_id, resource_name, institution_id, booked_by_uid, booked_by_name, booking_date, purpose, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reserved')`
    ).run(newId(), String(item.id), String(item.item_name), instId, user.uid, user.displayName, bookingDate, purpose);
    db.prepare("UPDATE school_resources_inventory SET quantity_available = MAX(0, quantity_available - 1) WHERE id = ?").run(
      String(item.id)
    );
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F69: Institutional Programmes Evaluation
  app.post("/api/institutional/programmes", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (user.role !== "platform_owner" && !(user.role === "school_admin" && user.verificationStatus === "verified" && user.institutionId === instId)) {
      return res.status(403).json({ error: "Verified school administrator required." });
    }
    const programmeName = clip(req.body?.programmeName, 140);
    const objective = clip(req.body?.objective, 300);
    const participantsCount = parseFiniteNumber(req.body?.participantsCount ?? 0, 0, 50000) ?? 0;
    const outcomeSummary = clip(req.body?.outcomeSummary, 400);
    if (!programmeName || !objective) return res.status(400).json({ error: "Programme name and objective are required." });

    db.prepare(
      `INSERT INTO institutional_programmes (id, institution_id, programme_name, objective, participants_count, outcome_summary, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(newId(), instId, programmeName, objective, Math.round(participantsCount), outcomeSummary, nowIso());
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  // F70: Teacher CPD Log & Admin Verification
  app.post("/api/institutional/cpd", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const instId = resolveUserInstitutionScope(user);
    if (!isVerifiedSchoolStaff(user, instId) || !instId) {
      return res.status(403).json({ error: "Verified educator access required." });
    }
    const workshopTitle = clip(req.body?.workshopTitle, 140);
    const hoursCompleted = parseFiniteNumber(req.body?.hoursCompleted ?? 2, 0.5, 200) ?? 2;
    const reflectionNotes = clip(req.body?.reflectionNotes, 500);
    const completedDate = clip(req.body?.completedDate, 24) || nowIso().slice(0, 10);
    if (!workshopTitle || !reflectionNotes) {
      return res.status(400).json({ error: "Workshop title and pedagogical reflection notes are required." });
    }
    db.prepare(
      `INSERT INTO teacher_cpd_records (id, teacher_uid, teacher_name, institution_id, workshop_title, hours_completed, reflection_notes, verified_by_admin, completed_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(newId(), user.uid, user.displayName, instId, workshopTitle, hoursCompleted, reflectionNotes, completedDate);
    return res.status(201).json(loadInstitutionalSuiteBundle(user, instId));
  });

  app.patch("/api/institutional/cpd/:cpdId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const cpdRow = db.prepare("SELECT institution_id FROM teacher_cpd_records WHERE id = ?").get(req.params.cpdId) as
      | { institution_id: string }
      | undefined;
    if (!cpdRow) return res.status(404).json({ error: "CPD record not found." });
    if (user.role !== "platform_owner" && !(user.role === "school_admin" && user.verificationStatus === "verified" && user.institutionId === cpdRow.institution_id)) {
      return res.status(403).json({ error: "Verified School Administrator required to verify CPD logs." });
    }
    db.prepare("UPDATE teacher_cpd_records SET verified_by_admin = 1 WHERE id = ?").run(req.params.cpdId);
    return res.json(loadInstitutionalSuiteBundle(user, cpdRow.institution_id));
  });

  // ================= PHASE 6: LONGITUDINAL MEASUREMENT & PERSONAL DEVELOPMENT =================

  app.get("/api/students/:id/growth-mastery", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    return res.json({
      ...buildGrowthAndMasteryBundle(student),
      cognitivePuzzleBank: COGNITIVE_PUZZLES.map(({ expectedAnswer: _omit, ...rest }) => rest),
      citizenshipScenarioBank: CITIZENSHIP_MEDIA_SCENARIOS.map(({ rubricKeywords: _omit, ...rest }) => rest),
    });
  });

  // F16: Cognitive Skills Puzzle Submit
  app.post("/api/students/:id/growth-mastery/puzzles", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const puzzleKey = clip(req.body?.puzzleKey, 48);
    const answer = clip(req.body?.answer, 120);
    const strategyNote = clip(req.body?.strategyNote, 300);
    const puzzle = COGNITIVE_PUZZLES.find((p) => p.key === puzzleKey) || COGNITIVE_PUZZLES[0];
    if (!answer) return res.status(400).json({ error: "Enter your answer before submitting." });

    const isCorrect = answer.toLowerCase() === puzzle.expectedAnswer.toLowerCase();
    db.prepare(
      `INSERT INTO cognitive_puzzle_runs (id, student_id, puzzle_type, difficulty, prompt, is_correct, strategy_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, puzzle.puzzleType, puzzle.difficulty, puzzle.prompt, isCorrect ? 1 : 0, strategyNote, nowIso());

    return res.status(201).json({
      ...buildGrowthAndMasteryBundle(student),
      lastExplanation: isCorrect ? `Correct! ${puzzle.explanation}` : `Not quite — hint: ${puzzle.explanation}`,
    });
  });

  // F15: Transfer of Knowledge Assessment
  app.post("/api/students/:id/growth-mastery/transfer", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const sourceConcept = clip(req.body?.sourceConcept, 140);
    const newContextScenario = clip(req.body?.newContextScenario, 300);
    const studentResponse = clip(req.body?.studentResponse, 800);
    if (!sourceConcept || !newContextScenario || !studentResponse) {
      return res.status(400).json({ error: "Source concept, new scenario, and application response are required." });
    }
    const evaluated = evaluateKnowledgeTransfer({ sourceConcept, newContextScenario, studentResponse });
    db.prepare(
      `INSERT INTO transfer_assessments (id, student_id, source_concept, new_context_scenario, student_response, transfer_score_pct, feedback, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, sourceConcept, newContextScenario, studentResponse, evaluated.transferScorePct, evaluated.feedback, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  // F20: Personal Study Experiment A/B Centre
  app.post("/api/students/:id/growth-mastery/experiments", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 140);
    const methodA = clip(req.body?.methodA, 160);
    const methodB = clip(req.body?.methodB, 160);
    const metricTracked = clip(req.body?.metricTracked, 120);
    if (!title || !methodA || !methodB || !metricTracked) {
      return res.status(400).json({ error: "Experiment title, Method A, Method B, and tracked metric are required." });
    }
    db.prepare(
      `INSERT INTO learning_experiments (id, student_id, title, method_a, method_b, metric_tracked, result_summary, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, '', 'active', ?)`
    ).run(newId(), student.id, title, methodA, methodB, metricTracked, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  app.patch("/api/students/:id/growth-mastery/experiments/:expId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const resultSummary = clip(req.body?.resultSummary, 400);
    const status = parseAllowedEnum(req.body?.status, new Set(["active", "concluded"] as const)) ?? "concluded";
    db.prepare("UPDATE learning_experiments SET result_summary = ?, status = ? WHERE id = ? AND student_id = ?").run(
      resultSummary,
      status,
      req.params.expId,
      student.id
    );
    return res.json(buildGrowthAndMasteryBundle(student));
  });

  // F79: Standardized Evidence-Based Recommendation Feedback
  app.post("/api/students/:id/growth-mastery/recommendation-feedback", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    const recommendationId = clip(req.body?.recommendationId, 80);
    const recommendationTitle = clip(req.body?.recommendationTitle, 160);
    const evidenceSummary = clip(req.body?.evidenceSummary, 300);
    const rating = parseAllowedEnum(req.body?.rating, new Set(["useful", "not_useful"] as const)) ?? "useful";
    const comment = clip(req.body?.comment, 300);
    if (!recommendationId || !recommendationTitle) return res.status(400).json({ error: "Recommendation identifier required." });

    db.prepare(
      `INSERT INTO recommendation_feedback (id, student_id, recommendation_id, recommendation_title, evidence_summary, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, recommendationId, recommendationTitle, evidenceSummary || "Derived from documented records", rating, comment, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  // F81: Personal Challenges Designer
  app.post("/api/students/:id/growth-mastery/challenges", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 140);
    const targetDays = parseFiniteNumber(req.body?.targetDays ?? 7, 1, 90) ?? 7;
    const reflectionPrompt = clip(req.body?.reflectionPrompt, 240) || "What changed in my focus today?";
    if (!title) return res.status(400).json({ error: "Challenge title is required." });

    db.prepare(
      `INSERT INTO personal_challenges (id, student_id, title, target_days, completed_days, reflection_prompt, latest_reflection, status, created_at)
       VALUES (?, ?, ?, ?, 0, ?, '', 'active', ?)`
    ).run(newId(), student.id, title, Math.round(targetDays), reflectionPrompt, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  app.post("/api/students/:id/growth-mastery/challenges/:chalId/checkin", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const row = db
      .prepare("SELECT target_days, completed_days FROM personal_challenges WHERE id = ? AND student_id = ?")
      .get(req.params.chalId, student.id) as { target_days: number; completed_days: number } | undefined;
    if (!row) return res.status(404).json({ error: "Challenge not found." });

    const nextDays = Math.min(Number(row.target_days), Number(row.completed_days) + 1);
    const nextStatus = nextDays >= Number(row.target_days) ? "completed" : "active";
    const latestReflection = clip(req.body?.latestReflection, 300);

    db.prepare(
      "UPDATE personal_challenges SET completed_days = ?, status = ?, latest_reflection = ? WHERE id = ? AND student_id = ?"
    ).run(nextDays, nextStatus, latestReflection, req.params.chalId, student.id);
    return res.json(buildGrowthAndMasteryBundle(student));
  });

  // F82: Save Curiosity Brief to Personal Knowledge Library
  app.post("/api/students/:id/growth-mastery/curiosity/:briefId/save", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const brief = CURIOSITY_BRIEFS_SEED.find((b) => b.id === req.params.briefId);
    if (!brief) return res.status(404).json({ error: "Curiosity brief not found." });

    const now = nowIso();
    db.prepare(
      `INSERT INTO knowledge_notes (id, student_id, student_owner_uid, title, subject, curriculum, topic_key, content_markdown, summary, tags_json, created_by_uid, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      student.ownerUid,
      brief.title,
      brief.fieldsConnected[0] || "Cross-Disciplinary",
      student.curriculum,
      `### Guiding Question\n${brief.hookQuestion}\n\n### Cross-Disciplinary Insight\n${brief.explorationSummary}\n\nConnected Fields: ${brief.fieldsConnected.join(", ")}`,
      brief.hookQuestion,
      JSON.stringify(["curiosity-explorer", ...brief.fieldsConnected.map((f) => f.toLowerCase())]),
      user.uid,
      now,
      now
    );
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  // F83: Decision Journal
  app.post("/api/students/:id/growth-mastery/decisions", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const decisionTitle = clip(req.body?.decisionTitle, 140);
    const optionsConsidered = clip(req.body?.optionsConsidered, 350);
    const expectedOutcome = clip(req.body?.expectedOutcome, 300);
    if (!decisionTitle || !optionsConsidered || !expectedOutcome) {
      return res.status(400).json({ error: "Decision title, options considered, and expected outcome are required." });
    }
    db.prepare(
      `INSERT INTO decision_journal_entries (id, student_id, decision_title, options_considered, expected_outcome, hindsight_reflection, created_at)
       VALUES (?, ?, ?, ?, ?, '', ?)`
    ).run(newId(), student.id, decisionTitle, optionsConsidered, expectedOutcome, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  app.patch("/api/students/:id/growth-mastery/decisions/:entryId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const hindsightReflection = clip(req.body?.hindsightReflection, 500);
    if (!hindsightReflection) return res.status(400).json({ error: "Hindsight reflection text required." });
    db.prepare("UPDATE decision_journal_entries SET hindsight_reflection = ? WHERE id = ? AND student_id = ?").run(
      hindsightReflection,
      req.params.entryId,
      student.id
    );
    return res.json(buildGrowthAndMasteryBundle(student));
  });

  // F84: Celebration Archive Privacy Toggle
  app.patch("/api/students/:id/growth-mastery/celebration-privacy", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const isPublic = Boolean(req.body?.public);
    db.prepare("INSERT OR REPLACE INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)").run(
      `celebration_privacy:${student.id}`,
      JSON.stringify({ public: isPublic }),
      nowIso()
    );
    return res.json(buildGrowthAndMasteryBundle(student));
  });

  // F86: Personal Values & Motivation Reflection
  app.post("/api/students/:id/growth-mastery/values", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const coreValues = parseStringArray(req.body?.coreValues, 6, 48);
    const motivationReflection = clip(req.body?.motivationReflection, 500);
    const communityImpactGoal = clip(req.body?.communityImpactGoal, 300);
    if (coreValues.length === 0 || !motivationReflection || !communityImpactGoal) {
      return res.status(400).json({ error: "Select core values and record motivation and community impact notes." });
    }
    db.prepare(
      `INSERT INTO values_reflections (id, student_id, core_values_json, motivation_reflection, community_impact_goal, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, JSON.stringify(coreValues), motivationReflection, communityImpactGoal, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  // F87 & F88: Digital Citizenship & Media Literacy Labs
  app.post("/api/students/:id/growth-mastery/citizenship", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const scenarioKey = clip(req.body?.scenarioKey, 64);
    const learnerAnalysis = clip(req.body?.learnerAnalysis, 800);
    if (!learnerAnalysis) return res.status(400).json({ error: "Write your analysis before submitting." });

    const evaluated = evaluateCitizenshipScenario(scenarioKey, learnerAnalysis);
    db.prepare(
      `INSERT INTO citizenship_media_runs (id, student_id, lab_kind, scenario_key, scenario_title, learner_analysis, score_pct, key_takeaway, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      evaluated.labKind,
      scenarioKey,
      evaluated.scenarioTitle,
      learnerAnalysis,
      evaluated.scorePct,
      evaluated.keyTakeaway,
      nowIso()
    );
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  // F89: Independent Extracurricular Project Planner
  app.post("/api/students/:id/growth-mastery/independent-projects", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 140);
    const passionTopic = clip(req.body?.passionTopic, 120);
    const milestoneLabels = parseStringArray(req.body?.milestones, 8, 120);
    const reflectionNotes = clip(req.body?.reflectionNotes, 500);
    if (!title || !passionTopic || milestoneLabels.length === 0) {
      return res.status(400).json({ error: "Title, passion topic, and at least one milestone are required." });
    }
    const milestones = milestoneLabels.map((label) => ({ label, done: false }));
    db.prepare(
      `INSERT INTO independent_projects (id, student_id, title, passion_topic, milestones_json, reflection_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, title, passionTopic, JSON.stringify(milestones), reflectionNotes, nowIso());
    return res.status(201).json(buildGrowthAndMasteryBundle(student));
  });

  app.patch("/api/students/:id/growth-mastery/independent-projects/:projId/toggle", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const row = db
      .prepare("SELECT milestones_json FROM independent_projects WHERE id = ? AND student_id = ?")
      .get(req.params.projId, student.id) as { milestones_json?: string } | undefined;
    if (!row) return res.status(404).json({ error: "Independent project not found." });

    const index = parseFiniteNumber(req.body?.index, 0, 20);
    const milestones = parseJsonSafe<{ label: string; done: boolean }[]>(row.milestones_json, []);
    if (index === null || !milestones[Math.round(index)]) {
      return res.status(400).json({ error: "Invalid milestone index." });
    }
    const idx = Math.round(index);
    milestones[idx].done = !milestones[idx].done;
    db.prepare("UPDATE independent_projects SET milestones_json = ? WHERE id = ? AND student_id = ?").run(
      JSON.stringify(milestones),
      req.params.projId,
      student.id
    );
    return res.json(buildGrowthAndMasteryBundle(student));
  });

  // ================= PHASE 7: ECOSYSTEM, MARKETPLACE, FLAGS, A/B, API KEYS & STATUS =================

  // Public Safe Feature Flag Evaluation (F95 / F96 deterministic bucketing)
  app.get("/api/feature-flags/evaluate", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rows = db.prepare("SELECT * FROM feature_flags").all() as Array<Record<string, unknown>>;
    const flags: Record<string, boolean> = {};
    for (const r of rows) {
      const enabled = Boolean(r.enabled);
      const pct = Number(r.rollout_percentage);
      const targets = parseJsonSafe<string[]>(r.target_institutions_json, []);
      if (!enabled) {
        flags[String(r.flag_key)] = false;
        continue;
      }
      if (targets.length > 0 && user.institutionId && targets.includes(user.institutionId)) {
        flags[String(r.flag_key)] = true;
        continue;
      }
      const bucket = parseInt(
        crypto.createHash("sha256").update(`${user.uid}:${String(r.flag_key)}`).digest("hex").slice(0, 6),
        16
      ) % 100;
      flags[String(r.flag_key)] = bucket < pct;
    }
    return res.json({ flags });
  });

  // F98: Public System Status (non-sensitive summary only)
  app.get("/api/public/status", (_req: Request, res: Response) => {
    const activeIncidents = (
      db
        .prepare("SELECT id, title, severity, status, public_summary, opened_at FROM system_incidents WHERE status != 'resolved' ORDER BY opened_at DESC LIMIT 10")
        .all() as Array<Record<string, unknown>>
    ).map((r) => ({
      id: String(r.id),
      title: String(r.title),
      severity: String(r.severity),
      status: String(r.status),
      publicSummary: String(r.public_summary),
      openedAt: String(r.opened_at),
    }));
    return res.json({
      overallStatus: activeIncidents.some((i) => i.severity === "critical")
        ? "degraded"
        : activeIncidents.length > 0
          ? "partial_outage"
          : "operational",
      activeIncidents,
      checkedAt: nowIso(),
    });
  });

  // F91: Educator Marketplace Submission (Moderation remains Platform Owner only)
  app.get("/api/marketplace", requireAuth, (_req: AuthedRequest, res) => {
    const rows = db
      .prepare("SELECT * FROM marketplace_listings WHERE moderation_status = 'approved' ORDER BY created_at DESC LIMIT 50")
      .all() as Array<Record<string, unknown>>;
    return res.json({
      listings: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        authorName: String(r.author_name),
        institutionName: String(r.institution_name || ""),
        licenseType: String(r.license_type),
        priceKes: Number(r.price_kes),
        versionTag: String(r.version_tag),
        moderationStatus: String(r.moderation_status),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post("/api/marketplace/submit", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== "platform_owner" && !(user.verificationStatus === "verified" && (user.role === "teacher" || user.role === "school_admin"))) {
      return res.status(403).json({ error: "Verified educator or administrator required to submit marketplace content." });
    }
    const title = clip(req.body?.title, 140);
    const licenseType =
      parseAllowedEnum(
        req.body?.licenseType,
        new Set(["open_educational_resource", "institutional_share", "commercial_pending_gateway"] as const)
      ) ?? "open_educational_resource";
    const priceKes = licenseType === "commercial_pending_gateway" ? parseFiniteNumber(req.body?.priceKes ?? 0, 0, 100000) ?? 0 : 0;
    const versionTag = clip(req.body?.versionTag, 24) || "1.0.0";
    if (!title) return res.status(400).json({ error: "Listing title is required." });

    db.prepare(
      `INSERT INTO marketplace_listings (id, resource_id, title, author_name, institution_name, license_type, price_kes, version_tag, moderation_status, moderator_note, created_at)
       VALUES (?, '', ?, ?, ?, ?, ?, ?, 'pending', '', ?)`
    ).run(
      newId(),
      title,
      user.displayName,
      user.institutionName || "Verified Educator",
      licenseType,
      Math.round(priceKes),
      versionTag,
      nowIso()
    );
    return res.status(201).json({ ok: true, message: "Submitted for developer moderation review." });
  });

  // F93: Public Developer Sandbox & OpenAPI Schema (Authenticated via Partner API Key Bearer Token)
  app.get("/api/v1/openapi.json", (_req: Request, res: Response) => {
    return res.json({
      openapi: "3.1.0",
      info: {
        title: "Prowessify Partner Sandbox API",
        version: "1.0.0",
        description: "Scoped read-only partner API authenticated via Platform-Owner minted API keys (sk_prw_...).",
      },
      paths: {
        "/api/v1/sandbox/status": {
          get: {
            summary: "Verify API key validity and read anonymized ecosystem health metrics",
            security: [{ bearerAuth: [] }],
          },
        },
        "/api/v1/sandbox/opportunities": {
          get: {
            summary: "List verified Kenyan/Pan-African scholarships & university tracks",
            security: [{ bearerAuth: [] }],
          },
        },
      },
    });
  });

  function authenticatePartnerApiKey(req: Request, res: Response): { id: string; scopes: string[] } | null {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!token.startsWith("sk_prw_")) {
      res.status(401).json({ error: "Valid Bearer partner API key (sk_prw_...) required." });
      return null;
    }
    const keyHash = crypto.createHash("sha256").update(token).digest("hex");
    const row = db
      .prepare("SELECT id, scopes_json, status FROM developer_api_keys WHERE key_hash = ? LIMIT 1")
      .get(keyHash) as { id?: string; scopes_json?: string; status?: string } | undefined;
    if (!row?.id || row.status !== "active") {
      res.status(401).json({ error: "API key invalid or revoked." });
      return null;
    }
    db.prepare("UPDATE developer_api_keys SET last_used_at = ? WHERE id = ?").run(nowIso(), row.id);
    return { id: row.id, scopes: parseJsonSafe<string[]>(row.scopes_json, []) };
  }

  app.get("/api/v1/sandbox/status", (req: Request, res: Response) => {
    const key = authenticatePartnerApiKey(req, res);
    if (!key) return;
    const verifiedOpportunitiesCount = (db.prepare("SELECT COUNT(*) AS cnt FROM verified_opportunities").get() as { cnt: number }).cnt;
    return res.json({
      authenticated: true,
      keyId: key.id,
      scopes: key.scopes,
      platformStatus: "operational",
      verifiedOpportunitiesCount,
      timestamp: nowIso(),
    });
  });

  app.get("/api/v1/sandbox/opportunities", (req: Request, res: Response) => {
    const key = authenticatePartnerApiKey(req, res);
    if (!key) return;
    const rows = db.prepare("SELECT id, kind, title, provider, country, level_or_track, deadline_or_window FROM verified_opportunities").all();
    return res.json({ opportunities: rows });
  });

  // --- PRIVATE PLATFORM-OWNER DEVELOPER CONSOLE ECOSYSTEM ROUTES ---

  app.get("/api/developer/ecosystem", requireDeveloperAuth, (_req: AuthedRequest, res) => {
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F91 Moderation
  app.patch("/api/developer/ecosystem/marketplace/:listingId", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const moderationStatus = parseAllowedEnum(req.body?.moderationStatus, new Set(["approved", "rejected", "pending"] as const));
    if (!moderationStatus) return res.status(400).json({ error: "Invalid moderationStatus." });
    const moderatorNote = clip(req.body?.moderatorNote, 300);
    db.prepare("UPDATE marketplace_listings SET moderation_status = ?, moderator_note = ? WHERE id = ?").run(
      moderationStatus,
      moderatorNote,
      req.params.listingId
    );
    logAudit(user, "marketplace.moderate", "marketplace_listings", req.params.listingId, `Set status=${moderationStatus}`);
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F92 Institutional Integration Centre (SSRF-safe validation + honest unconfigured state)
  app.post("/api/developer/ecosystem/integrations", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const institutionId = clip(req.body?.institutionId, 64) || "global-sandbox";
    const institutionName = clip(req.body?.institutionName, 140) || "Institutional Partner";
    const providerType =
      parseAllowedEnum(
        req.body?.providerType,
        new Set(["lti_1_3", "canvas_lms", "moodle", "google_classroom", "custom_sis_webhook"] as const)
      ) ?? "lti_1_3";
    const urlCheck = validateExternalIntegrationUrl(String(req.body?.endpointUrl || ""));
    if (!urlCheck.ok) {
      return res.status(400).json({ error: urlCheck.error });
    }
    const status =
      parseAllowedEnum(
        req.body?.status,
        new Set(["unconfigured_needs_credentials", "sandbox_validated", "disabled"] as const)
      ) ?? "unconfigured_needs_credentials";
    const setupInstructions =
      clip(req.body?.setupInstructions, 400) ||
      "Configure institutional OAuth client ID/secret and verify JWKS public key handshake before enabling production sync.";

    db.prepare(
      `INSERT INTO institutional_integrations (id, institution_id, institution_name, provider_type, endpoint_url, status, last_validated_at, setup_instructions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      institutionId,
      institutionName,
      providerType,
      urlCheck.url,
      status,
      status === "sandbox_validated" ? nowIso() : "",
      setupInstructions
    );
    logAudit(user, "integration.configured", "institutional_integrations", institutionId, `${providerType} -> ${status}`);
    return res.status(201).json(loadDeveloperEcosystemBundle());
  });

  // F93 API Key Minting & Revocation
  app.post("/api/developer/ecosystem/api-keys", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const label = clip(req.body?.label, 100);
    const scopes = parseStringArray(req.body?.scopes, 6, 48);
    if (!label) return res.status(400).json({ error: "API key label is required." });

    const rawSecret = `sk_prw_${crypto.randomBytes(16).toString("hex")}`;
    const keyPrefix = rawSecret.slice(0, 14);
    const keyHash = crypto.createHash("sha256").update(rawSecret).digest("hex");

    db.prepare(
      `INSERT INTO developer_api_keys (id, label, key_prefix, key_hash, scopes_json, status, last_used_at, created_by_uid, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', '', ?, ?)`
    ).run(
      newId(),
      label,
      keyPrefix,
      keyHash,
      JSON.stringify(scopes.length > 0 ? scopes : ["sandbox:read"]),
      user.uid,
      nowIso()
    );
    logAudit(user, "api_key.created", "developer_api_keys", keyPrefix, `Minted partner key ${label}`);
    return res.status(201).json({
      rawKey: rawSecret,
      ecosystem: loadDeveloperEcosystemBundle(),
    });
  });

  app.delete("/api/developer/ecosystem/api-keys/:keyId", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    db.prepare("UPDATE developer_api_keys SET status = 'revoked' WHERE id = ?").run(req.params.keyId);
    logAudit(user, "api_key.revoked", "developer_api_keys", req.params.keyId, "Revoked partner API key");
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F95 Feature Flags
  app.put("/api/developer/ecosystem/feature-flags/:flagKey", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const flagKey = clip(req.params.flagKey, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    const description = clip(req.body?.description, 240) || `Feature flag ${flagKey}`;
    const enabled = Boolean(req.body?.enabled);
    const rolloutPercentage = parseFiniteNumber(req.body?.rolloutPercentage ?? 100, 0, 100) ?? 100;
    const targetInstitutions = parseStringArray(req.body?.targetInstitutions, 25, 64);

    if (!flagKey) return res.status(400).json({ error: "Valid flagKey required." });

    db.prepare(
      `INSERT OR REPLACE INTO feature_flags (flag_key, description, enabled, rollout_percentage, target_institutions_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(flagKey, description, enabled ? 1 : 0, Math.round(rolloutPercentage), JSON.stringify(targetInstitutions), nowIso());
    logAudit(user, "feature_flag.updated", "feature_flags", flagKey, `enabled=${enabled} rollout=${rolloutPercentage}%`);
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F96 A/B Experiments
  app.post("/api/developer/ecosystem/experiments", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const experimentKey = clip(req.body?.experimentKey, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    const title = clip(req.body?.title, 140);
    const linkedFlagKey = clip(req.body?.linkedFlagKey, 64);
    const variantA = clip(req.body?.variantA, 120) || "Control Baseline";
    const variantB = clip(req.body?.variantB, 120) || "Enhanced Guidance";
    const ethicalGuardrailNote =
      clip(req.body?.ethicalGuardrailNote, 300) ||
      "Both cohorts retain full access to verified core instruction; zero punitive ranking applied.";
    if (!experimentKey || !title) return res.status(400).json({ error: "Experiment key and title are required." });

    db.prepare(
      `INSERT INTO ab_experiments (id, experiment_key, title, linked_flag_key, variant_a, variant_b, ethical_guardrail_note, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?)`
    ).run(newId(), experimentKey, title, linkedFlagKey, variantA, variantB, ethicalGuardrailNote, nowIso());
    logAudit(user, "ab_experiment.created", "ab_experiments", experimentKey, title);
    return res.status(201).json(loadDeveloperEcosystemBundle());
  });

  app.patch("/api/developer/ecosystem/experiments/:expKey/status", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const status = parseAllowedEnum(req.body?.status, new Set(["draft", "running", "paused", "concluded"] as const)) ?? "paused";
    db.prepare("UPDATE ab_experiments SET status = ? WHERE experiment_key = ?").run(status, req.params.expKey);
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F98 Incidents
  app.post("/api/developer/ecosystem/incidents", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const title = clip(req.body?.title, 140);
    const severity = parseAllowedEnum(req.body?.severity, new Set(["minor", "major", "critical"] as const)) ?? "minor";
    const publicSummary = clip(req.body?.publicSummary, 400);
    const internalNotes = clip(req.body?.internalNotes, 600);
    if (!title || !publicSummary) return res.status(400).json({ error: "Incident title and public summary required." });

    db.prepare(
      `INSERT INTO system_incidents (id, title, severity, status, public_summary, internal_notes, opened_at, resolved_at)
       VALUES (?, ?, ?, 'investigating', ?, ?, ?, '')`
    ).run(newId(), title, severity, publicSummary, internalNotes, nowIso());
    logAudit(user, "incident.opened", "system_incidents", title, `severity=${severity}`);
    return res.status(201).json(loadDeveloperEcosystemBundle());
  });

  app.patch("/api/developer/ecosystem/incidents/:incId", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const status =
      parseAllowedEnum(req.body?.status, new Set(["investigating", "identified", "monitoring", "resolved"] as const)) ??
      "resolved";
    const resolvedAt = status === "resolved" ? nowIso() : "";
    db.prepare("UPDATE system_incidents SET status = ?, resolved_at = ? WHERE id = ?").run(status, resolvedAt, req.params.incId);
    logAudit(user, "incident.updated", "system_incidents", req.params.incId, `status=${status}`);
    return res.json(loadDeveloperEcosystemBundle());
  });

  // F100 Research & Innovation Observatory
  app.post("/api/developer/ecosystem/research", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const title = clip(req.body?.title, 140);
    const hypothesisStatement = clip(req.body?.hypothesisStatement, 500);
    const stage = parseAllowedEnum(req.body?.stage, new Set(["proposed", "observing", "validated", "archived"] as const)) ?? "proposed";
    const findingsSummary = clip(req.body?.findingsSummary, 500);
    if (!title || !hypothesisStatement) return res.status(400).json({ error: "Hypothesis title and statement required." });

    const totalVotes = (db.prepare("SELECT COUNT(*) AS cnt FROM roadmap_votes").get() as { cnt: number }).cnt;
    db.prepare(
      `INSERT INTO research_hypotheses (id, title, hypothesis_statement, stage, linked_roadmap_votes, findings_summary, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), title, hypothesisStatement, stage, totalVotes, findingsSummary, nowIso());
    return res.status(201).json(loadDeveloperEcosystemBundle());
  });
}
