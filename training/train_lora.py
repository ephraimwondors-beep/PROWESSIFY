#!/usr/bin/env python3
"""
PROWESSIFY Intelligence — Reproducible QLoRA / LoRA Fine-Tuning Script.

Requires an NVIDIA GPU host (>=24GB VRAM for 8B/14B QLoRA, >=48-80GB VRAM for 32B QLoRA)
and packages from training/requirements.txt.

Usage:
  python training/train_lora.py --config training/configs/qwen3_8b_lora.yaml --dry-run
  python training/train_lora.py --config training/configs/qwen3_32b_qlora.yaml
"""

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List

COMMERCIAL_SAFE_KEYWORDS = ("mit", "apache", "cc0", "cc-by-4.0", "odc-by", "prowessify-first-party")
NON_COMMERCIAL_TOKENS = ("by-nc", "nc-sa", "nc-nd", "noncommercial", "non-commercial")


def is_commercial_license_safe(license_str: str) -> bool:
    low = (license_str or "").strip().lower()
    if not low or any(tok in low for tok in NON_COMMERCIAL_TOKENS):
        return False
    return any(tok in low for tok in COMMERCIAL_SAFE_KEYWORDS)


def load_curated_jsonl_records(pilot_dir: Path, enforce_license: bool = True) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    seen_hashes = set()
    for jsonl_file in sorted(pilot_dir.glob("*.jsonl")):
        with jsonl_file.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                if enforce_license and not is_commercial_license_safe(rec.get("license", "")):
                    raise ValueError(
                        f"License compliance violation in {jsonl_file.name}: {rec.get('license')}"
                    )
                text_sig = "||".join(m.get("content", "") for m in rec.get("messages", [])).lower()
                digest = hashlib.sha256(text_sig.encode("utf-8")).hexdigest()
                if digest in seen_hashes:
                    continue
                seen_hashes.add(digest)
                records.append(rec)
    return records


def leakage_free_split(records: List[Dict[str, Any]], eval_ratio: float = 0.15):
    by_domain: Dict[str, List[Dict[str, Any]]] = {}
    for rec in records:
        by_domain.setdefault(rec.get("domain", "general"), []).append(rec)
    train_rows, eval_rows = [], []
    for _, items in sorted(by_domain.items()):
        items_sorted = sorted(items, key=lambda x: str(x.get("id", "")))
        n_eval = max(1, round(len(items_sorted) * eval_ratio))
        split_idx = max(1, len(items_sorted) - n_eval)
        train_rows.extend(items_sorted[:split_idx])
        eval_rows.extend(items_sorted[split_idx:])
    return train_rows, eval_rows


def _load_yaml_config(path: Path) -> dict:
    try:
        import yaml  # type: ignore
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except ModuleNotFoundError:
        # Minimal two-level YAML key/value parser for --dry-run without external PyYAML
        root: dict = {}
        current_section: dict | None = None
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            stripped = raw_line.split("#", 1)[0].rstrip()
            if not stripped.strip() or stripped.strip().startswith("-"):
                continue
            indent = len(stripped) - len(stripped.lstrip(" "))
            if ":" not in stripped:
                continue
            key, val = stripped.strip().split(":", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if indent == 0 and val == "":
                root[key] = {}
                current_section = root[key]
            else:
                if val.lower() == "true":
                    parsed: object = True
                elif val.lower() == "false":
                    parsed = False
                else:
                    try:
                        parsed = float(val) if "." in val else int(val)
                    except ValueError:
                        parsed = val
                if indent > 0 and current_section is not None:
                    current_section[key] = parsed
                else:
                    root[key] = parsed
        return root


def main():
    parser = argparse.ArgumentParser(description="Train PROWESSIFY Intelligence LoRA/QLoRA adapter")
    parser.add_argument("--config", required=True, help="Path to YAML training config")
    parser.add_argument("--dry-run", action="store_true", help="Validate dataset, license gate, and splits without GPU")
    args = parser.parse_args()

    cfg = _load_yaml_config(Path(args.config))
    pilot_dir = Path(cfg["dataset"]["pilot_dir"])
    records = load_curated_jsonl_records(
        pilot_dir, enforce_license=bool(cfg["dataset"].get("enforce_commercial_license_check", True))
    )
    train_rows, eval_rows = leakage_free_split(
        records, eval_ratio=float(cfg["dataset"].get("eval_ratio", 0.15))
    )

    print(json.dumps({
        "config": args.config,
        "base_model": cfg["model"]["base_model_name"],
        "license": cfg["model"]["license"],
        "curated_records": len(records),
        "train_split": len(train_rows),
        "eval_split": len(eval_rows),
        "dry_run": args.dry_run,
    }, indent=2))

    if args.dry_run:
        return

    import torch
    from datasets import Dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
    from trl import SFTConfig, SFTTrainer

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU required for fine-tuning. Run with --dry-run to validate data locally.")

    model_name = cfg["model"]["base_model_name"]
    use_4bit = bool(cfg["model"].get("use_qlora_4bit", True))
    quant_cfg = None
    if use_4bit:
        quant_cfg = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type=cfg["model"].get("bnb_4bit_quant_type", "nf4"),
            bnb_4bit_compute_dtype=torch.bfloat16,
            bnb_4bit_use_double_quant=bool(cfg["model"].get("bnb_4bit_use_double_quant", True)),
        )

    tokenizer = AutoTokenizer.from_pretrained(model_name, trust_remote_code=False)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        model_name,
        quantization_config=quant_cfg,
        torch_dtype=torch.bfloat16,
        device_map="auto",
        trust_remote_code=False,
    )

    lora_cfg = LoraConfig(
        r=int(cfg["lora"]["r"]),
        lora_alpha=int(cfg["lora"]["lora_alpha"]),
        lora_dropout=float(cfg["lora"]["lora_dropout"]),
        target_modules=list(cfg["lora"]["target_modules"]),
        bias="none",
        task_type="CAUSAL_LM",
    )

    train_ds = Dataset.from_list(train_rows)
    eval_ds = Dataset.from_list(eval_rows)

    tcfg = cfg["training"]
    sft_args = SFTConfig(
        output_dir=tcfg["output_dir"],
        max_length=int(tcfg["max_seq_length"]),
        per_device_train_batch_size=int(tcfg["per_device_train_batch_size"]),
        gradient_accumulation_steps=int(tcfg["gradient_accumulation_steps"]),
        learning_rate=float(tcfg["learning_rate"]),
        num_train_epochs=int(tcfg["num_train_epochs"]),
        warmup_ratio=float(tcfg["warmup_ratio"]),
        lr_scheduler_type=str(tcfg["lr_scheduler_type"]),
        bf16=True,
        logging_steps=int(tcfg["logging_steps"]),
        eval_strategy=str(tcfg["eval_strategy"]),
        save_strategy=str(tcfg["save_strategy"]),
    )

    trainer = SFTTrainer(
        model=model,
        processing_class=tokenizer,
        train_dataset=train_ds,
        eval_dataset=eval_ds,
        peft_config=lora_cfg,
        args=sft_args,
    )
    trainer.train()
    metrics = trainer.evaluate()
    trainer.save_model(tcfg["output_dir"])
    Path(tcfg["output_dir"], "eval_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("Saved checkpoint & eval_metrics.json to", tcfg["output_dir"])


if __name__ == "__main__":
    main()
