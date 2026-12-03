import { clip, db, getStudentSkillsForStudent } from "./db.ts";
import type {
  CareerRealityProfile,
  CitizenshipMediaRun,
  CognitivePuzzleRun,
  CuriosityBrief,
  DecisionJournalEntry,
  EvidenceGraphNode,
  ExamReadinessTopic,
  GrowthAndMasteryBundle,
  IndependentProject,
  LearningExperiment,
  LearningResource,
  PersonalChallenge,
  RecommendationFeedback,
  ResourceAccessibilityAudit,
  SkillReliabilitySummary,
  StudentProfile,
  StudyStrategyGuide,
  TimelineEventItem,
  TransferAssessment,
  ValuesReflection,
} from "../src/types/prowessify.ts";

// --- SAFE MATHEMATICAL EXPRESSION EVALUATOR (NO eval/Function) ---

function tokenizeMathExpr(expr: string): string[] {
  const cleaned = expr.replace(/\s+/g, "");
  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if ("+-*/^()xX".includes(ch)) {
      if ((ch === "x" || ch === "X") && tokens.length > 0) {
        const prev = tokens[tokens.length - 1];
        if (/^\d+(\.\d+)?$/.test(prev) || prev === ")") {
          tokens.push("*");
        }
      }
      tokens.push(ch === "X" ? "x" : ch);
      i += 1;
      continue;
    }
    if (ch === "(" && tokens.length > 0) {
      const prev = tokens[tokens.length - 1];
      if (/^\d+(\.\d+)?$/.test(prev) || prev === "x" || prev === ")") {
        tokens.push("*");
      }
      tokens.push("(");
      i += 1;
      continue;
    }
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let numStr = "";
      while (i < cleaned.length && ((cleaned[i] >= "0" && cleaned[i] <= "9") || cleaned[i] === ".")) {
        numStr += cleaned[i];
        i += 1;
      }
      if ((numStr.match(/\./g) || []).length > 1) {
        throw new Error(`Invalid number literal: ${numStr}`);
      }
      tokens.push(numStr);
      continue;
    }
    throw new Error(`Unsupported character in expression: "${ch}"`);
  }
  return tokens;
}

export function evaluateNumericExpression(expr: string, xVal = 0): number {
  const tokens = tokenizeMathExpr(expr);
  let pos = 0;

  function peek(): string | undefined {
    return tokens[pos];
  }
  function consume(): string | undefined {
    const t = tokens[pos];
    pos += 1;
    return t;
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      val = op === "+" ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parsePower();
      if (op === "/") {
        if (Math.abs(right) < 1e-12) throw new Error("Division by zero detected.");
        val = val / right;
      } else {
        val = val * right;
      }
    }
    return val;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === "^") {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = consume();
    if (!tok) throw new Error("Unexpected end of expression.");
    if (tok === "(") {
      const inner = parseExpression();
      if (consume() !== ")") throw new Error("Missing closing parenthesis.");
      return inner;
    }
    if (tok === "x") return xVal;
    const num = Number(tok);
    if (!Number.isFinite(num)) throw new Error(`Invalid token: ${tok}`);
    return num;
  }

  const result = parseExpression();
  if (pos !== tokens.length) {
    throw new Error("Unexpected trailing tokens in expression.");
  }
  return result;
}

function equationsEquivalent(eqA: string, eqB: string): boolean {
  const partsA = eqA.split("=");
  const partsB = eqB.split("=");
  if (partsA.length !== 2 || partsB.length !== 2) return false;
  const [lhsA, rhsA] = partsA;
  const [lhsB, rhsB] = partsB;
  if (!lhsA.trim() || !rhsA.trim() || !lhsB.trim() || !rhsB.trim()) return false;

  // Test across multiple distinct x values to verify solution-set equivalence
  const testXs = [-3, -1, 0, 2, 5, 11];
  const rootsA = testXs.map((x) => evaluateNumericExpression(lhsA, x) - evaluateNumericExpression(rhsA, x));
  const rootsB = testXs.map((x) => evaluateNumericExpression(lhsB, x) - evaluateNumericExpression(rhsB, x));

  // If proportional (k * (lhsA - rhsA) === (lhsB - rhsB)) across all non-zero samples
  let ratio: number | null = null;
  for (let i = 0; i < testXs.length; i++) {
    const a = rootsA[i];
    const b = rootsB[i];
    if (Math.abs(a) < 1e-7 && Math.abs(b) < 1e-7) continue;
    if (Math.abs(a) < 1e-7 || Math.abs(b) < 1e-7) return false;
    const cur = b / a;
    if (ratio === null) {
      ratio = cur;
    } else if (Math.abs(cur - ratio) > 1e-5) {
      return false;
    }
  }
  return ratio !== null;
}

export function evaluateMathSteps(params: {
  equationOrExpression: string;
  stepsShown: string[];
  finalExpression: string;
}): {
  stepValidationNotes: string[];
  ruleMasteryPct: number;
  graphFormula: string;
} {
  const eq = params.equationOrExpression.trim();
  const finalExpr = params.finalExpression.trim();
  const steps = params.stepsShown.map((s) => s.trim()).filter(Boolean);
  const notes: string[] = [];

  let validSteps = 0;
  let graphFormula = "";

  try {
    if (eq.includes("=")) {
      const [lhs, rhs] = eq.split("=");
      graphFormula = `(${lhs.trim()}) - (${rhs.trim()})`;
      // Verify steps against initial equation
      let prev = eq;
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        try {
          if (st.includes("=") && equationsEquivalent(prev, st)) {
            notes.push(`Step ${i + 1} verified: "${st}" preserves equality.`);
            validSteps += 1;
            prev = st;
          } else if (!st.includes("=")) {
            notes.push(`Step ${i + 1} note: "${st}" is missing an '=' sign to verify balanced algebraic operations.`);
          } else {
            notes.push(`Step ${i + 1} alert: "${st}" changes the solution set — check inverse operations or sign flips.`);
          }
        } catch (err) {
          notes.push(`Step ${i + 1} syntax issue: ${err instanceof Error ? err.message : "Could not parse step."}`);
        }
      }

      if (finalExpr.includes("=")) {
        try {
          if (equationsEquivalent(eq, finalExpr)) {
            const [fLhs, fRhs] = finalExpr.split("=");
            const isIsolated =
              fLhs.replace(/\s+/g, "").toLowerCase() === "x" ||
              fRhs.replace(/\s+/g, "").toLowerCase() === "x";
            if (isIsolated) {
              notes.push(`Final answer "${finalExpr}" is algebraically accurate and fully isolated.`);
              validSteps += 2;
            } else {
              notes.push(`Final equation "${finalExpr}" is equivalent to the problem, though x is not yet isolated.`);
              validSteps += 1;
            }
          } else {
            notes.push(`Final answer "${finalExpr}" does not balance with the starting equation "${eq}".`);
          }
        } catch (err) {
          notes.push(`Final expression parse error: ${err instanceof Error ? err.message : "Invalid expression"}`);
        }
      } else {
        notes.push(`Final expression "${finalExpr}" should state an equation (for example, x = 4) for full verification.`);
      }
    } else {
      graphFormula = eq;
      const expectedVal = evaluateNumericExpression(eq, 2);
      const expectedZero = evaluateNumericExpression(eq, 0);
      for (let i = 0; i < steps.length; i++) {
        try {
          const val2 = evaluateNumericExpression(steps[i], 2);
          const val0 = evaluateNumericExpression(steps[i], 0);
          if (Math.abs(val2 - expectedVal) < 1e-5 && Math.abs(val0 - expectedZero) < 1e-5) {
            notes.push(`Step ${i + 1} verified: "${steps[i]}" simplifies equivalently.`);
            validSteps += 1;
          } else {
            notes.push(`Step ${i + 1} mismatch: "${steps[i]}" evaluates differently from "${eq}".`);
          }
        } catch (err) {
          notes.push(`Step ${i + 1} syntax issue: ${err instanceof Error ? err.message : "Invalid step"}`);
        }
      }
      try {
        const finalVal2 = evaluateNumericExpression(finalExpr, 2);
        const finalVal0 = evaluateNumericExpression(finalExpr, 0);
        if (Math.abs(finalVal2 - expectedVal) < 1e-5 && Math.abs(finalVal0 - expectedZero) < 1e-5) {
          notes.push(`Final simplified expression "${finalExpr}" matches the original expression.`);
          validSteps += 2;
        } else {
          notes.push(`Final expression "${finalExpr}" does not match "${eq}" when evaluated.`);
        }
      } catch (err) {
        notes.push(`Final expression parse error: ${err instanceof Error ? err.message : "Invalid expression"}`);
      }
    }
  } catch (err) {
    notes.push(`Initial problem parse notice: ${err instanceof Error ? err.message : "Use standard math operators (+, -, *, /, ^, x)"}`);
  }

  const totalUnits = Math.max(2, steps.length + 2);
  const ruleMasteryPct = Math.max(20, Math.min(100, Math.round((validSteps / totalUnits) * 100)));
  return { stepValidationNotes: notes, ruleMasteryPct, graphFormula };
}

// --- F08: READING PASSAGES & RUBRIC EVALUATOR ---

export interface ReadingPassageSeed {
  passageKey: string;
  title: string;
  genre: string;
  text: string;
  keyThemes: string[];
}

export const READING_PASSAGES: ReadingPassageSeed[] = [
  {
    passageKey: "read-lake-turkana-wind",
    title: "Harnessing Desert Wind & Local Grid Readiness",
    genre: "STEM & Civic Nonfiction",
    text: "Across northern Kenya, utility planners face a dual engineering challenge: wind gusts peak at night when household demand drops, whereas agricultural cold storage needs steady daytime cooling. Engineers emphasize that building generation towers alone fails unless county distribution lines and battery balancing accompany the turbines.",
    keyThemes: ["night", "demand", "grid", "storage", "distribution", "battery", "planning"],
  },
  {
    passageKey: "read-narrative-library-bridge",
    title: "The Lantern Under the Mango Tree",
    genre: "Literary & Character Analysis",
    text: "Wambui hesitated before handing her notebook to the younger cohort. Her margins were filled with crossed-out proofs and question marks. Yet when Tobias pointed to a scribbled mistake and said, 'That is the exact trap I fell into yesterday,' she realized rough drafts build braver classrooms than spotless pages.",
    keyThemes: ["mistake", "vulnerable", "collaboration", "draft", "confidence", "peer", "braver"],
  },
  {
    passageKey: "read-economic-coops",
    title: "Grain Storage Co-operatives & Seasonal Price Stability",
    genre: "Economics & Argument Evaluation",
    text: "When farmers must sell maize immediately after harvest to pay school fees, local markets flood and prices collapse by 40%. Shared warehouse receipts allow families to store dried grain safely, borrow short-term tuition funds against stored bags, and sell months later once supply normalizes.",
    keyThemes: ["harvest", "supply", "fees", "receipt", "borrow", "stabilize", "price"],
  },
];

export function evaluateReadingLabAttempt(params: {
  passageKey: string;
  annotations: string[];
  vocabularyNotes: string[];
  comprehensionAnswer: string;
  inferenceAnswer: string;
}): {
  passageTitle: string;
  genre: string;
  rubricScorePct: number;
  feedbackSummary: string;
} {
  const passage =
    READING_PASSAGES.find((p) => p.passageKey === params.passageKey) || READING_PASSAGES[0];
  const combined = `${params.comprehensionAnswer} ${params.inferenceAnswer}`.toLowerCase();
  let score = 30;
  if (params.annotations.length >= 2) score += 15;
  else if (params.annotations.length === 1) score += 8;

  if (params.vocabularyNotes.length >= 2) score += 15;
  else if (params.vocabularyNotes.length === 1) score += 8;

  const matchedThemes = passage.keyThemes.filter((kw) => combined.includes(kw)).length;
  score += Math.min(25, matchedThemes * 6);
  if (params.inferenceAnswer.trim().length >= 45) score += 15;
  else if (params.inferenceAnswer.trim().length >= 20) score += 8;

  const rubricScorePct = Math.min(100, score);
  const feedbackSummary =
    rubricScorePct >= 80
      ? "Strong textual evidence, explicit vocabulary grounding, and well-reasoned inference beyond literal summary."
      : rubricScorePct >= 60
        ? "Solid literal grasp. Strengthen your analysis by quoting specific evidence phrases and unpacking implicit author intent."
        : "Add at least two passage annotations, context vocabulary notes, and explicit cause-effect links in your inference.";

  return {
    passageTitle: passage.title,
    genre: passage.genre,
    rubricScorePct,
    feedbackSummary,
  };
}

// --- F10: SCIENTIFIC REASONING EVALUATOR ---

export function evaluateScientificLabRun(params: {
  hypothesis: string;
  independentVar: string;
  dependentVar: string;
  controlVars: string[];
  recordedObservations: string;
  conclusionText: string;
}): number {
  let score = 25;
  const hypLower = params.hypothesis.toLowerCase();
  if (hypLower.includes("if") || hypLower.includes("increase") || hypLower.includes("affect") || hypLower.includes("because")) {
    score += 18;
  }
  if (params.independentVar.trim().length >= 3 && params.dependentVar.trim().length >= 3) {
    score += 15;
  }
  if (params.controlVars.filter((c) => c.trim()).length >= 2) score += 17;
  else if (params.controlVars.filter((c) => c.trim()).length === 1) score += 9;

  if (params.recordedObservations.trim().length >= 35) score += 12;
  if (params.conclusionText.trim().length >= 35) score += 13;
  return Math.min(100, score);
}

// --- F24: DIGITAL SIMULATION LAB MODELS ---

export function simulateStemScenario(
  simType: "projectile_motion" | "population_ecology" | "supply_demand_kes" | "circuit_ohms",
  rawParams: Record<string, number>
): { parametersJson: Record<string, number>; outputsJson: Record<string, number | string> } {
  if (simType === "projectile_motion") {
    const v = Math.max(1, Math.min(200, Number(rawParams.velocityMs ?? 20)));
    const angle = Math.max(5, Math.min(85, Number(rawParams.angleDeg ?? 45)));
    const g = Math.max(1, Math.min(25, Number(rawParams.gravityMs2 ?? 9.81)));
    const rad = (angle * Math.PI) / 180;
    const flightTimeS = Number(((2 * v * Math.sin(rad)) / g).toFixed(2));
    const maxHeightM = Number(((Math.pow(v * Math.sin(rad), 2)) / (2 * g)).toFixed(2));
    const rangeM = Number(((Math.pow(v, 2) * Math.sin(2 * rad)) / g).toFixed(2));
    return {
      parametersJson: { velocityMs: v, angleDeg: angle, gravityMs2: g },
      outputsJson: {
        rangeM,
        maxHeightM,
        flightTimeS,
        summary: `Range ${rangeM}m · Peak height ${maxHeightM}m · Air time ${flightTimeS}s`,
      },
    };
  }

  if (simType === "population_ecology") {
    const n0 = Math.max(2, Math.min(5000, Number(rawParams.initialPop ?? 40)));
    const r = Math.max(0.05, Math.min(2.5, Number(rawParams.growthRate ?? 0.45)));
    const k = Math.max(n0 + 10, Math.min(10000, Number(rawParams.carryingCapacity ?? 400)));
    const gens = Math.max(1, Math.min(40, Math.round(Number(rawParams.generations ?? 12))));
    let pop = n0;
    for (let t = 0; t < gens; t++) {
      pop = Math.max(0, pop + r * pop * (1 - pop / k));
    }
    const finalPop = Math.round(pop);
    const ratioPct = Math.round((finalPop / k) * 100);
    return {
      parametersJson: { initialPop: n0, growthRate: r, carryingCapacity: k, generations: gens },
      outputsJson: {
        finalPop,
        capacityUtilizationPct: ratioPct,
        stabilityNote:
          ratioPct >= 90
            ? "Approaching carrying capacity equilibrium — resource competition slows net growth."
            : "Still in active logistic growth phase below ecosystem carrying capacity.",
      },
    };
  }

  if (simType === "supply_demand_kes") {
    const baseDemand = Math.max(10, Math.min(5000, Number(rawParams.baseDemand ?? 500)));
    const demandSlope = Math.max(0.1, Math.min(50, Number(rawParams.demandSlope ?? 2)));
    const baseSupply = Math.max(0, Math.min(2000, Number(rawParams.baseSupply ?? 50)));
    const supplySlope = Math.max(0.1, Math.min(50, Number(rawParams.supplySlope ?? 2.5)));
    const rawPrice = Math.max(1, (baseDemand - baseSupply) / (demandSlope + supplySlope));
    const equilibriumPriceKes = Math.round(rawPrice);
    const equilibriumQuantity = Math.max(0, Math.round(baseDemand - demandSlope * rawPrice));
    return {
      parametersJson: { baseDemand, demandSlope, baseSupply, supplySlope },
      outputsJson: {
        equilibriumPriceKes,
        equilibriumQuantity,
        summary: `Market clears at KES ${equilibriumPriceKes} per unit (${equilibriumQuantity} units exchanged).`,
      },
    };
  }

  // circuit_ohms
  const voltageV = Math.max(1, Math.min(240, Number(rawParams.voltageV ?? 12)));
  const r1 = Math.max(1, Math.min(10000, Number(rawParams.resistance1Ohm ?? 4)));
  const r2 = Math.max(1, Math.min(10000, Number(rawParams.resistance2Ohm ?? 8)));
  const series = Number(rawParams.series ?? 1) === 1 ? 1 : 0;
  const totalResistanceOhm = Number(
    (series === 1 ? r1 + r2 : (r1 * r2) / (r1 + r2)).toFixed(2)
  );
  const currentAmps = Number((voltageV / totalResistanceOhm).toFixed(3));
  const powerWatts = Number((voltageV * currentAmps).toFixed(2));
  return {
    parametersJson: { voltageV, resistance1Ohm: r1, resistance2Ohm: r2, series },
    outputsJson: {
      configuration: series === 1 ? "Series" : "Parallel",
      totalResistanceOhm,
      currentAmps,
      powerWatts,
    },
  };
}

// --- F25 & F26: ENTREPRENEURSHIP & KES FINANCIAL SIMULATORS ---

export function computeEntrepreneurshipMetrics(params: {
  unitPriceKes: number;
  unitCostKes: number;
  fixedMonthlyCostKes: number;
  projectedMonthlyUnits: number;
}): { breakEvenUnits: number; projectedMonthlyNetKes: number } {
  const margin = params.unitPriceKes - params.unitCostKes;
  const breakEvenUnits = margin > 0 ? Math.ceil(params.fixedMonthlyCostKes / margin) : -1;
  const projectedMonthlyNetKes = Math.round(
    margin * params.projectedMonthlyUnits - params.fixedMonthlyCostKes
  );
  return { breakEvenUnits, projectedMonthlyNetKes };
}

export function computeFinancialLiteracyRun(params: {
  monthlyIncomeKes: number;
  needsKes: number;
  wantsKes: number;
  savingsKes: number;
  mobileMoneyFeePct: number;
  annualInterestPct: number;
  monthsHorizon: number;
}): { projectedBalanceKes: number; healthNote: string } {
  const effectiveMonthlySave = Math.max(
    0,
    params.savingsKes * (1 - Math.max(0, Math.min(20, params.mobileMoneyFeePct)) / 100)
  );
  const monthlyRate = Math.max(0, params.annualInterestPct) / 100 / 12;
  let balance = 0;
  for (let m = 0; m < params.monthsHorizon; m++) {
    balance = (balance + effectiveMonthlySave) * (1 + monthlyRate);
  }
  const projectedBalanceKes = Math.round(balance);
  const totalOutflow = params.needsKes + params.wantsKes + params.savingsKes;
  const savingsPct = params.monthlyIncomeKes > 0 ? Math.round((params.savingsKes / params.monthlyIncomeKes) * 100) : 0;

  let healthNote: string;
  if (totalOutflow > params.monthlyIncomeKes) {
    healthNote = `Budget deficit of KES ${Math.round(totalOutflow - params.monthlyIncomeKes)}/month — reduce discretionary wants or expand income before borrowing.`;
  } else if (savingsPct >= 20) {
    healthNote = `Strong resilience: saving ${savingsPct}% monthly builds KES ${projectedBalanceKes.toLocaleString()} after factoring ${params.mobileMoneyFeePct}% transfer costs.`;
  } else {
    healthNote = `Balanced cashflow (${savingsPct}% savings rate). Watch recurring mobile-money transaction fees on frequent small transfers.`;
  }
  return { projectedBalanceKes, healthNote };
}

export function evaluateSourceCredibility(title: string, urlOrRef: string): {
  credibilityScore: number;
  verifiedNote: string;
} {
  const ref = urlOrRef.trim().toLowerCase();
  const titleLower = title.trim().toLowerCase();
  let score = 45;
  const signals: string[] = [];
  if (ref.startsWith("https://")) {
    score += 10;
    signals.push("HTTPS source");
  }
  if (
    ref.includes(".go.ke") ||
    ref.includes(".ac.ke") ||
    ref.includes(".edu") ||
    ref.includes(".org") ||
    ref.includes("doi.org") ||
    ref.includes("unesco") ||
    ref.includes("knbs")
  ) {
    score += 30;
    signals.push("Institutional/academic domain");
  } else if (ref.includes("wikipedia") || ref.includes("blog")) {
    score += 5;
    signals.push("Secondary summary — cross-check primary citations");
  }
  if (titleLower.length >= 12) score += 10;
  return {
    credibilityScore: Math.min(98, score),
    verifiedNote: signals.length > 0 ? signals.join(" · ") : "Manual reference — verify primary author and publication year",
  };
}

// --- F35 & F36: SKILLS GAP & CAREER DAY SCENARIOS ---

export function computeCareerSkillsGap(student: StudentProfile, profile: CareerRealityProfile): {
  matched: string[];
  developing: string[];
  gapSummary: string;
} {
  const documented = getStudentSkillsForStudent(student.id).map((s) => s.name.toLowerCase());
  const acadSubjects = (
    db.prepare("SELECT DISTINCT LOWER(subject) AS sub FROM academics WHERE student_id = ?").all(student.id) as Array<{ sub: string }>
  ).map((r) => r.sub);
  const evidencePool = [...documented, ...acadSubjects, ...student.talents.map((t) => t.toLowerCase())];

  const matched: string[] = [];
  const developing: string[] = [];

  for (const req of profile.requiredCompetencies) {
    const words = req.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);
    const hasMatch = evidencePool.some((ev) => words.some((w) => ev.includes(w)));
    if (hasMatch) matched.push(req);
    else developing.push(req);
  }

  const gapSummary =
    developing.length === 0
      ? "All listed occupational competencies have at least introductory documented evidence in your profile."
      : `Notice: ${developing.join(", ")} currently lack documented evidence in your profile. Unrecorded evidence reflects missing logs rather than inability — use Practice Studio or Portfolio to demonstrate them.`;

  return { matched, developing, gapSummary };
}

export const CAREER_DAY_SCENARIOS: Record<string, { prompt: string; actions: string[] }> = {
  "cr-renewable-eng": {
    prompt: "A county clinic's solar battery bank drops below 25% during a 3-day overcast streak while vaccine refrigeration must stay below 8°C.",
    actions: [
      "Prioritize critical medical cold-chain circuit & schedule non-essential load shedding",
      "Run full clinic lighting indefinitely and hope sunlight returns tomorrow",
      "Increase inverter draw above battery datasheet limits",
    ],
  },
  "cr-software-systems": {
    prompt: "Rural schools report your study sync app fails on 2G connections when uploading 15MB PDF attachments.",
    actions: [
      "Compress notes to plain Markdown, queue mutations offline, and sync incremental diffs",
      "Require all learners to upgrade to unlimited 4G fiber",
      "Disable offline mode completely",
    ],
  },
  "cr-biotech-research": {
    prompt: "Two replicate water titration trials yield identical nitrate readings, while a third sample taken near lunch shows a sudden spike.",
    actions: [
      "Quarantine anomalous sample, audit pipette calibration & field collection notes, and re-test blank controls",
      "Delete the third reading quietly without logging an observation",
      "Publish an unverified county contamination alert immediately",
    ],
  },
};

// --- F57-F59: ACCESSIBILITY & OER AUDIT ---

export function auditLearningResource(resource: LearningResource): ResourceAccessibilityAudit {
  const md = resource.contentMarkdown || "";
  const issuesFound: string[] = [];
  const hasBlankImgAlt = /!\[\s*\]\(/.test(md);
  const hasImg = /!\[[^\]]*\]\(/.test(md);
  const hasAltTextCheck = !hasBlankImgAlt;
  if (hasBlankImgAlt) {
    issuesFound.push("Contains Markdown image missing descriptive alt text: ![description](url).");
  }
  const hasHeadings = /^#{1,3}\s+/m.test(md) || md.length < 220;
  if (!hasHeadings) {
    issuesFound.push("Long study passage lacks Markdown headings (# / ##) for screen-reader navigation.");
  }
  const avgParagraphLen = md.split(/\n\n+/).reduce((max, p) => Math.max(max, p.length), 0);
  const readabilitySummary =
    avgParagraphLen > 650
      ? "Dense paragraphs (>650 chars) detected — consider splitting into shorter scannable blocks."
      : "Clean scannable structure suitable for standard and dyslexia-friendly reading modes.";

  const multimodalFormats = ["Text / Markdown"];
  if (resource.offlineReady) multimodalFormats.push("Offline Cached");
  if (hasImg) multimodalFormats.push("Diagram / Visual");
  multimodalFormats.push("TTS Audio Ready");
  if (resource.resourceType === "Video Lesson") multimodalFormats.push("Video");

  return {
    resourceId: resource.id,
    hasAltTextCheck,
    headingStructureOk: hasHeadings,
    readabilitySummary,
    multimodalFormats,
    isOpenOerFree: true,
    estimatedCostKes: 0,
    issuesFound,
  };
}

// --- F92: SSRF-SAFE URL VALIDATOR ---

export function validateExternalIntegrationUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: "Endpoint URL is required." };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Endpoint URL is not a valid URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "External integration endpoints must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Endpoint URL must not embed credentials." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { ok: false, error: "Private, loopback, or link-local endpoint hosts are blocked." };
  }
  return { ok: true, url: parsed.toString() };
}

// --- PHASE 6: PUZZLES, CURIOSITY, DIGITAL CITIZENSHIP, STRATEGY & SYNTHESIS ---

export const COGNITIVE_PUZZLES = [
  {
    key: "cog-pattern-seq",
    puzzleType: "pattern" as const,
    difficulty: "foundational" as const,
    prompt: "Identify the missing term in the growth sequence: 2, 6, 12, 20, 30, __, 56",
    expectedAnswer: "42",
    explanation: "Differences increase by +2 each step (+4, +6, +8, +10, +12 = 42, +14 = 56), equivalent to n(n+1).",
  },
  {
    key: "cog-logic-schedules",
    puzzleType: "logical" as const,
    difficulty: "intermediate" as const,
    prompt: "Three clubs (Robotics, Debate, Chess) meet Mon, Tue, or Wed. Robotics is not on Wed. Debate is one day after Robotics. Which day does Chess meet if Robotics is on Tue?",
    expectedAnswer: "Monday",
    explanation: "If Robotics is Tue and Debate is one day after (Wed), only Monday remains for Chess.",
  },
  {
    key: "cog-numerical-ratio",
    puzzleType: "numerical" as const,
    difficulty: "intermediate" as const,
    prompt: "A tank fills in 6 hours via Pipe A alone, and drains in 12 hours via Pipe B alone. If both open simultaneously, how many hours to fill from empty?",
    expectedAnswer: "12",
    explanation: "Net rate = 1/6 - 1/12 = 1/12 tank per hour, so 12 hours total.",
  },
  {
    key: "cog-spatial-cube",
    puzzleType: "spatial" as const,
    difficulty: "advanced" as const,
    prompt: "A 3x3x3 painted wooden cube is cut into 27 unit 1x1x1 cubes. How many small cubes have paint on ZERO faces?",
    expectedAnswer: "1",
    explanation: "Only the central core unit cube (1x1x1 inside) has zero exposed faces.",
  },
];

export const CURIOSITY_BRIEFS_SEED: CuriosityBrief[] = [
  {
    id: "cur-bio-architecture",
    title: "How Termite Mounds Inspired Passive Cooling Skyscrapers",
    fieldsConnected: ["Biology", "Thermodynamics", "Civil Architecture"],
    hookQuestion: "How do Eastgate Centre in Harare and desert mounds stay cool without power-hungry chillers?",
    explorationSummary:
      "Vertical ventilation stacks exploit daytime thermal mass absorption and cool night air convection currents — cutting HVAC energy demand by over 35%.",
  },
  {
    id: "cur-math-music",
    title: "Modular Arithmetic & Polyrhythms in East African Drumming",
    fieldsConnected: ["Number Theory", "Music Composition", "Signal Processing"],
    hookQuestion: "Why do 3-beat and 4-beat rhythmic cycles align cleanly every 12 pulses?",
    explorationSummary:
      "Least common multiples govern interlocking rhythmic cycles, mirroring how digital clocks and cryptographic keys synchronize periodic signals.",
  },
  {
    id: "cur-history-trade-math",
    title: "Swahili Coast Monsoon Navigation & Spherical Trigonometry",
    fieldsConnected: ["History", "Geography", "Trigonometry"],
    hookQuestion: "How did Indian Ocean dhow navigators calculate latitude at sea using star altitude?",
    explorationSummary:
      "By measuring angular elevation of Polaris with a kamal cord and timing trade-wind reversals, sailors applied spherical geometry centuries before GPS.",
  },
];

export const CITIZENSHIP_MEDIA_SCENARIOS = [
  {
    scenarioKey: "dc-ai-citation-integrity",
    labKind: "digital_citizenship" as const,
    title: "AI Study Assistant Citation & Academic Integrity",
    prompt:
      "An AI summary invents a realistic-looking journal quote supporting your history essay, and asks whether you want to paste it straight into your bibliography. What is the responsible workflow?",
    rubricKeywords: ["verify", "primary", "source", "check", "cite", "disclose", "read", "fabricat"],
    keyTakeaway: "Always locate and read the primary source yourself; treat unverified AI citations as leads only and disclose permitted tools transparently.",
  },
  {
    scenarioKey: "dc-minor-privacy-sharing",
    labKind: "digital_citizenship" as const,
    title: "Protecting Peer Privacy in Group Uploads",
    prompt:
      "Before publishing your school science club project online, you notice background photos show classmates' full names, ID numbers, and home street signs. What steps should you take?",
    rubricKeywords: ["consent", "blur", "remove", "redact", "permission", "guardian", "private", "personal"],
    keyTakeaway: "Redact personal identifiers and confirm peer and guardian consent before publishing student work outside your verified classroom.",
  },
  {
    scenarioKey: "ml-truncated-yaxis",
    labKind: "media_literacy" as const,
    title: "Evaluating a Viral Exam-Result Bar Chart",
    prompt:
      "A social media post shares a dramatic bar chart claiming District X tripled test scores over District Y—yet the y-axis starts at 78% and stops at 82%, with no sample sizes listed.",
    rubricKeywords: ["axis", "zero", "scale", "sample", "exaggerat", "mislead", "context", "source"],
    keyTakeaway: "Check y-axis baseline truncation, sample sizes, and primary ministry/examination sources before accepting viral comparative charts.",
  },
];

export const STUDY_STRATEGY_LIBRARY: StudyStrategyGuide[] = [
  {
    id: "strat-retrieval",
    name: "Active Retrieval Practice",
    evidenceRating: "Very High Evidence (Cognitive Science Consensus)",
    bestFor: "Concept retention before exams & preventing illusion of competence",
    howToApply: "Close notes and write or speak everything you know about a topic, then check gaps using Error Analysis Journal (F17).",
  },
  {
    id: "strat-interleaving",
    name: "Interleaved Problem Mixing",
    evidenceRating: "High Evidence for Maths & Sciences",
    bestFor: "Distinguishing which formula or method applies in unseen exam questions",
    howToApply: "Mix 3–4 different question types (e.g., linear, quadratic, word ratios) in one practice block instead of repeating one template 20 times.",
  },
  {
    id: "strat-dual-coding",
    name: "Dual Coding (Verbal + Spatial Diagram)",
    evidenceRating: "High Evidence",
    bestFor: "Biology pathways, physics circuits, history timelines & geography systems",
    howToApply: "Pair concise written notes with your own labeled flow diagram or comparison table from memory.",
  },
  {
    id: "strat-elaboration",
    name: "Elaborative Self-Explanation",
    evidenceRating: "Moderate–High Evidence",
    bestFor: "Connecting new lessons to prior topics in your Knowledge Library",
    howToApply: "After every worked step, ask 'Why does this rule hold here?' and link the note to prerequisite concepts.",
  },
];

export function evaluateKnowledgeTransfer(params: {
  sourceConcept: string;
  newContextScenario: string;
  studentResponse: string;
}): { transferScorePct: number; feedback: string } {
  const resp = params.studentResponse.trim().toLowerCase();
  const conceptWords = params.sourceConcept.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);
  const scenarioWords = params.newContextScenario.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);

  let score = 30;
  if (resp.length >= 60) score += 20;
  else if (resp.length >= 30) score += 10;

  if (conceptWords.some((w) => resp.includes(w))) score += 15;
  if (scenarioWords.some((w) => resp.includes(w))) score += 15;
  if (resp.includes("because") || resp.includes("therefore") || resp.includes("analogous") || resp.includes("transfer") || resp.includes("apply")) {
    score += 20;
  }

  const transferScorePct = Math.min(100, score);
  const feedback =
    transferScorePct >= 80
      ? "Strong far-transfer reasoning: you mapped core structural principles from the original concept onto the new scenario."
      : "Good start. Explicitly name the underlying principle from the original topic and explain why it holds under the new scenario's constraints.";

  return { transferScorePct, feedback };
}

export function evaluateCitizenshipScenario(scenarioKey: string, learnerAnalysis: string): {
  scenarioTitle: string;
  labKind: "digital_citizenship" | "media_literacy";
  scorePct: number;
  keyTakeaway: string;
} {
  const sc =
    CITIZENSHIP_MEDIA_SCENARIOS.find((s) => s.scenarioKey === scenarioKey) ||
    CITIZENSHIP_MEDIA_SCENARIOS[0];
  const lower = learnerAnalysis.toLowerCase();
  const matches = sc.rubricKeywords.filter((k) => lower.includes(k)).length;
  const lenBonus = learnerAnalysis.trim().length >= 50 ? 20 : 10;
  const scorePct = Math.min(100, 35 + matches * 15 + lenBonus);
  return {
    scenarioTitle: sc.title,
    labKind: sc.labKind,
    scorePct,
    keyTakeaway: sc.keyTakeaway,
  };
}

export function buildGrowthAndMasteryBundle(student: StudentProfile): GrowthAndMasteryBundle {
  const timeline: TimelineEventItem[] = [];

  const acadRows = db
    .prepare("SELECT id, subject, title, percentage, recorded_at, verified_by_teacher FROM academics WHERE student_id = ? ORDER BY recorded_at DESC LIMIT 40")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of acadRows) {
    timeline.push({
      id: `acad-${String(r.id)}`,
      kind: "academic",
      title: `${String(r.subject)}: ${String(r.title)} (${Number(r.percentage)}%)`,
      subtitle: r.verified_by_teacher ? "Educator-verified assessment" : "Self-logged assessment",
      occurredAt: String(r.recorded_at),
      verified: Boolean(r.verified_by_teacher),
    });
  }

  const extRows = db
    .prepare("SELECT id, title, role, category, date_achieved, endorsed_by_teacher FROM extracurriculars WHERE student_id = ? ORDER BY date_achieved DESC LIMIT 30")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of extRows) {
    timeline.push({
      id: `ext-${String(r.id)}`,
      kind: "extracurricular",
      title: `${String(r.title)} (${String(r.role)})`,
      subtitle: String(r.category),
      occurredAt: String(r.date_achieved),
      verified: Boolean(r.endorsed_by_teacher),
    });
  }

  const portRows = db
    .prepare("SELECT id, title, item_type, date_completed, verified_by_institution FROM portfolio_items WHERE student_id = ? ORDER BY date_completed DESC LIMIT 30")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of portRows) {
    timeline.push({
      id: `port-${String(r.id)}`,
      kind: "portfolio",
      title: String(r.title),
      subtitle: `Portfolio · ${String(r.item_type)}`,
      occurredAt: String(r.date_completed),
      verified: Boolean(r.verified_by_institution),
    });
  }

  const diagRows = db
    .prepare("SELECT id, topic_title, subject, is_correct, confidence_level, created_at FROM diagnostic_attempts WHERE student_id = ? ORDER BY created_at DESC LIMIT 25")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of diagRows) {
    timeline.push({
      id: `diag-${String(r.id)}`,
      kind: "diagnostic",
      title: `Diagnostic: ${String(r.topic_title)} (${r.is_correct ? "Correct" : "Needs Review"})`,
      subtitle: `${String(r.subject)} · Confidence: ${String(r.confidence_level)}`,
      occurredAt: String(r.created_at).slice(0, 10),
      verified: false,
    });
  }

  const pblRows = db
    .prepare("SELECT id, title, current_stage, updated_at, portfolio_item_id FROM pbl_projects WHERE student_id = ? ORDER BY updated_at DESC LIMIT 20")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of pblRows) {
    timeline.push({
      id: `pbl-${String(r.id)}`,
      kind: "pbl",
      title: `PBL Project: ${String(r.title)}`,
      subtitle: `Stage: ${String(r.current_stage)}`,
      occurredAt: String(r.updated_at).slice(0, 10),
      verified: Boolean(r.portfolio_item_id),
    });
  }

  const errRows = db
    .prepare("SELECT id, title, subject, resolved, created_at FROM error_journal_entries WHERE student_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(student.id) as Array<Record<string, unknown>>;
  for (const r of errRows) {
    timeline.push({
      id: `err-${String(r.id)}`,
      kind: "error_journal",
      title: `Error Reflection: ${String(r.title)}`,
      subtitle: `${String(r.subject)} · ${r.resolved ? "Resolved" : "Active Focus"}`,
      occurredAt: String(r.created_at).slice(0, 10),
      verified: Boolean(r.resolved),
    });
  }

  timeline.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  // F18: Exam Readiness per Topic with Explicit Uncertainty Indicators
  const topics = db
    .prepare("SELECT topic_key, title, subject FROM learning_topics ORDER BY order_index ASC")
    .all() as Array<{ topic_key: string; title: string; subject: string }>;

  const examReadiness: ExamReadinessTopic[] = topics.map((t) => {
    const topicDiag = db
      .prepare("SELECT is_correct FROM diagnostic_attempts WHERE student_id = ? AND topic_key = ?")
      .all(student.id, t.topic_key) as Array<{ is_correct: number }>;
    const topicCards = db
      .prepare("SELECT ease_factor, review_history_count FROM spaced_repetition_cards WHERE student_id = ? AND topic_key = ?")
      .all(student.id, t.topic_key) as Array<{ ease_factor: number; review_history_count: number }>;
    const topicErrors = db
      .prepare("SELECT resolved FROM error_journal_entries WHERE student_id = ? AND topic_key = ?")
      .all(student.id, t.topic_key) as Array<{ resolved: number }>;

    const evidenceCount = topicDiag.length + topicCards.length;
    const correctRate =
      topicDiag.length > 0
        ? topicDiag.filter((d) => Boolean(d.is_correct)).length / topicDiag.length
        : 0.5;
    const unresolvedErr = topicErrors.filter((e) => !e.resolved).length;
    const srBonus = Math.min(20, topicCards.filter((c) => Number(c.review_history_count) > 0).length * 8);

    const readinessPct =
      evidenceCount === 0
        ? 40
        : Math.max(20, Math.min(98, Math.round(correctRate * 75 + srBonus - unresolvedErr * 8)));

    const uncertaintyLabel: ExamReadinessTopic["uncertaintyLabel"] =
      evidenceCount >= 3 ? "High Confidence Evidence" : evidenceCount >= 1 ? "Moderate Evidence" : "Limited Data";

    const recommendedAction =
      evidenceCount === 0
        ? "Run a pre-study Diagnostic Check and create 2 revision flashcards to establish a baseline."
        : unresolvedErr > 0
          ? "Resolve open entries in your Error Analysis Journal and review due flashcards."
          : readinessPct >= 80
            ? "Maintain retention with light spaced review and try an exam-style transfer scenario."
            : "Practice 2–3 structured questions in Practice Studio and test your concept summary.";

    return {
      topicKey: t.topic_key,
      topicTitle: t.title,
      subject: t.subject,
      readinessPct,
      uncertaintyLabel,
      recommendedAction,
    };
  });

  // F73: Skill Reliability Index
  const skills = getStudentSkillsForStudent(student.id);
  const practicalRows = db
    .prepare("SELECT skill_name, total_pct FROM practical_assessments WHERE student_id = ?")
    .all(student.id) as Array<{ skill_name: string; total_pct: number }>;

  const skillReliability: SkillReliabilitySummary[] = skills.map((sk) => {
    const sources: string[] = ["Self-documented profile"];
    let score = 40;
    if (sk.evidenceUrl || sk.evidenceNote) {
      score += 20;
      sources.push("Supporting artifact / note");
    }
    if (sk.verifiedByTeacher) {
      score += 25;
      sources.push("Verified by educator");
    }
    const matchingPractical = practicalRows.find(
      (p) => p.skill_name.toLowerCase() === sk.name.toLowerCase()
    );
    if (matchingPractical) {
      score += 15;
      sources.push(`Practical rubric (${matchingPractical.total_pct}%)`);
    }
    return {
      skillName: sk.name,
      proficiency: sk.proficiency,
      reliabilityIndexPct: Math.min(100, score),
      evidenceSources: sources,
    };
  });

  // F76: Development Evidence Graph
  const noteRows = db
    .prepare("SELECT id, title, subject FROM knowledge_notes WHERE student_id = ? LIMIT 15")
    .all(student.id) as Array<{ id: string; title: string; subject: string }>;

  const evidenceGraph: EvidenceGraphNode[] = [];
  for (const sk of skills.slice(0, 12)) {
    const linkedIds = portRows
      .slice(0, 3)
      .map((p) => `port-${String(p.id)}`);
    evidenceGraph.push({
      id: `skill-${sk.id}`,
      label: sk.name,
      nodeType: "competency",
      verified: sk.verifiedByTeacher,
      linkedIds,
    });
  }
  for (const p of portRows.slice(0, 10)) {
    evidenceGraph.push({
      id: `port-${String(p.id)}`,
      label: String(p.title),
      nodeType: "artifact",
      verified: Boolean(p.verified_by_institution),
      linkedIds: [],
    });
  }
  for (const n of noteRows.slice(0, 8)) {
    evidenceGraph.push({
      id: `note-${n.id}`,
      label: n.title,
      nodeType: "note",
      verified: false,
      linkedIds: [],
    });
  }

  const cognitiveRuns: CognitivePuzzleRun[] = (
    db.prepare("SELECT * FROM cognitive_puzzle_runs WHERE student_id = ? ORDER BY created_at DESC LIMIT 40").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    puzzleType: String(r.puzzle_type) as CognitivePuzzleRun["puzzleType"],
    difficulty: String(r.difficulty) as CognitivePuzzleRun["difficulty"],
    prompt: String(r.prompt),
    isCorrect: Boolean(r.is_correct),
    strategyNote: String(r.strategy_note || ""),
    createdAt: String(r.created_at),
  }));

  const transferAssessments: TransferAssessment[] = (
    db.prepare("SELECT * FROM transfer_assessments WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    sourceConcept: String(r.source_concept),
    newContextScenario: String(r.new_context_scenario),
    studentResponse: String(r.student_response),
    transferScorePct: Number(r.transfer_score_pct),
    feedback: String(r.feedback),
    createdAt: String(r.created_at),
  }));

  const learningExperiments: LearningExperiment[] = (
    db.prepare("SELECT * FROM learning_experiments WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    title: String(r.title),
    methodA: String(r.method_a),
    methodB: String(r.method_b),
    metricTracked: String(r.metric_tracked),
    resultSummary: String(r.result_summary || ""),
    status: String(r.status) as LearningExperiment["status"],
    createdAt: String(r.created_at),
  }));

  const recommendationFeedback: RecommendationFeedback[] = (
    db.prepare("SELECT * FROM recommendation_feedback WHERE student_id = ? ORDER BY created_at DESC LIMIT 40").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    recommendationId: String(r.recommendation_id),
    recommendationTitle: String(r.recommendation_title),
    evidenceSummary: String(r.evidence_summary),
    rating: String(r.rating) as RecommendationFeedback["rating"],
    comment: String(r.comment || ""),
    createdAt: String(r.created_at),
  }));

  const personalChallenges: PersonalChallenge[] = (
    db.prepare("SELECT * FROM personal_challenges WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    title: String(r.title),
    targetDays: Number(r.target_days),
    completedDays: Number(r.completed_days),
    reflectionPrompt: String(r.reflection_prompt),
    latestReflection: String(r.latest_reflection || ""),
    status: String(r.status) as PersonalChallenge["status"],
    createdAt: String(r.created_at),
  }));

  const savedNoteTitles = new Set(noteRows.map((n) => n.title.toLowerCase()));
  const curiosityBriefs = CURIOSITY_BRIEFS_SEED.map((b) => ({
    ...b,
    savedToLibrary: savedNoteTitles.has(b.title.toLowerCase()),
  }));

  const decisionJournal: DecisionJournalEntry[] = (
    db.prepare("SELECT * FROM decision_journal_entries WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    decisionTitle: String(r.decision_title),
    optionsConsidered: String(r.options_considered),
    expectedOutcome: String(r.expected_outcome),
    hindsightReflection: String(r.hindsight_reflection || ""),
    createdAt: String(r.created_at),
  }));

  const valuesReflections: ValuesReflection[] = (
    db.prepare("SELECT * FROM values_reflections WHERE student_id = ? ORDER BY created_at DESC LIMIT 20").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => {
    let coreValues: string[];
    try {
      coreValues = JSON.parse(String(r.core_values_json || "[]"));
    } catch {
      coreValues = [];
    }
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      coreValues: Array.isArray(coreValues) ? coreValues.map(String) : [],
      motivationReflection: String(r.motivation_reflection),
      communityImpactGoal: String(r.community_impact_goal),
      createdAt: String(r.created_at),
    };
  });

  const citizenshipMediaRuns: CitizenshipMediaRun[] = (
    db.prepare("SELECT * FROM citizenship_media_runs WHERE student_id = ? ORDER BY created_at DESC LIMIT 30").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    labKind: String(r.lab_kind) as CitizenshipMediaRun["labKind"],
    scenarioKey: String(r.scenario_key),
    scenarioTitle: String(r.scenario_title),
    learnerAnalysis: String(r.learner_analysis),
    scorePct: Number(r.score_pct),
    keyTakeaway: String(r.key_takeaway),
    createdAt: String(r.created_at),
  }));

  const independentProjects: IndependentProject[] = (
    db.prepare("SELECT * FROM independent_projects WHERE student_id = ? ORDER BY created_at DESC LIMIT 25").all(student.id) as Array<Record<string, unknown>>
  ).map((r) => {
    let milestones: { label: string; done: boolean }[] = [];
    try {
      const parsed = JSON.parse(String(r.milestones_json || "[]"));
      if (Array.isArray(parsed)) {
        milestones = parsed.map((m) => ({
          label: clip(String((m as { label?: string }).label || ""), 120),
          done: Boolean((m as { done?: boolean }).done),
        }));
      }
    } catch {
      milestones = [];
    }
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      title: String(r.title),
      passionTopic: String(r.passion_topic),
      milestones,
      reflectionNotes: String(r.reflection_notes || ""),
      createdAt: String(r.created_at),
    };
  });

  const privRow = db
    .prepare("SELECT value_json FROM system_config WHERE key = ?")
    .get(`celebration_privacy:${student.id}`) as { value_json?: string } | undefined;
  let celebrationPrivacyPublic = false;
  if (privRow?.value_json) {
    try {
      celebrationPrivacyPublic = Boolean(JSON.parse(privRow.value_json)?.public);
    } catch {
      celebrationPrivacyPublic = false;
    }
  }

  return {
    timeline,
    examReadiness,
    skillReliability,
    evidenceGraph,
    cognitiveRuns,
    transferAssessments,
    learningExperiments,
    recommendationFeedback,
    personalChallenges,
    curiosityBriefs,
    decisionJournal,
    valuesReflections,
    citizenshipMediaRuns,
    independentProjects,
    strategyLibrary: STUDY_STRATEGY_LIBRARY,
    celebrationPrivacyPublic,
  };
}
