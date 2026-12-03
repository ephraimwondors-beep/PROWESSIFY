import { db, mapAcademicRow, nowIso } from "./db.ts";
import type {
  AcademicRecord,
  CalibrationBucket,
  CalibrationSummary,
  ConfidenceLevel,
  CurriculumSystem,
  DiagnosticAttempt,
  ErrorCategory,
  ErrorJournalEntry,
  ErrorPatternSummary,
  EvaluatedLearningTopic,
  KnowledgeNote,
  LearningLabsBundle,
  LearningPathSnapshot,
  LearningTopicSeed,
  RetentionAnalytics,
  ReviewRating,
  SpacedRepetitionCard,
  StudentProfile,
  TopicMasteryClassification,
} from "../src/types/prowessify.ts";

// --- SEEDED MULTI-CURRICULUM TOPIC PREREQUISITE GRAPH ---

const BASE_LEARNING_TOPICS: LearningTopicSeed[] = [
  {
    topicKey: "math-number-sense",
    title: "Integers, Fractions & Proportional Reasoning",
    subject: "Mathematics",
    curriculum: "CBC",
    gradeBand: "Grade 7–9",
    orderIndex: 1,
    estimatedMinutes: 25,
    summary:
      "Core number operations, equivalent ratios, percentage change, and unit conversions required before algebra.",
    prerequisiteKeys: [],
    diagnosticPrompt:
      "A lab mixture uses water and concentrate in a 5:2 ratio. How much concentrate is needed to prepare 350 ml of total mixture?",
    diagnosticOptions: ["70 ml", "100 ml", "140 ml", "175 ml"],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "Total ratio parts = 5 + 2 = 7 parts. Concentrate = (2/7) × 350 ml = 100 ml.",
  },
  {
    topicKey: "math-linear-equations",
    title: "Linear Equations & Inequalities",
    subject: "Mathematics",
    curriculum: "CBC",
    gradeBand: "Grade 9–10",
    orderIndex: 2,
    estimatedMinutes: 30,
    summary:
      "Balancing linear expressions, isolating variables across signs, and interpreting solution intervals.",
    prerequisiteKeys: ["math-number-sense"],
    diagnosticPrompt: "Solve for x: 3(x - 4) + 2 = 2x + 5",
    diagnosticOptions: ["x = 7", "x = 11", "x = 15", "x = 19"],
    correctOptionIndex: 2,
    diagnosticExplanation:
      "Expand 3x - 12 + 2 = 2x + 5 -> 3x - 10 = 2x + 5 -> x = 15.",
  },
  {
    topicKey: "math-quadratic-models",
    title: "Quadratic Expressions & Factoring",
    subject: "Mathematics",
    curriculum: "CBC",
    gradeBand: "Grade 10–11",
    orderIndex: 3,
    estimatedMinutes: 35,
    summary:
      "Factoring trinomials, finding roots, and modeling parabolic motion or area optimization.",
    prerequisiteKeys: ["math-linear-equations"],
    diagnosticPrompt: "What are the real roots of x² - 7x + 12 = 0?",
    diagnosticOptions: ["x = 2 and x = 6", "x = 3 and x = 4", "x = -3 and x = -4", "x = 1 and x = 12"],
    correctOptionIndex: 1,
    diagnosticExplanation: "(x - 3)(x - 4) = 0 gives x = 3 or x = 4.",
  },
  {
    topicKey: "sci-measurement-vectors",
    title: "Scientific Measurement & Scalar/Vector Quantities",
    subject: "Physics",
    curriculum: "CBC",
    gradeBand: "Grade 9–10",
    orderIndex: 4,
    estimatedMinutes: 25,
    summary:
      "SI units, dimensional consistency, significant figures, and distinguishing speed from velocity.",
    prerequisiteKeys: ["math-number-sense"],
    diagnosticPrompt:
      "A runner completes one full 400 m circular lap in 50 seconds returning to the start line. What is their average velocity?",
    diagnosticOptions: ["8 m/s", "0 m/s", "50 m/s", "4 m/s"],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "Average velocity equals net displacement divided by time. Returning to the starting line gives 0 m displacement, so average velocity is 0 m/s.",
  },
  {
    topicKey: "sci-kinematics-graphs",
    title: "Motion Graphs & Kinematics",
    subject: "Physics",
    curriculum: "CBC",
    gradeBand: "Grade 10–11",
    orderIndex: 5,
    estimatedMinutes: 35,
    summary:
      "Computing acceleration from velocity-time slopes and displacement from area under motion curves.",
    prerequisiteKeys: ["math-linear-equations", "sci-measurement-vectors"],
    diagnosticPrompt:
      "On a velocity-time graph, a vehicle accelerates uniformly from 4 m/s to 16 m/s in 6 seconds. What distance does it cover?",
    diagnosticOptions: ["48 m", "60 m", "72 m", "96 m"],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "Area under trapezoid = ((4 + 16) / 2) × 6 = 10 × 6 = 60 m.",
  },
  {
    topicKey: "bio-cell-transport",
    title: "Cell Structure & Membrane Transport",
    subject: "Biology",
    curriculum: "CBC",
    gradeBand: "Grade 9–10",
    orderIndex: 6,
    estimatedMinutes: 25,
    summary:
      "Comparing diffusion, osmosis, and active transport gradients across semi-permeable membranes.",
    prerequisiteKeys: [],
    diagnosticPrompt:
      "A potato strip placed in a concentrated salt solution loses mass and becomes flaccid because:",
    diagnosticOptions: [
      "Salt moves rapidly into the cell vacuole by osmosis",
      "Water moves out of the potato cells down a water potential gradient",
      "Active transport pumps starch out of the membrane",
      "Cellulose walls dissolve in saline water",
    ],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "Water moves by osmosis from higher water potential inside the cell to lower water potential in the concentrated external salt solution.",
  },
  {
    topicKey: "eng-argument-structure",
    title: "Claim, Evidence & Analytical Paragraphs",
    subject: "English",
    curriculum: "CBC",
    gradeBand: "Grade 9–12",
    orderIndex: 7,
    estimatedMinutes: 25,
    summary:
      "Distinguishing verifiable evidence from unsupported assertions and structuring cohesive analytical writing.",
    prerequisiteKeys: [],
    diagnosticPrompt:
      "Which revision best strengthens an analytical claim about renewable microgrids in rural clinics?",
    diagnosticOptions: [
      "Solar panels are obviously the best energy source for every town everywhere.",
      "Clinic uptime rose from 61% to 94% after solar-battery installation, reducing vaccine spoilage.",
      "Many people feel solar power is nice and helpful in clinics.",
      "Electricity is important because clinics need lights at night.",
    ],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "Strong academic claims pair a specific mechanism with verifiable quantitative evidence (61% -> 94% uptime).",
  },
  {
    topicKey: "cs-algorithmic-logic",
    title: "Boolean Logic & Loop Invariants",
    subject: "Computer Science",
    curriculum: "CBC",
    gradeBand: "Grade 9–12",
    orderIndex: 8,
    estimatedMinutes: 30,
    summary:
      "Tracing conditional branches, boundary conditions, and loop termination in foundational algorithms.",
    prerequisiteKeys: ["math-linear-equations"],
    diagnosticPrompt:
      "If x = 4 and y = 7, what does the condition !(x > 5) && (y % 2 === 1) evaluate to?",
    diagnosticOptions: ["false", "true", "undefined", "0"],
    correctOptionIndex: 1,
    diagnosticExplanation:
      "x > 5 is false so !(false) is true; 7 % 2 === 1 is true; true && true evaluates to true.",
  },
];

let seeded = false;

export function ensureLearningTopicsSeeded(): void {
  if (seeded) return;
  const upsertTopic = db.prepare(`
    INSERT INTO learning_topics (
      topic_key, title, subject, curriculum, grade_band, order_index, estimated_minutes,
      summary, diagnostic_prompt, diagnostic_options_json, correct_option_index, diagnostic_explanation
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(topic_key) DO UPDATE SET
      title = excluded.title,
      subject = excluded.subject,
      grade_band = excluded.grade_band,
      order_index = excluded.order_index,
      estimated_minutes = excluded.estimated_minutes,
      summary = excluded.summary,
      diagnostic_prompt = excluded.diagnostic_prompt,
      diagnostic_options_json = excluded.diagnostic_options_json,
      correct_option_index = excluded.correct_option_index,
      diagnostic_explanation = excluded.diagnostic_explanation
  `);
  const insertPrereq = db.prepare(
    `INSERT OR IGNORE INTO learning_topic_prerequisites (topic_key, prerequisite_key) VALUES (?, ?)`
  );

  for (const t of BASE_LEARNING_TOPICS) {
    upsertTopic.run(
      t.topicKey,
      t.title,
      t.subject,
      t.curriculum,
      t.gradeBand,
      t.orderIndex,
      t.estimatedMinutes,
      t.summary,
      t.diagnosticPrompt,
      JSON.stringify(t.diagnosticOptions),
      t.correctOptionIndex,
      t.diagnosticExplanation
    );
  }
  for (const t of BASE_LEARNING_TOPICS) {
    for (const prereq of t.prerequisiteKeys) {
      insertPrereq.run(t.topicKey, prereq);
    }
  }
  seeded = true;
}

export function listTopicCatalog(curriculum?: CurriculumSystem): LearningTopicSeed[] {
  ensureLearningTopicsSeeded();
  const rows = db
    .prepare("SELECT * FROM learning_topics ORDER BY order_index ASC, title ASC")
    .all() as Record<string, unknown>[];
  const prereqRows = db
    .prepare("SELECT topic_key, prerequisite_key FROM learning_topic_prerequisites")
    .all() as Array<{ topic_key: string; prerequisite_key: string }>;

  const prereqMap = new Map<string, string[]>();
  for (const p of prereqRows) {
    const arr = prereqMap.get(p.topic_key) ?? [];
    arr.push(p.prerequisite_key);
    prereqMap.set(p.topic_key, arr);
  }

  return rows.map((row) => {
    let options: string[] = [];
    try {
      const parsed = JSON.parse(String(row.diagnostic_options_json || "[]"));
      if (Array.isArray(parsed)) options = parsed.map(String);
    } catch {
      options = [];
    }
    const topicKey = String(row.topic_key);
    return {
      topicKey,
      title: String(row.title),
      subject: String(row.subject),
      curriculum: (curriculum || (String(row.curriculum) as CurriculumSystem)),
      gradeBand: String(row.grade_band),
      orderIndex: Number(row.order_index || 0),
      estimatedMinutes: Number(row.estimated_minutes || 25),
      summary: String(row.summary || ""),
      prerequisiteKeys: prereqMap.get(topicKey) ?? [],
      diagnosticPrompt: String(row.diagnostic_prompt || ""),
      diagnosticOptions: options,
      correctOptionIndex: Number(row.correct_option_index || 0),
      diagnosticExplanation: String(row.diagnostic_explanation || ""),
    };
  });
}

// --- F02: PURE DETERMINISTIC SM-2 SPACED REPETITION SCHEDULER ---

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export interface Sm2Result extends Sm2State {
  nextReviewAt: string;
  lastRating: ReviewRating;
}

const RATING_TO_QUALITY: Record<ReviewRating, number> = {
  easy: 5,
  good: 4,
  difficult: 3,
  impossible: 1,
};

export function computeSm2Schedule(
  prev: Sm2State,
  rating: ReviewRating,
  nowDate = new Date()
): Sm2Result {
  const q = RATING_TO_QUALITY[rating];
  let ease = Number.isFinite(prev.easeFactor) ? prev.easeFactor : 2.5;
  let repetitions = Math.max(0, Math.floor(prev.repetitions || 0));
  let intervalDays = Math.max(0, Math.floor(prev.intervalDays || 0));
  let lapses = Math.max(0, Math.floor(prev.lapses || 0));

  // Classic SM-2 ease update clamped between 1.30 and 3.00
  ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  ease = Math.round(Math.min(3.0, Math.max(1.3, ease)) * 100) / 100;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    lapses += 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      const scaled = Math.round(intervalDays * ease);
      intervalDays = rating === "easy" ? Math.max(scaled + 1, Math.round(scaled * 1.15)) : Math.max(1, scaled);
    }
    repetitions += 1;
  }

  const nextReviewAt = new Date(nowDate.getTime() + intervalDays * 86_400_000).toISOString();
  return {
    easeFactor: ease,
    intervalDays,
    repetitions,
    lapses,
    nextReviewAt,
    lastRating: rating,
  };
}

export function computeRetentionAnalytics(
  cards: SpacedRepetitionCard[],
  referenceIso = nowIso()
): RetentionAnalytics {
  const totalCards = cards.length;
  if (totalCards === 0) {
    return {
      totalCards: 0,
      dueNowCount: 0,
      masteredCount: 0,
      youngCount: 0,
      learningCount: 0,
      averageEaseFactor: 2.5,
      retentionRatePct: 0,
      totalReviews: 0,
    };
  }

  let dueNowCount = 0;
  let masteredCount = 0;
  let youngCount = 0;
  let learningCount = 0;
  let easeSum = 0;
  let totalReviews = 0;
  let totalLapses = 0;

  for (const c of cards) {
    if (c.nextReviewAt <= referenceIso) {
      dueNowCount += 1;
    }
    if (c.repetitions >= 3 && c.intervalDays >= 14) {
      masteredCount += 1;
    } else if (c.repetitions >= 1) {
      youngCount += 1;
    } else {
      learningCount += 1;
    }
    easeSum += Number(c.easeFactor || 2.5);
    totalReviews += Number(c.reviewHistoryCount || 0);
    totalLapses += Number(c.lapses || 0);
  }

  const retentionRatePct =
    totalReviews > 0
      ? Math.max(0, Math.min(100, Math.round(((totalReviews - totalLapses) / totalReviews) * 100)))
      : 0;

  return {
    totalCards,
    dueNowCount,
    masteredCount,
    youngCount,
    learningCount,
    averageEaseFactor: Math.round((easeSum / totalCards) * 100) / 100,
    retentionRatePct,
    totalReviews,
  };
}

// --- F14: METACOGNITIVE CALIBRATION ---

export function computeCalibrationBucket(
  confidenceLevel: ConfidenceLevel,
  isCorrect: boolean
): CalibrationBucket {
  if (confidenceLevel === "high" && !isCorrect) return "Overconfident";
  if (confidenceLevel === "low" && isCorrect) return "Underconfident";
  return "Well-Calibrated";
}

export function computeCalibrationSummary(attempts: DiagnosticAttempt[]): CalibrationSummary {
  const totalAttempts = attempts.length;
  if (totalAttempts === 0) {
    return {
      totalAttempts: 0,
      accuracyPct: 0,
      wellCalibratedCount: 0,
      overconfidentCount: 0,
      underconfidentCount: 0,
      calibrationScorePct: 0,
    };
  }
  const correctCount = attempts.filter((a) => a.isCorrect).length;
  const wellCalibratedCount = attempts.filter((a) => a.calibrationBucket === "Well-Calibrated").length;
  const overconfidentCount = attempts.filter((a) => a.calibrationBucket === "Overconfident").length;
  const underconfidentCount = attempts.filter((a) => a.calibrationBucket === "Underconfident").length;

  return {
    totalAttempts,
    accuracyPct: Math.round((correctCount / totalAttempts) * 100),
    wellCalibratedCount,
    overconfidentCount,
    underconfidentCount,
    calibrationScorePct: Math.round((wellCalibratedCount / totalAttempts) * 100),
  };
}

// --- F17: ERROR JOURNAL PATTERN ANALYZER ---

export function computeErrorPatterns(entries: ErrorJournalEntry[]): ErrorPatternSummary[] {
  const categories: ErrorCategory[] = [
    "conceptual",
    "calculation",
    "misread",
    "incomplete_reasoning",
  ];
  const out: ErrorPatternSummary[] = [];
  for (const cat of categories) {
    const matching = entries.filter((e) => e.category === cat);
    if (matching.length === 0) continue;
    const unresolvedCount = matching.filter((e) => !e.resolved).length;
    const subjCounts = new Map<string, number>();
    for (const m of matching) {
      subjCounts.set(m.subject, (subjCounts.get(m.subject) ?? 0) + 1);
    }
    const topSubjects = Array.from(subjCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([subj]) => subj);
    out.push({
      category: cat,
      count: matching.length,
      unresolvedCount,
      topSubjects,
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

// --- F01 + F06: ADAPTIVE LEARNING PATH & PREREQUISITE GAP ENGINE ---

export interface TopicProgressOverride {
  topicKey: string;
  priorityRank: number;
  studentPinned: boolean;
  educatorNote: string;
}

export function evaluateLearningPath(params: {
  topics: LearningTopicSeed[];
  progressOverrides: Map<string, TopicProgressOverride>;
  academics: AcademicRecord[];
  diagnostics: DiagnosticAttempt[];
  cards: SpacedRepetitionCard[];
  errorJournal: ErrorJournalEntry[];
}): LearningPathSnapshot {
  const { topics, progressOverrides, academics, diagnostics, cards, errorJournal } = params;

  const baseEval = new Map<
    string,
    {
      masteryScore: number;
      evidenceCount: number;
      rawClass: TopicMasteryClassification;
      unresolvedErrors: number;
      failedDiagCount: number;
      subjectAvg: number | null;
    }
  >();

  for (const topic of topics) {
    const topicDiags = diagnostics.filter((d) => d.topicKey === topic.topicKey);
    const subjAcads = academics.filter(
      (a) => a.subject.trim().toLowerCase() === topic.subject.trim().toLowerCase()
    );
    const topicCards = cards.filter(
      (c) =>
        c.topicKey === topic.topicKey ||
        c.subject.trim().toLowerCase() === topic.subject.trim().toLowerCase()
    );
    const topicErrors = errorJournal.filter(
      (e) =>
        !e.resolved &&
        (e.topicKey === topic.topicKey ||
          e.subject.trim().toLowerCase() === topic.subject.trim().toLowerCase())
    );

    const evidenceCount = topicDiags.length + subjAcads.length + topicCards.length + topicErrors.length;
    const failedDiagCount = topicDiags.filter((d) => !d.isCorrect).length;
    const subjectAvg =
      subjAcads.length > 0
        ? Math.round(subjAcads.reduce((s, r) => s + r.percentage, 0) / subjAcads.length)
        : null;

    let masteryScore = 0;
    if (evidenceCount > 0) {
      let weightedSum = 0;
      let weightTotal = 0;

      if (topicDiags.length > 0) {
        const latestDiag = topicDiags[0];
        const diagPct = Math.round(
          (topicDiags.filter((d) => d.isCorrect).length / topicDiags.length) * 100
        );
        // Recent diagnostic attempt carries heavier direct weight
        const blendedDiag = latestDiag.isCorrect ? Math.max(diagPct, 82) : Math.min(diagPct, 45);
        weightedSum += blendedDiag * 0.5;
        weightTotal += 0.5;
      }

      if (subjectAvg !== null) {
        weightedSum += subjectAvg * 0.35;
        weightTotal += 0.35;
      }

      if (topicCards.length > 0) {
        const cardRetention =
          topicCards.reduce((sum, c) => {
            const reviews = Math.max(1, c.reviewHistoryCount);
            return sum + Math.max(0, (reviews - c.lapses) / reviews) * 100;
          }, 0) / topicCards.length;
        weightedSum += cardRetention * 0.15;
        weightTotal += 0.15;
      }

      masteryScore = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 50;
      masteryScore = Math.max(0, Math.min(100, masteryScore - Math.min(24, topicErrors.length * 8)));
    }

    let rawClass: TopicMasteryClassification;
    if (evidenceCount === 0) {
      rawClass = "Insufficient Evidence";
    } else if (masteryScore >= 78 && topicErrors.length === 0 && failedDiagCount === 0) {
      rawClass = "Strong";
    } else if (masteryScore < 60 && (failedDiagCount > 0 || topicErrors.length > 0)) {
      rawClass = "Confirmed Prerequisite Gap";
    } else {
      rawClass = "Needs Practice";
    }

    baseEval.set(topic.topicKey, {
      masteryScore,
      evidenceCount,
      rawClass,
      unresolvedErrors: topicErrors.length,
      failedDiagCount,
      subjectAvg,
    });
  }

  // Second pass: propagate Confirmed Prerequisite Gap / Possible Gap along prerequisite edges
  const downstreamStruggling = new Set<string>();
  const downstreamHasUnverifiedPrereq = new Set<string>();

  for (const topic of topics) {
    const info = baseEval.get(topic.topicKey)!;
    if (
      info.rawClass === "Needs Practice" ||
      info.rawClass === "Confirmed Prerequisite Gap" ||
      (info.subjectAvg !== null && info.subjectAvg < 65)
    ) {
      for (const prereqKey of topic.prerequisiteKeys) {
        const prereqInfo = baseEval.get(prereqKey);
        if (!prereqInfo) continue;
        if (prereqInfo.rawClass === "Insufficient Evidence") {
          downstreamHasUnverifiedPrereq.add(prereqKey);
        } else if (prereqInfo.rawClass !== "Strong") {
          downstreamStruggling.add(prereqKey);
        }
      }
    }
  }

  const finalClassMap = new Map<string, TopicMasteryClassification>();
  for (const topic of topics) {
    const info = baseEval.get(topic.topicKey)!;
    let classification = info.rawClass;
    if (downstreamStruggling.has(topic.topicKey) && info.rawClass !== "Strong") {
      classification = "Confirmed Prerequisite Gap";
    } else if (
      downstreamHasUnverifiedPrereq.has(topic.topicKey) &&
      info.rawClass === "Insufficient Evidence"
    ) {
      classification = "Possible Gap";
    }
    finalClassMap.set(topic.topicKey, classification);
  }

  const evaluated: EvaluatedLearningTopic[] = topics.map((topic) => {
    const info = baseEval.get(topic.topicKey)!;
    const classification = finalClassMap.get(topic.topicKey) ?? "Insufficient Evidence";
    const override = progressOverrides.get(topic.topicKey);
    const priorityRank = override?.priorityRank ?? 50;
    const studentPinned = override?.studentPinned ?? false;
    const educatorNote = override?.educatorNote ?? "";

    const missingPrerequisites = topic.prerequisiteKeys
      .map((pk) => {
        const pTopic = topics.find((t) => t.topicKey === pk);
        const pClass = finalClassMap.get(pk) ?? "Insufficient Evidence";
        return pTopic
          ? { topicKey: pk, title: pTopic.title, classification: pClass }
          : null;
      })
      .filter(
        (x): x is { topicKey: string; title: string; classification: TopicMasteryClassification } =>
          Boolean(x && x.classification !== "Strong")
      );

    const hasConfirmedGap =
      classification === "Confirmed Prerequisite Gap" ||
      missingPrerequisites.some((m) => m.classification === "Confirmed Prerequisite Gap");

    let recommendationReason: string;
    if (classification === "Confirmed Prerequisite Gap") {
      recommendationReason = `Direct evidence shows a foundational gap (${info.masteryScore}% mastery${info.unresolvedErrors > 0 ? `, ${info.unresolvedErrors} unresolved error log(s)` : ""}). Strengthening this unlocks dependent topics.`;
    } else if (classification === "Possible Gap") {
      recommendationReason =
        "A dependent topic needs reinforcement, and this prerequisite lacks direct diagnostic evidence. Run a 1-minute diagnostic check to confirm mastery.";
    } else if (missingPrerequisites.length > 0 && classification !== "Strong") {
      recommendationReason = `Address prerequisite ${missingPrerequisites[0].title} (${missingPrerequisites[0].classification}) alongside practicing this topic.`;
    } else if (classification === "Needs Practice") {
      recommendationReason = `Current mastery estimate is ${info.masteryScore}% across ${info.evidenceCount} learning signal(s). Targeted practice and error review will stabilize recall.`;
    } else if (classification === "Insufficient Evidence") {
      recommendationReason =
        "No diagnostic check or topic artifacts logged yet. Take the diagnostic check to calibrate your starting mastery.";
    } else {
      recommendationReason = `Strong mastery (${info.masteryScore}%) verified across available evidence. Maintain with periodic spaced review.`;
    }

    return {
      ...topic,
      classification,
      masteryScore: info.masteryScore,
      evidenceCount: info.evidenceCount,
      hasConfirmedGap,
      priorityRank,
      studentPinned,
      educatorNote,
      recommendationReason,
      missingPrerequisites,
    };
  });

  const classPriority: Record<TopicMasteryClassification, number> = {
    "Confirmed Prerequisite Gap": 0,
    "Possible Gap": 1,
    "Needs Practice": 2,
    "Insufficient Evidence": 3,
    Strong: 4,
  };

  const recommendedNext = evaluated
    .filter((t) => t.classification !== "Strong" || t.studentPinned)
    .sort((a, b) => {
      if (a.studentPinned !== b.studentPinned) return a.studentPinned ? -1 : 1;
      const classDiff = classPriority[a.classification] - classPriority[b.classification];
      if (classDiff !== 0) return classDiff;
      if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
      return a.orderIndex - b.orderIndex;
    })
    .slice(0, 4);

  return {
    topics: evaluated,
    recommendedNext,
    summary: {
      strongCount: evaluated.filter((t) => t.classification === "Strong").length,
      needsPracticeCount: evaluated.filter((t) => t.classification === "Needs Practice").length,
      confirmedGapCount: evaluated.filter((t) => t.classification === "Confirmed Prerequisite Gap")
        .length,
      possibleGapCount: evaluated.filter((t) => t.classification === "Possible Gap").length,
      insufficientEvidenceCount: evaluated.filter(
        (t) => t.classification === "Insufficient Evidence"
      ).length,
    },
  };
}

// --- DB ROW MAPPERS & BUNDLE LOADER ---

export function mapKnowledgeNoteRow(
  row: Record<string, unknown>,
  linkedNoteIds: string[]
): KnowledgeNote {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json || "[]"));
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    title: String(row.title),
    subject: String(row.subject),
    curriculum: String(row.curriculum) as CurriculumSystem,
    topicKey: String(row.topic_key || "") || undefined,
    contentMarkdown: String(row.content_markdown),
    summary: String(row.summary || ""),
    tags,
    linkedNoteIds,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSpacedRepetitionCardRow(row: Record<string, unknown>): SpacedRepetitionCard {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json || "[]"));
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }
  const rawRating = String(row.last_rating || "");
  const lastRating: ReviewRating | undefined =
    rawRating === "easy" ||
    rawRating === "good" ||
    rawRating === "difficult" ||
    rawRating === "impossible"
      ? rawRating
      : undefined;

  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    sourceNoteId: String(row.source_note_id || "") || undefined,
    subject: String(row.subject),
    curriculum: String(row.curriculum) as CurriculumSystem,
    topicKey: String(row.topic_key || "") || undefined,
    front: String(row.front),
    back: String(row.back),
    hint: String(row.hint || ""),
    tags,
    easeFactor: Number(row.ease_factor ?? 2.5),
    intervalDays: Number(row.interval_days ?? 0),
    repetitions: Number(row.repetitions ?? 0),
    lapses: Number(row.lapses ?? 0),
    lastRating,
    lastReviewedAt: String(row.last_reviewed_at || "") || undefined,
    nextReviewAt: String(row.next_review_at),
    reviewHistoryCount: Number(row.review_history_count ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapErrorJournalRow(row: Record<string, unknown>): ErrorJournalEntry {
  const rawCat = String(row.category || "conceptual");
  const category: ErrorCategory =
    rawCat === "calculation" || rawCat === "misread" || rawCat === "incomplete_reasoning"
      ? rawCat
      : "conceptual";
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentOwnerUid: String(row.student_owner_uid),
    attemptId: String(row.attempt_id || "") || undefined,
    topicKey: String(row.topic_key || "") || undefined,
    subject: String(row.subject),
    title: String(row.title),
    category,
    whatHappened: String(row.what_happened),
    rootCause: String(row.root_cause || ""),
    correctionStrategy: String(row.correction_strategy),
    resolved: Number(row.resolved) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getKnowledgeNotesForStudent(studentId: string): KnowledgeNote[] {
  const noteRows = db
    .prepare("SELECT * FROM knowledge_notes WHERE student_id = ? ORDER BY updated_at DESC")
    .all(studentId) as Record<string, unknown>[];
  const linkRows = db
    .prepare("SELECT source_note_id, target_note_id FROM knowledge_links WHERE student_id = ?")
    .all(studentId) as Array<{ source_note_id: string; target_note_id: string }>;

  const adjacency = new Map<string, Set<string>>();
  for (const l of linkRows) {
    const sSet = adjacency.get(l.source_note_id) ?? new Set<string>();
    sSet.add(l.target_note_id);
    adjacency.set(l.source_note_id, sSet);

    // Bidirectional exposure so backlinks are always discoverable from either note
    const tSet = adjacency.get(l.target_note_id) ?? new Set<string>();
    tSet.add(l.source_note_id);
    adjacency.set(l.target_note_id, tSet);
  }

  return noteRows.map((r) =>
    mapKnowledgeNoteRow(r, Array.from(adjacency.get(String(r.id)) ?? []))
  );
}

export function getLearningLabsBundle(student: StudentProfile): LearningLabsBundle {
  const notes = getKnowledgeNotesForStudent(student.id);
  const cards = (
    db
      .prepare(
        "SELECT * FROM spaced_repetition_cards WHERE student_id = ? ORDER BY next_review_at ASC, updated_at DESC"
      )
      .all(student.id) as Record<string, unknown>[]
  ).map(mapSpacedRepetitionCardRow);

  const retentionAnalytics = computeRetentionAnalytics(cards);
  const topics = listTopicCatalog(student.curriculum);

  const diagRows = db
    .prepare("SELECT * FROM diagnostic_attempts WHERE student_id = ? ORDER BY created_at DESC LIMIT 100")
    .all(student.id) as Record<string, unknown>[];
  const topicLookup = new Map(topics.map((t) => [t.topicKey, t]));

  const diagnosticAttempts: DiagnosticAttempt[] = diagRows.map((row) => {
    const tKey = String(row.topic_key);
    const seed = topicLookup.get(tKey);
    return {
      id: String(row.id),
      studentId: String(row.student_id),
      topicKey: tKey,
      topicTitle: String(row.topic_title),
      subject: String(row.subject),
      curriculum: String(row.curriculum) as CurriculumSystem,
      selectedOptionIndex: Number(row.selected_option_index),
      isCorrect: Number(row.is_correct) === 1,
      confidenceLevel: String(row.confidence_level) as ConfidenceLevel,
      calibrationBucket: String(row.calibration_bucket) as CalibrationBucket,
      explanation: seed?.diagnosticExplanation || "",
      createdAt: String(row.created_at),
    };
  });

  const calibrationSummary = computeCalibrationSummary(diagnosticAttempts);

  const errorJournal = (
    db
      .prepare("SELECT * FROM error_journal_entries WHERE student_id = ? ORDER BY updated_at DESC")
      .all(student.id) as Record<string, unknown>[]
  ).map(mapErrorJournalRow);
  const errorPatterns = computeErrorPatterns(errorJournal);

  const progressRows = db
    .prepare("SELECT * FROM learning_path_progress WHERE student_id = ?")
    .all(student.id) as Array<{
    topic_key: string;
    priority_rank: number;
    student_pinned: number;
    educator_note: string;
  }>;
  const progressOverrides = new Map<string, TopicProgressOverride>();
  for (const pr of progressRows) {
    progressOverrides.set(pr.topic_key, {
      topicKey: pr.topic_key,
      priorityRank: Number(pr.priority_rank ?? 50),
      studentPinned: Number(pr.student_pinned) === 1,
      educatorNote: String(pr.educator_note || ""),
    });
  }

  const academics = (
    db
      .prepare("SELECT * FROM academics WHERE student_id = ? ORDER BY recorded_at ASC")
      .all(student.id) as Record<string, unknown>[]
  ).map((r) => mapAcademicRow(r, student));

  const learningPath = evaluateLearningPath({
    topics,
    progressOverrides,
    academics,
    diagnostics: diagnosticAttempts,
    cards,
    errorJournal,
  });

  return {
    notes,
    cards,
    retentionAnalytics,
    learningPath,
    diagnosticAttempts,
    calibrationSummary,
    errorJournal,
    errorPatterns,
  };
}
