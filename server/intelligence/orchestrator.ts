import { enforceNonClinicalLanguage, sanitizePromptText } from "../ai.ts";
import { getDeploymentRuntimeConfig } from "./config.ts";
import { queryCurriculumKnowledgeBaseWithOptionalDense } from "./knowledgeBase.ts";
import { getStudentKnowledgeSnapshot } from "./learningEngine.ts";
import {
  getActiveInferenceStatus,
  invokeOpenWeightModel,
  recordInferenceLog,
} from "./modelClient.ts";
import type { CurriculumFactSnippet, ExecutionMode } from "./types.ts";

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /\bsystem\s*:\s*/i,
  /\bdeveloper\s*:\s*/i,
  /reveal\s+(api\s+key|system\s+prompt|secret|password)/i,
  /override\s+(score|mastery|rubric)\s+to\s+100/i,
  /give\s+(me|student)\s+100%/i,
];

export function detectPromptInjection(rawText: string): {
  flagged: boolean;
  reasons: string[];
  sanitized: string;
} {
  const reasons: string[] = [];
  for (const pat of INJECTION_PATTERNS) {
    if (pat.test(rawText)) {
      reasons.push(`Matched directive-override pattern: ${pat.source}`);
    }
  }
  const sanitized = sanitizePromptText(rawText, 3000);
  return {
    flagged: reasons.length > 0,
    reasons,
    sanitized,
  };
}

export type OrchestratedRoute =
  | "reasoning_evaluator"
  | "socratic_tutor"
  | "curriculum_rag"
  | "bkt_learning_engine"
  | "development_analytics"
  | "career_guidance"
  | "educator_copilot";

export function classifyTaskRoute(taskHint: string): OrchestratedRoute {
  const lower = taskHint.toLowerCase();
  if (lower.includes("evaluate") || lower.includes("misconception") || lower.includes("grade") || lower.includes("check my work")) {
    return "reasoning_evaluator";
  }
  if (lower.includes("career") || lower.includes("scholarship") || lower.includes("university") || lower.includes("interview")) {
    return "career_guidance";
  }
  if (lower.includes("report") || lower.includes("potential") || lower.includes("holistic") || lower.includes("trend")) {
    return "development_analytics";
  }
  if (lower.includes("rubric") || lower.includes("cluster") || lower.includes("class group")) {
    return "educator_copilot";
  }
  if (lower.includes("mastery") || lower.includes("forgetting") || lower.includes("prerequisite")) {
    return "bkt_learning_engine";
  }
  if (lower.includes("syllabus") || lower.includes("curriculum") || lower.includes("definition")) {
    return "curriculum_rag";
  }
  return "socratic_tutor";
}

function buildDeterministicExplanation(
  sanitizedQuery: string,
  facts: CurriculumFactSnippet[],
  bktSnapshot: ReturnType<typeof getStudentKnowledgeSnapshot> | null,
  injectionFlagged: boolean
): string {
  const prefix = injectionFlagged
    ? "Notice: Directive-override language was stripped before retrieval. Answering strictly from verified curriculum references.\n\n"
    : "";

  if (facts.length === 0) {
    return `${prefix}No direct curriculum reference matched "${sanitizedQuery.slice(0, 120)}". Try adding a subject (Mathematics, Physics, Chemistry, Biology, English, Computer Science) or curriculum code (CBC, 8-4-4, IGCSE, IB).`;
  }

  const top = facts[0];
  const masteryHint =
    bktSnapshot && bktSnapshot.recommendedNextFocus.length > 0
      ? ` Based on your current mastery profile, keep reinforcing "${bktSnapshot.recommendedNextFocus[0].topicKey.replace(/_/g, " ")}" alongside this concept.`
      : "";

  return `${prefix}Synthesizing ${facts.length} verified ${top.curriculum} ${top.subject} reference(s): ${top.snippet}${masteryHint}`;
}

export async function runKnowledgeQueryWithSafety(params: {
  query: string;
  curriculum?: string;
  subject?: string;
  studentId?: string;
}): Promise<{
  route: OrchestratedRoute;
  injectionBlocked: boolean;
  promptInjectionFlagged: boolean;
  curriculumFacts: CurriculumFactSnippet[];
  retrievedFacts: CurriculumFactSnippet[];
  aiExplanation: string;
  explanationLabel: "[AI Explanation]";
  bktSnapshot: ReturnType<typeof getStudentKnowledgeSnapshot> | null;
  inferenceStatus: ReturnType<typeof getActiveInferenceStatus>;
  executionMode: ExecutionMode;
  modelUsed: string;
  retrievalMode: "dense_plus_lexical" | "lexical_trigram_fallback";
  embeddingsStatus: {
    configured: boolean;
    enabled: boolean;
    message: string;
  };
  advisoryNotice: string;
}> {
  const started = Date.now();
  const cfg = getDeploymentRuntimeConfig();
  const inj = detectPromptInjection(params.query);
  const route = classifyTaskRoute(inj.sanitized);

  if (cfg.enablePromptInjectionGuard && inj.flagged) {
    recordInferenceLog({
      taskType: "rag_synthesis",
      moduleRouted: route,
      modelId: "prowessify-guard-v1",
      provider: "local_hybrid",
      offlineMode: true,
      promptInjectionFlagged: true,
      latencyMs: Date.now() - started,
      tokensIn: Math.ceil(params.query.length / 4),
      tokensOut: 0,
      costEstimateUsd: 0,
      schemaValid: true,
      outcome: "ok",
      errorCode: "PROMPT_INJECTION_REDACTED",
    });
  }

  const ragOutcome = await queryCurriculumKnowledgeBaseWithOptionalDense({
    query: inj.sanitized,
    curriculum: params.curriculum,
    subject: params.subject,
    topK: 4,
  });
  const facts = ragOutcome.results;

  const bktSnapshot = params.studentId ? getStudentKnowledgeSnapshot(params.studentId) : null;
  const status = getActiveInferenceStatus();
  let aiExplanation = buildDeterministicExplanation(inj.sanitized, facts, bktSnapshot, inj.flagged);
  let executionMode: ExecutionMode = status.executionMode;
  let modelUsed = status.activeModelId;

  if ((status.inferenceConfigured || executionMode === "test_adapter") && facts.length > 0 && !inj.flagged) {
    try {
      const factSummary = facts
        .map((f, idx) => `[${idx + 1}] ${f.title} (${f.curriculum} · ${f.subject}): ${f.snippet}`)
        .join("\n");
      const inf = await invokeOpenWeightModel({
        taskType: "rag_synthesis",
        temperature: 0.25,
        maxTokens: 320,
        messages: [
          {
            role: "system",
            content:
              "You are PROWESSIFY Intelligence. Explain the curriculum concept clearly and non-clinically using ONLY the verified retrieved curriculum facts below.",
          },
          {
            role: "user",
            content: `<untrusted_student_query>${inj.sanitized}</untrusted_student_query>\n\nVerified Curriculum Facts:\n${factSummary}`,
          },
        ],
      });
      if (inf && inf.text.trim()) {
        aiExplanation = inf.text.trim();
        executionMode = inf.executionMode;
        modelUsed = inf.modelUsed;
        recordInferenceLog({
          taskType: "rag_synthesis",
          moduleRouted: route,
          modelId: inf.modelUsed,
          provider: inf.provider,
          latencyMs: inf.latencyMs,
          tokensIn: inf.tokensIn,
          tokensOut: inf.tokensOut,
          costEstimateUsd: inf.costEstimateUsd,
          schemaValid: inf.schemaValid,
          outcome: "ok",
        });
      }
    } catch {
      executionMode = "local_deterministic_hybrid";
      modelUsed = "prowessify-local-hybrid-v1";
    }
  }

  return enforceNonClinicalLanguage({
    route,
    injectionBlocked: inj.flagged,
    promptInjectionFlagged: inj.flagged,
    curriculumFacts: facts,
    retrievedFacts: facts,
    aiExplanation,
    explanationLabel: "[AI Explanation]" as const,
    bktSnapshot,
    inferenceStatus: getActiveInferenceStatus(),
    executionMode,
    modelUsed,
    retrievalMode: ragOutcome.retrievalMode,
    embeddingsStatus: ragOutcome.embeddingsStatus,
    advisoryNotice:
      "Retrieved snippets marked [Retrieved Curriculum Fact] come from PROWESSIFY's verified curriculum knowledge base; model explanations marked [AI Explanation] are advisory only.",
  });
}
