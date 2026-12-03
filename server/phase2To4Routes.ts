import type { Express } from "express";
import { Type } from "@google/genai";
import { clip, db, insertAuditLog, mapResourceRow, newId, nowIso } from "./db.ts";
import {
  getAiClient,
  sanitizePromptText,
  wrapUntrustedBlock,
} from "./ai.ts";
import {
  CAREER_DAY_SCENARIOS,
  READING_PASSAGES,
  auditLearningResource,
  computeCareerSkillsGap,
  computeEntrepreneurshipMetrics,
  computeFinancialLiteracyRun,
  evaluateMathSteps,
  evaluateReadingLabAttempt,
  evaluateScientificLabRun,
  evaluateSourceCredibility,
  simulateStemScenario,
} from "./expansionEngines.ts";
import {
  canMutateStudentRecords,
  canUserAccessStudent,
  consumeRateLimit,
  getStudentById,
  hasGrantedParentalConsent,
  isEducatorForStudent,
  isVerifiedEducatorForStudent,
  requireAuth,
  type AuthedRequest,
} from "./security.ts";
import { parseStringArray } from "./validation.ts";
import type {
  AcademicDiscussion,
  AccessibilityPreferences,
  ApprenticeshipApplication,
  ApprenticeshipListing,
  CareerDayRun,
  CareerRealityProfile,
  CollabDocument,
  CollabDocRevision,
  CommunityAndEquityBundle,
  CommunityFieldworkEntry,
  ContentTranslationRecord,
  CrossSchoolProject,
  DebateSession,
  DigitalSimulationRun,
  DiscussionReply,
  EducationalEvent,
  EntrepreneurshipPlan,
  FinancialLiteracyRun,
  FuturePathwayScenario,
  InnovationLogEntry,
  InterestCommunity,
  MathWorkspaceSession,
  MentorConnection,
  OpportunitiesBundle,
  OpportunityApplication,
  PblProject,
  PeerExplanation,
  PracticalAssessment,
  PracticeStudioBundle,
  ReadingLabAttempt,
  RealWorldProblem,
  ResearchProject,
  ScientificLabRun,
  StudentProfile,
  StudentPublication,
  StudentRepresentationEntry,
  SupportedLanguage,
  UserAccount,
  VerifiedMentor,
  VerifiedOpportunity,
  WorkExposureLog,
  WritingLabDraft,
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

function isGuardianOrOwner(user: UserAccount, student: StudentProfile): boolean {
  if (user.role === "platform_owner") return true;
  if (user.role === "parent" && (student.linkedParentUids.includes(user.uid) || student.ownerUid === user.uid)) {
    return true;
  }
  return false;
}

function loadPracticeStudioBundle(studentId: string): PracticeStudioBundle {
  const mathSessions: MathWorkspaceSession[] = (
    db.prepare("SELECT * FROM math_workspace_sessions WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    subject: String(r.subject),
    topicTitle: String(r.topic_title),
    equationOrExpression: String(r.equation_or_expression),
    stepsShown: parseJsonSafe<string[]>(r.steps_shown_json, []),
    finalExpression: String(r.final_expression),
    graphFormula: String(r.graph_formula || ""),
    stepValidationNotes: parseJsonSafe<string[]>(r.step_validation_notes_json, []),
    ruleMasteryPct: Number(r.rule_mastery_pct),
    educatorFeedback: String(r.educator_feedback || ""),
    createdAt: String(r.created_at),
  }));

  const readingAttempts: ReadingLabAttempt[] = (
    db.prepare("SELECT * FROM reading_lab_attempts WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    passageKey: String(r.passage_key),
    passageTitle: String(r.passage_title),
    genre: String(r.genre),
    annotations: parseJsonSafe<string[]>(r.annotations_json, []),
    vocabularyNotes: parseJsonSafe<string[]>(r.vocabulary_notes_json, []),
    comprehensionAnswer: String(r.comprehension_answer),
    inferenceAnswer: String(r.inference_answer),
    rubricScorePct: Number(r.rubric_score_pct),
    feedbackSummary: String(r.feedback_summary),
    createdAt: String(r.created_at),
  }));

  const writingDrafts: WritingLabDraft[] = (
    db.prepare("SELECT * FROM writing_lab_drafts WHERE student_id = ? ORDER BY created_at DESC LIMIT 40").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    promptTitle: String(r.prompt_title),
    genre: String(r.genre),
    draftNumber: Number(r.draft_number),
    parentDraftId: r.parent_draft_id ? String(r.parent_draft_id) : undefined,
    independentNoAiMode: Boolean(r.independent_no_ai_mode),
    contentText: String(r.content_text),
    wordCount: Number(r.word_count),
    structureNotes: String(r.structure_notes || ""),
    educatorRubricScore: r.educator_rubric_score !== null && r.educator_rubric_score !== undefined ? Number(r.educator_rubric_score) : undefined,
    educatorFeedback: String(r.educator_feedback || ""),
    savedToLibrary: Boolean(r.saved_to_library),
    createdAt: String(r.created_at),
  }));

  const scientificRuns: ScientificLabRun[] = (
    db.prepare("SELECT * FROM scientific_lab_runs WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    experimentTitle: String(r.experiment_title),
    discipline: String(r.discipline),
    labMode: String(r.lab_mode) as ScientificLabRun["labMode"],
    hypothesis: String(r.hypothesis),
    independentVar: String(r.independent_var),
    dependentVar: String(r.dependent_var),
    controlVars: parseJsonSafe<string[]>(r.control_vars_json, []),
    recordedObservations: String(r.recorded_observations),
    conclusionText: String(r.conclusion_text),
    reasoningScorePct: Number(r.reasoning_score_pct),
    createdAt: String(r.created_at),
  }));

  const realWorldProblems: RealWorldProblem[] = (
    db.prepare("SELECT * FROM real_world_problems ORDER BY verified_date DESC LIMIT 50").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    domain: String(r.domain),
    regionScope: String(r.region_scope),
    problemKind: String(r.problem_kind) as RealWorldProblem["problemKind"],
    difficulty: String(r.difficulty) as RealWorldProblem["difficulty"],
    summary: String(r.summary),
    constraints: parseJsonSafe<string[]>(r.constraints_json, []),
    sourceReference: String(r.source_reference),
    verifiedDate: String(r.verified_date),
  }));

  const pblProjects: PblProject[] = (
    db.prepare("SELECT * FROM pbl_projects WHERE student_id = ? ORDER BY updated_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    title: String(r.title),
    problemId: r.problem_id ? String(r.problem_id) : undefined,
    currentStage: String(r.current_stage) as PblProject["currentStage"],
    researchNotes: String(r.research_notes || ""),
    designPlan: String(r.design_plan || ""),
    prototypeNotes: String(r.prototype_notes || ""),
    testFindings: String(r.test_findings || ""),
    skillsTargeted: parseJsonSafe<string[]>(r.skills_targeted_json, []),
    portfolioItemId: r.portfolio_item_id ? String(r.portfolio_item_id) : undefined,
    updatedAt: String(r.updated_at),
    createdAt: String(r.created_at),
  }));

  const innovationLogs: InnovationLogEntry[] = (
    db.prepare("SELECT * FROM innovation_logs WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    inventionTitle: String(r.invention_title),
    iterationNumber: Number(r.iteration_number),
    hypothesisOrGoal: String(r.hypothesis_or_goal),
    whatFailedOrChanged: String(r.what_failed_or_changed),
    nextDesignAdjustment: String(r.next_design_adjustment),
    ipOwnershipNotice: String(r.ip_ownership_notice),
    isPrivate: Boolean(r.is_private),
    createdAt: String(r.created_at),
  }));

  const simulations: DigitalSimulationRun[] = (
    db.prepare("SELECT * FROM digital_simulations WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    simType: String(r.sim_type) as DigitalSimulationRun["simType"],
    parametersJson: parseJsonSafe<Record<string, number>>(r.parameters_json, {}),
    outputsJson: parseJsonSafe<Record<string, number | string>>(r.outputs_json, {}),
    studentInterpretation: String(r.student_interpretation),
    createdAt: String(r.created_at),
  }));

  const entrepreneurshipPlans: EntrepreneurshipPlan[] = (
    db.prepare("SELECT * FROM entrepreneurship_plans WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    ventureName: String(r.venture_name),
    targetProblem: String(r.target_problem),
    valueProposition: String(r.value_proposition),
    unitPriceKes: Number(r.unit_price_kes),
    unitCostKes: Number(r.unit_cost_kes),
    fixedMonthlyCostKes: Number(r.fixed_monthly_cost_kes),
    projectedMonthlyUnits: Number(r.projected_monthly_units),
    breakEvenUnits: Number(r.break_even_units),
    projectedMonthlyNetKes: Number(r.projected_monthly_net_kes),
    riskNotes: String(r.risk_notes || ""),
    createdAt: String(r.created_at),
  }));

  const financialRuns: FinancialLiteracyRun[] = (
    db.prepare("SELECT * FROM financial_literacy_runs WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    scenarioName: String(r.scenario_name),
    monthlyIncomeKes: Number(r.monthly_income_kes),
    needsKes: Number(r.needs_kes),
    wantsKes: Number(r.wants_kes),
    savingsKes: Number(r.savings_kes),
    mobileMoneyFeePct: Number(r.mobile_money_fee_pct),
    annualInterestPct: Number(r.annual_interest_pct),
    monthsHorizon: Number(r.months_horizon),
    projectedBalanceKes: Number(r.projected_balance_kes),
    healthNote: String(r.health_note),
    createdAt: String(r.created_at),
  }));

  const researchProjects: ResearchProject[] = (
    db.prepare("SELECT * FROM research_projects WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    researchQuestion: String(r.research_question),
    methodologyType: String(r.methodology_type) as ResearchProject["methodologyType"],
    methodologySummary: String(r.methodology_summary),
    sources: parseJsonSafe<ResearchProject["sources"]>(r.sources_json, []),
    findingsSummary: String(r.findings_summary || ""),
    createdAt: String(r.created_at),
  }));

  const fieldworkEntries: CommunityFieldworkEntry[] = (
    db.prepare("SELECT * FROM community_fieldwork WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    researchProjectId: r.research_project_id ? String(r.research_project_id) : undefined,
    title: String(r.title),
    locationContext: String(r.location_context),
    observationNotes: String(r.observation_notes),
    safetyPlan: String(r.safety_plan),
    guardianApproved: Boolean(r.guardian_approved),
    educatorApproved: Boolean(r.educator_approved),
    approvedByUid: r.approved_by_uid ? String(r.approved_by_uid) : undefined,
    createdAt: String(r.created_at),
  }));

  const practicalAssessments: PracticalAssessment[] = (
    db.prepare("SELECT * FROM practical_assessments WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    skillName: String(r.skill_name),
    taskTitle: String(r.task_title),
    criterionScores: parseJsonSafe<PracticalAssessment["criterionScores"]>(r.criterion_scores_json, []),
    totalPct: Number(r.total_pct),
    assessorUid: String(r.assessor_uid),
    assessorName: String(r.assessor_name),
    assessorNotes: String(r.assessor_notes || ""),
    createdAt: String(r.created_at),
  }));

  const workExposureLogs: WorkExposureLog[] = (
    db.prepare("SELECT * FROM work_exposure_logs WHERE student_id = ? ORDER BY date_completed DESC LIMIT 25").all(studentId) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    organizationName: String(r.organization_name),
    roleShadowed: String(r.role_shadowed),
    exposureType: String(r.exposure_type) as WorkExposureLog["exposureType"],
    hoursLogged: Number(r.hours_logged),
    reflectionNotes: String(r.reflection_notes),
    supervisorName: String(r.supervisor_name || ""),
    verifiedByEducator: Boolean(r.verified_by_educator),
    dateCompleted: String(r.date_completed),
    createdAt: String(r.created_at),
  }));

  return {
    mathSessions,
    readingAttempts,
    writingDrafts,
    scientificRuns,
    realWorldProblems,
    pblProjects,
    innovationLogs,
    simulations,
    entrepreneurshipPlans,
    financialRuns,
    researchProjects,
    fieldworkEntries,
    practicalAssessments,
    workExposureLogs,
  };
}

function loadOpportunitiesBundle(student: StudentProfile): OpportunitiesBundle {
  const opportunities: VerifiedOpportunity[] = (
    db.prepare("SELECT * FROM verified_opportunities ORDER BY kind ASC, title ASC").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    kind: String(r.kind) as VerifiedOpportunity["kind"],
    title: String(r.title),
    provider: String(r.provider),
    country: String(r.country),
    curriculumFit: parseJsonSafe<string[]>(r.curriculum_fit_json, []),
    levelOrTrack: String(r.level_or_track),
    deadlineOrWindow: String(r.deadline_or_window),
    estimatedCostOrAward: String(r.estimated_cost_or_award),
    entryRequirements: String(r.entry_requirements),
    careerOutcomes: parseJsonSafe<string[]>(r.career_outcomes_json, []),
    officialUrl: String(r.official_url),
    verificationDate: String(r.verification_date),
    sourceVerified: Boolean(r.source_verified),
  }));

  const applications: OpportunityApplication[] = (
    db.prepare("SELECT * FROM opportunity_applications WHERE student_id = ? ORDER BY updated_at DESC").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    opportunityId: String(r.opportunity_id),
    opportunityTitle: String(r.opportunity_title),
    kind: String(r.kind) as OpportunityApplication["kind"],
    status: String(r.status) as OpportunityApplication["status"],
    readinessNotes: String(r.readiness_notes || ""),
    targetDate: String(r.target_date || ""),
    updatedAt: String(r.updated_at),
  }));

  const careerProfiles: CareerRealityProfile[] = (
    db.prepare("SELECT * FROM career_reality_profiles ORDER BY career_title ASC").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    careerTitle: String(r.career_title),
    sector: String(r.sector),
    dailyTasks: parseJsonSafe<string[]>(r.daily_tasks_json, []),
    requiredCompetencies: parseJsonSafe<string[]>(r.required_competencies_json, []),
    entryQualifications: String(r.entry_qualifications),
    compensationRangeKes: String(r.compensation_range_kes),
    salarySourceNote: String(r.salary_source_note),
    outlookSummary: String(r.outlook_summary),
    verifiedDate: String(r.verified_date),
  }));

  const careerDayRuns: CareerDayRun[] = (
    db.prepare("SELECT * FROM career_day_runs WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    careerProfileId: String(r.career_profile_id),
    careerTitle: String(r.career_title),
    scenarioPrompt: String(r.scenario_prompt),
    chosenAction: String(r.chosen_action),
    reasoningNotes: String(r.reasoning_notes),
    advisoryFeedback: String(r.advisory_feedback),
    createdAt: String(r.created_at),
  }));

  const pathwayScenarios: FuturePathwayScenario[] = (
    db.prepare("SELECT * FROM future_pathway_scenarios WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    scenarioName: String(r.scenario_name),
    primaryRoute: String(r.primary_route),
    backupRoute: String(r.backup_route),
    estimatedTotalCostKes: Number(r.estimated_total_cost_kes),
    durationYears: Number(r.duration_years),
    keyAssumptions: parseJsonSafe<string[]>(r.key_assumptions_json, []),
    contingencyPlan: String(r.contingency_plan),
    createdAt: String(r.created_at),
  }));

  const apprenticeships: ApprenticeshipListing[] = (
    db.prepare("SELECT * FROM apprenticeship_listings ORDER BY created_at DESC").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    organization: String(r.organization),
    sector: String(r.sector),
    location: String(r.location),
    stipendKes: String(r.stipend_kes),
    minAgeYears: Number(r.min_age_years),
    safeguardingVerified: Boolean(r.safeguarding_verified),
    institutionId: String(r.institution_id || ""),
    deadlineDate: String(r.deadline_date),
    description: String(r.description),
    createdAt: String(r.created_at),
  }));

  const apprenticeshipApplications: ApprenticeshipApplication[] = (
    db.prepare("SELECT * FROM apprenticeship_applications WHERE student_id = ? ORDER BY created_at DESC").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    listingId: String(r.listing_id),
    listingTitle: String(r.listing_title),
    studentId: String(r.student_id),
    motivationNote: String(r.motivation_note),
    guardianApproved: Boolean(r.guardian_approved),
    institutionApproved: Boolean(r.institution_approved),
    status: String(r.status) as ApprenticeshipApplication["status"],
    createdAt: String(r.created_at),
  }));

  const mentors: VerifiedMentor[] = (
    db.prepare("SELECT * FROM verified_mentors WHERE safeguarding_cleared = 1 ORDER BY full_name ASC").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name),
    profession: String(r.profession),
    sector: String(r.sector),
    bio: String(r.bio),
    institutionId: String(r.institution_id || ""),
    safeguardingCleared: Boolean(r.safeguarding_cleared),
    availableTopics: parseJsonSafe<string[]>(r.available_topics_json, []),
  }));

  const mentorConnections: MentorConnection[] = (
    db.prepare("SELECT * FROM mentor_connections WHERE student_id = ? ORDER BY created_at DESC").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    mentorId: String(r.mentor_id),
    mentorName: String(r.mentor_name),
    studentId: String(r.student_id),
    goalTopic: String(r.goal_topic),
    guardianApproved: Boolean(r.guardian_approved),
    status: String(r.status) as MentorConnection["status"],
    createdAt: String(r.created_at),
  }));

  return {
    opportunities,
    applications,
    careerProfiles,
    careerDayRuns,
    pathwayScenarios,
    apprenticeships,
    apprenticeshipApplications,
    mentors,
    mentorConnections,
  };
}

function loadCommunityEquityBundle(user: UserAccount, student: StudentProfile): CommunityAndEquityBundle {
  const collabDocs: CollabDocument[] = (
    db.prepare("SELECT * FROM collab_documents ORDER BY updated_at DESC LIMIT 30").all() as Array<Record<string, unknown>>
  ).map((r) => {
    const revisions: CollabDocRevision[] = (
      db.prepare("SELECT * FROM collab_doc_revisions WHERE doc_id = ? ORDER BY created_at DESC LIMIT 15").all(String(r.id)) as Array<Record<string, unknown>>
    ).map((rev) => ({
      id: String(rev.id),
      docId: String(rev.doc_id),
      editorUid: String(rev.editor_uid),
      editorName: String(rev.editor_name),
      summary: String(rev.summary),
      charDelta: Number(rev.char_delta),
      createdAt: String(rev.created_at),
    }));
    return {
      id: String(r.id),
      circleId: String(r.circle_id),
      title: String(r.title),
      contentMarkdown: String(r.content_markdown),
      version: Number(r.version),
      lastEditedByName: String(r.last_edited_by_name),
      updatedAt: String(r.updated_at),
      revisions,
    };
  });

  const discussions: AcademicDiscussion[] = (
    db.prepare("SELECT * FROM academic_discussions ORDER BY created_at DESC LIMIT 35").all() as Array<Record<string, unknown>>
  ).map((r) => {
    const replies: DiscussionReply[] = (
      db.prepare("SELECT * FROM discussion_replies WHERE discussion_id = ? ORDER BY is_accepted_answer DESC, created_at ASC").all(String(r.id)) as Array<Record<string, unknown>>
    ).map((rep) => ({
      id: String(rep.id),
      discussionId: String(rep.discussion_id),
      authorUid: String(rep.author_uid),
      authorName: String(rep.author_name),
      authorRole: String(rep.author_role) as DiscussionReply["authorRole"],
      body: String(rep.body),
      isAcceptedAnswer: Boolean(rep.is_accepted_answer),
      reportedFlag: Boolean(rep.reported_flag),
      createdAt: String(rep.created_at),
    }));
    return {
      id: String(r.id),
      subject: String(r.subject),
      title: String(r.title),
      questionBody: String(r.question_body),
      authorUid: String(r.author_uid),
      authorName: String(r.author_name),
      reportedCount: Number(r.reported_count),
      replies,
      createdAt: String(r.created_at),
    };
  });

  const peerExplanations: PeerExplanation[] = (
    db.prepare("SELECT * FROM peer_explanations ORDER BY verified_by_educator DESC, helpful_count DESC, created_at DESC LIMIT 35").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    subject: String(r.subject),
    conceptTitle: String(r.concept_title),
    explanationText: String(r.explanation_text),
    authorUid: String(r.author_uid),
    authorName: String(r.author_name),
    verifiedByEducator: Boolean(r.verified_by_educator),
    verifiedByUid: r.verified_by_uid ? String(r.verified_by_uid) : undefined,
    helpfulCount: Number(r.helpful_count),
    createdAt: String(r.created_at),
  }));

  const publications: StudentPublication[] = (
    db.prepare("SELECT * FROM student_publications WHERE student_id = ? OR review_status = 'published' ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    studentName: String(r.student_name),
    title: String(r.title),
    abstractText: String(r.abstract_text),
    bodyMarkdown: String(r.body_markdown),
    citations: parseJsonSafe<string[]>(r.citations_json, []),
    reviewStatus: String(r.review_status) as StudentPublication["reviewStatus"],
    reviewerNotes: String(r.reviewer_notes || ""),
    reviewedByUid: r.reviewed_by_uid ? String(r.reviewed_by_uid) : undefined,
    createdAt: String(r.created_at),
  }));

  const debates: DebateSession[] = (
    db.prepare("SELECT * FROM debate_sessions WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    motion: String(r.motion),
    stance: String(r.stance) as DebateSession["stance"],
    openingStatement: String(r.opening_statement),
    rebuttalPoints: String(r.rebuttal_points),
    counterargumentResponse: String(r.counterargument_response),
    rubricFeedback: String(r.rubric_feedback),
    createdAt: String(r.created_at),
  }));

  const crossSchoolProjects: CrossSchoolProject[] = (
    db.prepare("SELECT * FROM cross_school_projects ORDER BY created_at DESC LIMIT 25").all() as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    theme: String(r.theme),
    hostInstitutionId: String(r.host_institution_id || ""),
    hostInstitutionName: String(r.host_institution_name),
    participatingInstitutions: parseJsonSafe<string[]>(r.participating_institutions_json, []),
    guardianConsentRequired: Boolean(r.guardian_consent_required),
    status: String(r.status) as CrossSchoolProject["status"],
    createdAt: String(r.created_at),
  }));

  const joinedCommIds = new Set(
    (
      db.prepare("SELECT community_id FROM interest_community_members WHERE user_uid = ?").all(user.uid) as Array<{ community_id: string }>
    ).map((x) => x.community_id)
  );
  const interestCommunities: InterestCommunity[] = (
    db.prepare("SELECT * FROM interest_communities ORDER BY name ASC").all() as Array<Record<string, unknown>>
  ).map((r) => {
    const cid = String(r.id);
    const cnt = (
      db.prepare("SELECT COUNT(*) AS cnt FROM interest_community_members WHERE community_id = ?").get(cid) as { cnt: number }
    ).cnt;
    return {
      id: cid,
      name: String(r.name),
      interestCategory: String(r.interest_category),
      description: String(r.description),
      moderationLevel: String(r.moderation_level) as InterestCommunity["moderationLevel"],
      memberCount: cnt,
      joined: joinedCommIds.has(cid),
    };
  });

  const events: EducationalEvent[] = (
    db.prepare("SELECT * FROM educational_events ORDER BY event_date ASC LIMIT 25").all() as Array<Record<string, unknown>>
  ).map((r) => {
    const rsvp = db
      .prepare("SELECT status FROM event_rsvps WHERE event_id = ? AND student_id = ?")
      .get(String(r.id), student.id) as { status?: string } | undefined;
    return {
      id: String(r.id),
      title: String(r.title),
      organizerName: String(r.organizer_name),
      institutionId: String(r.institution_id || ""),
      eventDate: String(r.event_date),
      eventMode: String(r.event_mode) as EducationalEvent["eventMode"],
      description: String(r.description),
      requiresGuardianRsvp: Boolean(r.requires_guardian_rsvp),
      rsvpStatus: rsvp?.status as EducationalEvent["rsvpStatus"] | undefined,
    };
  });

  const representationEntries: StudentRepresentationEntry[] = (
    db
      .prepare(
        "SELECT * FROM student_representation_feedback WHERE (institution_id = ? OR author_uid = ?) ORDER BY created_at DESC LIMIT 30"
      )
      .all(student.institutionId || "", user.uid) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    institutionId: String(r.institution_id || ""),
    category: String(r.category) as StudentRepresentationEntry["category"],
    title: String(r.title),
    feedbackBody: String(r.feedback_body),
    isAnonymous: Boolean(r.is_anonymous),
    authorDisplay: r.is_anonymous ? "Anonymous Learner" : String(r.author_display),
    status: String(r.status) as StudentRepresentationEntry["status"],
    adminResponse: String(r.admin_response || ""),
    createdAt: String(r.created_at),
  }));

  const prefRow = db
    .prepare("SELECT * FROM student_accessibility_prefs WHERE student_id = ?")
    .get(student.id) as Record<string, unknown> | undefined;
  const accessibilityPrefs: AccessibilityPreferences = prefRow
    ? {
        studentId: student.id,
        fontScale: Number(prefRow.font_scale ?? 1.0),
        reducedMotion: Boolean(prefRow.reduced_motion),
        lowBandwidthMode: Boolean(prefRow.low_bandwidth_mode),
        ttsRate: Number(prefRow.tts_rate ?? 1.0),
        preferredTtsVoice: String(prefRow.preferred_tts_voice || ""),
        highContrast: Boolean(prefRow.high_contrast),
        dyslexiaFont: Boolean(prefRow.dyslexia_font),
        updatedAt: String(prefRow.updated_at || nowIso()),
      }
    : {
        studentId: student.id,
        fontScale: 1.0,
        reducedMotion: false,
        lowBandwidthMode: false,
        ttsRate: 1.0,
        preferredTtsVoice: "",
        highContrast: false,
        dyslexiaFont: false,
        updatedAt: nowIso(),
      };

  const translations: ContentTranslationRecord[] = (
    db.prepare("SELECT * FROM content_translations WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    sourceText: String(r.source_text),
    targetLanguage: String(r.target_language) as SupportedLanguage,
    translatedText: String(r.translated_text),
    createdAt: String(r.created_at),
  }));

  return {
    collabDocs,
    discussions,
    peerExplanations,
    publications,
    debates,
    crossSchoolProjects,
    interestCommunities,
    events,
    representationEntries,
    accessibilityPrefs,
    translations,
  };
}

export function registerPhase2To4Routes(app: Express): void {
  // ================= PHASE 2: PRACTICE STUDIO =================

  app.get("/api/students/:id/practice-studio", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to view Practice Studio." });
    }
    return res.json({
      ...loadPracticeStudioBundle(student.id),
      readingPassages: READING_PASSAGES,
    });
  });

  // F07: Math Workspace
  app.post("/api/students/:id/practice-studio/math", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const subject = clip(req.body?.subject, 60) || "Mathematics";
    const topicTitle = clip(req.body?.topicTitle, 120) || "Algebraic Problem Solving";
    const equationOrExpression = clip(req.body?.equationOrExpression, 160);
    const finalExpression = clip(req.body?.finalExpression, 160);
    const stepsShown = parseStringArray(req.body?.stepsShown, 12, 160);
    if (!equationOrExpression || !finalExpression) {
      return res.status(400).json({ error: "Provide both the initial equation/expression and your final expression." });
    }

    const evaluation = evaluateMathSteps({ equationOrExpression, stepsShown, finalExpression });
    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO math_workspace_sessions (id, student_id, subject, topic_title, equation_or_expression, steps_shown_json, final_expression, graph_formula, step_validation_notes_json, rule_mastery_pct, educator_feedback, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`
    ).run(
      id,
      student.id,
      subject,
      topicTitle,
      equationOrExpression,
      JSON.stringify(stepsShown),
      finalExpression,
      evaluation.graphFormula,
      JSON.stringify(evaluation.stepValidationNotes),
      evaluation.ruleMasteryPct,
      now
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F08: Reading Comprehension Lab
  app.post("/api/students/:id/practice-studio/reading", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const passageKey = clip(req.body?.passageKey, 64) || READING_PASSAGES[0].passageKey;
    const annotations = parseStringArray(req.body?.annotations, 10, 200);
    const vocabularyNotes = parseStringArray(req.body?.vocabularyNotes, 10, 160);
    const comprehensionAnswer = clip(req.body?.comprehensionAnswer, 600);
    const inferenceAnswer = clip(req.body?.inferenceAnswer, 600);
    if (!comprehensionAnswer || !inferenceAnswer) {
      return res.status(400).json({ error: "Both comprehension and inference responses are required." });
    }
    const evaluated = evaluateReadingLabAttempt({
      passageKey,
      annotations,
      vocabularyNotes,
      comprehensionAnswer,
      inferenceAnswer,
    });
    const id = newId();
    db.prepare(
      `INSERT INTO reading_lab_attempts (id, student_id, passage_key, passage_title, genre, annotations_json, vocabulary_notes_json, comprehension_answer, inference_answer, rubric_score_pct, feedback_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      student.id,
      passageKey,
      evaluated.passageTitle,
      evaluated.genre,
      JSON.stringify(annotations),
      JSON.stringify(vocabularyNotes),
      comprehensionAnswer,
      inferenceAnswer,
      evaluated.rubricScorePct,
      evaluated.feedbackSummary,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F09: Writing Development Lab (supports non-AI independent mode + revision linking + Knowledge Library save)
  app.post("/api/students/:id/practice-studio/writing", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const promptTitle = clip(req.body?.promptTitle, 140);
    const genre = clip(req.body?.genre, 60) || "Analytical Essay";
    const contentText = clip(req.body?.contentText, 6000);
    const structureNotes = clip(req.body?.structureNotes, 400);
    const parentDraftId = clip(req.body?.parentDraftId, 40);
    const independentNoAiMode = req.body?.independentNoAiMode !== false;
    const saveToLibrary = Boolean(req.body?.saveToLibrary);

    if (!promptTitle || !contentText) {
      return res.status(400).json({ error: "Title and writing content are required." });
    }
    const priorDrafts = (
      db.prepare("SELECT COUNT(*) AS cnt FROM writing_lab_drafts WHERE student_id = ? AND LOWER(prompt_title) = LOWER(?)").get(student.id, promptTitle) as { cnt: number }
    ).cnt;
    const wordCount = contentText.trim().split(/\s+/).filter(Boolean).length;
    const id = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO writing_lab_drafts (id, student_id, prompt_title, genre, draft_number, parent_draft_id, independent_no_ai_mode, content_text, word_count, structure_notes, educator_feedback, saved_to_library, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`
    ).run(
      id,
      student.id,
      promptTitle,
      genre,
      priorDrafts + 1,
      parentDraftId,
      independentNoAiMode ? 1 : 0,
      contentText,
      wordCount,
      structureNotes,
      saveToLibrary ? 1 : 0,
      now
    );

    if (saveToLibrary) {
      db.prepare(
        `INSERT INTO knowledge_notes (id, student_id, student_owner_uid, title, subject, curriculum, topic_key, content_markdown, summary, tags_json, created_by_uid, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`
      ).run(
        newId(),
        student.id,
        student.ownerUid,
        `Writing Draft #${priorDrafts + 1}: ${promptTitle}`,
        "Writing & Communication",
        student.curriculum,
        contentText,
        structureNotes || `${genre} (${wordCount} words)`,
        JSON.stringify(["writing-lab", genre.toLowerCase()]),
        user.uid,
        now,
        now
      );
    }

    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  app.patch("/api/students/:id/practice-studio/writing/:draftId/review", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isVerifiedEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Verified educator status required to grade writing drafts." });
    }
    const score = parseFiniteNumber(req.body?.educatorRubricScore, 0, 100);
    const feedbackText = clip(req.body?.educatorFeedback, 500);
    if (score === null || !feedbackText) {
      return res.status(400).json({ error: "Provide rubric score (0-100) and constructive feedback." });
    }
    db.prepare(
      "UPDATE writing_lab_drafts SET educator_rubric_score = ?, educator_feedback = ? WHERE id = ? AND student_id = ?"
    ).run(Math.round(score), feedbackText, req.params.draftId, student.id);
    return res.json(loadPracticeStudioBundle(student.id));
  });

  // F10: Scientific Reasoning Lab
  app.post("/api/students/:id/practice-studio/science", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const experimentTitle = clip(req.body?.experimentTitle, 140);
    const discipline = clip(req.body?.discipline, 60) || "Physics";
    const labMode = parseAllowedEnum(req.body?.labMode, new Set(["simulated", "physical_observation"] as const)) ?? "simulated";
    const hypothesis = clip(req.body?.hypothesis, 300);
    const independentVar = clip(req.body?.independentVar, 120);
    const dependentVar = clip(req.body?.dependentVar, 120);
    const controlVars = parseStringArray(req.body?.controlVars, 8, 100);
    const recordedObservations = clip(req.body?.recordedObservations, 600);
    const conclusionText = clip(req.body?.conclusionText, 500);

    if (!experimentTitle || !hypothesis || !independentVar || !dependentVar || !recordedObservations || !conclusionText) {
      return res.status(400).json({ error: "Complete experiment title, hypothesis, variables, observations, and conclusion." });
    }
    const reasoningScorePct = evaluateScientificLabRun({
      hypothesis,
      independentVar,
      dependentVar,
      controlVars,
      recordedObservations,
      conclusionText,
    });
    db.prepare(
      `INSERT INTO scientific_lab_runs (id, student_id, experiment_title, discipline, lab_mode, hypothesis, independent_var, dependent_var, control_vars_json, recorded_observations, conclusion_text, reasoning_score_pct, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      experimentTitle,
      discipline,
      labMode,
      hypothesis,
      independentVar,
      dependentVar,
      JSON.stringify(controlVars),
      recordedObservations,
      conclusionText,
      reasoningScorePct,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F22: Project-Based Learning Studio -> Convert to Portfolio
  app.post("/api/students/:id/practice-studio/pbl", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 140);
    const problemId = clip(req.body?.problemId, 48);
    const researchNotes = clip(req.body?.researchNotes, 800);
    const skillsTargeted = parseStringArray(req.body?.skillsTargeted, 8, 60);
    if (!title) return res.status(400).json({ error: "Project title is required." });
    const now = nowIso();
    db.prepare(
      `INSERT INTO pbl_projects (id, student_id, title, problem_id, current_stage, research_notes, design_plan, prototype_notes, test_findings, skills_targeted_json, portfolio_item_id, updated_at, created_at)
       VALUES (?, ?, ?, ?, 'research', ?, '', '', '', ?, '', ?, ?)`
    ).run(newId(), student.id, title, problemId, researchNotes, JSON.stringify(skillsTargeted), now, now);
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  app.patch("/api/students/:id/practice-studio/pbl/:projectId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const row = db
      .prepare("SELECT * FROM pbl_projects WHERE id = ? AND student_id = ?")
      .get(req.params.projectId, student.id) as Record<string, unknown> | undefined;
    if (!row) return res.status(404).json({ error: "PBL project not found." });

    const nextStage =
      parseAllowedEnum(
        req.body?.currentStage,
        new Set(["research", "design", "prototype", "test", "published"] as const)
      ) ?? (String(row.current_stage) as PblProject["currentStage"]);

    const researchNotes = req.body?.researchNotes !== undefined ? clip(req.body.researchNotes, 1000) : String(row.research_notes || "");
    const designPlan = req.body?.designPlan !== undefined ? clip(req.body.designPlan, 1000) : String(row.design_plan || "");
    const prototypeNotes = req.body?.prototypeNotes !== undefined ? clip(req.body.prototypeNotes, 1000) : String(row.prototype_notes || "");
    const testFindings = req.body?.testFindings !== undefined ? clip(req.body.testFindings, 1000) : String(row.test_findings || "");
    const now = nowIso();
    let portfolioItemId = String(row.portfolio_item_id || "");

    if (nextStage === "published" && !portfolioItemId) {
      portfolioItemId = newId();
      const skillsTargeted = parseJsonSafe<string[]>(row.skills_targeted_json, ["Applied Problem Solving"]);
      const summary = [designPlan, prototypeNotes, testFindings].filter(Boolean).join(" | ").slice(0, 600) || String(row.title);
      db.prepare(
        `INSERT INTO portfolio_items (id, student_id, student_owner_uid, title, item_type, summary, skills_demonstrated_json, artifact_url, issued_by, date_completed, verified_by_institution, created_by_uid, created_at)
         VALUES (?, ?, ?, ?, 'Project', ?, ?, '', ?, ?, 0, ?, ?)`
      ).run(
        portfolioItemId,
        student.id,
        student.ownerUid,
        String(row.title),
        summary,
        JSON.stringify(skillsTargeted),
        student.institutionName || "Prowessify PBL Studio",
        now.slice(0, 10),
        user.uid,
        now
      );
    }

    db.prepare(
      `UPDATE pbl_projects SET current_stage = ?, research_notes = ?, design_plan = ?, prototype_notes = ?, test_findings = ?, portfolio_item_id = ?, updated_at = ?
       WHERE id = ? AND student_id = ?`
    ).run(nextStage, researchNotes, designPlan, prototypeNotes, testFindings, portfolioItemId, now, req.params.projectId, student.id);

    return res.json(loadPracticeStudioBundle(student.id));
  });

  // F23: Innovation & Invention Workspace
  app.post("/api/students/:id/practice-studio/innovation", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const inventionTitle = clip(req.body?.inventionTitle, 140);
    const hypothesisOrGoal = clip(req.body?.hypothesisOrGoal, 400);
    const whatFailedOrChanged = clip(req.body?.whatFailedOrChanged, 500);
    const nextDesignAdjustment = clip(req.body?.nextDesignAdjustment, 400);
    const isPrivate = req.body?.isPrivate !== false;
    if (!inventionTitle || !hypothesisOrGoal || !whatFailedOrChanged || !nextDesignAdjustment) {
      return res.status(400).json({ error: "Complete all innovation log fields." });
    }
    const prior = (
      db.prepare("SELECT COUNT(*) AS cnt FROM innovation_logs WHERE student_id = ? AND LOWER(invention_title) = LOWER(?)").get(student.id, inventionTitle) as { cnt: number }
    ).cnt;
    db.prepare(
      `INSERT INTO innovation_logs (id, student_id, invention_title, iteration_number, hypothesis_or_goal, what_failed_or_changed, next_design_adjustment, ip_ownership_notice, is_private, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      inventionTitle,
      prior + 1,
      hypothesisOrGoal,
      whatFailedOrChanged,
      nextDesignAdjustment,
      `Learner IP Ownership Notice: Original design log authored by ${student.fullName} on ${nowIso().slice(0, 10)}. Prowessify claims zero ownership over learner inventions.`,
      isPrivate ? 1 : 0,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F24: Digital Simulations
  app.post("/api/students/:id/practice-studio/simulations", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const simType =
      parseAllowedEnum(
        req.body?.simType,
        new Set(["projectile_motion", "population_ecology", "supply_demand_kes", "circuit_ohms"] as const)
      ) ?? "projectile_motion";
    const rawParams = (req.body?.parameters && typeof req.body.parameters === "object" ? req.body.parameters : {}) as Record<string, number>;
    const interpretation = clip(req.body?.studentInterpretation, 400);
    if (!interpretation) return res.status(400).json({ error: "Please summarize what the simulation result shows." });
    const simOut = simulateStemScenario(simType, rawParams);
    db.prepare(
      `INSERT INTO digital_simulations (id, student_id, sim_type, parameters_json, outputs_json, student_interpretation, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      simType,
      JSON.stringify(simOut.parametersJson),
      JSON.stringify(simOut.outputsJson),
      interpretation,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F25: Entrepreneurship Lab
  app.post("/api/students/:id/practice-studio/entrepreneurship", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const ventureName = clip(req.body?.ventureName, 120);
    const targetProblem = clip(req.body?.targetProblem, 250);
    const valueProposition = clip(req.body?.valueProposition, 350);
    const unitPriceKes = parseFiniteNumber(req.body?.unitPriceKes, 1, 1_000_000);
    const unitCostKes = parseFiniteNumber(req.body?.unitCostKes, 0, 1_000_000);
    const fixedMonthlyCostKes = parseFiniteNumber(req.body?.fixedMonthlyCostKes, 0, 5_000_000);
    const projectedMonthlyUnits = parseFiniteNumber(req.body?.projectedMonthlyUnits, 1, 1_000_000);
    const riskNotes = clip(req.body?.riskNotes, 300);

    if (!ventureName || !targetProblem || !valueProposition || unitPriceKes === null || unitCostKes === null || fixedMonthlyCostKes === null || projectedMonthlyUnits === null) {
      return res.status(400).json({ error: "Complete venture name, problem, value proposition, and KES unit economics." });
    }
    const calc = computeEntrepreneurshipMetrics({
      unitPriceKes,
      unitCostKes,
      fixedMonthlyCostKes,
      projectedMonthlyUnits,
    });
    db.prepare(
      `INSERT INTO entrepreneurship_plans (id, student_id, venture_name, target_problem, value_proposition, unit_price_kes, unit_cost_kes, fixed_monthly_cost_kes, projected_monthly_units, break_even_units, projected_monthly_net_kes, risk_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      ventureName,
      targetProblem,
      valueProposition,
      unitPriceKes,
      unitCostKes,
      fixedMonthlyCostKes,
      Math.round(projectedMonthlyUnits),
      calc.breakEvenUnits,
      calc.projectedMonthlyNetKes,
      riskNotes,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F26: Financial Literacy Simulator
  app.post("/api/students/:id/practice-studio/financial-literacy", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const scenarioName = clip(req.body?.scenarioName, 120) || "Term Budget Scenario";
    const monthlyIncomeKes = parseFiniteNumber(req.body?.monthlyIncomeKes, 0, 1_000_000);
    const needsKes = parseFiniteNumber(req.body?.needsKes, 0, 1_000_000);
    const wantsKes = parseFiniteNumber(req.body?.wantsKes, 0, 1_000_000);
    const savingsKes = parseFiniteNumber(req.body?.savingsKes, 0, 1_000_000);
    const mobileMoneyFeePct = parseFiniteNumber(req.body?.mobileMoneyFeePct ?? 1.5, 0, 20);
    const annualInterestPct = parseFiniteNumber(req.body?.annualInterestPct ?? 8.5, 0, 40);
    const monthsHorizon = parseFiniteNumber(req.body?.monthsHorizon ?? 12, 1, 120);

    if (
      monthlyIncomeKes === null ||
      needsKes === null ||
      wantsKes === null ||
      savingsKes === null ||
      mobileMoneyFeePct === null ||
      annualInterestPct === null ||
      monthsHorizon === null
    ) {
      return res.status(400).json({ error: "All KES budget numbers must be valid finite values." });
    }
    const calc = computeFinancialLiteracyRun({
      monthlyIncomeKes,
      needsKes,
      wantsKes,
      savingsKes,
      mobileMoneyFeePct,
      annualInterestPct,
      monthsHorizon: Math.round(monthsHorizon),
    });
    db.prepare(
      `INSERT INTO financial_literacy_runs (id, student_id, scenario_name, monthly_income_kes, needs_kes, wants_kes, savings_kes, mobile_money_fee_pct, annual_interest_pct, months_horizon, projected_balance_kes, health_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      scenarioName,
      monthlyIncomeKes,
      needsKes,
      wantsKes,
      savingsKes,
      mobileMoneyFeePct,
      annualInterestPct,
      Math.round(monthsHorizon),
      calc.projectedBalanceKes,
      calc.healthNote,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F27: Research Skills Lab
  app.post("/api/students/:id/practice-studio/research", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const researchQuestion = clip(req.body?.researchQuestion, 240);
    const methodologyType =
      parseAllowedEnum(
        req.body?.methodologyType,
        new Set(["survey", "literature_review", "field_measurement", "comparative_case"] as const)
      ) ?? "literature_review";
    const methodologySummary = clip(req.body?.methodologySummary, 500);
    const findingsSummary = clip(req.body?.findingsSummary, 600);
    const sourceTitle = clip(req.body?.sourceTitle, 140);
    const sourceRef = clip(req.body?.sourceRef, 240);

    if (!researchQuestion || !methodologySummary) {
      return res.status(400).json({ error: "Research question and methodology summary are required." });
    }
    const sources = sourceTitle
      ? [{ title: sourceTitle, urlOrRef: sourceRef || "Print Reference", ...evaluateSourceCredibility(sourceTitle, sourceRef) }]
      : [];

    db.prepare(
      `INSERT INTO research_projects (id, student_id, research_question, methodology_type, methodology_summary, sources_json, findings_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      researchQuestion,
      methodologyType,
      methodologySummary,
      JSON.stringify(sources),
      findingsSummary,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  app.post("/api/students/:id/practice-studio/research/:projectId/sources", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const row = db
      .prepare("SELECT sources_json FROM research_projects WHERE id = ? AND student_id = ?")
      .get(req.params.projectId, student.id) as { sources_json?: string } | undefined;
    if (!row) return res.status(404).json({ error: "Research project not found." });

    const title = clip(req.body?.title, 140);
    const urlOrRef = clip(req.body?.urlOrRef, 240);
    if (!title || !urlOrRef) return res.status(400).json({ error: "Source title and reference URL/citation are required." });
    const existing = parseJsonSafe<ResearchProject["sources"]>(row.sources_json, []);
    const cred = evaluateSourceCredibility(title, urlOrRef);
    existing.push({ title, urlOrRef, ...cred });
    db.prepare("UPDATE research_projects SET sources_json = ? WHERE id = ? AND student_id = ?").run(
      JSON.stringify(existing.slice(0, 15)),
      req.params.projectId,
      student.id
    );
    return res.json(loadPracticeStudioBundle(student.id));
  });

  // F28: Community Fieldwork + Guardian & Educator Safeguarding Approvals
  app.post("/api/students/:id/practice-studio/fieldwork", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 140);
    const locationContext = clip(req.body?.locationContext, 160);
    const observationNotes = clip(req.body?.observationNotes, 700);
    const safetyPlan = clip(req.body?.safetyPlan, 400);
    const researchProjectId = clip(req.body?.researchProjectId, 48);
    if (!title || !locationContext || !observationNotes || !safetyPlan) {
      return res.status(400).json({ error: "Title, location context, observations, and safety plan are required." });
    }
    db.prepare(
      `INSERT INTO community_fieldwork (id, student_id, research_project_id, title, location_context, observation_notes, safety_plan, guardian_approved, educator_approved, approved_by_uid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, '', ?)`
    ).run(newId(), student.id, researchProjectId, title, locationContext, observationNotes, safetyPlan, nowIso());
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  app.patch("/api/students/:id/practice-studio/fieldwork/:entryId/approve", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });

    const row = db
      .prepare("SELECT * FROM community_fieldwork WHERE id = ? AND student_id = ?")
      .get(req.params.entryId, student.id) as Record<string, unknown> | undefined;
    if (!row) return res.status(404).json({ error: "Fieldwork entry not found." });

    const approvalKind = parseAllowedEnum(req.body?.kind, new Set(["guardian", "educator"] as const));
    if (!approvalKind) return res.status(400).json({ error: "Specify approval kind: guardian or educator." });

    if (approvalKind === "guardian") {
      if (!isGuardianOrOwner(user, student)) {
        return res.status(403).json({ error: "Only a linked Parent/Guardian can grant guardian safeguarding approval." });
      }
      db.prepare("UPDATE community_fieldwork SET guardian_approved = 1 WHERE id = ?").run(req.params.entryId);
    } else {
      if (!isVerifiedEducatorForStudent(user, student)) {
        return res.status(403).json({ error: "Verified educator approval required." });
      }
      db.prepare("UPDATE community_fieldwork SET educator_approved = 1, approved_by_uid = ? WHERE id = ?").run(
        user.uid,
        req.params.entryId
      );
    }
    logAudit(user, "fieldwork.approve", "community_fieldwork", req.params.entryId, `Approved (${approvalKind}) for ${student.id}`);
    return res.json(loadPracticeStudioBundle(student.id));
  });

  // F29: Verified Educator Practical Assessment Centre
  app.post("/api/students/:id/practice-studio/practical-assessments", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isVerifiedEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only verified educators can record practical skill assessments." });
    }
    const skillName = clip(req.body?.skillName, 80);
    const taskTitle = clip(req.body?.taskTitle, 140);
    const assessorNotes = clip(req.body?.assessorNotes, 400);
    const rawCriteria = Array.isArray(req.body?.criterionScores) ? req.body.criterionScores : [];
    const criterionScores: PracticalAssessment["criterionScores"] = [];
    for (const c of rawCriteria.slice(0, 8)) {
      if (!c || typeof c !== "object") continue;
      const obj = c as Record<string, unknown>;
      const name = clip(String(obj.criterion ?? ""), 80);
      const maxScore = parseFiniteNumber(obj.maxScore, 1, 100) ?? 10;
      const score = parseFiniteNumber(obj.score, 0, maxScore) ?? 0;
      if (name) criterionScores.push({ criterion: name, score, maxScore });
    }
    if (!skillName || !taskTitle || criterionScores.length === 0) {
      return res.status(400).json({ error: "Provide skill name, task title, and at least one scored rubric criterion." });
    }
    const earned = criterionScores.reduce((s, c) => s + c.score, 0);
    const total = criterionScores.reduce((s, c) => s + c.maxScore, 0);
    const totalPct = total > 0 ? Math.round((earned / total) * 100) : 0;

    db.prepare(
      `INSERT INTO practical_assessments (id, student_id, skill_name, task_title, criterion_scores_json, total_pct, assessor_uid, assessor_name, assessor_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      skillName,
      taskTitle,
      JSON.stringify(criterionScores),
      totalPct,
      user.uid,
      user.displayName,
      assessorNotes,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  // F30: Work Experience & Career Exposure Tracker
  app.post("/api/students/:id/practice-studio/work-exposure", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const organizationName = clip(req.body?.organizationName, 140);
    const roleShadowed = clip(req.body?.roleShadowed, 120);
    const exposureType =
      parseAllowedEnum(
        req.body?.exposureType,
        new Set(["job_shadow", "internship", "industry_visit", "career_talk"] as const)
      ) ?? "job_shadow";
    const hoursLogged = parseFiniteNumber(req.body?.hoursLogged ?? 4, 0.5, 500);
    const reflectionNotes = clip(req.body?.reflectionNotes, 600);
    const supervisorName = clip(req.body?.supervisorName, 100);
    const dateCompleted = clip(req.body?.dateCompleted, 20) || nowIso().slice(0, 10);

    if (!organizationName || !roleShadowed || hoursLogged === null || !reflectionNotes) {
      return res.status(400).json({ error: "Organization, role shadowed, hours, and reflection notes are required." });
    }
    db.prepare(
      `INSERT INTO work_exposure_logs (id, student_id, organization_name, role_shadowed, exposure_type, hours_logged, reflection_notes, supervisor_name, verified_by_educator, date_completed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      newId(),
      student.id,
      organizationName,
      roleShadowed,
      exposureType,
      hoursLogged,
      reflectionNotes,
      supervisorName,
      dateCompleted,
      nowIso()
    );
    return res.status(201).json(loadPracticeStudioBundle(student.id));
  });

  app.patch("/api/students/:id/practice-studio/work-exposure/:logId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isVerifiedEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Verified educator status required." });
    }
    db.prepare("UPDATE work_exposure_logs SET verified_by_educator = 1 WHERE id = ? AND student_id = ?").run(
      req.params.logId,
      student.id
    );
    return res.json(loadPracticeStudioBundle(student.id));
  });

  // ================= PHASE 3: OPPORTUNITIES & FUTURE PREPARATION =================

  app.get("/api/students/:id/opportunities", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    const bundle = loadOpportunitiesBundle(student);
    const skillsGaps = Object.fromEntries(
      bundle.careerProfiles.map((cp) => [cp.id, computeCareerSkillsGap(student, cp)])
    );
    return res.json({
      ...bundle,
      skillsGaps,
      careerDayScenarios: CAREER_DAY_SCENARIOS,
    });
  });

  // F31-F33, F38: Save / Update Scholarship, University, Competition Tracker
  app.post("/api/students/:id/opportunities/track", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const opportunityId = clip(req.body?.opportunityId, 64);
    const oppRow = db.prepare("SELECT id, title, kind FROM verified_opportunities WHERE id = ?").get(opportunityId) as
      | { id: string; title: string; kind: string }
      | undefined;
    if (!oppRow) return res.status(404).json({ error: "Opportunity listing not found." });

    const status =
      parseAllowedEnum(req.body?.status, new Set(["saved", "in_progress", "submitted", "awarded"] as const)) ?? "saved";
    const readinessNotes = clip(req.body?.readinessNotes, 400);
    const targetDate = clip(req.body?.targetDate, 24);
    const now = nowIso();

    const existing = db
      .prepare("SELECT id FROM opportunity_applications WHERE student_id = ? AND opportunity_id = ?")
      .get(student.id, oppRow.id) as { id?: string } | undefined;

    if (existing?.id) {
      db.prepare(
        "UPDATE opportunity_applications SET status = ?, readiness_notes = ?, target_date = ?, updated_at = ? WHERE id = ?"
      ).run(status, readinessNotes, targetDate, now, existing.id);
    } else {
      db.prepare(
        `INSERT INTO opportunity_applications (id, student_id, opportunity_id, opportunity_title, kind, status, readiness_notes, target_date, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(newId(), student.id, oppRow.id, oppRow.title, oppRow.kind, status, readinessNotes, targetDate, now);
    }
    return res.status(201).json(loadOpportunitiesBundle(student));
  });

  // F36: Career Day-in-the-Life Simulation Run
  app.post("/api/students/:id/opportunities/career-day", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const careerProfileId = clip(req.body?.careerProfileId, 64);
    const chosenAction = clip(req.body?.chosenAction, 260);
    const reasoningNotes = clip(req.body?.reasoningNotes, 500);
    const cpRow = db
      .prepare("SELECT career_title FROM career_reality_profiles WHERE id = ?")
      .get(careerProfileId) as { career_title?: string } | undefined;
    if (!cpRow?.career_title || !chosenAction || !reasoningNotes) {
      return res.status(400).json({ error: "Career profile, chosen workplace decision, and reasoning are required." });
    }
    const scenario = CAREER_DAY_SCENARIOS[careerProfileId] || {
      prompt: "Workplace reliability & ethical trade-off scenario",
      actions: [],
    };
    const isStrongChoice = scenario.actions.length === 0 || chosenAction === scenario.actions[0];
    const advisoryFeedback = isStrongChoice
      ? "Sound professional judgment: prioritizes safety, evidence verification, and resilient system design."
      : "Consider trade-offs in operational safety, data integrity, and long-term sustainability before committing to quick fixes.";

    db.prepare(
      `INSERT INTO career_day_runs (id, student_id, career_profile_id, career_title, scenario_prompt, chosen_action, reasoning_notes, advisory_feedback, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, careerProfileId, cpRow.career_title, scenario.prompt, chosenAction, reasoningNotes, advisoryFeedback, nowIso());
    return res.status(201).json(loadOpportunitiesBundle(student));
  });

  // F40: Future Pathway Scenario Planner
  app.post("/api/students/:id/opportunities/scenarios", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const scenarioName = clip(req.body?.scenarioName, 140);
    const primaryRoute = clip(req.body?.primaryRoute, 200);
    const backupRoute = clip(req.body?.backupRoute, 200);
    const estimatedTotalCostKes = parseFiniteNumber(req.body?.estimatedTotalCostKes ?? 0, 0, 50_000_000) ?? 0;
    const durationYears = parseFiniteNumber(req.body?.durationYears ?? 4, 0.5, 12) ?? 4;
    const keyAssumptions = parseStringArray(req.body?.keyAssumptions, 8, 160);
    const contingencyPlan = clip(req.body?.contingencyPlan, 400);

    if (!scenarioName || !primaryRoute || !backupRoute || !contingencyPlan) {
      return res.status(400).json({ error: "Scenario name, primary route, backup route, and contingency plan are required." });
    }
    db.prepare(
      `INSERT INTO future_pathway_scenarios (id, student_id, scenario_name, primary_route, backup_route, estimated_total_cost_kes, duration_years, key_assumptions_json, contingency_plan, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      student.id,
      scenarioName,
      primaryRoute,
      backupRoute,
      estimatedTotalCostKes,
      durationYears,
      JSON.stringify(keyAssumptions),
      contingencyPlan,
      nowIso()
    );
    return res.status(201).json(loadOpportunitiesBundle(student));
  });

  // F37: Apprenticeships with Server-Enforced Minor Safeguarding (Guardian -> Institution Gate)
  app.post("/api/students/:id/opportunities/apprenticeships/apply", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const listingId = clip(req.body?.listingId, 64);
    const motivationNote = clip(req.body?.motivationNote, 500);
    const listing = db
      .prepare("SELECT id, title, safeguarding_verified FROM apprenticeship_listings WHERE id = ?")
      .get(listingId) as { id: string; title: string; safeguarding_verified: number } | undefined;
    if (!listing) return res.status(404).json({ error: "Apprenticeship listing not found." });
    if (!listing.safeguarding_verified) {
      return res.status(400).json({ error: "Listing has not passed safeguarding screening." });
    }
    if (!motivationNote) return res.status(400).json({ error: "Please include a motivation note." });

    db.prepare(
      `INSERT INTO apprenticeship_applications (id, listing_id, listing_title, student_id, motivation_note, guardian_approved, institution_approved, status, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, 'pending_guardian', ?)`
    ).run(newId(), listing.id, listing.title, student.id, motivationNote, nowIso());
    return res.status(201).json(loadOpportunitiesBundle(student));
  });

  app.patch("/api/students/:id/opportunities/apprenticeships/:appId/approve", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });

    const appRow = db
      .prepare("SELECT * FROM apprenticeship_applications WHERE id = ? AND student_id = ?")
      .get(req.params.appId, student.id) as Record<string, unknown> | undefined;
    if (!appRow) return res.status(404).json({ error: "Apprenticeship application not found." });

    const gate = parseAllowedEnum(req.body?.gate, new Set(["guardian", "institution"] as const));
    if (!gate) return res.status(400).json({ error: "Specify gate: guardian or institution." });

    if (gate === "guardian") {
      if (!isGuardianOrOwner(user, student)) {
        return res.status(403).json({ error: "Linked Parent/Guardian authorization required." });
      }
      const nextStatus = appRow.institution_approved ? "approved" : "pending_institution";
      db.prepare("UPDATE apprenticeship_applications SET guardian_approved = 1, status = ? WHERE id = ?").run(
        nextStatus,
        req.params.appId
      );
    } else {
      if (!isVerifiedEducatorForStudent(user, student)) {
        return res.status(403).json({ error: "Verified School Administrator or Educator sign-off required." });
      }
      if (!appRow.guardian_approved) {
        return res.status(412).json({ error: "Guardian approval must be recorded before institutional sign-off." });
      }
      db.prepare("UPDATE apprenticeship_applications SET institution_approved = 1, status = 'approved' WHERE id = ?").run(
        req.params.appId
      );
    }
    return res.json(loadOpportunitiesBundle(student));
  });

  // F39: Mentor Connection with Guardian Approval Gate
  app.post("/api/students/:id/opportunities/mentors/request", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const mentorId = clip(req.body?.mentorId, 64);
    const goalTopic = clip(req.body?.goalTopic, 220);
    const mentor = db
      .prepare("SELECT id, full_name, safeguarding_cleared FROM verified_mentors WHERE id = ?")
      .get(mentorId) as { id: string; full_name: string; safeguarding_cleared: number } | undefined;
    if (!mentor || !mentor.safeguarding_cleared) {
      return res.status(404).json({ error: "Safeguarding-cleared mentor not found." });
    }
    if (!goalTopic) return res.status(400).json({ error: "Please specify your mentoring goal topic." });

    db.prepare(
      `INSERT INTO mentor_connections (id, mentor_id, mentor_name, student_id, goal_topic, guardian_approved, status, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 'pending_guardian', ?)`
    ).run(newId(), mentor.id, mentor.full_name, student.id, goalTopic, nowIso());
    return res.status(201).json(loadOpportunitiesBundle(student));
  });

  app.patch("/api/students/:id/opportunities/mentors/:connId/guardian-approve", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isGuardianOrOwner(user, student)) {
      return res.status(403).json({ error: "Only a linked Parent/Guardian can approve mentor connections." });
    }
    db.prepare(
      "UPDATE mentor_connections SET guardian_approved = 1, status = 'active' WHERE id = ? AND student_id = ?"
    ).run(req.params.connId, student.id);
    return res.json(loadOpportunitiesBundle(student));
  });

  // ================= PHASE 4: COLLABORATION, ACCESSIBILITY & INCLUSION =================

  app.get("/api/students/:id/community-equity", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F41 & F44: Collaborative Documents & Contribution Revisions
  app.post("/api/students/:id/community-equity/docs", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const circleId = clip(req.body?.circleId, 64) || "general-circle";
    const title = clip(req.body?.title, 140);
    const contentMarkdown = clip(req.body?.contentMarkdown, 8000);
    if (!title || !contentMarkdown) return res.status(400).json({ error: "Document title and Markdown content are required." });

    const docId = newId();
    const now = nowIso();
    db.prepare(
      `INSERT INTO collab_documents (id, circle_id, title, content_markdown, version, last_edited_by_uid, last_edited_by_name, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(docId, circleId, title, contentMarkdown, user.uid, user.displayName, now);
    db.prepare(
      `INSERT INTO collab_doc_revisions (id, doc_id, editor_uid, editor_name, summary, char_delta, created_at)
       VALUES (?, ?, ?, ?, 'Initial draft created', ?, ?)`
    ).run(newId(), docId, user.uid, user.displayName, contentMarkdown.length, now);

    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.patch("/api/students/:id/community-equity/docs/:docId", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const existing = db.prepare("SELECT content_markdown, version FROM collab_documents WHERE id = ?").get(req.params.docId) as
      | { content_markdown: string; version: number }
      | undefined;
    if (!existing) return res.status(404).json({ error: "Collaborative document not found." });

    const contentMarkdown = clip(req.body?.contentMarkdown, 8000);
    const summary = clip(req.body?.summary, 180) || "Updated document section";
    if (!contentMarkdown) return res.status(400).json({ error: "Content cannot be empty." });

    const charDelta = contentMarkdown.length - existing.content_markdown.length;
    const now = nowIso();
    db.prepare(
      `UPDATE collab_documents SET content_markdown = ?, version = ?, last_edited_by_uid = ?, last_edited_by_name = ?, updated_at = ?
       WHERE id = ?`
    ).run(contentMarkdown, Number(existing.version) + 1, user.uid, user.displayName, now, req.params.docId);
    db.prepare(
      `INSERT INTO collab_doc_revisions (id, doc_id, editor_uid, editor_name, summary, char_delta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), req.params.docId, user.uid, user.displayName, summary, charDelta, now);

    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F42: Academic Discussions Q&A
  app.post("/api/students/:id/community-equity/discussions", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    const subject = clip(req.body?.subject, 60) || "General";
    const title = clip(req.body?.title, 140);
    const questionBody = clip(req.body?.questionBody, 1200);
    if (!title || !questionBody) return res.status(400).json({ error: "Subject, title, and question are required." });

    db.prepare(
      `INSERT INTO academic_discussions (id, subject, title, question_body, author_uid, author_name, reported_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(newId(), subject, title, questionBody, user.uid, user.displayName, nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.post("/api/students/:id/community-equity/discussions/:discId/replies", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    const body = clip(req.body?.body, 1200);
    if (!body) return res.status(400).json({ error: "Reply body is required." });
    db.prepare(
      `INSERT INTO discussion_replies (id, discussion_id, author_uid, author_name, author_role, body, is_accepted_answer, reported_flag, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`
    ).run(newId(), req.params.discId, user.uid, user.displayName, user.role, body, nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.patch("/api/students/:id/community-equity/discussions/:discId/replies/:replyId/accept", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    const disc = db.prepare("SELECT author_uid FROM academic_discussions WHERE id = ?").get(req.params.discId) as
      | { author_uid?: string }
      | undefined;
    if (!disc) return res.status(404).json({ error: "Discussion thread not found." });
    if (disc.author_uid !== user.uid && !isEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Only thread author or educator can accept an answer." });
    }
    db.prepare("UPDATE discussion_replies SET is_accepted_answer = 0 WHERE discussion_id = ?").run(req.params.discId);
    db.prepare("UPDATE discussion_replies SET is_accepted_answer = 1 WHERE id = ? AND discussion_id = ?").run(
      req.params.replyId,
      req.params.discId
    );
    return res.json(loadCommunityEquityBundle(user, student));
  });

  app.post("/api/students/:id/community-equity/discussions/:discId/report", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    db.prepare("UPDATE academic_discussions SET reported_count = reported_count + 1 WHERE id = ?").run(req.params.discId);
    logAudit(user, "discussion.reported", "academic_discussions", req.params.discId, "User flagged thread for moderation");
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F43: Peer Explanation Exchange
  app.post("/api/students/:id/community-equity/peer-explanations", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const subject = clip(req.body?.subject, 60) || "Mathematics";
    const conceptTitle = clip(req.body?.conceptTitle, 140);
    const explanationText = clip(req.body?.explanationText, 1200);
    if (!conceptTitle || !explanationText) return res.status(400).json({ error: "Concept title and explanation are required." });

    db.prepare(
      `INSERT INTO peer_explanations (id, subject, concept_title, explanation_text, author_uid, author_name, verified_by_educator, verified_by_uid, helpful_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, '', 0, ?)`
    ).run(newId(), subject, conceptTitle, explanationText, user.uid, user.displayName, nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.patch("/api/students/:id/community-equity/peer-explanations/:expId/verify", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!isVerifiedEducatorForStudent(user, student)) {
      return res.status(403).json({ error: "Verified educator status required." });
    }
    db.prepare("UPDATE peer_explanations SET verified_by_educator = 1, verified_by_uid = ? WHERE id = ?").run(
      user.uid,
      req.params.expId
    );
    return res.json(loadCommunityEquityBundle(user, student));
  });

  app.post("/api/students/:id/community-equity/peer-explanations/:expId/helpful", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    db.prepare("UPDATE peer_explanations SET helpful_count = helpful_count + 1 WHERE id = ?").run(req.params.expId);
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F45: Student Research Publications
  app.post("/api/students/:id/community-equity/publications", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const title = clip(req.body?.title, 160);
    const abstractText = clip(req.body?.abstractText, 600);
    const bodyMarkdown = clip(req.body?.bodyMarkdown, 6000);
    const citations = parseStringArray(req.body?.citations, 12, 220);
    if (!title || !abstractText || !bodyMarkdown) {
      return res.status(400).json({ error: "Publication title, abstract, and body are required." });
    }
    db.prepare(
      `INSERT INTO student_publications (id, student_id, student_name, title, abstract_text, body_markdown, citations_json, review_status, reviewer_notes, reviewed_by_uid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', '', '', ?)`
    ).run(newId(), student.id, student.fullName, title, abstractText, bodyMarkdown, JSON.stringify(citations), nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.patch("/api/community-equity/publications/:pubId/review", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== "platform_owner" && !(user.verificationStatus === "verified" && (user.role === "teacher" || user.role === "school_admin"))) {
      return res.status(403).json({ error: "Verified educator or administrator review required." });
    }
    const reviewStatus =
      parseAllowedEnum(req.body?.reviewStatus, new Set(["published", "revisions_requested"] as const)) ?? "revisions_requested";
    const reviewerNotes = clip(req.body?.reviewerNotes, 400);
    db.prepare(
      "UPDATE student_publications SET review_status = ?, reviewer_notes = ?, reviewed_by_uid = ? WHERE id = ?"
    ).run(reviewStatus, reviewerNotes, user.uid, req.params.pubId);
    return res.json({ ok: true, reviewStatus });
  });

  // F46: Academic Debate Arena
  app.post("/api/students/:id/community-equity/debates", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const motion = clip(req.body?.motion, 220);
    const stance = parseAllowedEnum(req.body?.stance, new Set(["for", "against"] as const)) ?? "for";
    const openingStatement = clip(req.body?.openingStatement, 800);
    const rebuttalPoints = clip(req.body?.rebuttalPoints, 800);
    const counterargumentResponse = clip(req.body?.counterargumentResponse, 800);
    if (!motion || !openingStatement || !rebuttalPoints || !counterargumentResponse) {
      return res.status(400).json({ error: "Complete motion, opening argument, rebuttal, and counterargument." });
    }
    const hasEvidenceCue = `${openingStatement} ${rebuttalPoints}`.toLowerCase().includes("because") || openingStatement.length > 80;
    const rubricFeedback = hasEvidenceCue
      ? "Clear structured stance with causal reasoning and direct engagement with opposing points."
      : "Strengthen your debate brief by citing empirical evidence or concrete examples inside your rebuttal.";

    db.prepare(
      `INSERT INTO debate_sessions (id, student_id, motion, stance, opening_statement, rebuttal_points, counterargument_response, rubric_feedback, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), student.id, motion, stance, openingStatement, rebuttalPoints, counterargumentResponse, rubricFeedback, nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  // F47 & F48: Cross-School Projects & Interest Communities
  app.post("/api/students/:id/community-equity/cross-school", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (user.role !== "platform_owner" && !(user.verificationStatus === "verified" && (user.role === "teacher" || user.role === "school_admin"))) {
      return res.status(403).json({ error: "Verified school educator or admin required to launch cross-school initiatives." });
    }
    const title = clip(req.body?.title, 140);
    const theme = clip(req.body?.theme, 120);
    if (!title || !theme) return res.status(400).json({ error: "Project title and theme are required." });

    db.prepare(
      `INSERT INTO cross_school_projects (id, title, theme, host_institution_id, host_institution_name, participating_institutions_json, guardian_consent_required, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'open', ?)`
    ).run(
      newId(),
      title,
      theme,
      user.institutionId || "",
      user.institutionName || student.institutionName || "Host School",
      JSON.stringify([user.institutionName || student.institutionName || "Host School"]),
      nowIso()
    );
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.post("/api/students/:id/community-equity/communities/:commId/toggle", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    const existing = db
      .prepare("SELECT 1 AS found FROM interest_community_members WHERE community_id = ? AND user_uid = ?")
      .get(req.params.commId, user.uid) as { found?: number } | undefined;
    if (existing?.found) {
      db.prepare("DELETE FROM interest_community_members WHERE community_id = ? AND user_uid = ?").run(req.params.commId, user.uid);
    } else {
      db.prepare("INSERT OR IGNORE INTO interest_community_members (community_id, user_uid, joined_at) VALUES (?, ?, ?)").run(
        req.params.commId,
        user.uid,
        nowIso()
      );
    }
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F49: Educational Events & Guardian RSVP
  app.post("/api/students/:id/community-equity/events", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (user.role !== "platform_owner" && !(user.verificationStatus === "verified" && (user.role === "teacher" || user.role === "school_admin"))) {
      return res.status(403).json({ error: "Verified educator or administrator required to publish events." });
    }
    const title = clip(req.body?.title, 140);
    const eventDate = clip(req.body?.eventDate, 30);
    const eventMode = parseAllowedEnum(req.body?.eventMode, new Set(["in_person", "virtual", "hybrid"] as const)) ?? "hybrid";
    const description = clip(req.body?.description, 400);
    if (!title || !eventDate || !description) return res.status(400).json({ error: "Event title, date, and description are required." });

    db.prepare(
      `INSERT INTO educational_events (id, title, organizer_name, institution_id, event_date, event_mode, description, requires_guardian_rsvp, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(newId(), title, user.displayName, user.institutionId || student.institutionId || "", eventDate, eventMode, description, nowIso());
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.post("/api/students/:id/community-equity/events/:eventId/rsvp", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student) && !isGuardianOrOwner(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const requestedStatus = parseAllowedEnum(req.body?.status, new Set(["pending_guardian", "confirmed", "declined"] as const)) ?? "pending_guardian";
    const status =
      requestedStatus === "confirmed" && !isGuardianOrOwner(user, student)
        ? "pending_guardian"
        : requestedStatus;
    db.prepare(
      `INSERT OR REPLACE INTO event_rsvps (event_id, student_id, status, updated_at) VALUES (?, ?, ?, ?)`
    ).run(req.params.eventId, student.id, status, nowIso());
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F50: Student Voice & Representation
  app.post("/api/students/:id/community-equity/representation", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });

    const category =
      parseAllowedEnum(
        req.body?.category,
        new Set(["curriculum", "facilities", "wellbeing", "equity", "technology"] as const)
      ) ?? "curriculum";
    const title = clip(req.body?.title, 140);
    const feedbackBody = clip(req.body?.feedbackBody, 800);
    const isAnonymous = Boolean(req.body?.isAnonymous);
    if (!title || !feedbackBody) return res.status(400).json({ error: "Title and message are required." });

    db.prepare(
      `INSERT INTO student_representation_feedback (id, institution_id, category, title, feedback_body, is_anonymous, author_uid, author_display, status, admin_response, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', '', ?)`
    ).run(
      newId(),
      student.institutionId || "",
      category,
      title,
      feedbackBody,
      isAnonymous ? 1 : 0,
      user.uid,
      isAnonymous ? "Anonymous Learner" : student.fullName,
      nowIso()
    );
    return res.status(201).json(loadCommunityEquityBundle(user, student));
  });

  app.patch("/api/community-equity/representation/:entryId/respond", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.role !== "platform_owner" && !(user.role === "school_admin" && user.verificationStatus === "verified")) {
      return res.status(403).json({ error: "Verified school administrator required." });
    }
    const status = parseAllowedEnum(req.body?.status, new Set(["under_review", "addressed"] as const)) ?? "addressed";
    const adminResponse = clip(req.body?.adminResponse, 600);
    if (!adminResponse) return res.status(400).json({ error: "Response message is required." });
    db.prepare("UPDATE student_representation_feedback SET status = ?, admin_response = ? WHERE id = ?").run(
      status,
      adminResponse,
      req.params.entryId
    );
    return res.json({ ok: true, status });
  });

  // F54 & F55: Persisted Accessibility & Low-Bandwidth Preferences
  app.put("/api/students/:id/community-equity/accessibility", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student) && !isGuardianOrOwner(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const fontScale = parseFiniteNumber(req.body?.fontScale ?? 1.0, 0.85, 1.5) ?? 1.0;
    const ttsRate = parseFiniteNumber(req.body?.ttsRate ?? 1.0, 0.6, 1.8) ?? 1.0;
    const reducedMotion = Boolean(req.body?.reducedMotion);
    const lowBandwidthMode = Boolean(req.body?.lowBandwidthMode);
    const highContrast = Boolean(req.body?.highContrast);
    const dyslexiaFont = Boolean(req.body?.dyslexiaFont);
    const preferredTtsVoice = clip(req.body?.preferredTtsVoice, 120);
    const now = nowIso();

    db.prepare(
      `INSERT OR REPLACE INTO student_accessibility_prefs (
        student_id, font_scale, reduced_motion, low_bandwidth_mode, tts_rate, preferred_tts_voice, high_contrast, dyslexia_font, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      student.id,
      fontScale,
      reducedMotion ? 1 : 0,
      lowBandwidthMode ? 1 : 0,
      ttsRate,
      preferredTtsVoice,
      highContrast ? 1 : 0,
      dyslexiaFont ? 1 : 0,
      now
    );
    return res.json(loadCommunityEquityBundle(user, student));
  });

  // F51: Multilingual Content Translator (Consent-gated Gemini)
  app.post("/api/students/:id/community-equity/translate", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) return res.status(403).json({ error: "Forbidden." });
    if (!hasGrantedParentalConsent(student)) {
      return res.status(412).json({
        code: "PARENTAL_CONSENT_REQUIRED",
        error: "Parental or guardian consent is required before external AI translation runs.",
      });
    }
    const rl = consumeRateLimit({ key: `translate:${user.uid}`, maxAttempts: 30, windowMs: 15 * 60_000 });
    if (!rl.allowed) {
      return res.status(429).json({ error: `Translation rate limit reached. Wait ${rl.retryAfterSeconds}s.` });
    }
    const sourceText = sanitizePromptText(req.body?.sourceText, 2000);
    const targetLanguage = parseAllowedEnum(req.body?.targetLanguage, new Set(["en", "sw", "fr"] as const));
    if (!sourceText || !targetLanguage) {
      return res.status(400).json({ error: "Provide sourceText and targetLanguage (en, sw, fr)." });
    }
    const langLabel = targetLanguage === "sw" ? "Kiswahili" : targetLanguage === "fr" ? "French" : "English";
    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Translate the following educational study text accurately into ${langLabel}, preserving technical mathematical/scientific terms clearly:\n${wrapUntrustedBlock("source_passage", sourceText)}`,
        config: {
          systemInstruction: "You are an academic educational translator. Output strictly JSON { \"translatedText\": \"...\" }. Do not invent content.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: { type: Type.STRING },
            },
            required: ["translatedText"],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? "{}").trim()) as { translatedText?: string };
      const translatedText = clip(parsed.translatedText, 4000);
      if (!translatedText) throw new Error("Empty translation received.");

      db.prepare(
        `INSERT INTO content_translations (id, student_id, source_text, target_language, translated_text, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(newId(), student.id, sourceText, targetLanguage, translatedText, nowIso());

      return res.status(201).json(loadCommunityEquityBundle(user, student));
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : "Translation service unavailable." });
    }
  });

  // F57-F59: Resource Accessibility & OER Affordability Audit
  app.get("/api/resources/accessibility-audit", requireAuth, (_req: AuthedRequest, res) => {
    const rows = db.prepare("SELECT * FROM resources ORDER BY created_at DESC LIMIT 80").all() as Array<Record<string, unknown>>;
    const audits = rows.map((row) => auditLearningResource(mapResourceRow(row)));
    return res.json({ audits });
  });
}
