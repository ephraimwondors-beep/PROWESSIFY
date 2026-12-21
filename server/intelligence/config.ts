import { db, getDeveloperConfig, nowIso } from "../db.ts";
import { stripContainerPlaceholder } from "../secrets.ts";
import type { InferenceConfig, InferenceProviderKind } from "./types.ts";

export const PROWESSIFY_MODEL_CATALOG = {
  "prowessify-edu-core-v1": {
    baseWeights: "Qwen/Qwen3-32B",
    tier: "primary",
    license: "Apache-2.0",
    label: "PROWESSIFY Core 32B (Qwen3-32B)",
    summary: "Deep Pedagogical Reasoning, Holistic Synthesis & Evaluator",
  },
  "prowessify-edu-mid-14b": {
    baseWeights: "Qwen/Qwen3-14B",
    tier: "mid",
    license: "Apache-2.0",
    label: "PROWESSIFY Mid 14B (Qwen3-14B)",
    summary: "Single-GPU Balanced Reasoning & STEM",
  },
  "prowessify-edu-fast-8b": {
    baseWeights: "Qwen/Qwen3-8B",
    tier: "fast",
    license: "Apache-2.0",
    label: "PROWESSIFY Fast 8B (Qwen3-8B)",
    summary: "Low-Latency Tutoring & Revision",
  },
  "prowessify-edu-edge-4b": {
    baseWeights: "Qwen/Qwen3-4B / Phi-4-mini",
    tier: "edge",
    license: "Apache-2.0",
    label: "PROWESSIFY Edge 4B (Offline GGUF)",
    summary: "Local Desktop & Mobile Offline Adapter",
  },
  "prowessify-local-hybrid-v1": {
    baseWeights: "PROWESSIFY-Symbolic-BKT-RAG",
    tier: "auxiliary",
    license: "Proprietary-Internal",
    label: "PROWESSIFY Hybrid Engine (BKT + RAG + Rubrics)",
    summary: "Zero-GPU Deterministic Reasoning & Mastery Engine",
  },
} as const;

export type ProwessifyModelId = keyof typeof PROWESSIFY_MODEL_CATALOG;

export const ALLOWED_PROWESSIFY_MODELS = new Set<string>(
  Object.keys(PROWESSIFY_MODEL_CATALOG)
);

const METADATA_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata",
  "100.100.100.200",
]);

function isPrivateOrLinkLocalIp(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (METADATA_HOSTS.has(clean)) return true;
  if (clean === "0.0.0.0" || clean === "::") return true;
  if (/^169\.254\.\d+\.\d+$/.test(clean)) return true;
  // Block RFC1918 private subnets for dynamic dashboard-entered URLs unless loopback local daemon
  if (/^10\.\d+\.\d+\.\d+$/.test(clean)) return true;
  if (/^192\.168\.\d+\.\d+$/.test(clean)) return true;
  const match172 = /^172\.(\d+)\.\d+\.\d+$/.exec(clean);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) return true;
  return false;
}

export function validateEndpointUrl(
  rawUrl: string,
  opts: { allowLoopback?: boolean } = { allowLoopback: true }
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: true, url: "" };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid inference endpoint URL." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Inference URL must use https:// or http://." };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (isLoopback) {
    if (!opts.allowLoopback) {
      return { ok: false, error: "Loopback endpoint not permitted in this mode." };
    }
    return { ok: true, url: trimmed.replace(/\/+$/, "") };
  }
  if (isPrivateOrLinkLocalIp(host)) {
    return {
      ok: false,
      error: "Blocked private/metadata endpoint host for SSRF protection.",
    };
  }
  return { ok: true, url: trimmed.replace(/\/+$/, "") };
}

export interface DeploymentRuntimeConfig {
  provider: InferenceProviderKind;
  inferenceUrl: string;
  sttUrl: string;
  embeddingsUrl: string;
  defaultModelId: string;
  edgeModelId: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  circuitBreakerFailureThreshold: number;
  circuitBreakerCooldownMs: number;
  enablePromptInjectionGuard: boolean;
  enableClinicalGuard: boolean;
  updatedAt?: string;
}

export function getRawConfiguredServiceUrls(): {
  inferenceUrl: string;
  sttUrl: string;
  embeddingsUrl: string;
} {
  const row = db
    .prepare("SELECT value_json FROM system_config WHERE key = ?")
    .get("intelligenceDeployment") as { value_json?: string } | undefined;

  let stored: Partial<DeploymentRuntimeConfig> = {};
  if (row?.value_json) {
    try {
      stored = JSON.parse(row.value_json) as Partial<DeploymentRuntimeConfig>;
    } catch {
      stored = {};
    }
  }

  return {
    inferenceUrl:
      stripContainerPlaceholder(process.env.PROWESSIFY_INFERENCE_URL) ||
      stored.inferenceUrl?.trim() ||
      "",
    sttUrl:
      stripContainerPlaceholder(process.env.PROWESSIFY_STT_URL) || stored.sttUrl?.trim() || "",
    embeddingsUrl:
      stripContainerPlaceholder(process.env.PROWESSIFY_EMBEDDINGS_URL) ||
      stored.embeddingsUrl?.trim() ||
      "",
  };
}

function normalizeProviderEnv(
  raw: string,
  hasValidInferenceUrl: boolean
): InferenceProviderKind | undefined {
  const val = stripContainerPlaceholder(raw).toLowerCase();
  if (!val) return undefined;
  if (
    val === "vllm" ||
    val === "tgi" ||
    val === "ollama" ||
    val === "llamacpp" ||
    val === "local_hybrid" ||
    val === "test_adapter"
  ) {
    return val;
  }
  if (val === "llama_cpp") return "llamacpp";
  if (val === "self-hosted" || val === "self_hosted" || val === "openai_compatible") {
    return hasValidInferenceUrl ? "vllm" : "local_hybrid";
  }
  return undefined;
}

export function getDeploymentRuntimeConfig(): DeploymentRuntimeConfig {
  const devCfg = getDeveloperConfig();
  const row = db
    .prepare("SELECT value_json, updated_at FROM system_config WHERE key = ?")
    .get("intelligenceDeployment") as { value_json?: string; updated_at?: string } | undefined;

  let stored: Partial<DeploymentRuntimeConfig> = {};
  if (row?.value_json) {
    try {
      stored = JSON.parse(row.value_json) as Partial<DeploymentRuntimeConfig>;
    } catch {
      stored = {};
    }
  }

  const rawUrls = getRawConfiguredServiceUrls();
  const envModel = stripContainerPlaceholder(process.env.PROWESSIFY_INFERENCE_MODEL);
  const envEdge = stripContainerPlaceholder(process.env.PROWESSIFY_EDGE_MODEL);

  const validInfUrl = validateEndpointUrl(rawUrls.inferenceUrl, { allowLoopback: true });
  const validSttUrl = validateEndpointUrl(rawUrls.sttUrl, { allowLoopback: true });
  const validEmbUrl = validateEndpointUrl(rawUrls.embeddingsUrl, {
    allowLoopback: true,
  });

  const envProvider = normalizeProviderEnv(
    process.env.PROWESSIFY_INFERENCE_PROVIDER || "",
    Boolean(validInfUrl.ok && validInfUrl.url)
  );

  const provider: InferenceProviderKind =
    envProvider ||
    stored.provider ||
    (validInfUrl.ok && validInfUrl.url ? "vllm" : "local_hybrid");

  const defaultModelId =
    envModel ||
    stored.defaultModelId ||
    (devCfg.aiModel && !devCfg.aiModel.toLowerCase().includes("gemini")
      ? devCfg.aiModel
      : "prowessify-edu-core-v1");

  return {
    provider,
    inferenceUrl: validInfUrl.ok ? validInfUrl.url : "",
    sttUrl: validSttUrl.ok ? validSttUrl.url : "",
    embeddingsUrl: validEmbUrl.ok ? validEmbUrl.url : "",
    defaultModelId,
    edgeModelId: envEdge || stored.edgeModelId || "prowessify-edu-edge-4b",
    temperature: Number.isFinite(Number(stored.temperature)) ? Number(stored.temperature) : 0.25,
    maxTokens: Number.isFinite(Number(stored.maxTokens)) ? Number(stored.maxTokens) : 1400,
    timeoutMs: Number.isFinite(Number(stored.timeoutMs)) ? Number(stored.timeoutMs) : 25_000,
    circuitBreakerFailureThreshold: Number.isFinite(Number(stored.circuitBreakerFailureThreshold))
      ? Number(stored.circuitBreakerFailureThreshold)
      : 4,
    circuitBreakerCooldownMs: Number.isFinite(Number(stored.circuitBreakerCooldownMs))
      ? Number(stored.circuitBreakerCooldownMs)
      : 45_000,
    enablePromptInjectionGuard: stored.enablePromptInjectionGuard !== false,
    enableClinicalGuard: stored.enableClinicalGuard !== false,
    updatedAt: row?.updated_at,
  };
}

export function saveDeploymentRuntimeConfig(
  patch: Partial<DeploymentRuntimeConfig>
): DeploymentRuntimeConfig {
  const current = getDeploymentRuntimeConfig();
  if (typeof patch.inferenceUrl === "string" && patch.inferenceUrl.trim()) {
    const check = validateEndpointUrl(patch.inferenceUrl, { allowLoopback: true });
    if (!check.ok) throw new Error(check.error);
    patch.inferenceUrl = check.url;
  }
  if (typeof patch.sttUrl === "string" && patch.sttUrl.trim()) {
    const check = validateEndpointUrl(patch.sttUrl, { allowLoopback: true });
    if (!check.ok) throw new Error(check.error);
    patch.sttUrl = check.url;
  }
  if (typeof patch.embeddingsUrl === "string" && patch.embeddingsUrl.trim()) {
    const check = validateEndpointUrl(patch.embeddingsUrl, { allowLoopback: true });
    if (!check.ok) throw new Error(check.error);
    patch.embeddingsUrl = check.url;
  }

  const merged: DeploymentRuntimeConfig = {
    ...current,
    ...patch,
    updatedAt: nowIso(),
  };

  db.prepare(
    "INSERT OR REPLACE INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)"
  ).run("intelligenceDeployment", JSON.stringify(merged), nowIso());

  return merged;
}

export function resolveInferenceConfig(): InferenceConfig {
  const deploy = getDeploymentRuntimeConfig();
  return {
    provider: deploy.provider,
    inferenceUrl: deploy.inferenceUrl,
    sttUrl: deploy.sttUrl,
    embeddingsUrl: deploy.embeddingsUrl,
    modelId: deploy.defaultModelId,
    edgeModelId: deploy.edgeModelId,
    apiKey: stripContainerPlaceholder(process.env.PROWESSIFY_INFERENCE_API_KEY),
    timeoutMs: deploy.timeoutMs,
    maxRetries: 1,
    temperature: deploy.temperature,
    maxTokens: deploy.maxTokens,
    circuitBreakerFailureThreshold: deploy.circuitBreakerFailureThreshold,
    circuitBreakerCooldownMs: deploy.circuitBreakerCooldownMs,
  };
}
