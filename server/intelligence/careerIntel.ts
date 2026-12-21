import {
  buildCareerPayload,
  enforceNonClinicalLanguage,
  wrapUntrustedBlock,
  type AuthorizedStudentContext,
} from "../ai.ts";
import { invokeOpenWeightModel, recordInferenceLog } from "./modelClient.ts";
import { getGroundedOpportunitiesForStudent } from "./opportunityIntel.ts";
import type { SupportedLanguage } from "../../src/types/prowessify.ts";

export async function generateCareerPathwayIntelligence(params: {
  ctx: AuthorizedStudentContext;
  regionPreference: string;
  language: SupportedLanguage;
  modelOverride?: string;
}): Promise<Record<string, unknown>> {
  const started = Date.now();
  const { ctx, regionPreference, language, modelOverride } = params;
  const langName = language === "sw" ? "Kiswahili" : language === "fr" ? "French" : "English";
  const groundedOpps = getGroundedOpportunitiesForStudent(ctx.student, regionPreference);

  const infResponse = await invokeOpenWeightModel({
    taskType: "career_pathways",
    modelOverride,
    expectJson: true,
    messages: [
      {
        role: "system",
        content:
          "You are PROWESSIFY Intelligence's Career & Future Pathways Advisor familiar with CBC, 8-4-4, IGCSE, IB, and global admissions. Frame pathways as exploratory decisions—never lock a learner into one deterministic destiny. Never fabricate scholarship deadlines. Output strictly JSON with keys: careers, universityPrograms, scholarships.",
      },
      {
        role: "user",
        content: `Recommend tailored career pathways, university degree programs, admission benchmarks, and scholarship directions in ${langName}.
Region focus: ${regionPreference}
Verified Platform Opportunities: ${JSON.stringify(groundedOpps.verifiedOpportunities.slice(0, 5))}

${wrapUntrustedBlock("career_student_records", buildCareerPayload(ctx))}`,
      },
    ],
  });

  if (infResponse) {
    const parsed = enforceNonClinicalLanguage(JSON.parse(infResponse.text) as Record<string, unknown>);
    recordInferenceLog({
      taskType: "career_pathways",
      moduleRouted: "career_intel",
      modelId: infResponse.modelUsed,
      provider: infResponse.provider,
      latencyMs: infResponse.latencyMs,
      tokensIn: infResponse.tokensIn,
      tokensOut: infResponse.tokensOut,
      costEstimateUsd: infResponse.costEstimateUsd,
      schemaValid: true,
      outcome: "ok",
    });

    return {
      ...parsed,
      verifiedOpportunities: groundedOpps.verifiedOpportunities,
      advisoryNotice: groundedOpps.curatedAdvisoryNotice,
      modelUsed: infResponse.modelUsed,
      executionMode: infResponse.executionMode,
    };
  }

  // Grounded local career & readiness explorer
  const topSubjects = [...ctx.academics]
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 3)
    .map((a) => a.subject);
  const interests = ctx.student.interests.slice(0, 3);
  const talents = ctx.student.talents.slice(0, 3);
  const skills = ctx.skills.slice(0, 3).map((s) => s.name);

  const combinedTheme =
    interests[0] || topSubjects[0] || talents[0] || "Applied Technology & Systems";

  const careers = [
    {
      title: `${combinedTheme} Analyst & Systems Specialist [Advisory Exploration]`,
      fitScore: 84,
      rationale: `Grounded in ${ctx.student.curriculum} coursework (${topSubjects.join(", ") || "core curriculum"}) and ${ctx.student.learningStyle} learning strengths.`,
      keySkillsToBuild: skills.length > 0 ? skills : ["Structured Problem Framing", "Data Literacy", "Technical Communication"],
    },
    {
      title: "Engineering, Applied Science & Community Innovation",
      fitScore: 78,
      rationale: `Pairs practical talents (${talents.join(", ") || "project execution"}) with collaborative leadership potential.`,
      keySkillsToBuild: ["Experimental Design", "Quantitative Modeling", "Stakeholder Presentation"],
    },
  ];

  const universityPrograms = [
    {
      programName: `B.Sc. in ${combinedTheme} / Applied Computing`,
      institutionExample:
        regionPreference.toLowerCase().includes("east africa")
          ? "University of Nairobi / JKUAT / Strathmore University"
          : "Accredited Regional & International STEM Universities",
      region: regionPreference,
      admissionBenchmark: `${ctx.student.curriculum} upper-band Mathematics & Science alignment (verify current institutional cutoffs)`,
      matchReason: `Matches active learner profile interests (${interests.join(", ") || "STEM & reasoning"}).`,
    },
  ];

  const scholarships =
    groundedOpps.verifiedOpportunities.length > 0
      ? groundedOpps.verifiedOpportunities.slice(0, 4).map((opp) => ({
          name: `${opp.verificationTag} ${opp.title}`,
          focusArea: opp.category,
          eligibilityCriteria: opp.eligibility,
          preparationTip: `${opp.matchRationale} Deadline: ${opp.deadline}.`,
        }))
      : [
          {
            name: "[Advisory Career Exploration] Merit STEM & Community Leadership Fellowships",
            focusArea: combinedTheme,
            eligibilityCriteria: `Strong ${ctx.student.curriculum} academic portfolio plus documented co-curricular leadership.`,
            preparationTip: "Compile verified portfolio artifacts and educator endorsements before application windows open.",
          },
        ];

  recordInferenceLog({
    taskType: "career_pathways",
    moduleRouted: "career_intel",
    modelId: "prowessify-local-hybrid-v1",
    provider: "local_hybrid",
    offlineMode: true,
    latencyMs: Date.now() - started,
    tokensIn: 240,
    tokensOut: 220,
    costEstimateUsd: 0,
    schemaValid: true,
    outcome: "fallback",
  });

  return enforceNonClinicalLanguage({
    careers,
    universityPrograms,
    scholarships,
    verifiedOpportunities: groundedOpps.verifiedOpportunities,
    advisoryNotice: groundedOpps.curatedAdvisoryNotice,
    modelUsed: "prowessify-local-hybrid-v1",
    executionMode: "local_deterministic_hybrid",
  });
}

export async function runCareerSimulationTurn(params: {
  action: "start" | "evaluate";
  scenarioType: string;
  scenarioPrompt: string;
  studentResponse?: string;
  learnerContext: Record<string, unknown>;
  historySummary?: string;
  language: SupportedLanguage;
}): Promise<Record<string, unknown>> {
  const langName =
    params.language === "sw" ? "Kiswahili" : params.language === "fr" ? "French" : "English";

  if (params.action === "start") {
    const infResponse = await invokeOpenWeightModel({
      taskType: "career_simulation",
      expectJson: true,
      messages: [
        {
          role: "system",
          content:
            "You are PROWESSIFY Intelligence's Industry Interviewer & Career Coach. Output strictly JSON: { \"interviewerPersona\": string, \"scenarioBrief\": string, \"openingPrompt\": string }.",
        },
        {
          role: "user",
          content: `Create the opening turn of a career simulation in ${langName}.
Scenario Type: ${params.scenarioType}
${wrapUntrustedBlock("simulation_setup", { scenarioPrompt: params.scenarioPrompt, learnerContext: params.learnerContext })}`,
        },
      ],
    });

    if (infResponse) {
      return enforceNonClinicalLanguage(JSON.parse(infResponse.text) as Record<string, unknown>);
    }

    return {
      interviewerPersona: `Senior Panelist · ${params.scenarioType}`,
      scenarioBrief: `Interactive simulation for ${params.scenarioType}. Focus on concrete evidence, clear structure (Situation-Action-Result), and measurable impact.`,
      openingPrompt: `Welcome. Looking at "${params.scenarioPrompt.slice(0, 120)}", walk me through one specific initiative or technical problem you owned from framing to final outcome.`,
      modelUsed: "prowessify-local-hybrid-v1",
      executionMode: "local_deterministic_hybrid",
    };
  }

  const infResponse = await invokeOpenWeightModel({
    taskType: "career_simulation",
    expectJson: true,
    messages: [
      {
        role: "system",
        content:
          "You are PROWESSIFY Intelligence's Career Communication Coach. Output strictly JSON: { \"interviewerReply\": string, \"evaluation\": { \"clarity\": number, \"structure\": number, \"professionalTone\": number, \"evidenceAndImpact\": number, \"strengths\": string[], \"actionableImprovements\": string[], \"polishedRewrite\": string } }.",
      },
      {
        role: "user",
        content: `Evaluate the learner's response in ${langName}.
${wrapUntrustedBlock("simulation_transcript", {
  scenarioType: params.scenarioType,
  scenarioPrompt: params.scenarioPrompt,
  priorConversation: params.historySummary || "(Opening turn)",
  latestStudentResponse: params.studentResponse || "",
})}`,
      },
    ],
  });

  if (infResponse) {
    return enforceNonClinicalLanguage(JSON.parse(infResponse.text) as Record<string, unknown>);
  }

  // Honest rubric evaluation of STAR/clarity/evidence in studentResponse
  const text = (params.studentResponse || "").trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  const hasActionVerbs = /(built|designed|led|tested|solved|analyzed|improved|reduced|organized)/i.test(text);
  const hasNumbers = /\d+/.test(text);
  const hasResult = /(result|outcome|impact|learned|improved|completed|so that)/i.test(text);

  const clarity = Math.min(95, 52 + Math.min(35, words));
  const structure = Math.min(95, 50 + (hasActionVerbs ? 20 : 5) + (hasResult ? 20 : 5));
  const professionalTone = words >= 12 ? 80 : 62;
  const evidenceAndImpact = Math.min(95, 45 + (hasNumbers ? 25 : 5) + (hasResult ? 20 : 5));

  return enforceNonClinicalLanguage({
    interviewerReply:
      "Thank you for sharing that example. If a key constraint or deadline changed halfway through, what trade-off would you make first and why?",
    evaluation: {
      clarity,
      structure,
      professionalTone,
      evidenceAndImpact,
      strengths: [
        words >= 20 ? "Provided concrete context rather than a one-line reply." : "Concise direct statement.",
        hasActionVerbs ? "Used active ownership verbs describing your actions." : "Clear topical focus.",
      ],
      actionableImprovements: [
        !hasNumbers ? "Quantify scope or impact with concrete numbers (e.g., team size, time saved, score delta)." : "Highlight alternative approaches considered.",
        !hasResult ? "Close explicitly with measurable outcome and reflection on what you learned." : "Keep pacing crisp under 90 seconds.",
      ],
      polishedRewrite: `In my recent work related to ${params.scenarioType}, I identified the core bottleneck, designed a structured plan, and executed step-by-step verification—resulting in a measurable improvement while strengthening collaboration.`,
    },
    modelUsed: "prowessify-local-hybrid-v1",
    executionMode: "local_deterministic_hybrid",
  });
}
