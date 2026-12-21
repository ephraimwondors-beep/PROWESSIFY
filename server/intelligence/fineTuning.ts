import { clip, db, newId, nowIso } from "../db.ts";
import type {
  TrainingJobMethod,
  TrainingJobRecord,
  TrainingJobStatus,
} from "./types.ts";

export function listTrainingJobs(): TrainingJobRecord[] {
  const rows = db
    .prepare("SELECT * FROM ai_training_jobs ORDER BY created_at DESC LIMIT 50")
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const parseJson = (v: unknown): Record<string, unknown> => {
      try {
        return JSON.parse(String(v || "{}")) as Record<string, unknown>;
      } catch {
        return {};
      }
    };
    return {
      id: String(r.id),
      baseModel: String(r.base_model),
      method: String(r.method) as TrainingJobMethod,
      datasetVersion: String(r.dataset_version),
      hyperparams: parseJson(r.hyperparams_json),
      status: String(r.status) as TrainingJobStatus,
      baselineMetrics: parseJson(r.baseline_metrics_json),
      evalMetrics: parseJson(r.eval_metrics_json),
      promotedModelId: String(r.promoted_model_id || ""),
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    };
  });
}

export function createTrainingJob(input: {
  baseModel: string;
  method: TrainingJobMethod;
  datasetId: string;
  hyperparams?: Record<string, unknown>;
  notes?: string;
}): TrainingJobRecord {
  const dsRow = db
    .prepare("SELECT * FROM ai_dataset_registry WHERE id = ? OR version = ?")
    .get(input.datasetId, input.datasetId) as Record<string, unknown> | undefined;

  if (!dsRow) {
    throw new Error(`Dataset "${input.datasetId}" not found in ai_dataset_registry.`);
  }
  if (Number(dsRow.commercial_training_allowed) !== 1) {
    throw new Error(
      `License Compliance Gate blocked training job: dataset "${String(dsRow.name)}" (${String(dsRow.license)}) is quarantined from commercial model weights.`
    );
  }

  const id = `job-${newId().slice(0, 10)}`;
  const now = nowIso();
  const defaultHyperparams = {
    loraR: 32,
    loraAlpha: 64,
    loraDropout: 0.05,
    quantization: input.method === "qlora" ? "nf4_4bit" : "bf16",
    learningRate: 1.5e-4,
    epochs: 3,
    maxSeqLen: 4096,
    script: "training/train_lora.py",
    ...(input.hyperparams || {}),
  };

  const baselineLatest = db
    .prepare("SELECT overall_score_pct, reasoning_pct, adversarial_pass_pct, hallucination_rate_pct FROM ai_eval_runs ORDER BY created_at DESC LIMIT 1")
    .get() as Record<string, unknown> | undefined;

  db.prepare(
    `INSERT INTO ai_training_jobs (
      id, base_model, method, dataset_version, hyperparams_json, status,
      baseline_metrics_json, eval_metrics_json, promoted_model_id, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, 'ready_for_gpu', ?, '{}', '', ?, ?)`
  ).run(
    id,
    clip(input.baseModel, 100),
    input.method,
    `${String(dsRow.id)}@${String(dsRow.version)}`,
    JSON.stringify(defaultHyperparams),
    JSON.stringify(
      baselineLatest || {
        note: "Run evaluation harness before & after GPU fine-tuning to record candidate delta.",
      }
    ),
    clip(
      input.notes ||
        "Prepared reproducibly with QLoRA/PEFT config; execute training/train_lora.py on GPU host to train weights.",
      400
    ),
    now
  );

  return listTrainingJobs().find((j) => j.id === id)!;
}

export function promoteTrainingJobToModel(params: {
  jobId: string;
  targetModelId: string;
}): { promoted: boolean; reason: string } {
  const job = listTrainingJobs().find((j) => j.id === params.jobId);
  if (!job) return { promoted: false, reason: "Training job not found." };
  if (job.status !== "completed") {
    return {
      promoted: false,
      reason: `Cannot promote job with status "${job.status}". Only verified GPU-completed jobs with passing eval metrics can be promoted.`,
    };
  }
  const latestGate = db
    .prepare("SELECT gate_passed FROM ai_eval_runs WHERE model_version = ? ORDER BY created_at DESC LIMIT 1")
    .get(params.targetModelId) as { gate_passed?: number } | undefined;
  if (!latestGate || Number(latestGate.gate_passed) !== 1) {
    return {
      promoted: false,
      reason: "Release evaluation gate has not passed for this model version.",
    };
  }

  db.prepare("UPDATE ai_training_jobs SET status = 'promoted', promoted_model_id = ? WHERE id = ?").run(
    params.targetModelId,
    params.jobId
  );
  db.prepare("UPDATE ai_model_registry SET status = 'active', updated_at = ? WHERE id = ?").run(
    nowIso(),
    params.targetModelId
  );
  return { promoted: true, reason: `Promoted ${params.targetModelId} to active.` };
}
