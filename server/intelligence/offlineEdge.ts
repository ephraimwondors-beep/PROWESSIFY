import { db } from "../db.ts";
import { ensureSeededCurriculumKnowledgeBase } from "./knowledgeBase.ts";
import { getStudentKnowledgeSnapshot } from "./learningEngine.ts";

export interface OfflineEdgeManifest {
  edgeRuntimeTargets: Array<{
    platform: "android_capacitor" | "windows_electron" | "web_pwa";
    engine: string;
    recommendedModel: string;
    quantization: string;
    approxDownloadMb: number;
    minRamGb: number;
    localEndpointDefault: string;
    offlineCapabilities: string[];
  }>;
  supportedFeaturesWithoutInternet: string[];
  featuresRequiringServerSync: string[];
}

export function getOfflineEdgeManifest(): OfflineEdgeManifest {
  return {
    edgeRuntimeTargets: [
      {
        platform: "android_capacitor",
        engine: "llama.cpp / MLC-LLM JNI Bridge",
        recommendedModel: "Qwen2.5-1.5B-Instruct / Qwen3-4B",
        quantization: "Q4_K_M",
        approxDownloadMb: 1150,
        minRamGb: 4,
        localEndpointDefault: "http://127.0.0.1:8080",
        offlineCapabilities: [
          "Offline Curriculum RAG Flashcards & Concept Lookup",
          "Offline Bayesian Mastery & SM-2 Spaced Repetition Queue",
          "Local Step-by-Step Hinting (when local GGUF model installed)",
        ],
      },
      {
        platform: "windows_electron",
        engine: "Ollama or llama.cpp Desktop Daemon",
        recommendedModel: "Qwen3-4B / Phi-4-mini (Q4_K_M)",
        quantization: "Q4_K_M",
        approxDownloadMb: 2550,
        minRamGb: 8,
        localEndpointDefault: "http://127.0.0.1:11434",
        offlineCapabilities: [
          "Offline Socratic STEM & Writing Hints via localhost Ollama/llama.cpp",
          "Offline Curriculum KB Search & Misconception Checks",
          "Background Mutation & BKT State Sync on Reconnect",
        ],
      },
      {
        platform: "web_pwa",
        engine: "IndexedDB + PROWESSIFY Deterministic Local Tutor Engine",
        recommendedModel: "prowessify-local-hybrid-v1 (browser bundle)",
        quantization: "Symbolic + Compact KB (<2MB)",
        approxDownloadMb: 2,
        minRamGb: 2,
        localEndpointDefault: "browser://local-intelligence",
        offlineCapabilities: [
          "Instant Offline Curriculum Fact Retrieval",
          "Offline Arithmetic/Algebra Slip Diagnostics & Flashcard SM-2 Queue",
          "Queued Study Reflections & Mastery Updates Synced on Reconnect",
        ],
      },
    ],
    supportedFeaturesWithoutInternet: [
      "Curriculum reference snippet lookup ([Retrieved Curriculum Fact])",
      "SM-2 spaced repetition review & confidence calibration",
      "Basic algebraic/critical-thinking checklist evaluation",
      "Local Electron localhost Ollama / llama.cpp inference (if installed on Windows PC)",
    ],
    featuresRequiringServerSync: [
      "Multi-student institution misconception clustering",
      "Cloud 32B reasoning synthesis & verified educator approval persistence",
      "Cross-device guardian consent audit verification",
    ],
  };
}

export function buildOfflineCurriculumSyncPack(studentId: string, curriculum?: string) {
  ensureSeededCurriculumKnowledgeBase();
  const docs = db
    .prepare(
      `SELECT d.id, d.curriculum, d.subject, d.topic_key, d.title, d.license, c.content
       FROM curriculum_kb_documents d
       JOIN curriculum_kb_chunks c ON c.document_id = d.id
       WHERE (? = '' OR d.curriculum = ? OR d.curriculum = 'General')
       ORDER BY d.id, c.chunk_index
       LIMIT 60`
    )
    .all(curriculum || "", curriculum || "") as Array<Record<string, unknown>>;

  const bkt = getStudentKnowledgeSnapshot(studentId);
  return {
    generatedAt: new Date().toISOString(),
    curriculumFilter: curriculum || "All",
    manifest: getOfflineEdgeManifest(),
    kbSnippets: docs.map((d) => ({
      documentId: String(d.id),
      curriculum: String(d.curriculum),
      subject: String(d.subject),
      topicKey: String(d.topic_key),
      title: String(d.title),
      content: String(d.content),
    })),
    knowledgeStates: bkt.states,
    recommendedNextFocus: bkt.recommendedNextFocus,
  };
}
