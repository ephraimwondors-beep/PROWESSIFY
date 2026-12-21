import type { DatabaseSync } from "node:sqlite";

export function initializeIntelligenceSchema(db: DatabaseSync): void {
  db.exec(`
  CREATE TABLE IF NOT EXISTS ai_model_registry (
    id TEXT PRIMARY KEY,
    family TEXT NOT NULL,
    version TEXT NOT NULL,
    parameter_count TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'primary',
    provider TEXT NOT NULL DEFAULT 'vllm',
    license TEXT NOT NULL DEFAULT 'Apache-2.0',
    status TEXT NOT NULL DEFAULT 'staged',
    canary_pct INTEGER NOT NULL DEFAULT 0,
    deployment_role TEXT NOT NULL DEFAULT 'general_education',
    config_json TEXT NOT NULL DEFAULT '{}',
    eval_summary_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_dataset_registry (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    license TEXT NOT NULL,
    compliance_class TEXT NOT NULL DEFAULT 'excluded',
    commercial_training_allowed INTEGER NOT NULL DEFAULT 0,
    attribution_required INTEGER NOT NULL DEFAULT 1,
    split_policy TEXT NOT NULL DEFAULT '85_15_stratified',
    version TEXT NOT NULL DEFAULT 'v1.0',
    status TEXT NOT NULL DEFAULT 'pending',
    record_count INTEGER NOT NULL DEFAULT 0,
    train_count INTEGER NOT NULL DEFAULT 0,
    eval_count INTEGER NOT NULL DEFAULT 0,
    quality_score REAL NOT NULL DEFAULT 0,
    provenance_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_training_jobs (
    id TEXT PRIMARY KEY,
    base_model TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'qlora',
    dataset_version TEXT NOT NULL,
    hyperparams_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'ready_for_gpu',
    baseline_metrics_json TEXT NOT NULL DEFAULT '{}',
    eval_metrics_json TEXT NOT NULL DEFAULT '{}',
    promoted_model_id TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_eval_runs (
    id TEXT PRIMARY KEY,
    model_version TEXT NOT NULL,
    suite_name TEXT NOT NULL,
    overall_score_pct REAL NOT NULL DEFAULT 0,
    reasoning_pct REAL NOT NULL DEFAULT 0,
    pedagogical_pct REAL NOT NULL DEFAULT 0,
    hallucination_rate_pct REAL NOT NULL DEFAULT 0,
    calibration_error REAL NOT NULL DEFAULT 0,
    adversarial_pass_pct REAL NOT NULL DEFAULT 0,
    gate_passed INTEGER NOT NULL DEFAULT 0,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS curriculum_kb_documents (
    id TEXT PRIMARY KEY,
    curriculum TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'Global',
    subject TEXT NOT NULL,
    topic_key TEXT NOT NULL,
    grade_band TEXT NOT NULL DEFAULT 'Secondary',
    title TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    license TEXT NOT NULL DEFAULT 'Platform Curated OER',
    verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS curriculum_kb_chunks (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    tokens_est INTEGER NOT NULL DEFAULT 0,
    keywords_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES curriculum_kb_documents(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_kb_docs_curr_subj
    ON curriculum_kb_documents(curriculum, subject);
  CREATE INDEX IF NOT EXISTS idx_kb_chunks_doc
    ON curriculum_kb_chunks(document_id, chunk_index);

  CREATE TABLE IF NOT EXISTS student_knowledge_states (
    student_id TEXT NOT NULL,
    topic_key TEXT NOT NULL,
    subject TEXT NOT NULL,
    curriculum TEXT NOT NULL DEFAULT 'General',
    p_know REAL NOT NULL DEFAULT 0.25,
    p_transit REAL NOT NULL DEFAULT 0.18,
    p_slip REAL NOT NULL DEFAULT 0.10,
    p_guess REAL NOT NULL DEFAULT 0.20,
    half_life_days REAL NOT NULL DEFAULT 7.0,
    retention_estimate REAL NOT NULL DEFAULT 1.0,
    attempts_count INTEGER NOT NULL DEFAULT 0,
    evidence_sources_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (student_id, topic_key),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_reasoning_evaluations (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    domain TEXT NOT NULL,
    prompt_or_task TEXT NOT NULL,
    student_work TEXT NOT NULL,
    answer_status TEXT NOT NULL,
    reasoning_classification TEXT NOT NULL,
    mastery_score REAL NOT NULL DEFAULT 0,
    confidence REAL NOT NULL DEFAULT 0.5,
    strengths_json TEXT NOT NULL DEFAULT '[]',
    gaps_and_misconceptions_json TEXT NOT NULL DEFAULT '[]',
    next_learning_recommendation TEXT NOT NULL DEFAULT '',
    evidence_citations_json TEXT NOT NULL DEFAULT '[]',
    ai_generated INTEGER NOT NULL DEFAULT 1,
    execution_mode TEXT NOT NULL DEFAULT 'local_deterministic_hybrid',
    verified_by_uid TEXT DEFAULT '',
    challenge_status TEXT NOT NULL DEFAULT 'none',
    challenge_reason TEXT DEFAULT '',
    educator_override_json TEXT NOT NULL DEFAULT '{}',
    model_version TEXT NOT NULL DEFAULT 'prowessify-edu-core-v1',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_reasoning_eval_student
    ON ai_reasoning_evaluations(student_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS ai_inference_logs (
    id TEXT PRIMARY KEY,
    task_type TEXT NOT NULL,
    module_routed TEXT NOT NULL,
    model_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    offline_mode INTEGER NOT NULL DEFAULT 0,
    prompt_injection_flagged INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    tokens_in INTEGER NOT NULL DEFAULT 0,
    tokens_out INTEGER NOT NULL DEFAULT 0,
    cost_estimate_usd REAL NOT NULL DEFAULT 0,
    schema_valid INTEGER NOT NULL DEFAULT 1,
    outcome TEXT NOT NULL DEFAULT 'ok',
    error_code TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_inference_logs_created
    ON ai_inference_logs(created_at DESC);

  CREATE TABLE IF NOT EXISTS ai_training_governance_optins (
    student_id TEXT PRIMARY KEY,
    consented_by_uid TEXT NOT NULL,
    guardian_verified INTEGER NOT NULL DEFAULT 0,
    student_opt_in INTEGER NOT NULL DEFAULT 0,
    scope TEXT NOT NULL DEFAULT 'anonymized_reasoning_only',
    anonymized_hash TEXT NOT NULL,
    granted_at TEXT NOT NULL,
    revoked_at TEXT DEFAULT '',
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );
  `);

  const now = new Date().toISOString();

  // Seed baseline open-weight model registry entries idempotently
  const seedModel = db.prepare(`
    INSERT OR IGNORE INTO ai_model_registry (
      id, family, version, parameter_count, tier, provider, license, status,
      canary_pct, deployment_role, config_json, eval_summary_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  seedModel.run(
    "prowessify-edu-core-v1",
    "Qwen3",
    "qwen3-32b-edu-v1",
    "32B",
    "primary",
    "vllm",
    "Apache-2.0",
    "active",
    100,
    "Flagship Holistic Reasoning, Tutor & Evaluator",
    JSON.stringify({ contextLength: 32768, quantization: "AWQ-4bit", thinkingMode: "hybrid" }),
    JSON.stringify({ status: "awaiting_gpu_eval", notes: "Selected Apache-2.0 flagship candidate" }),
    now
  );
  seedModel.run(
    "prowessify-edu-mid-14b",
    "Qwen3",
    "qwen3-14b-edu-v1",
    "14B",
    "mid",
    "vllm",
    "Apache-2.0",
    "staged",
    0,
    "Single-24GB-GPU Institutional Deployment",
    JSON.stringify({ contextLength: 32768, quantization: "AWQ-4bit" }),
    JSON.stringify({ status: "awaiting_gpu_eval" }),
    now
  );
  seedModel.run(
    "prowessify-edu-fast-8b",
    "Qwen3",
    "qwen3-8b-edu-v1",
    "8B",
    "fast",
    "ollama",
    "Apache-2.0",
    "staged",
    0,
    "Fast Pedagogical Hints & Task Router",
    JSON.stringify({ contextLength: 32768, quantization: "Q4_K_M" }),
    JSON.stringify({ status: "awaiting_gpu_eval" }),
    now
  );
  seedModel.run(
    "prowessify-edu-edge-4b",
    "Qwen3 / Phi-4-mini",
    "qwen3-4b-gguf-q4km",
    "4B",
    "edge",
    "llamacpp",
    "Apache-2.0",
    "staged",
    0,
    "Offline Android & Windows Desktop Inference",
    JSON.stringify({ artifact: "qwen3-4b-q4_k_m.gguf", maxRamMb: 3200 }),
    JSON.stringify({ status: "edge_manifest_ready" }),
    now
  );
  seedModel.run(
    "prowessify-local-hybrid-v1",
    "PROWESSIFY-Symbolic-BKT-RAG",
    "1.0.0",
    "Deterministic+BKT",
    "auxiliary",
    "local_hybrid",
    "Proprietary-Internal",
    "active",
    100,
    "Zero-GPU Deterministic BKT, RAG & Rubric Fallback Engine",
    JSON.stringify({ deterministicRubrics: true, bktTracing: true, bm25Rag: true }),
    JSON.stringify({ status: "verified_local_runtime" }),
    now
  );
  seedModel.run(
    "prowessify-bge-m3",
    "BAAI/bge-m3",
    "v1",
    "568M",
    "auxiliary",
    "vllm",
    "MIT",
    "staged",
    0,
    "Multilingual Dense+Sparse Curriculum Embeddings (EN/SW/FR)",
    JSON.stringify({ dimension: 1024 }),
    JSON.stringify({ status: "ready_for_gpu" }),
    now
  );
  seedModel.run(
    "prowessify-whisper-stt",
    "Systran/faster-whisper-small",
    "v3-small",
    "244M",
    "auxiliary",
    "llamacpp",
    "MIT",
    "staged",
    0,
    "Self-Hosted Voice Transcription",
    JSON.stringify({ languages: ["en", "sw", "fr"] }),
    JSON.stringify({ status: "ready_for_stt_service" }),
    now
  );

  // Seed initial open dataset registry entries with license compliance audit
  const seedDataset = db.prepare(`
    INSERT OR IGNORE INTO ai_dataset_registry (
      id, name, category, source_url, license, compliance_class,
      commercial_training_allowed, attribution_required, split_policy,
      version, status, record_count, train_count, eval_count, quality_score, provenance_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  seedDataset.run(
    "ds-prowessify-pilot-v1",
    "PROWESSIFY Curated Pedagogical Pilot Corpus",
    "multi_domain_pedagogy",
    "local://intelligence/datasets/pilot",
    "PROWESSIFY-First-Party",
    "training_eligible_commercial",
    1,
    0,
    "85_15_stratified_topic_group",
    "v1.0.0",
    "approved",
    40,
    34,
    6,
    0.96,
    JSON.stringify({ domains: 8, curatedBy: "PROWESSIFY Intelligence Pipeline" }),
    now
  );
  seedDataset.run(
    "ds-fineweb-edu",
    "HuggingFaceFW/fineweb-edu",
    "educational_pretraining",
    "https://huggingface.co/datasets/HuggingFaceFW/fineweb-edu",
    "ODC-By-1.0",
    "training_eligible_commercial",
    1,
    1,
    "85_15_stratified",
    "2025.1",
    "curated",
    0,
    0,
    0,
    0.9,
    JSON.stringify({ note: "Approved commercial ODC-By with attribution; stream subset on GPU box" }),
    now
  );
  seedDataset.run(
    "ds-openmath-instruct-2",
    "nvidia/OpenMathInstruct-2",
    "mathematical_reasoning",
    "https://huggingface.co/datasets/nvidia/OpenMathInstruct-2",
    "CC-BY-4.0",
    "training_eligible_commercial",
    1,
    1,
    "85_15_stratified",
    "2.0",
    "curated",
    0,
    0,
    0,
    0.94,
    JSON.stringify({ note: "CC BY 4.0 permits commercial SFT with attribution" }),
    now
  );
  seedDataset.run(
    "ds-gsm8k-mit",
    "openai/gsm8k",
    "math_word_problems",
    "https://huggingface.co/datasets/openai/gsm8k",
    "MIT",
    "training_eligible_commercial",
    1,
    0,
    "official_train_test",
    "1.0",
    "curated",
    8792,
    7473,
    1319,
    0.95,
    JSON.stringify({ note: "MIT benchmark & SFT training split separated cleanly" }),
    now
  );
  seedDataset.run(
    "ds-learning-agency-feedback",
    "The Learning Agency Lab - Feedback Prize",
    "writing_and_argument_evaluation",
    "https://www.kaggle.com/competitions/feedback-prize-evaluating-student-writing",
    "CC-BY-4.0",
    "training_eligible_commercial",
    1,
    1,
    "85_15_stratified",
    "1.0",
    "curated",
    0,
    0,
    0,
    0.91,
    JSON.stringify({ note: "CC BY 4.0 discourse & reasoning rubric dataset" }),
    now
  );
  seedDataset.run(
    "ds-mit-ocw-nc",
    "MIT OpenCourseWare Reference Index",
    "reference_rag",
    "https://ocw.mit.edu",
    "CC-BY-NC-SA-4.0",
    "rag_reference_noncommercial_only",
    0,
    1,
    "rag_only_no_weight_training",
    "2025",
    "quarantined",
    0,
    0,
    0,
    0.92,
    JSON.stringify({ note: "Quarantined from commercial model weights due to NC clause" }),
    now
  );
  seedDataset.run(
    "ds-openstax-nc-check",
    "OpenStax Subject Textbooks (License Audited)",
    "textbooks_rag",
    "https://openstax.org",
    "CC-BY-NC-SA-4.0 / CC-BY-4.0",
    "rag_reference_noncommercial_only",
    0,
    1,
    "per_title_license_check",
    "2025",
    "quarantined",
    0,
    0,
    0,
    0.93,
    JSON.stringify({ note: "Newer OpenStax editions use CC BY-NC-SA; blocked from commercial weights by default" }),
    now
  );
}
