import { clip, db, newId, nowIso } from "../db.ts";
import {
  ALLOWED_PROWESSIFY_MODELS,
  getRawConfiguredServiceUrls,
  PROWESSIFY_MODEL_CATALOG,
  resolveInferenceConfig,
  validateEndpointUrl,
} from "./config.ts";
import type {
  OptionalIntelligenceServiceState,
  ServiceHealthProbeResult,
} from "../../src/types/prowessify.ts";
import {
  HOSTED_GEMINI_FAST_MODEL_ID,
  invokeHostedGemini,
  isHostedGeminiAvailable,
} from "./geminiClient.ts";
import type {
  ExecutionMode,
  InferenceProviderKind,
  InferenceRequest,
  InferenceResponse,
} from "./types.ts";

export interface InferenceTestAdapter {
  generate: (req: InferenceRequest) => Promise<{
    text: string;
    modelUsed?: string;
    tokensIn?: number;
    tokensOut?: number;
  }>;
  transcribe?: (args: {
    audioBase64: string;
    mimeType: string;
    promptHint?: string;
    language?: string;
  }) => Promise<{ transcript: string; modelUsed?: string }>;
  embed?: (args: {
    texts: string[];
    model?: string;
  }) => Promise<{ embeddings: number[][]; modelUsed?: string }>;
}

let testAdapter: InferenceTestAdapter | null = null;

export function setInferenceAdapterForTesting(adapter: InferenceTestAdapter | null): void {
  testAdapter = adapter;
}

export function getTestInferenceAdapter(): InferenceTestAdapter | null {
  return testAdapter;
}

const circuitState = {
  consecutiveFailures: 0,
  openedAtMs: 0,
  lastError: "",
};

export function resetInferenceCircuitBreaker(): void {
  circuitState.consecutiveFailures = 0;
  circuitState.openedAtMs = 0;
  circuitState.lastError = "";
}

export function isCircuitBreakerOpen(cooldownMs: number): boolean {
  if (circuitState.openedAtMs === 0) return false;
  if (Date.now() - circuitState.openedAtMs >= cooldownMs) {
    circuitState.openedAtMs = 0;
    circuitState.consecutiveFailures = 0;
    return false;
  }
  return true;
}

export function getOptionalServicesStatus(): {
  inference: OptionalIntelligenceServiceState;
  embeddings: OptionalIntelligenceServiceState;
  stt: OptionalIntelligenceServiceState;
} {
  const cfg = resolveInferenceConfig();
  const raw = getRawConfiguredServiceUrls();
  const open = isCircuitBreakerOpen(cfg.circuitBreakerCooldownMs);

  const infCheck = raw.inferenceUrl
    ? validateEndpointUrl(raw.inferenceUrl, { allowLoopback: true })
    : null;
  const embCheck = raw.embeddingsUrl
    ? validateEndpointUrl(raw.embeddingsUrl, { allowLoopback: true })
    : null;
  const sttCheck = raw.sttUrl
    ? validateEndpointUrl(raw.sttUrl, { allowLoopback: true })
    : null;

  const inference: OptionalIntelligenceServiceState =
    infCheck && !infCheck.ok
      ? {
          configured: false,
          enabled: false,
          status: "invalid_url",
          mode: "local_deterministic_hybrid",
          modelId: "prowessify-local-hybrid-v1",
          contract: "POST /v1/chat/completions (OpenAI-compatible)",
          message: `PROWESSIFY_INFERENCE_URL rejected (${infCheck.error}); falling back to PROWESSIFY Local Hybrid engine.`,
        }
      : cfg.inferenceUrl
        ? {
            configured: true,
            enabled: !open,
            status: "configured",
            mode: open ? "local_deterministic_hybrid" : "open_weight_http",
            modelId: cfg.modelId,
            contract: "POST /v1/chat/completions (OpenAI-compatible)",
            message: open
              ? "Open-weight inference URL configured, but circuit breaker is temporarily open; using Local Hybrid fallback."
              : `Open-weight inference endpoint configured (${cfg.provider} · ${cfg.modelId}).`,
          }
        : {
            configured: false,
            enabled: Boolean(testAdapter),
            status: "disabled",
            mode: testAdapter ? "test_adapter" : "local_deterministic_hybrid",
            modelId: "prowessify-local-hybrid-v1",
            contract: "POST /v1/chat/completions (OpenAI-compatible)",
            message:
              "External open-weight inference server (PROWESSIFY_INFERENCE_URL) is not deployed; operating on PROWESSIFY Local Hybrid engine (BKT + Curriculum RAG + Rubrics).",
          };

  const embeddings: OptionalIntelligenceServiceState =
    embCheck && !embCheck.ok
      ? {
          configured: false,
          enabled: false,
          status: "invalid_url",
          mode: "lexical_trigram_fallback",
          modelId: "BAAI/bge-m3",
          contract: "POST /v1/embeddings { model: 'BAAI/bge-m3', input }",
          message: `PROWESSIFY_EMBEDDINGS_URL rejected (${embCheck.error}); curriculum search continues using lexical + trigram retrieval.`,
        }
      : cfg.embeddingsUrl
        ? {
            configured: true,
            enabled: true,
            status: "configured",
            mode: "bge_m3_dense_http",
            modelId: "BAAI/bge-m3",
            contract: "POST /v1/embeddings { model: 'BAAI/bge-m3', input }",
            message: "Self-hosted dense embeddings service (BAAI/bge-m3 via PROWESSIFY_EMBEDDINGS_URL) is configured.",
          }
        : {
            configured: false,
            enabled: Boolean(testAdapter?.embed),
            status: "disabled",
            mode: testAdapter?.embed ? "test_adapter" : "lexical_trigram_fallback",
            modelId: "BAAI/bge-m3",
            contract: "POST /v1/embeddings { model: 'BAAI/bge-m3', input }",
            message:
              "Self-hosted dense embeddings service (PROWESSIFY_EMBEDDINGS_URL / BAAI/bge-m3) is not deployed; disabled gracefully with lexical + character-trigram hybrid retrieval active.",
          };

  const stt: OptionalIntelligenceServiceState =
    sttCheck && !sttCheck.ok
      ? {
          configured: false,
          enabled: false,
          status: "invalid_url",
          mode: "disabled",
          modelId: "Systran/faster-whisper-small",
          contract: "POST /v1/audio/transcriptions (multipart/form-data: file, model, prompt?, language?)",
          message: `PROWESSIFY_STT_URL rejected (${sttCheck.error}); voice transcription is disabled gracefully.`,
        }
      : cfg.sttUrl
        ? {
            configured: true,
            enabled: true,
            status: "configured",
            mode: "faster_whisper_http",
            modelId: "Systran/faster-whisper-small",
            contract: "POST /v1/audio/transcriptions (multipart/form-data: file, model, prompt?, language?)",
            message:
              "Self-hosted Speech-to-Text service (Systran/faster-whisper via PROWESSIFY_STT_URL) is configured.",
          }
        : {
            configured: false,
            enabled: Boolean(testAdapter?.transcribe),
            status: "disabled",
            mode: testAdapter?.transcribe ? "test_adapter" : "disabled",
            modelId: "Systran/faster-whisper-small",
            contract: "POST /v1/audio/transcriptions (multipart/form-data: file, model, prompt?, language?)",
            message:
              "Self-hosted Speech-to-Text service (PROWESSIFY_STT_URL / faster-whisper) is not deployed; audio transcription is disabled gracefully while typed input remains available.",
          };

  return { inference, embeddings, stt };
}

export function getActiveInferenceStatus(): {
  executionMode: ExecutionMode;
  provider: InferenceProviderKind;
  inferenceConfigured: boolean;
  hostedAiConfigured: boolean;
  hostedModelId: string;
  sttConfigured: boolean;
  embeddingsConfigured: boolean;
  activeModelId: string;
  edgeModelId: string;
  circuitBreakerOpen: boolean;
  consecutiveFailures: number;
  lastError: string;
  optionalServices: ReturnType<typeof getOptionalServicesStatus>;
} {
  const cfg = resolveInferenceConfig();
  const hasHttp = Boolean(cfg.inferenceUrl);
  const hasHostedGemini = isHostedGeminiAvailable();
  const open = isCircuitBreakerOpen(cfg.circuitBreakerCooldownMs);
  const executionMode: ExecutionMode = testAdapter
    ? "test_adapter"
    : hasHttp && !open
      ? "open_weight_http"
      : hasHostedGemini
        ? "hosted_gemini_api"
        : "local_deterministic_hybrid";

  return {
    executionMode,
    provider: testAdapter
      ? "test_adapter"
      : hasHttp && !open
        ? cfg.provider
        : hasHostedGemini
          ? "gemini_hosted"
          : "local_hybrid",
    inferenceConfigured: hasHttp,
    hostedAiConfigured: hasHostedGemini,
    hostedModelId: hasHostedGemini ? HOSTED_GEMINI_FAST_MODEL_ID : "",
    sttConfigured: Boolean(cfg.sttUrl),
    embeddingsConfigured: Boolean(cfg.embeddingsUrl),
    activeModelId:
      hasHttp && !open
        ? cfg.modelId
        : hasHostedGemini
          ? HOSTED_GEMINI_FAST_MODEL_ID
          : "prowessify-local-hybrid-v1",
    edgeModelId: cfg.edgeModelId,
    circuitBreakerOpen: open,
    consecutiveFailures: circuitState.consecutiveFailures,
    lastError: circuitState.lastError,
    optionalServices: getOptionalServicesStatus(),
  };
}

export function resolveModelForTask(requested?: unknown, fallback = "prowessify-edu-core-v1"): string {
  if (typeof requested === "string") {
    const trimmed = requested.trim();
    if (ALLOWED_PROWESSIFY_MODELS.has(trimmed)) return trimmed;
  }
  // Check active canary or primary model in registry if present
  try {
    const active = db
      .prepare(
        "SELECT id, canary_pct FROM ai_model_registry WHERE status IN ('active', 'canary') AND tier IN ('primary', 'mid', 'fast') ORDER BY CASE WHEN status = 'canary' THEN 0 ELSE 1 END, updated_at DESC LIMIT 2"
      )
      .all() as Array<{ id: string; canary_pct: number }>;
    const canary = active.find((m) => m.canary_pct > 0 && m.canary_pct < 100);
    if (canary && Math.random() * 100 < canary.canary_pct) {
      return canary.id;
    }
    if (active[0]?.id && ALLOWED_PROWESSIFY_MODELS.has(active[0].id)) {
      return active[0].id;
    }
  } catch {
    // non-fatal fallback if table query unavailable
  }
  return ALLOWED_PROWESSIFY_MODELS.has(fallback) ? fallback : "prowessify-edu-core-v1";
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function extractJsonObject(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "{}";
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function recordInferenceLog(params: {
  taskType: string;
  moduleRouted: string;
  modelId: string;
  provider: string;
  offlineMode?: boolean;
  promptInjectionFlagged?: boolean;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  costEstimateUsd: number;
  schemaValid: boolean;
  outcome: "ok" | "fallback" | "error";
  errorCode?: string;
}): void {
  try {
    db.prepare(
      `INSERT INTO ai_inference_logs (
        id, task_type, module_routed, model_id, provider, offline_mode,
        prompt_injection_flagged, latency_ms, tokens_in, tokens_out,
        cost_estimate_usd, schema_valid, outcome, error_code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId(),
      clip(params.taskType, 64),
      clip(params.moduleRouted, 64),
      clip(params.modelId, 80),
      clip(params.provider, 40),
      params.offlineMode ? 1 : 0,
      params.promptInjectionFlagged ? 1 : 0,
      Math.max(0, Math.round(params.latencyMs)),
      Math.max(0, Math.round(params.tokensIn)),
      Math.max(0, Math.round(params.tokensOut)),
      Number(params.costEstimateUsd.toFixed(6)),
      params.schemaValid ? 1 : 0,
      params.outcome,
      clip(params.errorCode || "", 80),
      nowIso()
    );
  } catch {
    // Telemetry write failure never interrupts educational workflows
  }
}

async function runWithTimeoutAndRetry<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  maxRetries: number
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await Promise.race([
        operation(),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => {
            clearTimeout(timer);
            reject(new Error(`AI service request timed out after ${timeoutMs}ms.`));
          }, timeoutMs);
        }),
      ]);
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      const isDailyQuota =
        msg.includes("per day") || msg.includes("daily quota") || msg.includes("requests per day");
      const isTimeout = msg.includes("timed out");
      const isTransient =
        !isDailyQuota &&
        !isTimeout &&
        (msg.includes("429") ||
          msg.includes("503") ||
          msg.includes("502") ||
          msg.includes("econnreset") ||
          msg.includes("unavailable") ||
          msg.includes("fetch failed"));
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Inference request failed.");
}

function mapModelIdToExternalWeightsName(modelId: string, provider: InferenceProviderKind): string {
  const entry = PROWESSIFY_MODEL_CATALOG[modelId as keyof typeof PROWESSIFY_MODEL_CATALOG];
  if (!entry) return process.env.PROWESSIFY_INFERENCE_MODEL?.trim() || "Qwen/Qwen3-32B";
  if (provider === "ollama") {
    if (modelId.includes("8b")) return "qwen3:8b";
    if (modelId.includes("14b")) return "qwen3:14b";
    if (modelId.includes("edge") || modelId.includes("4b")) return "qwen3:4b";
    return "qwen3:32b";
  }
  return entry.baseWeights;
}

/**
 * Invokes configured open-weight inference server (vLLM, TGI, Ollama, llama.cpp) or test adapter.
 * Returns null if no external inference endpoint is configured (or if circuit breaker is open and
 * `requireExternalAdapter` is false) so callers explicitly run Prowessify's deterministic hybrid engine.
 */
export async function invokeOpenWeightModel(
  req: InferenceRequest
): Promise<InferenceResponse | null> {
  const cfg = resolveInferenceConfig();
  const started = Date.now();
  const selectedModel = resolveModelForTask(req.modelOverride, cfg.modelId);
  const promptChars = req.messages.map((m) => m.content).join("\n");
  const estIn = estimateTokens(promptChars);

  // 1. Deterministic test adapter path (for unit & integration tests)
  if (testAdapter) {
    const raw = await runWithTimeoutAndRetry(
      () => testAdapter!.generate(req),
      cfg.timeoutMs,
      cfg.maxRetries
    );
    const latencyMs = Date.now() - started;
    const text = req.expectJson ? extractJsonObject(raw.text) : raw.text.trim();
    if (req.expectJson) {
      JSON.parse(text);
    }
    const tokensOut = raw.tokensOut ?? estimateTokens(text);
    return {
      text,
      modelUsed: raw.modelUsed || selectedModel,
      provider: "test_adapter",
      executionMode: "test_adapter",
      tokensIn: raw.tokensIn ?? estIn,
      tokensOut,
      latencyMs,
      costEstimateUsd: 0,
      schemaValid: true,
    };
  }

  // 2. External Open-Weight HTTP Inference Server (vLLM / TGI / Ollama / llama.cpp OpenAI-compatible API)
  if (!cfg.inferenceUrl || isCircuitBreakerOpen(cfg.circuitBreakerCooldownMs)) {
    if (req.requireExternalAdapter) {
      throw new Error(
        "No active open-weight inference endpoint configured (PROWESSIFY_INFERENCE_URL)."
      );
    }
    // 2b. Server-side hosted Gemini API fallback (zero GPU server required!)
    if (isHostedGeminiAvailable()) {
      const gemResult = await runWithTimeoutAndRetry(
        () => invokeHostedGemini(req),
        Math.min(Math.max(cfg.timeoutMs, 15_000), 20_000),
        1
      );
      const finalText = req.expectJson ? extractJsonObject(gemResult.text) : gemResult.text;
      if (req.expectJson) {
        JSON.parse(finalText);
      }
      return {
        text: finalText,
        modelUsed: gemResult.modelUsed,
        provider: "gemini_hosted",
        executionMode: "hosted_gemini_api",
        tokensIn: gemResult.tokensIn,
        tokensOut: gemResult.tokensOut,
        latencyMs: Date.now() - started,
        costEstimateUsd: 0,
        schemaValid: true,
      };
    }
    return null;
  }

  const endpointCheck = validateEndpointUrl(cfg.inferenceUrl, { allowLoopback: true });
  if (!endpointCheck.ok || !endpointCheck.url) {
    throw new Error(endpointCheck.ok ? "Invalid inference URL." : endpointCheck.error);
  }

  const targetUrl = `${endpointCheck.url}/v1/chat/completions`;
  const externalModelName = mapModelIdToExternalWeightsName(selectedModel, cfg.provider);

  try {
    const result = await runWithTimeoutAndRetry(
      async () => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (cfg.apiKey) {
          headers.Authorization = `Bearer ${cfg.apiKey}`;
        }
        const payload = {
          model: externalModelName,
          messages: req.messages,
          temperature: req.temperature ?? cfg.temperature,
          max_tokens: req.maxTokens ?? cfg.maxTokens,
          ...(req.expectJson ? { response_format: { type: "json_object" } } : {}),
        };
        const resp = await fetch(targetUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => "");
          throw new Error(`Open-weight inference server error (${resp.status}): ${errText.slice(0, 200)}`);
        }
        return (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          model?: string;
        };
      },
      cfg.timeoutMs,
      cfg.maxRetries
    );

    circuitState.consecutiveFailures = 0;
    circuitState.lastError = "";

    const rawText = String(result.choices?.[0]?.message?.content || "").trim();
    const finalText = req.expectJson ? extractJsonObject(rawText) : rawText;
    if (req.expectJson) {
      JSON.parse(finalText);
    }

    const tokensIn = Number(result.usage?.prompt_tokens ?? estIn);
    const tokensOut = Number(result.usage?.completion_tokens ?? estimateTokens(finalText));
    const latencyMs = Date.now() - started;
    // Self-hosted open-weight cost estimate (~$0.0002 per 1k tokens amortized GPU server cost)
    const costEstimateUsd = ((tokensIn + tokensOut) / 1000) * 0.0002;

    return {
      text: finalText,
      modelUsed: result.model || selectedModel,
      provider: cfg.provider,
      executionMode: "open_weight_http",
      tokensIn,
      tokensOut,
      latencyMs,
      costEstimateUsd,
      schemaValid: true,
    };
  } catch (err: unknown) {
    circuitState.consecutiveFailures += 1;
    circuitState.lastError = err instanceof Error ? err.message : "Inference error";
    if (circuitState.consecutiveFailures >= cfg.circuitBreakerFailureThreshold) {
      circuitState.openedAtMs = Date.now();
    }
    throw err;
  }
}

export async function transcribeWithSelfHostedStt(params: {
  audioBase64: string;
  mimeType: string;
  promptHint?: string;
  language?: string;
}): Promise<{ transcript: string; modelUsed: string; latencyMs: number }> {
  const started = Date.now();
  if (testAdapter?.transcribe) {
    const res = await testAdapter.transcribe(params);
    return {
      transcript: res.transcript.trim(),
      modelUsed: res.modelUsed || "prowessify-whisper-stt",
      latencyMs: Date.now() - started,
    };
  }

  const cfg = resolveInferenceConfig();
  if (!cfg.sttUrl) {
    throw new Error(
      "Self-hosted Speech-to-Text service (PROWESSIFY_STT_URL / faster-whisper) is not configured in this environment."
    );
  }
  const urlCheck = validateEndpointUrl(cfg.sttUrl, { allowLoopback: true });
  if (!urlCheck.ok || !urlCheck.url) {
    throw new Error(urlCheck.ok ? "Invalid STT URL." : urlCheck.error);
  }

  const audioBuffer = Buffer.from(params.audioBase64, "base64");
  const form = new FormData();
  const ext = params.mimeType.includes("mp3") || params.mimeType.includes("mpeg")
    ? "mp3"
    : params.mimeType.includes("wav")
      ? "wav"
      : params.mimeType.includes("ogg")
        ? "ogg"
        : params.mimeType.includes("mp4") || params.mimeType.includes("m4a")
          ? "m4a"
          : "webm";
  form.append("file", new Blob([audioBuffer], { type: params.mimeType }), `recording.${ext}`);
  form.append("model", "Systran/faster-whisper-small");
  if (params.promptHint) {
    form.append("prompt", params.promptHint);
  }
  if (params.language && /^(en|sw|fr)$/i.test(params.language.trim())) {
    form.append("language", params.language.trim().toLowerCase());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  let resp: Response;
  try {
    resp = await fetch(`${urlCheck.url}/v1/audio/transcriptions`, {
      method: "POST",
      body: form,
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Self-hosted STT request timed out after ${cfg.timeoutMs}ms.`, { cause: err });
    }
    throw new Error(
      `Self-hosted STT service unavailable: ${err instanceof Error ? err.message : "connection failed"}`,
      { cause: err }
    );
  } finally {
    clearTimeout(timer);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`Self-hosted STT error (${resp.status}): ${text.slice(0, 180)}`);
  }
  const data = (await resp.json()) as { text?: string };
  return {
    transcript: String(data.text || "").trim(),
    modelUsed: "prowessify-whisper-stt",
    latencyMs: Date.now() - started,
  };
}

export async function probeOptionalServiceHealth(
  service: "inference" | "embeddings" | "stt"
): Promise<ServiceHealthProbeResult> {
  const cfg = resolveInferenceConfig();
  const rawUrls = getRawConfiguredServiceUrls();
  const rawUrl =
    service === "inference"
      ? rawUrls.inferenceUrl
      : service === "embeddings"
        ? rawUrls.embeddingsUrl
        : rawUrls.sttUrl;
  const serviceName =
    service === "inference"
      ? "Open-Weight Inference (PROWESSIFY_INFERENCE_URL)"
      : service === "embeddings"
        ? "Dense Embeddings (PROWESSIFY_EMBEDDINGS_URL / BAAI/bge-m3)"
        : "Speech-to-Text (PROWESSIFY_STT_URL / faster-whisper)";

  if (!rawUrl) {
    return {
      configured: false,
      enabled: false,
      reachable: false,
      status: "disabled",
      endpoint: "(not deployed)",
      latencyMs: 0,
      detail: `${serviceName} is not deployed in this environment and is disabled gracefully.`,
    };
  }

  const check = validateEndpointUrl(rawUrl, { allowLoopback: true });
  if (!check.ok || !check.url) {
    return {
      configured: false,
      enabled: false,
      reachable: false,
      status: "disabled",
      endpoint: "(blocked/invalid URL)",
      latencyMs: 0,
      detail: `${serviceName} rejected: ${check.ok ? "Invalid URL" : check.error}`,
    };
  }

  const probePaths =
    service === "inference" ? ["/v1/models"] : ["/health", "/v1/models"];
  const started = Date.now();
  let lastHttpStatus = 0;

  for (const suffix of probePaths) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const resp = await fetch(`${check.url}${suffix}`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        return {
          configured: true,
          enabled: true,
          reachable: true,
          status: "healthy",
          endpoint: check.url,
          latencyMs: Date.now() - started,
          detail: `${serviceName} healthy via ${suffix} (HTTP ${resp.status}).`,
        };
      }
      lastHttpStatus = resp.status;
      if (resp.status !== 404 && resp.status !== 405) {
        return {
          configured: true,
          enabled: true,
          reachable: false,
          status: "unreachable",
          endpoint: check.url,
          latencyMs: Date.now() - started,
          detail: `${serviceName} returned HTTP ${resp.status} on ${suffix}.`,
        };
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      return {
        configured: true,
        enabled: true,
        reachable: false,
        status: "unreachable",
        endpoint: check.url,
        latencyMs: Date.now() - started,
        detail:
          err instanceof Error && err.name === "AbortError"
            ? `${serviceName} health check timed out.`
            : err instanceof Error
              ? err.message
              : "Endpoint unreachable.",
      };
    }
  }

  return {
    configured: true,
    enabled: true,
    reachable: false,
    status: "unreachable",
    endpoint: check.url,
    latencyMs: Date.now() - started,
    detail: `${serviceName} health endpoint returned HTTP ${lastHttpStatus || 404}.`,
  };
}

export async function probeAllServicesHealth(): Promise<{
  inference: ServiceHealthProbeResult;
  embeddings: ServiceHealthProbeResult;
  stt: ServiceHealthProbeResult;
}> {
  const [inference, embeddings, stt] = await Promise.all([
    probeOptionalServiceHealth("inference"),
    probeOptionalServiceHealth("embeddings"),
    probeOptionalServiceHealth("stt"),
  ]);
  return { inference, embeddings, stt };
}

export async function probeInferenceHealth(): Promise<{
  reachable: boolean;
  provider: string;
  endpoint: string;
  latencyMs: number;
  detail: string;
}> {
  const cfg = resolveInferenceConfig();
  const inf = await probeOptionalServiceHealth("inference");
  if (!inf.configured) {
    return {
      reachable: false,
      provider: "local_hybrid",
      endpoint: "(none configured)",
      latencyMs: 0,
      detail:
        "No external vLLM / TGI / Ollama / llama.cpp URL configured. Active engine: PROWESSIFY Local Hybrid (BKT + Curriculum RAG + Rubrics).",
    };
  }
  return {
    reachable: inf.reachable,
    provider: cfg.provider,
    endpoint: inf.endpoint,
    latencyMs: inf.latencyMs,
    detail: inf.reachable ? "Open-weight endpoint healthy." : inf.detail,
  };
}
