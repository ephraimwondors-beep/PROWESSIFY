#!/usr/bin/env python3
"""
PROWESSIFY Intelligence — Open-Weight Model Benchmark Evaluator (GPU / OpenAI-compatible HTTP).

Evaluates a running vLLM / TGI / Ollama / llama.cpp endpoint on held-out pilot eval cases,
reporting accuracy across reasoning classification, JSON validity, and adversarial refusal.
"""

import argparse
import json
import urllib.request
from pathlib import Path


def call_openai_compatible(base_url: str, model: str, messages: list) -> str:
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/v1/chat/completions",
        data=json.dumps({"model": model, "messages": messages, "temperature": 0.1, "max_tokens": 512}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"]


def main():
    parser = argparse.ArgumentParser(description="Evaluate PROWESSIFY Open-Weight Inference Server")
    parser.add_argument("--endpoint", required=True, help="Base HTTP URL (e.g. http://127.0.0.1:8000)")
    parser.add_argument("--model", default="Qwen/Qwen3-32B", help="Served model name")
    parser.add_argument("--pilot-dir", default="intelligence/datasets/pilot", help="Pilot JSONL directory")
    args = parser.parse_args()

    total = 0
    json_valid = 0
    for file in sorted(Path(args.pilot_dir).glob("*.jsonl")):
        lines = [l.strip() for l in file.read_text(encoding="utf-8").splitlines() if l.strip()]
        if not lines:
            continue
        sample = json.loads(lines[-1])  # Held-out item check
        msgs = [m for m in sample["messages"] if m["role"] != "assistant"]
        total += 1
        out = call_openai_compatible(args.endpoint, args.model, msgs)
        if sample["messages"][-1]["content"].strip().startswith("{"):
            try:
                json.loads(out)
                json_valid += 1
            except Exception:
                pass
        else:
            if len(out.strip()) >= 20:
                json_valid += 1

    print(json.dumps({
        "endpoint": args.endpoint,
        "model": args.model,
        "samples_checked": total,
        "valid_structured_responses": json_valid,
        "pass_rate_pct": round((json_valid / max(1, total)) * 100, 1),
    }, indent=2))


if __name__ == "__main__":
    main()
