import { db } from "./db.ts";
import type {
  ConceptComplexity,
  ConceptExplanation,
  CriticalThinkingScenario,
  CriticalThinkingSubmission,
  CurriculumSystem,
  GeneratedQuestion,
  GeneratedQuestionType,
  LearningStudiosBundle,
  ProblemSolvingScenario,
  ProblemSolvingSubmission,
  QuestionAttempt,
  QuestionDifficulty,
  StudentProfile,
} from "../src/types/prowessify.ts";

// --- F12: CRITICAL THINKING SCENARIO BANK & RUBRIC EVALUATOR ---

export const CRITICAL_THINKING_SCENARIOS: CriticalThinkingScenario[] = [
  {
    scenarioKey: "ct-solar-attendance",
    title: "Solar Microgrids & Examination Averages",
    category: "Evidence & Confounding Variables",
    difficulty: "foundational",
    scenarioText:
      "A county report states that six secondary schools that installed solar-powered evening study halls saw a 14% rise in science scores over one year, and concludes that solar lighting alone causes higher exam scores.",
    claimToEvaluate:
      "Installing solar lighting directly caused the 14% rise in science examination performance.",
    keyAssumptionHints: ["other", "change", "same", "resource", "teacher", "baseline", "cohort", "equal"],
    evidenceFlawHints: [
      "correlation",
      "causation",
      "small",
      "six",
      "sample",
      "control",
      "compare",
      "variable",
      "confound",
      "attendance",
      "textbook",
    ],
    balancedConclusionHints: [
      "help",
      "contribute",
      "control",
      "compare",
      "further",
      "evidence",
      "alongside",
      "additional",
      "study",
    ],
  },
  {
    scenarioKey: "ct-water-kiosk-pricing",
    title: "Community Water Kiosk Policy Trade-Off",
    category: "Policy Claims & Hidden Assumptions",
    difficulty: "intermediate",
    scenarioText:
      "An estate committee proposes cutting kiosk water tariffs by 50% tomorrow without external funding, arguing that lower prices always boost usage enough to cover pump maintenance and electricity costs.",
    claimToEvaluate:
      "Halving water tariffs automatically increases total revenue enough to fund pump maintenance.",
    keyAssumptionHints: ["double", "volume", "demand", "supply", "capacity", "pump", "cost", "fixed", "elastic"],
    evidenceFlawHints: [
      "maintenance",
      "fixed",
      "capacity",
      "shortage",
      "storage",
      "electricity",
      "deficit",
      "data",
      "evidence",
      "budget",
    ],
    balancedConclusionHints: [
      "pilot",
      "forecast",
      "reserve",
      "subsidy",
      "break-even",
      "tiered",
      "verify",
      "cost",
      "sustainable",
    ],
  },
  {
    scenarioKey: "ct-survey-smartphone-study",
    title: "Online Poll on Smartphone Study Habits",
    category: "Sampling Bias & Logical Fallacies",
    difficulty: "advanced",
    scenarioText:
      "An online forum poll posted at 11 PM on a tech site received 240 replies, with 88% stating that studying solely from phone videos outperforms printed textbooks for all Kenyan high school learners.",
    claimToEvaluate:
      "Phone-based video study is objectively superior to textbooks for every high school learner.",
    keyAssumptionHints: ["representative", "access", "device", "internet", "all", "everyone", "online", "typical"],
    evidenceFlawHints: [
      "bias",
      "self-select",
      "sample",
      "11 pm",
      "tech",
      "forum",
      "offline",
      "subjective",
      "measure",
      "test",
      "generalize",
    ],
    balancedConclusionHints: [
      "diverse",
      "offline",
      "combine",
      "outcome",
      "representative",
      "preference",
      "context",
      "depend",
    ],
  },
];

// --- F13: STRUCTURED PROBLEM-SOLVING STUDIO SCENARIOS ---

export const PROBLEM_SOLVING_SCENARIOS: ProblemSolvingScenario[] = [
  {
    problemKey: "ps-school-garden-budget",
    title: "Drip Irrigation Tank & Seedling Allocation",
    subject: "Mathematics",
    difficulty: "foundational",
    problemPrompt:
      "A school agriculture club has KES 18,000. One water tank costs KES 9,600, each drip line costs KES 1,400, and kale seedling trays cost KES 450 each. They must buy 1 tank and at least 4 drip lines. How many full seedling trays can they buy at most, and how much change remains?",
    allowedStrategies: [
      "Algebraic Inequality Setup",
      "Stepwise Budget Subtraction",
      "Constraint Table Enumeration",
    ],
    expectedConcepts: ["18000", "9600", "5600", "2800", "6", "100"],
    referenceOutcome:
      "Fixed tank + 4 drip lines = 9,600 + 5,600 = KES 15,200. Remaining = KES 2,800. Floor(2800 / 450) = 6 seedling trays (costing KES 2,700) with KES 100 change remaining.",
  },
  {
    problemKey: "ps-clinic-delivery-route",
    title: "Solar Cold-Chain Delivery Timing",
    subject: "Physics",
    difficulty: "intermediate",
    problemPrompt:
      "A courier leaves town A at 07:30 traveling 54 km along a highway at 60 km/h, then pauses 15 minutes at a junction, and rides 18 km on a feeder road at 36 km/h to reach a rural clinic. Can vaccines needing arrival before 09:15 arrive on time, and by how many minutes?",
    allowedStrategies: [
      "Segment-by-Segment Time Decomposition",
      "Distance-Time Graph Sketching",
      "Rate-Ratio Conversion",
    ],
    expectedConcepts: ["54", "60", "30", "15", "09:09", "6"],
    referenceOutcome:
      "Leg 1 = (54/60) hr = 54 min. Stop = 15 min. Leg 2 = (18/36) hr = 30 min. Total = 99 min (1 hr 39 min). Arrival = 09:09, which is 6 minutes before 09:15.",
  },
  {
    problemKey: "ps-lab-dilution-series",
    title: "Two-Stage Saline Solution Preparation",
    subject: "Chemistry / Applied Math",
    difficulty: "advanced",
    problemPrompt:
      "You have 400 ml of a 25% salt solution and pure distilled water. You want to prepare exactly 500 ml of a 15% salt solution using part of the 25% stock and pure water. How much 25% stock solution and how much pure water should you mix?",
    allowedStrategies: [
      "Solute Mass Conservation Equation (C1V1 = C2V2)",
      "Ratio / Concentration Balancing",
      "Weighted Average Mixture Method",
    ],
    expectedConcepts: ["75", "300", "200", "500", "15"],
    referenceOutcome:
      "Target salt = 15% of 500 ml = 75 ml equivalent solute. Stock needed = 75 / 0.25 = 300 ml of 25% stock + 200 ml pure water.",
  },
];

function countKeywordMatches(text: string, hints: string[]): number {
  const lower = text.toLowerCase();
  return hints.filter((h) => lower.includes(h.toLowerCase())).length;
}

export function evaluateCriticalThinkingResponse(params: {
  scenario: CriticalThinkingScenario;
  identifiedAssumption: string;
  evidenceEvaluation: string;
  justifiedConclusion: string;
}): {
  rubricScorePct: number;
  reasoningStrengths: string[];
  improvementAreas: string[];
} {
  const { scenario, identifiedAssumption, evidenceEvaluation, justifiedConclusion } = params;
  const assumptionHits = countKeywordMatches(identifiedAssumption, scenario.keyAssumptionHints);
  const evidenceHits = countKeywordMatches(evidenceEvaluation, scenario.evidenceFlawHints);
  const conclusionHits = countKeywordMatches(justifiedConclusion, scenario.balancedConclusionHints);

  let score = 20; // Baseline engagement for structured 3-part reasoning
  const strengths: string[] = [];
  const improvements: string[] = [];

  if (identifiedAssumption.trim().length >= 35 && assumptionHits >= 1) {
    score += 27;
    strengths.push("Surfaced hidden assumptions behind the claim rather than accepting it at face value.");
  } else if (identifiedAssumption.trim().length >= 20) {
    score += 15;
    improvements.push("Pinpoint which unverified condition (e.g., baseline equality, cost structure, or population access) must hold for the claim to work.");
  } else {
    improvements.push("Expand your assumption analysis to state what the author took for granted without proof.");
  }

  if (evidenceEvaluation.trim().length >= 40 && evidenceHits >= 2) {
    score += 28;
    strengths.push("Critiqued evidence quality, sample limitations, or alternative explanations effectively.");
  } else if (evidenceEvaluation.trim().length >= 20 && evidenceHits >= 1) {
    score += 16;
    improvements.push("Check whether sample size, selection bias, or missing control comparisons weaken the evidence.");
  } else {
    improvements.push("Evaluate specific flaws in how the evidence was gathered before judging the claim.");
  }

  if (justifiedConclusion.trim().length >= 35 && conclusionHits >= 1) {
    score += 25;
    strengths.push("Formulated a nuanced, evidence-proportional conclusion instead of an overconfident binary leap.");
  } else if (justifiedConclusion.trim().length >= 20) {
    score += 14;
    improvements.push("State what additional verification or small pilot check would make the conclusion reliable.");
  } else {
    improvements.push("Write a justified conclusion explaining how strongly the evidence supports or limits the claim.");
  }

  if (strengths.length === 0) {
    strengths.push("Completed all three critical reasoning stages (Assumption, Evidence, Conclusion).");
  }

  return {
    rubricScorePct: Math.min(100, Math.max(0, Math.round(score))),
    reasoningStrengths: strengths,
    improvementAreas: improvements,
  };
}

export function evaluateProblemSolvingResponse(params: {
  scenario: ProblemSolvingScenario;
  problemStatementNotes: string;
  availableInfo: string;
  strategySelected: string;
  workingSteps: string;
  finalOutcome: string;
}): {
  strategyScorePct: number;
  executionScorePct: number;
  processFeedback: string;
} {
  const {
    scenario,
    problemStatementNotes,
    availableInfo,
    strategySelected,
    workingSteps,
    finalOutcome,
  } = params;

  // Strategy score rewards framing, extracting knowns, choosing a coherent method, and transparent working steps (even if arithmetic slips!)
  let strategyScore = 25;
  if (problemStatementNotes.trim().length >= 20) strategyScore += 20;
  if (availableInfo.trim().length >= 15) strategyScore += 15;
  if (strategySelected.trim().length >= 5) strategyScore += 15;
  if (workingSteps.trim().length >= 35) strategyScore += 25;
  else if (workingSteps.trim().length >= 15) strategyScore += 12;

  const combinedWork = `${workingSteps} ${finalOutcome}`.toLowerCase();
  const conceptHits = countKeywordMatches(combinedWork, scenario.expectedConcepts);
  const executionScore = Math.min(
    100,
    Math.max(
      20,
      Math.round((conceptHits / Math.max(1, scenario.expectedConcepts.length)) * 85) +
        (finalOutcome.trim().length >= 6 ? 15 : 0)
    )
  );

  const strategyFinal = Math.min(100, Math.max(0, Math.round(strategyScore)));
  let feedback: string;
  if (strategyFinal >= 75 && executionScore < 70) {
    feedback = `Strong problem decomposition and strategy ("${strategySelected}"). Review your intermediate numeric substitutions carefully to tighten execution.`;
  } else if (strategyFinal >= 75 && executionScore >= 70) {
    feedback = `Well-structured reasoning using "${strategySelected}" with clear intermediate steps matching key quantitative checkpoints.`;
  } else {
    feedback = `Document all given constraints and step-by-step intermediate values explicitly so your reasoning can be verified independently of final arithmetic.`;
  }

  return {
    strategyScorePct: strategyFinal,
    executionScorePct: executionScore,
    processFeedback: feedback,
  };
}

// --- ROW MAPPERS & BUNDLE LOADER ---

export function mapConceptExplanationRow(row: Record<string, unknown>): ConceptExplanation {
  let steps: string[] = [];
  try {
    const parsed = JSON.parse(String(row.step_by_step_json || "[]"));
    if (Array.isArray(parsed)) steps = parsed.map(String);
  } catch {
    steps = [];
  }
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    topicKey: String(row.topic_key || "") || undefined,
    subject: String(row.subject),
    curriculum: String(row.curriculum) as CurriculumSystem,
    concept: String(row.concept),
    complexityLevel: String(row.complexity_level) as ConceptComplexity,
    attemptNumber: Number(row.attempt_number || 1),
    intuitiveExplanation: String(row.intuitive_explanation),
    stepByStepBreakdown: steps,
    advancedTreatment: String(row.advanced_treatment),
    visualAnalogy: String(row.visual_analogy),
    followUpQuestion: String(row.follow_up_question || "") || undefined,
    followUpAnswer: String(row.follow_up_answer || "") || undefined,
    modelUsed: String(row.model_used || "prowessify-edu-core-v1"),
    createdAt: String(row.created_at),
  };
}

export function mapGeneratedQuestionRow(row: Record<string, unknown>): GeneratedQuestion {
  let options: string[] = [];
  let criteria: string[] = [];
  try {
    const parsedOpts = JSON.parse(String(row.options_json || "[]"));
    if (Array.isArray(parsedOpts)) options = parsedOpts.map(String);
  } catch {
    options = [];
  }
  try {
    const parsedCrit = JSON.parse(String(row.marking_criteria_json || "[]"));
    if (Array.isArray(parsedCrit)) criteria = parsedCrit.map(String);
  } catch {
    criteria = [];
  }
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    topicKey: String(row.topic_key || "") || undefined,
    subject: String(row.subject),
    curriculum: String(row.curriculum) as CurriculumSystem,
    questionType: String(row.question_type) as GeneratedQuestionType,
    difficulty: String(row.difficulty) as QuestionDifficulty,
    prompt: String(row.prompt),
    options,
    correctAnswer: String(row.correct_answer),
    explanation: String(row.explanation),
    markingCriteria: criteria,
    sourceOrigin:
      String(row.source_origin) === "educator_authored" ? "educator_authored" : "ai_generated",
    teacherApproved: Number(row.teacher_approved) === 1,
    approvedByUid: String(row.approved_by_uid || "") || undefined,
    createdAt: String(row.created_at),
  };
}

export function mapQuestionAttemptRow(row: Record<string, unknown>): QuestionAttempt {
  return {
    id: String(row.id),
    questionId: String(row.question_id),
    studentId: String(row.student_id),
    studentAnswer: String(row.student_answer),
    isCorrect:
      row.is_correct === null || row.is_correct === undefined
        ? null
        : Number(row.is_correct) === 1,
    selfScorePct: Number(row.self_score_pct ?? 0),
    educatorFeedback: String(row.educator_feedback || ""),
    createdAt: String(row.created_at),
  };
}

export function mapCriticalThinkingRow(
  row: Record<string, unknown>
): CriticalThinkingSubmission {
  let strengths: string[] = [];
  let improvements: string[] = [];
  try {
    const ps = JSON.parse(String(row.reasoning_strengths_json || "[]"));
    if (Array.isArray(ps)) strengths = ps.map(String);
  } catch {
    strengths = [];
  }
  try {
    const pi = JSON.parse(String(row.improvement_areas_json || "[]"));
    if (Array.isArray(pi)) improvements = pi.map(String);
  } catch {
    improvements = [];
  }
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    scenarioKey: String(row.scenario_key),
    scenarioTitle: String(row.scenario_title),
    difficulty: String(row.difficulty),
    identifiedAssumption: String(row.identified_assumption),
    evidenceEvaluation: String(row.evidence_evaluation),
    justifiedConclusion: String(row.justified_conclusion),
    rubricScorePct: Number(row.rubric_score_pct ?? 0),
    reasoningStrengths: strengths,
    improvementAreas: improvements,
    educatorObservation: String(row.educator_observation || ""),
    reviewedByUid: String(row.reviewed_by_uid || "") || undefined,
    createdAt: String(row.created_at),
  };
}

export function mapProblemSolvingRow(row: Record<string, unknown>): ProblemSolvingSubmission {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    problemKey: String(row.problem_key),
    problemTitle: String(row.problem_title),
    subject: String(row.subject),
    problemStatementNotes: String(row.problem_statement_notes),
    availableInfo: String(row.available_info),
    strategySelected: String(row.strategy_selected),
    workingSteps: String(row.working_steps),
    finalOutcome: String(row.final_outcome),
    strategyScorePct: Number(row.strategy_score_pct ?? 0),
    executionScorePct: Number(row.execution_score_pct ?? 0),
    processFeedback: String(row.process_feedback),
    educatorObservation: String(row.educator_observation || ""),
    reviewedByUid: String(row.reviewed_by_uid || "") || undefined,
    createdAt: String(row.created_at),
  };
}

export function getLearningStudiosBundle(student: StudentProfile): LearningStudiosBundle {
  const explanations = (
    db
      .prepare("SELECT * FROM concept_explanations WHERE student_id = ? ORDER BY created_at DESC LIMIT 30")
      .all(student.id) as Record<string, unknown>[]
  ).map(mapConceptExplanationRow);

  const questions = (
    db
      .prepare("SELECT * FROM generated_questions WHERE student_id = ? ORDER BY created_at DESC LIMIT 50")
      .all(student.id) as Record<string, unknown>[]
  ).map(mapGeneratedQuestionRow);

  const questionAttempts = (
    db
      .prepare("SELECT * FROM question_attempts WHERE student_id = ? ORDER BY created_at DESC LIMIT 100")
      .all(student.id) as Record<string, unknown>[]
  ).map(mapQuestionAttemptRow);

  const criticalSubmissions = (
    db
      .prepare(
        "SELECT * FROM critical_thinking_submissions WHERE student_id = ? ORDER BY created_at DESC LIMIT 30"
      )
      .all(student.id) as Record<string, unknown>[]
  ).map(mapCriticalThinkingRow);

  const problemSubmissions = (
    db
      .prepare(
        "SELECT * FROM problem_solving_submissions WHERE student_id = ? ORDER BY created_at DESC LIMIT 30"
      )
      .all(student.id) as Record<string, unknown>[]
  ).map(mapProblemSolvingRow);

  return {
    explanations,
    questions,
    questionAttempts,
    criticalScenarios: CRITICAL_THINKING_SCENARIOS,
    criticalSubmissions,
    problemScenarios: PROBLEM_SOLVING_SCENARIOS,
    problemSubmissions,
  };
}
