import type { CurriculumSystem, SupportedLanguage } from "../../src/types/prowessify.ts";

export type InferenceProviderKind =
  | "vllm"
  | "tgi"
  | "ollama"
  | "llamacpp"
  | "gemini_hosted"
  | "local_hybrid"
  | "test_adapter";

export type ExecutionMode =
  | "open_weight_http"
  | "hosted_gemini_api"
  | "local_deterministic_hybrid"
  | "test_adapter";

export type ReasoningClassification =
  | "correct_valid_reasoning"
  | "correct_flawed_or_lucky"
  | "incorrect_partial_valid"
  | "conceptual_misconception"
  | "arithmetic_or_execution_slip"
  | "valid_alternative_method";

export type CognitiveDomain =
  | "mathematical_reasoning"
  | "critical_thinking"
  | "problem_solving"
  | "reading_comprehension"
  | "writing"
  | "scientific_reasoning"
  | "argument_construction"
  | "evidence_evaluation"
  | "conceptual_understanding"
  | "application";

export type ModelRegistryStatus = "registered" | "staged" | "active" | "canary" | "archived";

export type DatasetComplianceClass =
  | "training_eligible_commercial"
  | "rag_reference_noncommercial_only"
  | "excluded";

export type DatasetRegistryStatus = "pending" | "curated" | "approved" | "quarantined";

export type TrainingJobMethod = "sft" | "lora" | "qlora" | "dpo";
export type TrainingJobStatus = "queued" | "ready_for_gpu" | "completed" | "failed" | "promoted";

export interface InferenceConfig {
  provider: InferenceProviderKind;
  inferenceUrl: string;
  sttUrl: string;
  embeddingsUrl: string;
  modelId: string;
  edgeModelId: string;
  apiKey: string;
  timeoutMs: number;
  maxRetries: number;
  temperature: number;
  maxTokens: number;
  circuitBreakerFailureThreshold: number;
  circuitBreakerCooldownMs: number;
}

export interface InferenceMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface InferenceRequest {
  taskType:
    | "tutor_chat"
    | "reasoning_eval"
    | "holistic_analysis"
    | "academic_insights"
    | "concept_explain"
    | "question_gen"
    | "career_pathways"
    | "career_simulation"
    | "newsletter"
    | "translate"
    | "educator_assist"
    | "rag_synthesis"
    | "search_grounding";
  messages: InferenceMessage[];
  modelOverride?: string;
  expectJson?: boolean;
  maxTokens?: number;
  temperature?: number;
  requireExternalAdapter?: boolean;
}

export interface InferenceResponse {
  text: string;
  modelUsed: string;
  provider: InferenceProviderKind;
  executionMode: ExecutionMode;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costEstimateUsd: number;
  schemaValid: boolean;
  limitationNote?: string;
}

export interface CurriculumFactSnippet {
  chunkId: string;
  documentId: string;
  title: string;
  curriculum: CurriculumSystem | "General";
  subject: string;
  topicKey: string;
  gradeBand: string;
  sourceUrl: string;
  license: string;
  verified: boolean;
  score: number;
  snippet: string;
  label: "[Retrieved Curriculum Fact]";
}

export interface StudentKnowledgeState {
  studentId: string;
  topicKey: string;
  subject: string;
  curriculum: string;
  pKnow: number;
  pTransit: number;
  pSlip: number;
  pGuess: number;
  halfLifeDays: number;
  retentionEstimate: number;
  attemptsCount: number;
  masteryLabel: "Insufficient Evidence" | "Emerging" | "Developing" | "Proficient" | "Mastered";
  evidenceSources: string[];
  updatedAt: string;
}

export interface ReasoningEvaluationRequest {
  studentId?: string;
  domain: CognitiveDomain;
  subject?: string;
  curriculum?: CurriculumSystem | "General";
  promptOrTask: string;
  studentWork: string;
  referenceAnswer?: string;
  acceptedMethods?: string[];
  language?: SupportedLanguage;
  persist?: boolean;
}

export interface ReasoningEvaluationResult {
  id: string;
  studentId: string;
  domain: CognitiveDomain;
  promptOrTask: string;
  studentWork: string;
  answerStatus: "correct" | "partially_correct" | "incorrect" | "unverified";
  reasoningClassification: ReasoningClassification;
  masteryScore: number;
  confidence: number;
  strengths: string[];
  gapsAndMisconceptions: string[];
  nextLearningRecommendation: string;
  evidenceCitations: string[];
  aiGenerated: boolean;
  executionMode: ExecutionMode;
  modelVersion: string;
  limitationNote?: string;
  challengeStatus: "none" | "challenged" | "upheld" | "overridden";
  challengeReason?: string;
  educatorOverride?: {
    overrideClassification?: ReasoningClassification;
    overrideMasteryScore?: number;
    reviewerNotes?: string;
    reviewedByUid?: string;
    reviewedAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface RegisteredAiModel {
  id: string;
  family: string;
  version: string;
  parameterCount: string;
  tier: "edge" | "fast" | "mid" | "primary" | "auxiliary";
  provider: InferenceProviderKind;
  license: string;
  status: ModelRegistryStatus;
  canaryPct: number;
  deploymentRole: string;
  config: Record<string, unknown>;
  evalSummary: Record<string, unknown>;
  updatedAt: string;
}

export interface RegisteredDataset {
  id: string;
  name: string;
  category: string;
  sourceUrl: string;
  license: string;
  complianceClass: DatasetComplianceClass;
  commercialTrainingAllowed: boolean;
  attributionRequired: boolean;
  splitPolicy: string;
  version: string;
  status: DatasetRegistryStatus;
  recordCount: number;
  trainCount: number;
  evalCount: number;
  qualityScore: number;
  provenance: Record<string, unknown>;
  updatedAt: string;
}

export interface TrainingJobRecord {
  id: string;
  baseModel: string;
  method: TrainingJobMethod;
  datasetVersion: string;
  hyperparams: Record<string, unknown>;
  status: TrainingJobStatus;
  baselineMetrics: Record<string, unknown>;
  evalMetrics: Record<string, unknown>;
  promotedModelId: string;
  notes: string;
  createdAt: string;
}

export interface EvalRunRecord {
  id: string;
  modelVersion: string;
  suiteName: string;
  overallScorePct: number;
  reasoningPct: number;
  pedagogicalPct: number;
  hallucinationRatePct: number;
  calibrationError: number;
  adversarialPassPct: number;
  gatePassed: boolean;
  details: Record<string, unknown>;
  createdAt: string;
}
