# PROWESSIFY Intelligence — Self-Hosted GPU & Edge Deployment Guide

## 1. Modes of Operation

1. **Production Cloud GPU (`open_weight_http` via vLLM or HF TGI)**
   - Recommended GPU: `1x NVIDIA L40S (48GB)` or `1x A100 (80GB)` running `Qwen/Qwen3-32B-AWQ` (`Apache 2.0`), or `1x L4 / RTX 4090 (24GB)` running `Qwen/Qwen3-14B-AWQ`.
   - Start stack: `docker compose -f infra/ai/docker-compose.vllm.yml up -d`
   - Set environment variables in Cloud Run / host secrets:
     ```env
     PROWESSIFY_INFERENCE_PROVIDER="vllm"
     PROWESSIFY_INFERENCE_URL="https://your-vllm-endpoint.internal:8000"
     PROWESSIFY_INFERENCE_MODEL="prowessify-edu-core-v1"
     PROWESSIFY_INFERENCE_API_KEY="<generated-strong-bearer-token>"
     PROWESSIFY_EMBEDDINGS_URL="https://your-tei-endpoint.internal:8001"
     PROWESSIFY_STT_URL="https://your-whisper-endpoint.internal:8002"
     ```

2. **Workstation / School Server (`ollama` or `llama.cpp`)**
   - Install Ollama or `llama-server`, then create the educational profile:
     `ollama create prowessify-edu -f infra/ai/ollama-Modelfile`
   - Configure `.env`:
     ```env
     PROWESSIFY_INFERENCE_PROVIDER="ollama"
     PROWESSIFY_INFERENCE_URL="http://127.0.0.1:11434"
     PROWESSIFY_INFERENCE_MODEL="prowessify-edu-fast-8b"
     ```

3. **Zero-GPU / Sandbox / Offline Edge Mode (`local_deterministic_hybrid`)**
   - When `PROWESSIFY_INFERENCE_URL` is unset, PROWESSIFY Intelligence runs honestly on its local Bayesian Knowledge Tracing (BKT), Half-Life Regression forgetting curve, Hybrid Curriculum RAG, and rubric/misconception evaluator without claiming external LLM weights are live.

## 2. Fine-Tuning Pipeline (GPU Host Required)

```bash
python3 -m pip install -r training/requirements.txt
# Validate dataset compliance & leakage-free splits:
python3 training/train_lora.py --config training/configs/qwen3_8b_lora.yaml --dry-run
# Run QLoRA training on GPU host:
python3 training/train_lora.py --config training/configs/qwen3_32b_qlora.yaml
```
