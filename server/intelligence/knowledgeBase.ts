import { clip, db, newId, nowIso } from "../db.ts";
import { resolveInferenceConfig, validateEndpointUrl } from "./config.ts";
import { getTestInferenceAdapter } from "./modelClient.ts";
import type { CurriculumFactSnippet } from "./types.ts";
import type { CurriculumSystem } from "../../src/types/prowessify.ts";

interface SeedDocSpec {
  id: string;
  curriculum: CurriculumSystem | "General";
  country: string;
  subject: string;
  topicKey: string;
  gradeBand: string;
  title: string;
  license: string;
  content: string;
}

const SEEDED_CURRICULUM_DOCS: SeedDocSpec[] = [
  {
    id: "kb-cbc-math-linear-quad",
    curriculum: "CBC",
    country: "Kenya",
    subject: "Mathematics",
    topicKey: "math_linear_quadratic_algebra",
    gradeBand: "Grade 9-10",
    title: "KICD CBC Algebra: Linear Equations & Completing the Square",
    license: "PROWESSIFY Curated CBC Syllabus Summary",
    content:
      "In Kenya KICD CBC Grade 9-10 Mathematics, solving linear equations preserves equality by applying identical inverse operations to both sides. For quadratic expressions ax^2 + bx + c = 0 (with a != 0), equivalent valid solution methods include factorization, completing the square a(x + b/(2a))^2 + (c - b^2/(4a)) = 0, and the quadratic formula x = (-b +- sqrt(b^2 - 4ac)) / (2a). Note the common misconception: (x + y)^2 equals x^2 + 2xy + y^2, NEVER x^2 + y^2.",
  },
  {
    id: "kb-844-math-ratios-budgets",
    curriculum: "8-4-4",
    country: "Kenya",
    subject: "Mathematics",
    topicKey: "math_commercial_arithmetic_ratios",
    gradeBand: "Form 1-2",
    title: "8-4-4 Commercial Arithmetic, Ratios & Constraint Word Problems",
    license: "PROWESSIFY Curated 8-4-4 Syllabus Summary",
    content:
      "Form 1-2 Commercial Arithmetic and Ratio problem-solving require four verification steps: (1) identify fixed non-optional costs or constraints first, (2) convert mixed units into a single consistent unit before dividing or multiplying, (3) apply integer floor truncation when counting indivisible physical items such as trays or containers, and (4) verify remainder change against the original total budget.",
  },
  {
    id: "kb-igcse-physics-kinematics",
    curriculum: "IGCSE",
    country: "Global",
    subject: "Physics",
    topicKey: "physics_kinematics_forces",
    gradeBand: "Year 10-11",
    title: "IGCSE Physics: Motion, Constant Acceleration & Newton's Laws",
    license: "PROWESSIFY Curated IGCSE Physics Reference",
    content:
      "Under uniform acceleration, velocity-time graph gradient equals acceleration a = (v - u)/t while area under the velocity-time curve gives displacement s = ut + 0.5at^2. By Newton's Second Law, net unbalanced force equals mass times acceleration (F_net = ma). Common misconception: an object moving at constant velocity has zero net force, not a forward driving force exceeding friction.",
  },
  {
    id: "kb-cbc-chem-stoichiometry",
    curriculum: "CBC",
    country: "Kenya",
    subject: "Chemistry",
    topicKey: "chemistry_moles_stoichiometry",
    gradeBand: "Grade 10-12",
    title: "Chemistry Mole Concept, Limiting Reagents & Balanced Equations",
    license: "PROWESSIFY Curated STEM Reference",
    content:
      "Stoichiometric calculations rely on mole ratios from balanced chemical equations: n = m / M (moles = mass in grams divided by molar mass in g/mol) and concentration C = n / V (with volume V in dm^3 = liters). A common error is comparing reactant masses directly instead of dividing by molar mass and stoichiometric coefficients to identify the limiting reagent.",
  },
  {
    id: "kb-ib-bio-photosynthesis-resp",
    curriculum: "IB",
    country: "Global",
    subject: "Biology",
    topicKey: "biology_cellular_energetics",
    gradeBand: "DP / Grade 11-12",
    title: "Cellular Energetics: Photosynthesis & Aerobic Respiration",
    license: "PROWESSIFY Curated IB Biology Reference",
    content:
      "Photosynthesis converts light energy into chemical potential energy in glucose (6CO2 + 6H2O -> C6H12O6 + 6O2) across light-dependent reactions (thylakoid membranes, ATP + NADPH) and the Calvin cycle (stroma carbon fixation via RuBisCO). Cellular respiration oxidizes glucose across glycolysis, Krebs cycle, and oxidative phosphorylation to synthesize ATP. Plants perform cellular respiration continuously, both day and night.",
  },
  {
    id: "kb-general-critical-thinking",
    curriculum: "General",
    country: "Global",
    subject: "Critical Thinking",
    topicKey: "critical_thinking_evidence_logic",
    gradeBand: "Secondary",
    title: "Critical Thinking: Assumptions, Correlation vs Causation & Controls",
    license: "PROWESSIFY Core Pedagogy Reference",
    content:
      "Evaluating any empirical claim requires checking: (1) hidden unstated assumptions that must hold for the argument to stand, (2) sample size and selection bias, (3) presence of a control or comparison group, (4) confounding variables, and (5) distinguishing correlation from causation. Proportional counter-evidence weakens universal claims even when some positive examples exist.",
  },
  {
    id: "kb-general-writing-argument",
    curriculum: "General",
    country: "Global",
    subject: "English",
    topicKey: "writing_argument_evidence",
    gradeBand: "Secondary",
    title: "Academic Writing: Claim, Grounded Evidence, Reasoning & Counterargument",
    license: "PROWESSIFY Core Pedagogy Reference",
    content:
      "Strong academic arguments establish a clear arguable thesis, pair each claim with specific verifiable evidence rather than broad generalizations, explain the logical warrant connecting evidence to the claim, and respectfully engage a plausible counterargument with a grounded rebuttal.",
  },
  {
    id: "kb-national-cs-algorithms",
    curriculum: "National Standard",
    country: "Global",
    subject: "Computer Science",
    topicKey: "cs_algorithms_complexity",
    gradeBand: "Secondary",
    title: "Algorithms, Binary Search & Complexity Trade-offs",
    license: "PROWESSIFY Core CS Reference",
    content:
      "Binary search locates a target value in a sorted array in O(log n) worst-case comparisons by halving the search interval each iteration, compared to O(n) for linear search. Binary search strictly requires the input collection to be sorted beforehand; sorting first costs O(n log n).",
  },
];

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "are", "was", "were",
  "have", "has", "when", "what", "which", "how", "why", "where", "your", "about",
  "does", "must", "only", "both", "than", "then", "also", "more", "some", "such",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9^+\-*/=.\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function charTrigrams(text: string): Map<string, number> {
  const clean = text.toLowerCase().replace(/\s+/g, " ").trim();
  const map = new Map<string, number>();
  for (let i = 0; i <= clean.length - 3; i++) {
    const tri = clean.slice(i, i + 3);
    map.set(tri, (map.get(tri) || 0) + 1);
  }
  return map;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  for (const [k, v] of a.entries()) {
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function splitTextIntoChunks(content: string, maxChars = 420): string[] {
  const sentences = content
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length === 0) return content.trim() ? [content.trim()] : [];
  const chunks: string[] = [];
  let buf = "";
  for (const sent of sentences) {
    if (buf && buf.length + sent.length + 1 > maxChars) {
      chunks.push(buf.trim());
      buf = sent;
    } else {
      buf = buf ? `${buf} ${sent}` : sent;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

export function ingestCurriculumDocument(doc: {
  id?: string;
  curriculum: CurriculumSystem | "General";
  country?: string;
  subject: string;
  topicKey: string;
  gradeBand?: string;
  title: string;
  sourceUrl?: string;
  license?: string;
  verified?: boolean;
  content: string;
}): { documentId: string; chunksCreated: number } {
  const docId = doc.id || newId();
  const now = nowIso();
  db.prepare(
    `INSERT OR REPLACE INTO curriculum_kb_documents (
      id, curriculum, country, subject, topic_key, grade_band, title, source_url, license, verified, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    docId,
    clip(doc.curriculum, 40) || "General",
    clip(doc.country || "Global", 40),
    clip(doc.subject, 60),
    clip(doc.topicKey, 80),
    clip(doc.gradeBand || "Secondary", 40),
    clip(doc.title, 180),
    clip(doc.sourceUrl || "", 300),
    clip(doc.license || "PROWESSIFY Curated OER", 120),
    doc.verified === false ? 0 : 1,
    now
  );

  db.prepare("DELETE FROM curriculum_kb_chunks WHERE document_id = ?").run(docId);
  const chunks = splitTextIntoChunks(doc.content, 420);
  const insertChunk = db.prepare(
    `INSERT INTO curriculum_kb_chunks (id, document_id, chunk_index, content, tokens_est, keywords_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  chunks.forEach((chunkText, idx) => {
    const keywords = Array.from(new Set(tokenize(`${doc.title} ${doc.subject} ${chunkText}`))).slice(0, 24);
    insertChunk.run(
      `${docId}_c${idx}`,
      docId,
      idx,
      chunkText,
      Math.max(1, Math.ceil(chunkText.length / 4)),
      JSON.stringify(keywords),
      now
    );
  });

  return { documentId: docId, chunksCreated: chunks.length };
}

export function ensureSeededCurriculumKnowledgeBase(): number {
  const existing = db.prepare("SELECT COUNT(*) AS cnt FROM curriculum_kb_documents").get() as {
    cnt: number;
  };
  if (Number(existing?.cnt ?? 0) === 0) {
    for (const spec of SEEDED_CURRICULUM_DOCS) {
      ingestCurriculumDocument({ ...spec, verified: true });
    }
  }
  const after = db.prepare("SELECT COUNT(*) AS cnt FROM curriculum_kb_documents").get() as {
    cnt: number;
  };
  return Number(after?.cnt ?? 0);
}

export function queryCurriculumKnowledgeBase(params: {
  query: string;
  curriculum?: string;
  subject?: string;
  topK?: number;
  requireTopicMatch?: boolean;
}): CurriculumFactSnippet[] {
  ensureSeededCurriculumKnowledgeBase();
  const topK = Math.max(1, Math.min(8, params.topK ?? 3));
  const queryTokens = tokenize(params.query);
  const queryTrigrams = charTrigrams(params.query);

  if (params.requireTopicMatch && queryTokens.length === 0) {
    return [];
  }

  const rows = db
    .prepare(
      `SELECT c.id AS chunk_id, c.document_id, c.content, c.keywords_json,
              d.title, d.curriculum, d.subject, d.topic_key, d.grade_band,
              d.source_url, d.license, d.verified
       FROM curriculum_kb_chunks c
       JOIN curriculum_kb_documents d ON d.id = c.document_id`
    )
    .all() as Array<Record<string, unknown>>;

  const scored: CurriculumFactSnippet[] = [];

  for (const row of rows) {
    const content = String(row.content || "");
    const title = String(row.title || "");
    const docCurr = String(row.curriculum || "General");
    const docSubj = String(row.subject || "");
    const docTokens = tokenize(`${title} ${docSubj} ${content}`);
    const docTokenSet = new Set(docTokens);

    let tokenHits = 0;
    for (const qt of queryTokens) {
      if (docTokenSet.has(qt)) tokenHits += 1;
      else if (docTokens.some((dt) => dt.includes(qt) || qt.includes(dt))) tokenHits += 0.5;
    }
    const bm25Proxy =
      queryTokens.length > 0 ? tokenHits / Math.sqrt(Math.max(4, docTokens.length)) : 0;
    const triSim = cosineSimilarity(queryTrigrams, charTrigrams(`${title} ${content}`));

    if (params.requireTopicMatch && tokenHits < 1 && triSim < 0.16) {
      continue;
    }

    let metadataBoost = 0;
    if (params.curriculum && docCurr.toLowerCase() === params.curriculum.toLowerCase()) {
      metadataBoost += 0.22;
    } else if (docCurr === "General") {
      metadataBoost += 0.05;
    }
    if (
      params.subject &&
      (docSubj.toLowerCase().includes(params.subject.toLowerCase()) ||
        params.subject.toLowerCase().includes(docSubj.toLowerCase()))
    ) {
      metadataBoost += 0.28;
    }

    const combinedScore = Number((bm25Proxy * 0.55 + triSim * 0.45 + metadataBoost).toFixed(4));
    if (combinedScore <= 0.08) continue;

    scored.push({
      chunkId: String(row.chunk_id),
      documentId: String(row.document_id),
      title,
      curriculum: docCurr as CurriculumSystem | "General",
      subject: docSubj,
      topicKey: String(row.topic_key || ""),
      gradeBand: String(row.grade_band || "Secondary"),
      sourceUrl: String(row.source_url || ""),
      license: String(row.license || "PROWESSIFY Curated OER"),
      verified: Number(row.verified) === 1,
      score: combinedScore,
      snippet: content,
      label: "[Retrieved Curriculum Fact]",
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

function cosineDenseVectors(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export interface DenseEmbeddingsResult {
  configured: boolean;
  enabled: boolean;
  embeddings: number[][] | null;
  modelUsed: string;
  latencyMs: number;
  errorCode?: "EMBEDDINGS_SERVICE_UNCONFIGURED" | "EMBEDDINGS_SERVICE_UNAVAILABLE";
  message: string;
}

export async function generateDenseEmbeddings(inputs: string[]): Promise<DenseEmbeddingsResult> {
  const started = Date.now();
  const cleanInputs = inputs
    .map((s) => String(s || "").trim().slice(0, 2000))
    .filter(Boolean)
    .slice(0, 16);

  if (cleanInputs.length === 0) {
    return {
      configured: true,
      enabled: true,
      embeddings: [],
      modelUsed: "BAAI/bge-m3",
      latencyMs: 0,
      message: "No non-empty inputs provided.",
    };
  }

  const adapter = getTestInferenceAdapter();
  if (adapter?.embed) {
    const mocked = await adapter.embed({ texts: cleanInputs, model: "BAAI/bge-m3" });
    return {
      configured: true,
      enabled: true,
      embeddings: mocked.embeddings,
      modelUsed: mocked.modelUsed || "BAAI/bge-m3",
      latencyMs: Date.now() - started,
      message: "Generated dense embeddings via test adapter.",
    };
  }

  const cfg = resolveInferenceConfig();
  if (!cfg.embeddingsUrl) {
    return {
      configured: false,
      enabled: false,
      embeddings: null,
      modelUsed: "BAAI/bge-m3",
      latencyMs: 0,
      errorCode: "EMBEDDINGS_SERVICE_UNCONFIGURED",
      message:
        "Self-hosted dense embeddings service (PROWESSIFY_EMBEDDINGS_URL / BAAI/bge-m3) is not deployed; curriculum search continues using lexical + character-trigram hybrid retrieval.",
    };
  }

  const check = validateEndpointUrl(cfg.embeddingsUrl, { allowLoopback: true });
  if (!check.ok || !check.url) {
    return {
      configured: false,
      enabled: false,
      embeddings: null,
      modelUsed: "BAAI/bge-m3",
      latencyMs: 0,
      errorCode: "EMBEDDINGS_SERVICE_UNCONFIGURED",
      message: `PROWESSIFY_EMBEDDINGS_URL rejected (${check.ok ? "Invalid URL" : check.error}); falling back to lexical retrieval.`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    const resp = await fetch(`${check.url}/v1/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: "BAAI/bge-m3",
        input: cleanInputs.length === 1 ? cleanInputs[0] : cleanInputs,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      return {
        configured: true,
        enabled: false,
        embeddings: null,
        modelUsed: "BAAI/bge-m3",
        latencyMs: Date.now() - started,
        errorCode: "EMBEDDINGS_SERVICE_UNAVAILABLE",
        message: `Self-hosted embeddings service returned HTTP ${resp.status}: ${errBody.slice(0, 140)}`,
      };
    }
    const data = (await resp.json()) as {
      model?: string;
      data?: Array<{ embedding?: number[]; index?: number }>;
    };
    const items = Array.isArray(data.data) ? [...data.data] : [];
    items.sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
    const vectors = items
      .map((item) => (Array.isArray(item.embedding) ? item.embedding.map(Number) : null))
      .filter((vec): vec is number[] => Boolean(vec && vec.length > 0));

    if (vectors.length !== cleanInputs.length) {
      return {
        configured: true,
        enabled: false,
        embeddings: null,
        modelUsed: data.model || "BAAI/bge-m3",
        latencyMs: Date.now() - started,
        errorCode: "EMBEDDINGS_SERVICE_UNAVAILABLE",
        message: "Self-hosted embeddings service returned an unexpected embedding count.",
      };
    }

    return {
      configured: true,
      enabled: true,
      embeddings: vectors,
      modelUsed: data.model || "BAAI/bge-m3",
      latencyMs: Date.now() - started,
      message: "Dense embeddings generated via self-hosted PROWESSIFY_EMBEDDINGS_URL.",
    };
  } catch (err: unknown) {
    return {
      configured: true,
      enabled: false,
      embeddings: null,
      modelUsed: "BAAI/bge-m3",
      latencyMs: Date.now() - started,
      errorCode: "EMBEDDINGS_SERVICE_UNAVAILABLE",
      message:
        err instanceof Error && err.name === "AbortError"
          ? `Self-hosted embeddings request timed out after ${cfg.timeoutMs}ms.`
          : `Self-hosted embeddings service unreachable: ${err instanceof Error ? err.message : "connection failed"}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDenseEmbeddingVector(text: string): Promise<number[] | null> {
  const res = await generateDenseEmbeddings([text]);
  return res.embeddings?.[0] ?? null;
}

export async function queryCurriculumKnowledgeBaseWithOptionalDense(params: {
  query: string;
  curriculum?: string;
  subject?: string;
  topK?: number;
}): Promise<{
  results: CurriculumFactSnippet[];
  retrievalMode: "dense_plus_lexical" | "lexical_trigram_fallback";
  embeddingsStatus: {
    configured: boolean;
    enabled: boolean;
    message: string;
  };
}> {
  const topK = Math.max(1, Math.min(8, params.topK ?? 3));
  const candidates = queryCurriculumKnowledgeBase({
    ...params,
    topK: Math.min(8, topK + 3),
  });

  if (candidates.length === 0) {
    const cfg = resolveInferenceConfig();
    const adapter = getTestInferenceAdapter();
    const configured = Boolean(cfg.embeddingsUrl || adapter?.embed);
    return {
      results: [],
      retrievalMode: "lexical_trigram_fallback",
      embeddingsStatus: {
        configured,
        enabled: false,
        message: configured
          ? "No candidate chunks matched query."
          : "Self-hosted dense embeddings (PROWESSIFY_EMBEDDINGS_URL) not deployed; using lexical + trigram retrieval.",
      },
    };
  }

  const embRes = await generateDenseEmbeddings([
    params.query,
    ...candidates.map((c) => `${c.title}. ${c.snippet}`),
  ]);

  if (!embRes.embeddings || embRes.embeddings.length !== candidates.length + 1) {
    return {
      results: candidates.slice(0, topK),
      retrievalMode: "lexical_trigram_fallback",
      embeddingsStatus: {
        configured: embRes.configured,
        enabled: false,
        message: embRes.message,
      },
    };
  }

  const queryVec = embRes.embeddings[0];
  const reranked = candidates.map((item, idx) => {
    const denseSim = Math.max(0, cosineDenseVectors(queryVec, embRes.embeddings![idx + 1]));
    const blended = Number((item.score * 0.55 + denseSim * 0.45).toFixed(4));
    return { ...item, score: blended };
  });
  reranked.sort((a, b) => b.score - a.score);

  return {
    results: reranked.slice(0, topK),
    retrievalMode: "dense_plus_lexical",
    embeddingsStatus: {
      configured: true,
      enabled: true,
      message: embRes.message,
    },
  };
}

export function evaluateRetrievalBenchmark(): {
  queriesTested: number;
  recallAt3: number;
  mrr: number;
  cases: Array<{ query: string; expectedDocId: string; hitRank: number | null }>;
} {
  ensureSeededCurriculumKnowledgeBase();
  const benchmarkCases = [
    {
      query: "How do I complete the square for a quadratic equation and avoid (x+y)^2 mistake?",
      subject: "Mathematics",
      curriculum: "CBC",
      expectedDocId: "kb-cbc-math-linear-quad",
    },
    {
      query: "Velocity time graph area and Newton second law constant velocity misconception",
      subject: "Physics",
      curriculum: "IGCSE",
      expectedDocId: "kb-igcse-physics-kinematics",
    },
    {
      query: "How to find limiting reagent using moles and balanced chemical equations",
      subject: "Chemistry",
      curriculum: "CBC",
      expectedDocId: "kb-cbc-chem-stoichiometry",
    },
    {
      query: "Do plants perform cellular respiration at night as well as photosynthesis?",
      subject: "Biology",
      curriculum: "IB",
      expectedDocId: "kb-ib-bio-photosynthesis-resp",
    },
    {
      query: "Correlation vs causation hidden assumptions and missing control group",
      subject: "Critical Thinking",
      curriculum: "General",
      expectedDocId: "kb-general-critical-thinking",
    },
  ];

  let hits = 0;
  let reciprocalSum = 0;
  const cases = benchmarkCases.map((c) => {
    const results = queryCurriculumKnowledgeBase({
      query: c.query,
      subject: c.subject,
      curriculum: c.curriculum,
      topK: 3,
    });
    const idx = results.findIndex((r) => r.documentId === c.expectedDocId);
    const hitRank = idx >= 0 ? idx + 1 : null;
    if (hitRank !== null) {
      hits += 1;
      reciprocalSum += 1 / hitRank;
    }
    return {
      query: c.query,
      expectedDocId: c.expectedDocId,
      hitRank,
    };
  });

  return {
    queriesTested: benchmarkCases.length,
    recallAt3: Number((hits / benchmarkCases.length).toFixed(3)),
    mrr: Number((reciprocalSum / benchmarkCases.length).toFixed(3)),
    cases,
  };
}
