import type { Express, Response } from "express";
import { clip, db, insertAuditLog, nowIso } from "./db.ts";
import { loadAuthorizedStudentContext } from "./ai.ts";
import {
  canMutateStudentRecords,
  canUserAccessStudent,
  consumeRateLimit,
  getStudentById,
  hasGrantedParentalConsent,
  isVerifiedEducatorForStudent,
  rejectGuestMutation,
  requireAuth,
  requireDeveloperAuth,
  requireVerifiedEmail,
  type AuthedRequest,
} from "./security.ts";
import {
  getGuestKnowledgeSnapshot,
  GUEST_SAMPLE_REASONING_EVALUATIONS,
  GUEST_SAMPLE_STUDENT_ID,
} from "./guestSample.ts";
import {
  getDeploymentRuntimeConfig,
  getRawConfiguredServiceUrls,
  PROWESSIFY_MODEL_CATALOG,
  saveDeploymentRuntimeConfig,
} from "./intelligence/config.ts";
import {
  getActiveInferenceStatus,
  probeAllServicesHealth,
  probeInferenceHealth,
  probeOptionalServiceHealth,
  resetInferenceCircuitBreaker,
} from "./intelligence/modelClient.ts";
import {
  ensureSeededCurriculumKnowledgeBase,
  evaluateRetrievalBenchmark,
  generateDenseEmbeddings,
  ingestCurriculumDocument,
} from "./intelligence/knowledgeBase.ts";
import { validateEnvironmentConfiguration } from "./secrets.ts";
import { getStudentKnowledgeSnapshot } from "./intelligence/learningEngine.ts";
import {
  challengeReasoningEvaluation,
  evaluateStudentReasoning,
  mapReasoningEvaluationRow,
  overrideReasoningEvaluation,
  VALID_COGNITIVE_DOMAINS,
  VALID_REASONING_CLASSIFICATIONS,
} from "./intelligence/evaluator.ts";
import { runKnowledgeQueryWithSafety } from "./intelligence/orchestrator.ts";
import {
  buildAnonymizedTrainingExport,
  listRegisteredDatasets,
  registerOrAuditDataset,
  runPilotDatasetCurationPipeline,
  setTrainingOptInConsent,
} from "./intelligence/datasetPipeline.ts";
import {
  createTrainingJob,
  listTrainingJobs,
  promoteTrainingJobToModel,
} from "./intelligence/fineTuning.ts";
import {
  listEvaluationRuns,
  runIntelligenceEvaluationSuite,
} from "./intelligence/evalFramework.ts";
import { buildInstitutionClassAnalytics, draftEducatorAssessmentRubric } from "./intelligence/educatorIntel.ts";
import { buildOfflineCurriculumSyncPack, getOfflineEdgeManifest } from "./intelligence/offlineEdge.ts";
import type {
  CognitiveDomain,
  ModelRegistryStatus,
  ReasoningClassification,
  RegisteredAiModel,
  TrainingJobMethod,
} from "./intelligence/types.ts";

function mapModelRow(row: Record<string, unknown>): RegisteredAiModel {
  const safeJson = (raw: unknown): Record<string, unknown> => {
    try {
      return JSON.parse(String(raw || "{}")) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  return {
    id: String(row.id),
    family: String(row.family),
    version: String(row.version),
    parameterCount: String(row.parameter_count),
    tier: String(row.tier) as RegisteredAiModel["tier"],
    provider: String(row.provider) as RegisteredAiModel["provider"],
    license: String(row.license),
    status: String(row.status) as ModelRegistryStatus,
    canaryPct: Number(row.canary_pct ?? 0),
    deploymentRole: String(row.deployment_role || ""),
    config: safeJson(row.config_json),
    evalSummary: safeJson(row.eval_summary_json),
    updatedAt: String(row.updated_at),
  };
}

function enforceIntelRateLimit(uid: string, res: Response): boolean {
  const rl = consumeRateLimit({ key: `intel:${uid}`, maxAttempts: 40, windowMs: 15 * 60_000 });
  if (!rl.allowed) {
    res.status(429).json({
      error: `PROWESSIFY Intelligence rate limit reached. Wait ${rl.retryAfterSeconds}s.`,
    });
    return false;
  }
  return true;
}

export function registerIntelligenceRoutes(app: Express): void {
  ensureSeededCurriculumKnowledgeBase();

  // Public/Authenticated Engine Status & Model Catalog (Zero secret leakage)
  app.get("/api/intelligence/status", requireAuth, (_req, res) => {
    const status = getActiveInferenceStatus();
    return res.json({
      systemName: "PROWESSIFY Intelligence",
      status,
      optionalServices: status.optionalServices,
      edgeManifest: getOfflineEdgeManifest(),
      catalog: PROWESSIFY_MODEL_CATALOG,
    });
  });

  // Self-Hosted Dense Embeddings Endpoint (BAAI/bge-m3 via PROWESSIFY_EMBEDDINGS_URL)
  app.post("/api/intelligence/embeddings", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (!enforceIntelRateLimit(user.uid, res)) return;

    const rawInput = req.body?.input;
    const rawList = Array.isArray(rawInput)
      ? rawInput
      : typeof rawInput === "string"
        ? [rawInput]
        : [];
    const inputs = rawList
      .map((item) => clip(item, 2000))
      .filter(Boolean)
      .slice(0, 16);

    if (inputs.length === 0) {
      return res.status(400).json({ error: "input must be a non-empty string or array of strings." });
    }

    const result = await generateDenseEmbeddings(inputs);
    const embService = getActiveInferenceStatus().optionalServices.embeddings;
    if (result.errorCode === "EMBEDDINGS_SERVICE_UNCONFIGURED") {
      return res.status(503).json({
        error: result.message,
        code: "EMBEDDINGS_SERVICE_UNCONFIGURED",
        service: embService,
      });
    }
    if (result.errorCode === "EMBEDDINGS_SERVICE_UNAVAILABLE" || !result.embeddings) {
      return res.status(502).json({
        error: result.message,
        code: "EMBEDDINGS_SERVICE_UNAVAILABLE",
        service: embService,
      });
    }

    return res.json({
      model: result.modelUsed,
      dimensions: result.embeddings[0]?.length ?? 0,
      data: result.embeddings.map((embedding, index) => ({ index, embedding })),
      latencyMs: result.latencyMs,
    });
  });

  // Curriculum RAG + Orchestrator Route Query
  app.post("/api/intelligence/knowledge/query", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (!enforceIntelRateLimit(user.uid, res)) return;

    const query = clip(req.body?.query, 800);
    if (!query) return res.status(400).json({ error: "Search query is required." });

    const studentId = clip(req.body?.studentId, 120);
    if (studentId) {
      const st = getStudentById(studentId);
      if (!st) return res.status(404).json({ error: "Student profile not found." });
      if (!canUserAccessStudent(user, st)) {
        return res.status(403).json({ error: "Not authorized to access this student profile." });
      }
    }

    const result = await runKnowledgeQueryWithSafety({
      query,
      curriculum: clip(req.body?.curriculum, 40) || undefined,
      subject: clip(req.body?.subject, 60) || undefined,
      studentId: studentId || undefined,
    });
    return res.json(result);
  });

  // Student Bayesian Knowledge State (BKT + HLR + Prerequisite Gaps)
  app.get("/api/intelligence/students/:id/knowledge-state", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Not authorized to inspect this learner's knowledge state." });
    }
    if (user.isGuest && student.id === GUEST_SAMPLE_STUDENT_ID) {
      return res.json(getGuestKnowledgeSnapshot());
    }
    return res.json(getStudentKnowledgeSnapshot(student.id));
  });

  // List Reasoning Evaluations
  app.get("/api/intelligence/students/:id/reasoning-evaluations", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    if (user.isGuest && student.id === GUEST_SAMPLE_STUDENT_ID) {
      return res.json({ evaluations: GUEST_SAMPLE_REASONING_EVALUATIONS });
    }
    const rows = db
      .prepare("SELECT * FROM ai_reasoning_evaluations WHERE student_id = ? ORDER BY created_at DESC LIMIT 40")
      .all(student.id) as Array<Record<string, unknown>>;
    return res.json({ evaluations: rows.map(mapReasoningEvaluationRow) });
  });

  // Evaluate Student Work Across 6 Reasoning States & 10 Cognitive Domains
  app.post(
    "/api/intelligence/students/:id/evaluate-reasoning",
    requireAuth,
    requireVerifiedEmail,
    async (req: AuthedRequest, res) => {
      const user = req.authUser!;
      if (!enforceIntelRateLimit(user.uid, res)) return;

      const loaded = loadAuthorizedStudentContext(req.params.id, user, { requireConsent: true });
      if (!loaded.ok) {
        return res.status(loaded.status).json({ error: loaded.error, code: loaded.code });
      }
      const student = loaded.context.student;
      const isGuestSampleEval = Boolean(user.isGuest && student.id === GUEST_SAMPLE_STUDENT_ID);
      if (!isGuestSampleEval && !canMutateStudentRecords(user, student)) {
        return res.status(403).json({ error: "Not authorized to submit reasoning evaluations for this student." });
      }

      const body = req.body ?? {};
      const domainRaw = String(body.domain || "mathematical_reasoning") as CognitiveDomain;
      const domain = VALID_COGNITIVE_DOMAINS.has(domainRaw)
        ? domainRaw
        : "conceptual_understanding";
      const promptOrTask = clip(body.promptOrTask, 1500);
      const studentWork = clip(body.studentWork, 3000);
      if (!promptOrTask || !studentWork) {
        return res.status(400).json({ error: "Both promptOrTask and studentWork are required." });
      }

      const result = await evaluateStudentReasoning({
        studentId: student.id,
        domain,
        subject: clip(body.subject, 60) || "General Studies",
        curriculum: student.curriculum,
        promptOrTask,
        studentWork,
        referenceAnswer: clip(body.referenceAnswer, 500) || undefined,
        acceptedMethods: Array.isArray(body.acceptedMethods)
          ? body.acceptedMethods.slice(0, 5).map((m: unknown) => clip(String(m), 80))
          : undefined,
        persist: !isGuestSampleEval,
      });

      return res.status(isGuestSampleEval ? 200 : 201).json({
        evaluation: result,
        knowledgeSnapshot: isGuestSampleEval
          ? getGuestKnowledgeSnapshot()
          : getStudentKnowledgeSnapshot(student.id),
        guestSandbox: isGuestSampleEval,
      });
    }
  );

  // Student or Guardian Challenge / Dispute AI Reasoning Evaluation
  app.post(
    "/api/intelligence/students/:id/reasoning-evaluations/:evalId/challenge",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!canUserAccessStudent(user, student)) {
        return res.status(403).json({ error: "Forbidden." });
      }
      const reason = clip(req.body?.reason, 800);
      if (!reason) {
        return res.status(400).json({ error: "Please describe why you are disputing this AI evaluation." });
      }
      const updated = challengeReasoningEvaluation({
        evaluationId: req.params.evalId,
        studentId: student.id,
        reason,
      });
      if (!updated) return res.status(404).json({ error: "Reasoning evaluation not found." });

      insertAuditLog({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: user.role,
        action: "AI_REASONING_CHALLENGED",
        targetType: "student",
        targetId: student.id,
        details: `Challenged evaluation ${req.params.evalId}: ${reason.slice(0, 120)}`,
      });
      return res.json({ evaluation: updated });
    }
  );

  // Verified Educator / Platform Owner Override of AI Reasoning Evaluation
  app.patch(
    "/api/intelligence/students/:id/reasoning-evaluations/:evalId/override",
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const student = getStudentById(req.params.id);
      if (!student) return res.status(404).json({ error: "Student not found." });
      if (!isVerifiedEducatorForStudent(user, student)) {
        return res.status(403).json({
          error: "Only verified linked educators or platform owners may uphold or override AI evaluations.",
        });
      }
      const action = req.body?.action === "overridden" ? "overridden" : "upheld";
      const overrideCls = req.body?.overrideClassification as ReasoningClassification | undefined;
      if (action === "overridden" && overrideCls && !VALID_REASONING_CLASSIFICATIONS.has(overrideCls)) {
        return res.status(400).json({ error: "Invalid reasoning classification." });
      }

      const updated = overrideReasoningEvaluation({
        evaluationId: req.params.evalId,
        studentId: student.id,
        reviewerUid: user.uid,
        action,
        overrideClassification: overrideCls,
        overrideMasteryScore:
          req.body?.overrideMasteryScore !== undefined
            ? Number(req.body.overrideMasteryScore)
            : undefined,
        reviewerNotes: clip(req.body?.reviewerNotes, 600),
      });
      if (!updated) return res.status(404).json({ error: "Reasoning evaluation not found." });

      insertAuditLog({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: user.role,
        action: "AI_REASONING_EDUCATOR_OVERRIDE",
        targetType: "student",
        targetId: student.id,
        details: `${action} evaluation ${req.params.evalId}`,
      });
      return res.json({ evaluation: updated });
    }
  );

  // Cross-Platform Offline Curriculum + BKT Sync Pack
  app.get("/api/intelligence/students/:id/offline-pack", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canUserAccessStudent(user, student)) return res.status(403).json({ error: "Forbidden." });

    return res.json(
      buildOfflineCurriculumSyncPack(
        student.id,
        typeof req.query.curriculum === "string"
          ? clip(req.query.curriculum, 40) || student.curriculum
          : student.curriculum
      )
    );
  });

  // Explicit Guardian + Student Opt-In for De-Identified Platform Training Dataset
  app.post("/api/intelligence/students/:id/training-optin", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.isGuest) return rejectGuestMutation(res);
    const student = getStudentById(req.params.id);
    if (!student) return res.status(404).json({ error: "Student not found." });
    if (!canMutateStudentRecords(user, student)) {
      return res.status(403).json({ error: "Forbidden." });
    }
    const guardianVerified = hasGrantedParentalConsent(student);
    const studentOptIn = req.body?.studentOptIn === true;
    const revoke = req.body?.revoke === true;
    const result = setTrainingOptInConsent({
      studentId: student.id,
      consentedByUid: user.uid,
      guardianVerified,
      studentOptIn,
      revoke,
    });
    return res.json(result);
  });

  // Educator Co-Pilot: Institution-Scoped Class Misconception Clustering
  app.get("/api/intelligence/educator/class-analytics", requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (
      user.role !== "platform_owner" &&
      !((user.role === "teacher" || user.role === "school_admin") && user.verificationStatus === "verified")
    ) {
      return res.status(403).json({
        error: "Verified educator or institutional administrator status is required.",
      });
    }
    return res.json(buildInstitutionClassAnalytics(user));
  });

  // Educator Co-Pilot: Draft Assessment Rubric (Always flagged aiGenerated=true)
  app.post("/api/intelligence/educator/rubric-draft", requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (
      user.role !== "platform_owner" &&
      !((user.role === "teacher" || user.role === "school_admin") && user.verificationStatus === "verified")
    ) {
      return res.status(403).json({ error: "Verified educator status required." });
    }
    const draft = await draftEducatorAssessmentRubric({
      subject: clip(req.body?.subject, 60) || "Mathematics",
      curriculum: clip(req.body?.curriculum, 40) || "CBC",
      topic: clip(req.body?.topic, 120) || "Problem Solving",
      gradeBand: clip(req.body?.gradeBand, 40) || "Secondary",
    });
    return res.json({ draft });
  });

  // =====================================================================
  // DEVELOPER AI CONSOLE ROUTES (/api/developer/ai/* — Owner Only)
  // =====================================================================

  app.get("/api/developer/ai/overview", requireDeveloperAuth, (_req, res) => {
    const models = (
      db
        .prepare("SELECT * FROM ai_model_registry ORDER BY CASE WHEN status = 'active' THEN 0 WHEN status = 'canary' THEN 1 ELSE 2 END, updated_at DESC")
        .all() as Array<Record<string, unknown>>
    ).map(mapModelRow);

    const datasets = listRegisteredDatasets();
    const trainingJobs = listTrainingJobs();
    const evalRuns = listEvaluationRuns();
    const deployment = getDeploymentRuntimeConfig();
    const inferenceStatus = getActiveInferenceStatus();
    const kbDocsCount = Number(
      (db.prepare("SELECT COUNT(*) AS cnt FROM curriculum_kb_documents").get() as { cnt?: number })?.cnt ?? 0
    );

    // Aggregate SQLite inference telemetry (no student PII)
    const logStats = db
      .prepare(
        `SELECT COUNT(*) AS totalCalls,
                COALESCE(AVG(latency_ms), 0) AS avgLatencyMs,
                COALESCE(SUM(tokens_in), 0) AS totalTokensIn,
                COALESCE(SUM(tokens_out), 0) AS totalTokensOut,
                COALESCE(SUM(cost_estimate_usd), 0) AS totalCostUsd,
                COALESCE(SUM(CASE WHEN outcome = 'error' THEN 1 ELSE 0 END), 0) AS errorCount,
                COALESCE(SUM(CASE WHEN prompt_injection_flagged = 1 THEN 1 ELSE 0 END), 0) AS injectionFlags,
                COALESCE(SUM(CASE WHEN offline_mode = 1 THEN 1 ELSE 0 END), 0) AS localHybridCalls
         FROM ai_inference_logs`
      )
      .get() as Record<string, unknown>;

    const moduleBreakdown = db
      .prepare(
        `SELECT module_routed AS module, COUNT(*) AS calls, ROUND(AVG(latency_ms), 0) AS avgLatencyMs
         FROM ai_inference_logs
         GROUP BY module_routed
         ORDER BY calls DESC LIMIT 12`
      )
      .all() as Array<{ module: string; calls: number; avgLatencyMs: number }>;

    const recentLogs = db
      .prepare(
        `SELECT id, task_type, module_routed, model_id, provider, offline_mode, prompt_injection_flagged,
                latency_ms, tokens_in, tokens_out, cost_estimate_usd, schema_valid, outcome, error_code, created_at
         FROM ai_inference_logs ORDER BY created_at DESC LIMIT 25`
      )
      .all();

    const envValidation = validateEnvironmentConfiguration(
      process.env,
      getRawConfiguredServiceUrls()
    );

    return res.json({
      inferenceStatus,
      optionalServices: inferenceStatus.optionalServices,
      environmentValidation: envValidation,
      deployment,
      models,
      datasets,
      trainingJobs,
      evalRuns,
      kbDocsCount,
      edgeManifest: getOfflineEdgeManifest(),
      performance: {
        totalCalls: Number(logStats.totalCalls ?? 0),
        avgLatencyMs: Math.round(Number(logStats.avgLatencyMs ?? 0)),
        totalTokensIn: Number(logStats.totalTokensIn ?? 0),
        totalTokensOut: Number(logStats.totalTokensOut ?? 0),
        totalCostUsd: Number(Number(logStats.totalCostUsd ?? 0).toFixed(4)),
        errorCount: Number(logStats.errorCount ?? 0),
        injectionFlags: Number(logStats.injectionFlags ?? 0),
        localHybridCalls: Number(logStats.localHybridCalls ?? 0),
        moduleBreakdown,
        recentLogs,
      },
    });
  });

  // Model Management: Register New Open-Weight Model / Adapter
  app.post("/api/developer/ai/models", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const id = clip(b.id, 80);
    const family = clip(b.family, 60);
    const version = clip(b.version, 60);
    const parameterCount = clip(b.parameterCount, 30);
    if (!id || !family || !version || !parameterCount) {
      return res.status(400).json({ error: "id, family, version, and parameterCount are required." });
    }
    const now = nowIso();
    db.prepare(
      `INSERT OR REPLACE INTO ai_model_registry (
        id, family, version, parameter_count, tier, provider, license, status,
        canary_pct, deployment_role, config_json, eval_summary_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      family,
      version,
      parameterCount,
      clip(b.tier || "mid", 20),
      clip(b.provider || "vllm", 30),
      clip(b.license || "Apache-2.0", 60),
      clip(b.status || "staged", 20),
      Math.max(0, Math.min(100, Number(b.canaryPct ?? 0))),
      clip(b.deploymentRole || "Custom Open-Weight Adapter", 160),
      JSON.stringify(b.config || {}),
      JSON.stringify(b.evalSummary || {}),
      now
    );

    const row = db.prepare("SELECT * FROM ai_model_registry WHERE id = ?").get(id) as Record<string, unknown>;
    return res.status(201).json({ model: mapModelRow(row) });
  });

  // Model Management: Stage / Canary / Promote / Rollback
  app.patch("/api/developer/ai/models/:modelId", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const existing = db
      .prepare("SELECT * FROM ai_model_registry WHERE id = ?")
      .get(req.params.modelId) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: "Model not found in registry." });

    const nextStatus = clip(req.body?.status || existing.status, 20);
    const allowedStatuses = new Set(["registered", "staged", "active", "canary", "archived"]);
    if (!allowedStatuses.has(nextStatus)) {
      return res.status(400).json({ error: "Invalid model status." });
    }
    const canaryPct =
      req.body?.canaryPct !== undefined
        ? Math.max(0, Math.min(100, Number(req.body.canaryPct)))
        : nextStatus === "active"
          ? 100
          : Number(existing.canary_pct ?? 0);

    db.prepare("UPDATE ai_model_registry SET status = ?, canary_pct = ?, updated_at = ? WHERE id = ?").run(
      nextStatus,
      canaryPct,
      nowIso(),
      req.params.modelId
    );
    insertAuditLog({
      actorUid: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: "AI_MODEL_REGISTRY_UPDATED",
      targetType: "aiModel",
      targetId: req.params.modelId,
      details: `Updated status=${nextStatus}, canaryPct=${canaryPct}%`,
    });

    const row = db
      .prepare("SELECT * FROM ai_model_registry WHERE id = ?")
      .get(req.params.modelId) as Record<string, unknown>;
    return res.json({ model: mapModelRow(row) });
  });

  // Dataset Management: Register / Audit License Gate
  app.post("/api/developer/ai/datasets", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (!b.name || !b.category || !b.license) {
      return res.status(400).json({ error: "name, category, and license are required." });
    }
    const dataset = registerOrAuditDataset({
      id: clip(b.id, 80) || undefined,
      name: clip(b.name, 140),
      category: clip(b.category, 80),
      sourceUrl: clip(b.sourceUrl, 300),
      license: clip(b.license, 80),
      version: clip(b.version, 40),
      recordCount: Number(b.recordCount ?? 0),
    });
    return res.status(201).json({ dataset });
  });

  // Dataset Management: Execute Real Pilot JSONL Curation Pipeline (Dedup + License + Split)
  app.post("/api/developer/ai/datasets/curate-pilot", requireDeveloperAuth, (_req, res) => {
    const report = runPilotDatasetCurationPipeline();
    return res.json({ report, datasets: listRegisteredDatasets() });
  });

  // Dataset Governance: Anonymized Platform Data Export (Strict Opt-In Only)
  app.get("/api/developer/ai/datasets/anonymized-export", requireDeveloperAuth, (_req, res) => {
    return res.json(buildAnonymizedTrainingExport());
  });

  // Knowledge Base Ingestion (Verified Curriculum Content)
  app.post("/api/developer/ai/knowledge/ingest", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.subject || !b.topicKey || !b.content) {
      return res.status(400).json({ error: "title, subject, topicKey, and content are required." });
    }
    const created = ingestCurriculumDocument({
      curriculum: (clip(b.curriculum, 40) || "General") as "CBC" | "8-4-4" | "IGCSE" | "IB" | "National Standard" | "General",
      country: clip(b.country, 40) || "Global",
      subject: clip(b.subject, 60),
      topicKey: clip(b.topicKey, 80),
      gradeBand: clip(b.gradeBand, 40) || "Secondary",
      title: clip(b.title, 180),
      sourceUrl: clip(b.sourceUrl, 300),
      license: clip(b.license, 120) || "PROWESSIFY Curated OER",
      verified: b.verified !== false,
      content: String(b.content).slice(0, 12000),
    });
    return res.status(201).json(created);
  });

  // Training Management: Create Reproducible QLoRA/LoRA Job (License-Gated)
  app.post("/api/developer/ai/training-jobs", requireDeveloperAuth, (req: AuthedRequest, res) => {
    try {
      const b = req.body ?? {};
      const method = (clip(b.method || "qlora", 20) || "qlora") as TrainingJobMethod;
      const job = createTrainingJob({
        baseModel: clip(b.baseModel || "Qwen/Qwen3-32B", 100),
        method,
        datasetId: clip(b.datasetId || "ds-prowessify-pilot-v1", 80),
        hyperparams: typeof b.hyperparams === "object" && b.hyperparams ? b.hyperparams : undefined,
        notes: clip(b.notes, 400),
      });
      return res.status(201).json({ job });
    } catch (err: unknown) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : "Unable to register training job.",
      });
    }
  });

  app.post("/api/developer/ai/training-jobs/:jobId/promote", requireDeveloperAuth, (req: AuthedRequest, res) => {
    const out = promoteTrainingJobToModel({
      jobId: req.params.jobId,
      targetModelId: clip(req.body?.targetModelId, 80),
    });
    if (!out.promoted) return res.status(400).json(out);
    return res.json(out);
  });

  // Evaluation Management: Run 10-Domain + Adversarial + RAG Suite
  app.post("/api/developer/ai/evaluations/run", requireDeveloperAuth, async (req: AuthedRequest, res) => {
    const out = await runIntelligenceEvaluationSuite({
      modelVersion: clip(req.body?.modelVersion, 80) || undefined,
      suiteName: clip(req.body?.suiteName, 80) || undefined,
    });
    const rag = evaluateRetrievalBenchmark();
    return res.status(201).json({ ...out, rag });
  });

  // Deployment Management: Update Provider/Endpoints/Safety Settings & Probe Health
  app.patch("/api/developer/ai/deployment", requireDeveloperAuth, (req: AuthedRequest, res) => {
    try {
      const b = req.body ?? {};
      const updated = saveDeploymentRuntimeConfig({
        ...(b.provider ? { provider: clip(b.provider, 20) as ReturnType<typeof getDeploymentRuntimeConfig>["provider"] } : {}),
        ...(typeof b.inferenceUrl === "string" ? { inferenceUrl: b.inferenceUrl } : {}),
        ...(typeof b.sttUrl === "string" ? { sttUrl: b.sttUrl } : {}),
        ...(typeof b.embeddingsUrl === "string" ? { embeddingsUrl: b.embeddingsUrl } : {}),
        ...(b.defaultModelId ? { defaultModelId: clip(b.defaultModelId, 80) } : {}),
        ...(b.edgeModelId ? { edgeModelId: clip(b.edgeModelId, 80) } : {}),
        ...(b.temperature !== undefined ? { temperature: Number(b.temperature) } : {}),
        ...(b.maxTokens !== undefined ? { maxTokens: Number(b.maxTokens) } : {}),
        ...(b.timeoutMs !== undefined ? { timeoutMs: Number(b.timeoutMs) } : {}),
        ...(typeof b.enablePromptInjectionGuard === "boolean"
          ? { enablePromptInjectionGuard: b.enablePromptInjectionGuard }
          : {}),
        ...(typeof b.enableClinicalGuard === "boolean"
          ? { enableClinicalGuard: b.enableClinicalGuard }
          : {}),
      });
      if (req.body?.resetCircuitBreaker) {
        resetInferenceCircuitBreaker();
      }
      insertAuditLog({
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: "AI_DEPLOYMENT_CONFIG_UPDATED",
        targetType: "intelligenceDeployment",
        targetId: updated.defaultModelId,
        details: `Provider=${updated.provider}, defaultModel=${updated.defaultModelId}`,
      });
      return res.json({ deployment: updated, status: getActiveInferenceStatus() });
    } catch (err: unknown) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : "Invalid deployment configuration.",
      });
    }
  });

  app.post("/api/developer/ai/deployment/probe", requireDeveloperAuth, async (req, res) => {
    const requestedService =
      typeof req.body?.service === "string" ? req.body.service.trim().toLowerCase() : "all";
    const health = await probeInferenceHealth();
    const services =
      requestedService === "embeddings" || requestedService === "stt" || requestedService === "inference"
        ? {
            inference:
              requestedService === "inference"
                ? await probeOptionalServiceHealth("inference")
                : await probeOptionalServiceHealth("inference"),
            embeddings:
              requestedService === "embeddings"
                ? await probeOptionalServiceHealth("embeddings")
                : await probeOptionalServiceHealth("embeddings"),
            stt:
              requestedService === "stt"
                ? await probeOptionalServiceHealth("stt")
                : await probeOptionalServiceHealth("stt"),
          }
        : await probeAllServicesHealth();
    return res.json({ health, services, status: getActiveInferenceStatus() });
  });
}
