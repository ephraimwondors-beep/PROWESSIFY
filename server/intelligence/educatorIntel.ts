import { db, clip } from "../db.ts";
import { enforceNonClinicalLanguage } from "../ai.ts";
import { invokeOpenWeightModel } from "./modelClient.ts";
import type { UserAccount } from "../../src/types/prowessify.ts";

export interface InstitutionMisconceptionCluster {
  classification: string;
  domain: string;
  count: number;
  sampleMisconception: string;
  suggestedIntervention: string;
}

export function buildInstitutionClassAnalytics(user: UserAccount): {
  institutionId: string;
  studentsCount: number;
  evaluationsAnalyzed: number;
  misconceptionClusters: InstitutionMisconceptionCluster[];
  differentiatedGroups: Array<{
    groupName: string;
    criterion: string;
    studentCount: number;
    recommendedInstruction: string;
    aiGenerated: true;
  }>;
  advisoryNotice: string;
} {
  const instId = user.institutionId || "";
  if (!instId && user.role !== "platform_owner") {
    return {
      institutionId: "",
      studentsCount: 0,
      evaluationsAnalyzed: 0,
      misconceptionClusters: [],
      differentiatedGroups: [],
      advisoryNotice:
        "Verified institutional affiliation is required to aggregate class-level misconception patterns.",
    };
  }

  const students = instId
    ? (db
        .prepare("SELECT id, full_name, learning_style FROM students WHERE institution_id = ?")
        .all(instId) as Array<Record<string, unknown>>)
    : (db
        .prepare("SELECT id, full_name, learning_style FROM students LIMIT 100")
        .all() as Array<Record<string, unknown>>);

  const studentIds = students.map((s) => String(s.id));
  if (studentIds.length === 0) {
    return {
      institutionId: instId,
      studentsCount: 0,
      evaluationsAnalyzed: 0,
      misconceptionClusters: [],
      differentiatedGroups: [],
      advisoryNotice: "No students assigned to this institution scope yet.",
    };
  }

  const placeholders = studentIds.map(() => "?").join(",");
  const evalRows = db
    .prepare(
      `SELECT domain, reasoning_classification, mastery_score, gaps_and_misconceptions_json
       FROM ai_reasoning_evaluations
       WHERE student_id IN (${placeholders})
       ORDER BY created_at DESC LIMIT 200`
    )
    .all(...studentIds) as Array<Record<string, unknown>>;

  const clusterMap = new Map<string, { domain: string; classification: string; count: number; sample: string }>();
  for (const r of evalRows) {
    const cls = String(r.reasoning_classification || "");
    if (cls === "correct_valid_reasoning" || cls === "valid_alternative_method") continue;
    const dom = String(r.domain || "");
    const key = `${dom}::${cls}`;
    let sample = "Conceptual or execution gap detected.";
    try {
      const gaps = JSON.parse(String(r.gaps_and_misconceptions_json || "[]")) as string[];
      if (gaps[0]) sample = gaps[0];
    } catch {
      // keep default sample
    }
    const existing = clusterMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      clusterMap.set(key, { domain: dom, classification: cls, count: 1, sample });
    }
  }

  const misconceptionClusters: InstitutionMisconceptionCluster[] = Array.from(clusterMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((c) => ({
      classification: c.classification,
      domain: c.domain,
      count: c.count,
      sampleMisconception: c.sample,
      suggestedIntervention:
        c.classification === "arithmetic_or_execution_slip"
          ? "Run 10-minute back-substitution & unit-verification warm-up before timed practice."
          : "Re-teach core mental model with counter-examples before assigning drill sheets.",
    }));

  // Group counts using reasoning scores (never revealing student PII externally)
  const lowFoundations = evalRows.filter((r) => Number(r.mastery_score) < 55).length;
  const slipGroup = evalRows.filter((r) => r.reasoning_classification === "arithmetic_or_execution_slip").length;
  const stretchGroup = evalRows.filter((r) => Number(r.mastery_score) >= 82).length;

  const differentiatedGroups = [
    {
      groupName: "Conceptual Scaffolding Group [AI Draft]",
      criterion: "Reasoning mastery < 55% or conceptual misconceptions",
      studentCount: lowFoundations,
      recommendedInstruction: "Visual mental models + guided worked examples with Socratic checkpoints.",
      aiGenerated: true as const,
    },
    {
      groupName: "Execution & Precision Check Group [AI Draft]",
      criterion: "Sound method with arithmetic or step slips",
      studentCount: slipGroup,
      recommendedInstruction: "Structured step-by-step verification checklists & estimation bounds.",
      aiGenerated: true as const,
    },
    {
      groupName: "Extension & Alternative Proofs Group [AI Draft]",
      criterion: "Mastery >= 82% or valid alternative methods",
      studentCount: stretchGroup,
      recommendedInstruction: "Open-ended multi-step synthesis & peer explanation coaching.",
      aiGenerated: true as const,
    },
  ];

  return {
    institutionId: instId,
    studentsCount: students.length,
    evaluationsAnalyzed: evalRows.length,
    misconceptionClusters,
    differentiatedGroups,
    advisoryNotice:
      "AI-assisted draft class synthesis (aiGenerated=true). Verified educator review is required before instructional grouping.",
  };
}

export async function draftEducatorAssessmentRubric(params: {
  subject: string;
  curriculum: string;
  topic: string;
  gradeBand: string;
}): Promise<{
  title: string;
  criteria: Array<{ criterion: string; exceeding: string; meeting: string; developing: string }>;
  samplePrompt: string;
  aiGenerated: true;
  requiresEducatorApproval: true;
  modelUsed: string;
}> {
  const infResponse = await invokeOpenWeightModel({
    taskType: "educator_assist",
    expectJson: true,
    messages: [
      {
        role: "system",
        content:
          "You are PROWESSIFY Intelligence's Educator Assessment Architect. Output strictly JSON: { \"title\": string, \"samplePrompt\": string, \"criteria\": [{ \"criterion\": string, \"exceeding\": string, \"meeting\": string, \"developing\": string }] }.",
      },
      {
        role: "user",
        content: `Draft a 3-tier rubric and reasoning prompt for ${params.curriculum} (${params.gradeBand}) on ${params.subject} — ${params.topic}.`,
      },
    ],
  }).catch(() => null);

  if (infResponse) {
    const parsed = enforceNonClinicalLanguage(JSON.parse(infResponse.text) as Record<string, unknown>);
    if (Array.isArray(parsed.criteria) && parsed.criteria.length > 0) {
      return {
        title: clip(String(parsed.title || `${params.topic} Rubric`), 160),
        samplePrompt: clip(String(parsed.samplePrompt || ""), 500),
        criteria: parsed.criteria.slice(0, 4).map((c: unknown) => {
          const obj = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
          return {
            criterion: clip(String(obj.criterion || "Reasoning Process"), 120),
            exceeding: clip(String(obj.exceeding || ""), 220),
            meeting: clip(String(obj.meeting || ""), 220),
            developing: clip(String(obj.developing || ""), 220),
          };
        }),
        aiGenerated: true,
        requiresEducatorApproval: true,
        modelUsed: infResponse.modelUsed,
      };
    }
  }

  return {
    title: `${params.curriculum} ${params.subject}: ${params.topic} Reasoning Rubric [AI Draft]`,
    samplePrompt: `Solve a multi-step problem in ${params.topic}, state any underlying assumptions, show every intermediate step clearly, and verify units or boundary checks.`,
    criteria: [
      {
        criterion: "Problem Framing & Assumptions",
        exceeding: "Explicitly identifies all constraints, edge conditions, and unstated assumptions.",
        meeting: "Correctly identifies main variables and constraints.",
        developing: "Attempts framing but omits key constraints or assumptions.",
      },
      {
        criterion: "Methodological Reasoning Chain",
        exceeding: "Executes valid step-by-step logic or valid alternative proof seamlessly.",
        meeting: "Applies appropriate method with minor execution slips.",
        developing: "Contains conceptual rule errors or unverified jumps.",
      },
      {
        criterion: "Verification & Reflection",
        exceeding: "Independently validates outcome using estimation or back-substitution.",
        meeting: "Checks final answer units and reasonableness.",
        developing: "Leaves final claim unverified.",
      },
    ],
    aiGenerated: true,
    requiresEducatorApproval: true,
    modelUsed: "prowessify-local-hybrid-v1",
  };
}
