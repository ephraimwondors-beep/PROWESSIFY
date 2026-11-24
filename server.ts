import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PLATFORM_OWNER_EMAIL = "ephraimwondors@gmail.com";
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

// Live in-memory AI telemetry for Developer Console AI Management
const aiTelemetry = {
  totalRequests: 0,
  analyzeRequests: 0,
  tutorRequests: 0,
  careerRequests: 0,
  transcribeRequests: 0,
  searchRequests: 0,
  videoRequests: 0,
  errorCount: 0,
  lastModelUsed: "gemini-4-hydrogen",
  recentErrors: [] as { timestamp: string; endpoint: string; message: string }[],
  recentLatencyMs: [] as number[],
};

const ALLOWED_CHAT_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-4-carbon",
  "gemini-4-neon",
  "gemini-3.1-flash-lite",
]);

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp3",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/mp4",
  "audio/aac",
]);

function hashPin(pin: string): string {
  return crypto.createHash("sha256").update(`prowessify-dev-salt:${pin}`).digest("hex");
}

function createDevSessionToken(email: string, uid: string): string {
  const payload = JSON.stringify({
    email,
    uid,
    role: "platform_owner",
    exp: Date.now() + 1000 * 60 * 60 * 4,
  });
  const encoded = Buffer.from(payload).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyDevSessionToken(token: string | undefined): { email: string; uid: string } | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (parsed.exp < Date.now()) return null;
    if (String(parsed.email).toLowerCase() !== PLATFORM_OWNER_EMAIL) return null;
    return { email: parsed.email, uid: parsed.uid };
  } catch {
    return null;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "prowessify-api" });
  });

  // --- Private Developer Console Authentication & MFA Endpoints ---
  app.post("/api/developer/hash-pin", (req, res) => {
    const { email, pin } = req.body ?? {};
    if (String(email || "").toLowerCase() !== PLATFORM_OWNER_EMAIL) {
      return res.status(403).json({ error: "Access denied. Authorized platform owner credentials required." });
    }
    if (!pin || typeof pin !== "string" || pin.length < 6) {
      return res.status(400).json({ error: "Developer Console MFA PIN must be at least 6 characters." });
    }
    return res.json({ mfaPinHash: hashPin(pin) });
  });

  app.post("/api/developer/verify-mfa", (req, res) => {
    const { email, uid, pin, expectedHash } = req.body ?? {};
    if (String(email || "").toLowerCase() !== PLATFORM_OWNER_EMAIL || !uid) {
      return res.status(403).json({ error: "Unauthorized platform owner identity." });
    }
    if (!pin || !expectedHash) {
      return res.status(400).json({ error: "MFA verification PIN is required." });
    }
    if (hashPin(String(pin)) !== expectedHash) {
      return res.status(401).json({ error: "Invalid MFA security PIN." });
    }
    const token = createDevSessionToken(String(email), String(uid));
    return res.json({ verified: true, token });
  });

  app.get("/api/developer/telemetry", (req, res) => {
    const token = req.headers["x-prowessify-dev-token"] as string | undefined;
    const session = verifyDevSessionToken(token);
    if (!session) {
      return res.status(401).json({ error: "Valid Developer Console MFA session required." });
    }
    const avgLatency =
      aiTelemetry.recentLatencyMs.length > 0
        ? Math.round(
            aiTelemetry.recentLatencyMs.reduce((a, b) => a + b, 0) / aiTelemetry.recentLatencyMs.length
          )
        : 0;
    return res.json({
      ...aiTelemetry,
      averageLatencyMs: avgLatency,
      serverUptimeSeconds: Math.round(process.uptime()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // 1. AI Holistic Development Analysis Engine
  app.post("/api/ai/analyze", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.analyzeRequests += 1;
    try {
      const { student, academics, extracurriculars, goals, portfolioItems, audience, language, modelOverride } =
        req.body ?? {};
      if (!student || !student.fullName) {
        return res.status(400).json({ error: "Student profile payload is required." });
      }

      const ai = getAiClient();
      const model = modelOverride || "gemini-4-hydrogen";
      aiTelemetry.lastModelUsed = model;
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Analyze the complete longitudinal development data for this learner and produce a holistic Individual Development Report in ${langName}.
Remember Prowessify's core philosophy: understand the individual behind the grades. Never reduce a student to a single academic exam score—evaluate practical problem-solving, creativity, leadership, extracurricular consistency, and learning style alongside academics.

STUDENT PROFILE:
${JSON.stringify({
  fullName: student.fullName,
  gradeLevel: student.gradeLevel,
  curriculum: student.curriculum,
  learningStyle: student.learningStyle,
  interests: student.interests,
  talents: student.talents,
  accessibilityNeeds: student.accessibilityNeeds,
  bio: student.bio,
})}

ACADEMIC RECORDS (${Array.isArray(academics) ? academics.length : 0} entries):
${JSON.stringify((academics || []).slice(0, 35))}

EXTRACURRICULAR & TALENT ACTIVITIES (${Array.isArray(extracurriculars) ? extracurriculars.length : 0} entries):
${JSON.stringify((extracurriculars || []).slice(0, 25))}

DEVELOPMENT GOALS:
${JSON.stringify((goals || []).slice(0, 15))}

PORTFOLIO ARTIFACTS:
${JSON.stringify((portfolioItems || []).slice(0, 15))}

TARGET AUDIENCE: ${audience || "student"}

Provide balanced, concrete, evidence-referenced insights. Flag any sudden drops or anomalies across terms, identify recurring weaknesses, surface hidden strengths/abilities, predict upcoming curriculum friction areas, and match 3-5 realistic career pathways.`;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            "You are Prowessify's Senior Educational Psychologist and Holistic Potential Analyst. Output strictly valid JSON matching the requested schema. All predictions and indices are advisory recommendations, never definitive judgments.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallPotentialIndex: { type: Type.NUMBER },
              academicIndex: { type: Type.NUMBER },
              practicalCreativeIndex: { type: Type.NUMBER },
              leadershipSocialIndex: { type: Type.NUMBER },
              consistencyIndex: { type: Type.NUMBER },
              learningStyleInsight: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              learningPatterns: { type: Type.ARRAY, items: { type: Type.STRING } },
              recurringWeaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
              anomaliesDetected: { type: Type.ARRAY, items: { type: Type.STRING } },
              predictedDifficulties: { type: Type.ARRAY, items: { type: Type.STRING } },
              hiddenStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              personalizedStrategies: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedCareers: { type: Type.ARRAY, items: { type: Type.STRING } },
              parentTeacherGuidance: { type: Type.STRING },
              advisoryDisclaimer: { type: Type.STRING },
            },
            required: [
              "overallPotentialIndex",
              "academicIndex",
              "practicalCreativeIndex",
              "leadershipSocialIndex",
              "consistencyIndex",
              "learningStyleInsight",
              "executiveSummary",
              "learningPatterns",
              "recurringWeaknesses",
              "anomaliesDetected",
              "predictedDifficulties",
              "hiddenStrengths",
              "personalizedStrategies",
              "recommendedCareers",
              "parentTeacherGuidance",
              "advisoryDisclaimer",
            ],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const raw = (response.text ?? "{}").trim();
      return res.json(JSON.parse(raw));
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to run AI holistic analysis.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/analyze", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 2. Multi-Turn Interactive AI Tutor Chatbot Endpoint
  app.post("/api/ai/tutor", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.tutorRequests += 1;
    try {
      const {
        student,
        mode,
        subject,
        question,
        history,
        language,
        model: requestedModel,
        chatbotRole,
        useSearchGrounding,
      } = req.body ?? {};
      if (!question || typeof question !== "string") {
        return res.status(400).json({ error: "A question or topic is required." });
      }

      const ai = getAiClient();
      const selectedModel =
        typeof requestedModel === "string" && ALLOWED_CHAT_MODELS.has(requestedModel)
          ? requestedModel
          : "gemini-4-hydrogen";
      const activeModel = useSearchGrounding ? "gemini-4-hydrogen" : selectedModel;
      aiTelemetry.lastModelUsed = activeModel;

      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const roleInstructions: Record<string, string> = {
        socratic_stem:
          "You are a Socratic STEM & Analytical Mentor. Guide learners step-by-step with intuition, worked reasoning, and probing follow-up checks.",
        writing_coach:
          "You are an Academic Writing & Humanities Coach. Help learners structure arguments, refine clarity, and analyze texts thoughtfully.",
        exam_strategist:
          "You are an Exam & Curriculum Strategist. Break down marking rubrics, time pacing, common pitfalls, and practice drills.",
        holistic_counselor:
          "You are a Holistic Learning & Study Behavior Advisor. Adapt study routines to the learner's cognitive style and goals.",
      };

      const roleDirective =
        typeof chatbotRole === "string" && roleInstructions[chatbotRole]
          ? roleInstructions[chatbotRole]
          : "You are Prowessify AI Tutor, an encouraging, rigorous academic mentor.";

      const systemInstruction = `${roleDirective}
Respond in ${langName}.
Adapt your explanation to the learner:
- Name: ${student?.fullName || "Learner"}
- Curriculum: ${student?.curriculum || "General"}
- Grade Level: ${student?.gradeLevel || "Secondary"}
- Preferred Learning Style: ${student?.learningStyle || "Visual-Spatial"}
- Accessibility Accommodations: ${(student?.accessibilityNeeds || []).join(", ") || "None specified"}
- Subject Focus: ${subject || "General Studies"}
- Current Mode: ${mode || "explain"}
Keep formatting clean, structured, and easy to scan.`;

      const formattedHistory = Array.isArray(history)
        ? history
            .slice(-14)
            .filter(
              (m: { role?: string; text?: string }) =>
                m && typeof m.text === "string" && m.text.trim().length > 0
            )
            .map((m: { role: string; text: string }) => ({
              role: m.role === "user" ? "user" : "model",
              parts: [{ text: m.text }],
            }))
        : [];

      const chat = ai.chats.create({
        model: activeModel,
        history: formattedHistory,
        config: {
          systemInstruction,
          ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const response = await chat.sendMessage({
        message: `[Subject: ${subject || "General Studies"} | Mode: ${mode || "explain"}]\n${question}`,
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = rawChunks
        .map((chunk: { web?: { uri?: string; title?: string } }) => chunk.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({
          title: w.title || w.uri,
          uri: w.uri,
        }));

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        reply: response.text ?? "No response generated.",
        modelUsed: activeModel,
        sources,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to query AI Tutor.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/tutor", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 3. AI Career, University & Scholarship Discovery Endpoint
  app.post("/api/ai/career-opportunities", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.careerRequests += 1;
    try {
      const { student, academics, extracurriculars, regionPreference, language } = req.body ?? {};
      if (!student || !student.fullName) {
        return res.status(400).json({ error: "Student profile is required." });
      }

      const ai = getAiClient();
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Recommend tailored career pathways, university degree programs, admission requirements, and scholarship opportunities in ${langName} for this learner.
Base recommendations on BOTH academic performance AND extracurricular/talent strengths.
Region focus: ${regionPreference || "East Africa & Global"}

Student: ${JSON.stringify({
        fullName: student.fullName,
        gradeLevel: student.gradeLevel,
        curriculum: student.curriculum,
        interests: student.interests,
        talents: student.talents,
      })}
Academic Summary: ${JSON.stringify((academics || []).slice(0, 25))}
Extracurricular Summary: ${JSON.stringify((extracurriculars || []).slice(0, 15))}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are an expert Academic & Career Counselor familiar with CBC, 8-4-4, IGCSE, IB, and international university admissions and merit/holistic scholarships. Output strictly valid JSON.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              careers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    fitScore: { type: Type.NUMBER },
                    rationale: { type: Type.STRING },
                    keySkillsToBuild: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ["title", "fitScore", "rationale", "keySkillsToBuild"],
                },
              },
              universityPrograms: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    programName: { type: Type.STRING },
                    institutionExample: { type: Type.STRING },
                    region: { type: Type.STRING },
                    admissionBenchmark: { type: Type.STRING },
                    matchReason: { type: Type.STRING },
                  },
                  required: ["programName", "institutionExample", "region", "admissionBenchmark", "matchReason"],
                },
              },
              scholarships: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    focusArea: { type: Type.STRING },
                    eligibilityCriteria: { type: Type.STRING },
                    preparationTip: { type: Type.STRING },
                  },
                  required: ["name", "focusArea", "eligibilityCriteria", "preparationTip"],
                },
              },
            },
            required: ["careers", "universityPrograms", "scholarships"],
          },
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      const raw = (response.text ?? "{}").trim();
      return res.json(JSON.parse(raw));
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to generate career & university recommendations.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/career-opportunities", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 4. Audio Transcription Endpoint (gemini-3.5-transcribe)
  app.post("/api/ai/transcribe", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.transcribeRequests += 1;
    try {
      const { audioBase64, mimeType, promptHint } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Recorded audio payload is required." });
      }
      const cleanMime = typeof mimeType === "string" ? mimeType.split(";")[0].trim() : "audio/webm";
      if (!ALLOWED_AUDIO_MIME_TYPES.has(cleanMime)) {
        return res.status(400).json({ error: `Unsupported audio MIME type: ${cleanMime}` });
      }

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-3.5-transcribe";

      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
            {
              text:
                typeof promptHint === "string" && promptHint.trim()
                  ? promptHint.trim()
                  : "Transcribe this spoken audio clearly and accurately.",
            },
          ],
        },
      });

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({ transcript: (response.text ?? "").trim() });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to transcribe audio.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/transcribe", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 5. Live Google Search Grounding Endpoint (gemini-4-hydrogen + googleSearch)
  app.post("/api/ai/search-grounding", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.searchRequests += 1;
    try {
      const { query: searchQuery, student, regionPreference, language } = req.body ?? {};
      if (!searchQuery || typeof searchQuery !== "string") {
        return res.status(400).json({ error: "Search query is required." });
      }

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-4-hydrogen";
      const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";

      const prompt = `Using live Google Search results, answer this educational query in ${langName} with accurate, current dates, deadlines, admission criteria, or curriculum facts.
Learner context: ${student?.fullName || "Student"}, Curriculum: ${student?.curriculum || "General"}, Grade: ${student?.gradeLevel || "Secondary"}, Region: ${regionPreference || "East Africa & Global"}.

Query: ${searchQuery}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = rawChunks
        .map((chunk: { web?: { uri?: string; title?: string } }) => chunk.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .map((w) => ({
          title: w.title || w.uri,
          uri: w.uri,
        }));

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        answer: response.text ?? "No grounded results returned.",
        sources,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to run Search Grounding query.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/search-grounding", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // 6. Educational Video Generation Endpoint (gemini-omni-1.2-flash via Interactions API)
  app.post("/api/ai/generate-video", async (req, res) => {
    const started = Date.now();
    aiTelemetry.totalRequests += 1;
    aiTelemetry.videoRequests += 1;
    try {
      const { prompt, aspectRatio } = req.body ?? {};
      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        return res.status(400).json({ error: "A visual video prompt is required." });
      }
      const safeAspectRatio = aspectRatio === "9:16" ? "9:16" : "16:9";

      const ai = getAiClient();
      aiTelemetry.lastModelUsed = "gemini-omni-1.2-flash";

      const interaction = await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: prompt.trim().slice(0, 1200),
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: safeAspectRatio,
            duration: "8s",
            resolution: "720p",
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart || (!videoPart.data && !videoPart.uri)) {
        throw new Error("Video generation completed without a playable video output.");
      }

      aiTelemetry.recentLatencyMs = [...aiTelemetry.recentLatencyMs.slice(-19), Date.now() - started];
      return res.json({
        mimeType: videoPart.mime_type || "video/mp4",
        data: videoPart.data || null,
        uri: videoPart.uri || null,
        aspectRatio: safeAspectRatio,
      });
    } catch (err: unknown) {
      aiTelemetry.errorCount += 1;
      const message = err instanceof Error ? err.message : "Failed to generate educational video.";
      aiTelemetry.recentErrors = [
        { timestamp: new Date().toISOString(), endpoint: "/api/ai/generate-video", message },
        ...aiTelemetry.recentErrors.slice(0, 9),
      ];
      return res.status(500).json({ error: message });
    }
  });

  // Serve Vite in dev or static dist in production
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Prowessify server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
