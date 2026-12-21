# PROWESSIFY INTELLIGENCE — Architecture, Foundation Model Selection & Dataset Governance

## 1. Mission & Design Philosophy

**PROWESSIFY Intelligence** is PROWESSIFY's proprietary educational artificial intelligence ecosystem designed to operate **without Gemini or any third-party closed consumer AI dependency**:

- **Understand how people learn**: Track mastery probabilistically across topics using Bayesian Knowledge Tracing (BKT) and Half-Life Regression (HLR) memory decay curves rather than static grade averages.
- **Evaluate how they reason**: Distinguish 6 distinct reasoning states (`correct_valid_reasoning`, `correct_flawed_or_lucky`, `incorrect_partial_valid`, `conceptual_misconception`, `arithmetic_or_execution_slip`, `valid_alternative_method`) across 10 academic and cognitive domains.
- **Identify knowledge gaps**: Propagate prerequisite dependencies across curricula (`CBC`, `8-4-4`, `IGCSE`, `IB`, `National Standard`) and explicitly surface `"Insufficient Evidence"` when data is sparse.
- **Support holistic development**: Profile multidimensional strengths without ever collapsing a human learner to a single IQ or score.
- **Help learners make future decisions**: Ground careers, degrees, scholarships, and skill trajectories against verified opportunities and realistic admission/readiness paths.

---

## 2. Open-Weight Foundation Model Comparison & Decision Matrix

All candidate models were audited on **commercial license compatibility**, **STEM & multi-step reasoning**, **pedagogical tone & multilingual coverage (English, Kiswahili, French)**, **tool/JSON adherence**, **fine-tuning efficiency**, and **inference cost**.

| Tier | Candidate Model | License | Context | Strengths & Educational Fit | VRAM (FP16 / AWQ-4bit) | Decision |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Edge / Offline** (1.5B–4B) | **Qwen2.5-1.5B-Instruct / Qwen3-4B** | Apache 2.0 | 32K–128K | Strong structured JSON, compact GGUF `Q4_K_M` (~1.1–2.6 GB) for Android & Windows `llama.cpp` | 1.1–3.2 GB RAM/VRAM | **Selected (Edge Primary)** |
| **Edge / Offline** (3.8B) | **Microsoft Phi-4-mini** | MIT | 16K–128K | Very strong compact math & step-by-step logic | ~2.5 GB Q4 | **Selected (Edge Math Alt)** |
| **7B–9B Fast Server** | **Qwen3-8B** | Apache 2.0 | 32K / 128K | Hybrid thinking/non-thinking switch, fast Socratic turns, multilingual | 16 GB / 6 GB | **Selected (Fast Router)** |
| **7B–9B Reasoning** | DeepSeek-R1-Distill-Qwen-7B | MIT | 128K | Strong CoT math; weaker concise non-CoT UX without post-processing | 15 GB / 5.5 GB | Benchmark Candidate |
| **12B–14B Mid-Tier** | **Qwen3-14B** | Apache 2.0 | 32K / 128K | Sweet spot for single L4/RTX-4090/A10G (24 GB VRAM); QLoRA fine-tunable on 1×24–40GB GPU | 28 GB / 10 GB | **Selected (Mid-Tier GPU)** |
| **12B–14B STEM** | Phi-4 (14B) | MIT | 16K | High STEM benchmark scores; shorter context & weaker Kiswahili than Qwen3 | 28 GB / 10 GB | Evaluated Secondary |
| **20B–32B Primary** | **Qwen3-32B** | Apache 2.0 | 32K / 128K | Best cost-performance ratio in open weights: hybrid reasoning, strong structured JSON, multilingual (EN/SW/FR), QLoRA on 1×80GB A100/H100 | 64 GB / 20 GB | **Selected (Primary Flagship)** |
| **20B–32B Alt** | Mistral Small 3.2 (24B) | Apache 2.0 | 128K | Strong European/French fluency & low latency | 48 GB / 16 GB | Fallback Candidate |
| **70B+ Heavyweight** | DeepSeek-R1-Distill-Llama-70B / Qwen2.5-72B | MIT / *Qwen License* | 128K | High ceiling, *but Qwen2.5-72B has custom MAU threshold license* and Llama 70B requires multi-GPU H100/A100 cluster | 140 GB / 42 GB | Deferred until dedicated 2×80GB+ cluster |
| **Embeddings** | **BAAI/bge-m3** | MIT | 8K | Dense + sparse multilingual (100+ langs incl. SW/FR/EN) retrieval | ~2.2 GB | **Selected (Vector Retrieval)** |
| **Speech-to-Text** | **Systran/faster-whisper-small / large-v3** | MIT | — | Self-hosted CTranslate2 voice transcription (`PROWESSIFY_STT_URL`) | 1–4 GB | **Selected (Voice STT)** |

> **Rejected / Avoided**: Closed commercial models (Gemini, OpenAI, Anthropic) and **Qwen2.5-3B / Qwen2.5-72B** where custom restrictive licenses apply when clean Apache-2.0 / MIT equivalents exist (`Qwen3-4B/8B/14B/32B`).

---

## 3. Open Educational Dataset Governance & License Compliance Matrix

PROWESSIFY enforces a mandatory **License Compliance Gate** before any corpus enters fine-tuning datasets (`training_eligible_commercial` vs `rag_reference_noncommercial_only` vs `excluded`):

| Dataset / Source | License | Commercial Weight Training | Permitted Role in PROWESSIFY | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **HuggingFaceFW/fineweb-edu** | ODC-By 1.0 | **Yes (with attribution)** | Curriculum prose & domain pre-training / SFT | Attribution tracked in `ai_dataset_registry` |
| **nvidia/OpenMathInstruct-2** | CC BY 4.0 | **Yes (with attribution)** | Step-by-step math reasoning & solution trees | 14M math problem-solution pairs; OpenMathInstruct-1 uses NVIDIA license |
| **openai/gsm8k** | MIT | **Yes** | Arithmetic & word-problem evaluation / SFT | Zero commercial restrictions |
| **SciBench / ScienceQA** | MIT / CC BY-NC-SA (check subset) | Subset dependent | Scientific reasoning benchmarks | Filtered at item level by license tag |
| **The Learning Agency Lab (Feedback Prize)** | CC BY 4.0 | **Yes** | Writing argument & discourse evaluation | Commercial training allowed with attribution |
| **MIT OpenCourseWare (OCW)** | CC BY-NC-SA 4.0 | **No (Non-Commercial)** | Reference / Non-Commercial RAG index only | **Automatically quarantined** from commercial model fine-tuning |
| **OpenStax Textbooks** | CC BY 4.0 (older) / **CC BY-NC-SA 4.0** (newer) | **Strict per-book check** | Per-edition verified RAG retrieval; NC titles excluded from weights | Pipeline checks book-level license metadata |
| **PROWESSIFY Consented Anonymized Data** | Platform Opt-In | **Yes (Explicit Guardian + Student Opt-In)** | Post-verification anonymized SFT/DPO | Requires double opt-in & PII stripping |

---

## 4. Modular Backend Architecture (`/server/intelligence/`)

```text
  API / Client Request
          │
          ▼
   orchestrator.ts ──▶ Prompt Injection Sanitizer + Rate Limit + Consent Gate (412)
          │
          ├──▶ knowledgeBase.ts   (Multi-curriculum Hybrid RAG: BM25 + Cosine + [Retrieved Fact] tag)
          ├──▶ learningEngine.ts  (Bayesian Knowledge Tracing + HLR Decay + Prerequisite Graph)
          ├──▶ evaluator.ts       (6 Reasoning States × 10 Domains + Dispute/Override Persistence)
          ├──▶ tutor.ts           (Socratic Multi-Step Hinting + Misconception Probe + EN/SW/FR)
          ├──▶ developmentIntel.ts(Holistic Multi-Axis Growth + Longitudinal Anomalies, NO IQ score)
          ├──▶ careerIntel.ts     (Readiness & Reality Alignment)
          ├──▶ opportunityIntel.ts(DB-Verified vs Unverified Separation)
          ├──▶ educatorIntel.ts   (Institution-Scoped Misconception Clustering & Rubric Drafts)
          └──▶ modelClient.ts     (OpenAI-Compatible HTTP Client: vLLM / TGI / Ollama / llama.cpp
                                   + Circuit Breaker + Honest Deterministic/Rubric Hybrid Fallback)
```

---

## 5. Honest Execution & Operational States

Because development/CI sandboxes may lack attached NVIDIA GPUs (`nvidia-smi` unavailable):
- When `PROWESSIFY_INFERENCE_URL` is configured and healthy (vLLM / TGI / Ollama / llama.cpp), PROWESSIFY Intelligence runs full neural inference (`mode: "open_weight_http"`) grounded by local RAG + BKT + rubric verification.
- When no external GPU inference server is configured, PROWESSIFY Intelligence explicitly operates in **`mode: "local_deterministic_hybrid"`** using its real Bayesian Knowledge Tracing engine, curriculum RAG retriever, structural rubric evaluator, and structured educational templates—**never** impersonating an external LLM and **never** calling Gemini.
- Fine-tuning (`training/train_lora.py`) and benchmark evaluation (`training/evaluate_model.py`) ship completely runnable for GPU environments, alongside real curated pilot JSONL datasets in `intelligence/datasets/pilot/`.
