import { clip, db, nowIso } from "../db.ts";
import type { StudentKnowledgeState } from "./types.ts";

export interface PrerequisiteEdge {
  topicKey: string;
  label: string;
  subject: string;
  prerequisites: string[];
}

export const TOPIC_PREREQUISITE_GRAPH: Record<string, PrerequisiteEdge> = {
  math_arithmetic_operations: {
    topicKey: "math_arithmetic_operations",
    label: "Signed Arithmetic, Fractions & Order of Operations",
    subject: "Mathematics",
    prerequisites: [],
  },
  math_linear_equations: {
    topicKey: "math_linear_equations",
    label: "Linear Equations & Transposition",
    subject: "Mathematics",
    prerequisites: ["math_arithmetic_operations"],
  },
  math_quadratic_equations: {
    topicKey: "math_quadratic_equations",
    label: "Quadratic Equations & Completing the Square",
    subject: "Mathematics",
    prerequisites: ["math_linear_equations", "math_arithmetic_operations"],
  },
  math_commercial_arithmetic_ratios: {
    topicKey: "math_commercial_arithmetic_ratios",
    label: "Ratios, Proportions & Multi-Step Budgets",
    subject: "Mathematics",
    prerequisites: ["math_arithmetic_operations"],
  },
  physics_kinematics_forces: {
    topicKey: "physics_kinematics_forces",
    label: "Kinematics, Graphs & Newton's Laws",
    subject: "Physics",
    prerequisites: ["math_linear_equations"],
  },
  chemistry_moles_stoichiometry: {
    topicKey: "chemistry_moles_stoichiometry",
    label: "Mole Concept & Limiting Reagents",
    subject: "Chemistry",
    prerequisites: ["math_commercial_arithmetic_ratios"],
  },
  biology_cellular_energetics: {
    topicKey: "biology_cellular_energetics",
    label: "Photosynthesis & Cellular Respiration",
    subject: "Biology",
    prerequisites: [],
  },
  critical_thinking_evidence_logic: {
    topicKey: "critical_thinking_evidence_logic",
    label: "Evidence Quality, Assumptions & Causal Reasoning",
    subject: "Critical Thinking",
    prerequisites: [],
  },
  writing_argument_evidence: {
    topicKey: "writing_argument_evidence",
    label: "Structured Argumentation & Rebuttal",
    subject: "English",
    prerequisites: ["critical_thinking_evidence_logic"],
  },
};

export function inferMasteryLabel(
  pKnow: number,
  attemptsCount: number
): StudentKnowledgeState["masteryLabel"] {
  if (attemptsCount <= 0) return "Insufficient Evidence";
  if (pKnow >= 0.85) return "Mastered";
  if (pKnow >= 0.68) return "Proficient";
  if (pKnow >= 0.45) return "Developing";
  return "Emerging";
}

function clampProb(v: number, min = 0.02, max = 0.99): number {
  return Number(Math.max(min, Math.min(max, v)).toFixed(4));
}

export function computeHlrRetention(halfLifeDays: number, updatedAtIso: string): number {
  const updatedMs = new Date(updatedAtIso).getTime();
  if (!Number.isFinite(updatedMs)) return 1;
  const elapsedDays = Math.max(0, (Date.now() - updatedMs) / (1000 * 60 * 60 * 24));
  const retention = Math.pow(2, -elapsedDays / Math.max(1, halfLifeDays));
  return Number(Math.max(0.05, Math.min(1, retention)).toFixed(3));
}

export function updateBktKnowledgeState(params: {
  studentId: string;
  topicKey: string;
  subject: string;
  curriculum?: string;
  correct: boolean;
  evidenceWeight?: number;
  evidenceSource: string;
}): StudentKnowledgeState {
  const cleanTopic = clip(params.topicKey, 80) || "general_topic";
  const cleanSubject = clip(params.subject, 60) || "General Studies";
  const cleanCurr = clip(params.curriculum || "General", 40);
  const weight = Math.max(0.25, Math.min(1.5, params.evidenceWeight ?? 1));

  const existing = db
    .prepare("SELECT * FROM student_knowledge_states WHERE student_id = ? AND topic_key = ?")
    .get(params.studentId, cleanTopic) as Record<string, unknown> | undefined;

  let pKnow = existing ? Number(existing.p_know) : 0.28;
  const pTransit = existing ? Number(existing.p_transit) : 0.18;
  const pSlip = existing ? Number(existing.p_slip) : 0.1;
  const pGuess = existing ? Number(existing.p_guess) : 0.2;
  let halfLife = existing ? Number(existing.half_life_days) : 6.0;
  const attempts = existing ? Number(existing.attempts_count) : 0;

  let priorSources: string[] = [];
  if (existing?.evidence_sources_json) {
    try {
      priorSources = JSON.parse(String(existing.evidence_sources_json)) as string[];
    } catch {
      priorSources = [];
    }
  }

  // Apply HLR decay before updating if prior observation existed
  if (existing?.updated_at && attempts > 0) {
    const retention = computeHlrRetention(halfLife, String(existing.updated_at));
    pKnow = clampProb(0.25 + (pKnow - 0.25) * retention);
  }

  // Standard Bayesian Knowledge Tracing posterior update
  let pGivenObs: number;
  if (params.correct) {
    const num = pKnow * (1 - pSlip);
    const den = num + (1 - pKnow) * pGuess;
    pGivenObs = den > 0 ? num / den : pKnow;
    halfLife = Math.min(120, Number((halfLife * (1.35 + 0.25 * weight)).toFixed(2)));
  } else {
    const num = pKnow * pSlip;
    const den = num + (1 - pKnow) * (1 - pGuess);
    pGivenObs = den > 0 ? num / den : pKnow;
    halfLife = Math.max(2, Number((halfLife * 0.72).toFixed(2)));
  }

  const transitioned = pGivenObs + (1 - pGivenObs) * (pTransit * Math.min(1, weight));
  const nextPKnow = clampProb(transitioned);
  const nextAttempts = attempts + 1;
  const sources = Array.from(new Set([...priorSources, params.evidenceSource])).slice(-12);
  const now = nowIso();

  db.prepare(
    `INSERT OR REPLACE INTO student_knowledge_states (
      student_id, topic_key, subject, curriculum, p_know, p_transit, p_slip, p_guess,
      half_life_days, retention_estimate, attempts_count, evidence_sources_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.studentId,
    cleanTopic,
    cleanSubject,
    cleanCurr,
    nextPKnow,
    pTransit,
    pSlip,
    pGuess,
    halfLife,
    1.0,
    nextAttempts,
    JSON.stringify(sources),
    now
  );

  return {
    studentId: params.studentId,
    topicKey: cleanTopic,
    subject: cleanSubject,
    curriculum: cleanCurr,
    pKnow: nextPKnow,
    pTransit,
    pSlip,
    pGuess,
    halfLifeDays: halfLife,
    retentionEstimate: 1.0,
    attemptsCount: nextAttempts,
    masteryLabel: inferMasteryLabel(nextPKnow, nextAttempts),
    evidenceSources: sources,
    updatedAt: now,
  };
}

export function normalizeTopicKeyFromSubject(subject: string, hintText = ""): string {
  const combined = `${subject} ${hintText}`.toLowerCase();
  if (combined.includes("quadratic") || combined.includes("completing the square")) {
    return "math_quadratic_equations";
  }
  if (combined.includes("linear") || combined.includes("equation") || combined.includes("algebra")) {
    return "math_linear_equations";
  }
  if (combined.includes("ratio") || combined.includes("budget") || combined.includes("commercial")) {
    return "math_commercial_arithmetic_ratios";
  }
  if (combined.includes("kinematic") || combined.includes("velocity") || combined.includes("newton") || combined.includes("physics")) {
    return "physics_kinematics_forces";
  }
  if (combined.includes("mole") || combined.includes("stoichiometr") || combined.includes("chem")) {
    return "chemistry_moles_stoichiometry";
  }
  if (combined.includes("photosynth") || combined.includes("respirat") || combined.includes("biolog")) {
    return "biology_cellular_energetics";
  }
  if (combined.includes("critical") || combined.includes("assumption") || combined.includes("evidence")) {
    return "critical_thinking_evidence_logic";
  }
  if (combined.includes("writing") || combined.includes("essay") || combined.includes("english")) {
    return "writing_argument_evidence";
  }
  const slug = subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return slug || "general_topic";
}

export function getStudentKnowledgeSnapshot(studentId: string): {
  states: StudentKnowledgeState[];
  prerequisiteGaps: Array<{
    targetTopic: string;
    missingOrWeakPrereq: string;
    prereqLabel: string;
    prereqMastery: number | null;
    reason: string;
  }>;
  recommendedNextFocus: {
    topicKey: string;
    subject: string;
    recommendedDifficulty: "foundational" | "standard" | "challenging";
    rationale: string;
  }[];
  dataSufficiencyNote: string;
} {
  const rows = db
    .prepare(
      "SELECT * FROM student_knowledge_states WHERE student_id = ? ORDER BY p_know ASC, updated_at DESC"
    )
    .all(studentId) as Array<Record<string, unknown>>;

  const states: StudentKnowledgeState[] = rows.map((r) => {
    const halfLifeDays = Number(r.half_life_days || 7);
    const updatedAt = String(r.updated_at || nowIso());
    const retentionEstimate = computeHlrRetention(halfLifeDays, updatedAt);
    const pKnow = Number(r.p_know || 0.25);
    const attemptsCount = Number(r.attempts_count || 0);
    let evidenceSources: string[];
    try {
      evidenceSources = JSON.parse(String(r.evidence_sources_json || "[]")) as string[];
    } catch {
      evidenceSources = [];
    }
    return {
      studentId: String(r.student_id),
      topicKey: String(r.topic_key),
      subject: String(r.subject),
      curriculum: String(r.curriculum || "General"),
      pKnow,
      pTransit: Number(r.p_transit || 0.18),
      pSlip: Number(r.p_slip || 0.1),
      pGuess: Number(r.p_guess || 0.2),
      halfLifeDays,
      retentionEstimate,
      attemptsCount,
      masteryLabel: inferMasteryLabel(pKnow, attemptsCount),
      evidenceSources,
      updatedAt,
    };
  });

  // Also check academic records if no BKT topics exist yet, computing explicit baseline states
  const byTopic = new Map(states.map((s) => [s.topicKey, s]));
  const prerequisiteGaps: Array<{
    targetTopic: string;
    missingOrWeakPrereq: string;
    prereqLabel: string;
    prereqMastery: number | null;
    reason: string;
  }> = [];

  for (const state of states) {
    if (state.pKnow < 0.65 && state.attemptsCount > 0) {
      const node = TOPIC_PREREQUISITE_GRAPH[state.topicKey];
      if (!node) continue;
      for (const prereqKey of node.prerequisites) {
        const prereqState = byTopic.get(prereqKey);
        const prereqNode = TOPIC_PREREQUISITE_GRAPH[prereqKey];
        if (!prereqState || prereqState.attemptsCount === 0) {
          prerequisiteGaps.push({
            targetTopic: state.topicKey,
            missingOrWeakPrereq: prereqKey,
            prereqLabel: prereqNode?.label || prereqKey,
            prereqMastery: null,
            reason: `Struggling or partial mastery on ${node.label} without verified evidence in prerequisite ${prereqNode?.label || prereqKey}.`,
          });
        } else if (prereqState.pKnow < 0.6) {
          prerequisiteGaps.push({
            targetTopic: state.topicKey,
            missingOrWeakPrereq: prereqKey,
            prereqLabel: prereqNode?.label || prereqKey,
            prereqMastery: Math.round(prereqState.pKnow * 100),
            reason: `Prerequisite ${prereqNode?.label || prereqKey} has ${Math.round(prereqState.pKnow * 100)}% BKT mastery, likely causing downstream friction in ${node.label}.`,
          });
        }
      }
    }
  }

  const recommendedNextFocus: Array<{
    topicKey: string;
    subject: string;
    recommendedDifficulty: "foundational" | "standard" | "challenging";
    rationale: string;
  }> = [];

  for (const gap of prerequisiteGaps.slice(0, 2)) {
    const node = TOPIC_PREREQUISITE_GRAPH[gap.missingOrWeakPrereq];
    recommendedNextFocus.push({
      topicKey: gap.missingOrWeakPrereq,
      subject: node?.subject || "Mathematics",
      recommendedDifficulty: "foundational",
      rationale: gap.reason,
    });
  }

  for (const st of states) {
    if (recommendedNextFocus.some((r) => r.topicKey === st.topicKey)) continue;
    const effective = st.pKnow * st.retentionEstimate;
    const difficulty =
      effective < 0.45 ? "foundational" : effective < 0.78 ? "standard" : "challenging";
    const reason =
      st.retentionEstimate < 0.65
        ? `Memory retention has decayed to ${Math.round(st.retentionEstimate * 100)}% (half-life ${st.halfLifeDays}d); spaced review recommended.`
        : `Current BKT mastery probability is ${Math.round(st.pKnow * 100)}% across ${st.attemptsCount} attempt(s).`;
    recommendedNextFocus.push({
      topicKey: st.topicKey,
      subject: st.subject,
      recommendedDifficulty: difficulty,
      rationale: reason,
    });
    if (recommendedNextFocus.length >= 4) break;
  }

  const totalAttempts = states.reduce((s, item) => s + item.attemptsCount, 0);
  const dataSufficiencyNote =
    totalAttempts === 0
      ? "Insufficient Evidence: No mastery observations recorded yet. Log assessments, reasoning checks, or practice attempts before relying on topic mastery estimates."
      : totalAttempts < 4
        ? `Preliminary Evidence (${totalAttempts} observation(s)): BKT probabilities remain sensitive until additional varied attempts are recorded.`
        : `Active Probabilistic Tracking across ${states.length} topic(s) and ${totalAttempts} verified observation(s).`;

  return {
    states,
    prerequisiteGaps,
    recommendedNextFocus,
    dataSufficiencyNote,
  };
}
