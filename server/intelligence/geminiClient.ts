import { GoogleGenAI } from "@google/genai";
import { stripContainerPlaceholder } from "../secrets.ts";
import type { InferenceRequest } from "./types.ts";

export const HOSTED_GEMINI_FAST_MODEL_ID = "gemini-3.5-flash-lite";
export const HOSTED_GEMINI_MODEL_ID = "gemini-helium";

let cachedClient: GoogleGenAI | null = null;
let cachedKey = "";

export function getHostedGeminiApiKey(): string {
  return stripContainerPlaceholder(process.env.GEMINI_API_KEY);
}

/**
 * Returns true when the server-side Gemini API key is configured and runtime is not a Vitest suite.
 * Tests use explicit deterministic adapters or offline fallback unless they test this module directly.
 */
export function isHostedGeminiAvailable(): boolean {
  if (process.env.VITEST || process.env.NODE_ENV === "test") {
    return false;
  }
  return Boolean(getHostedGeminiApiKey());
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = getHostedGeminiApiKey();
  if (!apiKey) {
    throw new Error("Hosted Gemini API key is not configured.");
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

function buildGeminiPayload(req: InferenceRequest): {
  model: string;
  input: string;
  systemInstruction?: string;
} {
  const systemParts = req.messages
    .filter((m) => m.role === "system" && m.content.trim())
    .map((m) => m.content.trim());

  if (req.expectJson) {
    systemParts.push(
      "Respond strictly with a single valid JSON object. Do not wrap in markdown fences or add commentary."
    );
  }

  const conversationTurns = req.messages.filter((m) => m.role !== "system" && m.content.trim());

  const input =
    conversationTurns.length === 1
      ? conversationTurns[0].content.trim()
      : conversationTurns
          .map((m) => `${m.role === "assistant" ? "Tutor" : "Student"}: ${m.content.trim()}`)
          .join("\n\n");

  const systemInstruction = systemParts.join("\n\n") || undefined;

  return {
    model: HOSTED_GEMINI_FAST_MODEL_ID,
    input: input || "Hello",
    systemInstruction,
  };
}

export async function invokeHostedGemini(req: InferenceRequest): Promise<{
  text: string;
  modelUsed: string;
  tokensIn: number;
  tokensOut: number;
}> {
  const ai = getGeminiClient();
  const { model, input, systemInstruction } = buildGeminiPayload(req);

  const interaction = await ai.interactions.create({
    model,
    input,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    generation_config: { thinking_level: "minimal" as const },
    store: false,
  });

  const text = (interaction.output_text ?? "").trim();
  if (!text) {
    throw new Error("Hosted Gemini API returned an empty response.");
  }

  return {
    text,
    modelUsed: model,
    tokensIn: Math.max(1, Math.ceil((input.length + (systemInstruction?.length || 0)) / 4)),
    tokensOut: Math.max(1, Math.ceil(text.length / 4)),
  };
}

export async function streamHostedGemini(
  req: InferenceRequest,
  onDelta: (chunk: string) => void
): Promise<{
  text: string;
  modelUsed: string;
  tokensIn: number;
  tokensOut: number;
}> {
  const ai = getGeminiClient();
  const { model, input, systemInstruction } = buildGeminiPayload(req);

  const stream = await ai.interactions.create({
    model,
    input,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    generation_config: { thinking_level: "minimal" as const },
    stream: true,
    store: false,
  });

  let fullText = "";
  for await (const event of stream) {
    if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
      fullText += event.delta.text;
      onDelta(event.delta.text);
    }
  }

  const trimmed = fullText.trim();
  if (!trimmed) {
    throw new Error("Hosted Gemini API returned an empty stream.");
  }

  return {
    text: trimmed,
    modelUsed: model,
    tokensIn: Math.max(1, Math.ceil((input.length + (systemInstruction?.length || 0)) / 4)),
    tokensOut: Math.max(1, Math.ceil(trimmed.length / 4)),
  };
}
