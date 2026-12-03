import type {
  AcademicRecord,
  DevelopmentGoal,
  ExtracurricularActivity,
  PortfolioItem,
  StudentProfile,
} from '../types/prowessify';

export interface SubjectSummary {
  subject: string;
  average: number;
  count: number;
  latest: number;
  trendDelta: number;
  status: 'Strong' | 'Steady' | 'Needs Support';
}

export interface TermPoint {
  term: string;
  average: number;
  count: number;
  isAnomalyDrop: boolean;
}

export interface GrowthBadge {
  id: string;
  title: string;
  category: 'Academic' | 'Extracurricular' | 'Portfolio' | 'Goals';
  tier: 'Bronze' | 'Silver' | 'Gold';
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
  progressPercent: number;
  detail: string;
  xpReward: number;
}

export interface MetricBreakdown {
  key: 'academic' | 'practicalCreative' | 'leadershipSocial' | 'consistency';
  label: string;
  score: number;
  weightPct: number;
  dataPoints: number;
  hasDirectEvidence: boolean;
  formulaNote: string;
  statusLabel: string;
}

export interface HolisticMetrics {
  academicAverage: number;
  practicalCreativeScore: number;
  leadershipSocialScore: number;
  consistencyScore: number;
  goalMomentumScore: number;
  overallHolisticIndex: number;
  metricBreakdowns: MetricBreakdown[];
  dataCompletenessPct: number;
  confidenceLevel: 'Low' | 'Moderate' | 'High';
  missingDimensions: string[];
  methodologySummary: string;
  subjectSummaries: SubjectSummary[];
  termSeries: TermPoint[];
  struggleSubjects: SubjectSummary[];
  topStrengths: string[];
  anomalies: string[];
  cbcDistribution: Record<string, number>;
  computedXp: number;
  milestones: { id: string; title: string; unlocked: boolean; detail: string }[];
  growthBadges: GrowthBadge[];
}

const ACHIEVEMENT_WEIGHT: Record<ExtracurricularActivity['achievementLevel'], number> = {
  Participation: 58,
  'School Recognition': 74,
  'Regional Finalist': 88,
  'National / Distinction': 96,
};

export function computeHolisticMetrics(
  student: StudentProfile,
  academics: AcademicRecord[],
  extracurriculars: ExtracurricularActivity[],
  goals: DevelopmentGoal[],
  portfolio: PortfolioItem[]
): HolisticMetrics {
  const sortedAcademics = [...academics].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

  // 1. Academic Average
  const academicAverage =
    sortedAcademics.length > 0
      ? Math.round(sortedAcademics.reduce((acc, r) => acc + r.percentage, 0) / sortedAcademics.length)
      : 0;

  // 2. Subject Breakdown & Trends
  const bySubject = new Map<string, AcademicRecord[]>();
  for (const rec of sortedAcademics) {
    const arr = bySubject.get(rec.subject) ?? [];
    arr.push(rec);
    bySubject.set(rec.subject, arr);
  }

  const subjectSummaries: SubjectSummary[] = Array.from(bySubject.entries())
    .map(([subject, records]) => {
      const avg = Math.round(records.reduce((s, r) => s + r.percentage, 0) / records.length);
      const latest = Math.round(records[records.length - 1].percentage);
      const prev = records.length > 1 ? records[records.length - 2].percentage : latest;
      const trendDelta = Math.round(latest - prev);
      const status: SubjectSummary['status'] =
        avg >= 75 ? 'Strong' : avg >= 60 ? 'Steady' : 'Needs Support';
      return { subject, average: avg, count: records.length, latest, trendDelta, status };
    })
    .sort((a, b) => b.average - a.average);

  const struggleSubjects = subjectSummaries.filter((s) => s.average < 65 || s.trendDelta <= -10);

  // 3. Term Series & Anomaly Detection
  const byTerm = new Map<string, number[]>();
  for (const rec of sortedAcademics) {
    const arr = byTerm.get(rec.term) ?? [];
    arr.push(rec.percentage);
    byTerm.set(rec.term, arr);
  }

  const anomalies: string[] = [];
  const termSeries: TermPoint[] = [];
  let prevTermAvg: number | null = null;
  for (const [term, scores] of Array.from(byTerm.entries())) {
    const avg = Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
    const isAnomalyDrop = prevTermAvg !== null && prevTermAvg - avg >= 10;
    if (isAnomalyDrop && prevTermAvg !== null) {
      anomalies.push(`${term}: Average dropped ${prevTermAvg - avg} pts compared to prior term.`);
    }
    termSeries.push({ term, average: avg, count: scores.length, isAnomalyDrop });
    prevTermAvg = avg;
  }

  for (const subj of subjectSummaries) {
    if (subj.trendDelta <= -12) {
      anomalies.push(`${subj.subject}: Sharp ${Math.abs(subj.trendDelta)}% decline in latest assessment.`);
    }
  }

  // 4. Practical & Creative Score (Projects, Labs, Arts/STEM extracurriculars, Portfolio)
  const practicalAcademics = sortedAcademics.filter(
    (r) => r.assessmentType === 'Project' || r.assessmentType === 'Lab Practical' || r.assessmentType === 'CBC Competency Rubric'
  );
  const practicalAcadAvg =
    practicalAcademics.length > 0
      ? practicalAcademics.reduce((s, r) => s + r.percentage, 0) / practicalAcademics.length
      : academicAverage * 0.85;

  const creativeActivities = extracurriculars.filter(
    (a) => a.category === 'STEM & Competitions' || a.category === 'Arts & Music'
  );
  const activityBase =
    extracurriculars.length > 0
      ? extracurriculars.reduce((s, a) => s + ACHIEVEMENT_WEIGHT[a.achievementLevel], 0) /
        extracurriculars.length
      : 45;
  const creativeBoost = Math.min(20, creativeActivities.length * 6 + portfolio.length * 5);
  const practicalCreativeScore = Math.min(
    100,
    Math.round(practicalAcadAvg * 0.45 + activityBase * 0.35 + creativeBoost)
  );

  // 5. Leadership & Collaboration Score
  const leadershipActs = extracurriculars.filter(
    (a) => a.category === 'Leadership' || a.category === 'Community Service' || a.role.toLowerCase().includes('lead') || a.role.toLowerCase().includes('captain')
  );
  const leadershipBase =
    leadershipActs.length > 0
      ? leadershipActs.reduce((s, a) => s + ACHIEVEMENT_WEIGHT[a.achievementLevel], 0) /
        leadershipActs.length
      : extracurriculars.length > 0
        ? 58
        : 40;
  const endorsementBonus = extracurriculars.filter((a) => a.endorsedByTeacher).length * 4;
  const leadershipSocialScore = Math.min(100, Math.round(leadershipBase + endorsementBonus));

  // 6. Consistency Score
  const consistencyScore =
    extracurriculars.length > 0
      ? Math.min(
          100,
          Math.round(
            (extracurriculars.reduce((s, a) => s + a.consistencyScore, 0) / extracurriculars.length) * 10
          )
        )
      : Math.min(80, sortedAcademics.length * 10);

  // 7. Goal Momentum
  const goalMomentumScore =
    goals.length > 0
      ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length)
      : 50;

  // 8. Overall Holistic Potential Index (Balanced Multi-Dimensional Model)
  const overallHolisticIndex = Math.round(
    academicAverage * 0.32 +
      practicalCreativeScore * 0.26 +
      leadershipSocialScore * 0.22 +
      consistencyScore * 0.2
  );

  // 9. CBC Competency Distribution
  const cbcDistribution: Record<string, number> = {
    'Exceeding Expectations': 0,
    'Meeting Expectations': 0,
    'Approaching Expectations': 0,
    'Below Expectations': 0,
  };
  for (const r of sortedAcademics) {
    const band =
      r.competencyBand && r.competencyBand !== 'Graded'
        ? r.competencyBand
        : r.percentage >= 80
          ? 'Exceeding Expectations'
          : r.percentage >= 65
            ? 'Meeting Expectations'
            : r.percentage >= 50
              ? 'Approaching Expectations'
              : 'Below Expectations';
    cbcDistribution[band] = (cbcDistribution[band] ?? 0) + 1;
  }

  // 10. Top Strengths & Milestones
  const topStrengths: string[] = [];
  if (subjectSummaries[0] && subjectSummaries[0].average >= 70) {
    topStrengths.push(`${subjectSummaries[0].subject} (${subjectSummaries[0].average}%)`);
  }
  if (practicalCreativeScore >= 75) {
    topStrengths.push('Applied Problem-Solving & Creative Execution');
  }
  if (leadershipSocialScore >= 75) {
    topStrengths.push('Leadership & Peer Collaboration');
  }
  for (const talent of student.talents.slice(0, 2)) {
    if (!topStrengths.includes(talent)) topStrengths.push(talent);
  }

  const computedXp =
    sortedAcademics.length * 40 +
    extracurriculars.length * 60 +
    portfolio.length * 80 +
    goals.filter((g) => g.status === 'Completed').length * 100 +
    (student.xpPoints || 0);

  const exceedingCount = sortedAcademics.filter(
    (r) => r.competencyBand === 'Exceeding Expectations' || r.percentage >= 80
  ).length;
  const completedGoalsCount = goals.filter((g) => g.status === 'Completed').length;
  const verifiedTotalCount =
    sortedAcademics.filter((a) => a.verifiedByTeacher).length +
    extracurriculars.filter((e) => e.endorsedByTeacher).length +
    portfolio.filter((p) => p.verifiedByInstitution).length;
  const hasHighDistinction = extracurriculars.some(
    (e) =>
      e.achievementLevel === 'Regional Finalist' ||
      e.achievementLevel === 'National / Distinction'
  );

  const clampPct = (cur: number, target: number) =>
    Math.min(100, Math.max(0, Math.round((cur / Math.max(1, target)) * 100)));

  const growthBadges: GrowthBadge[] = [
    {
      id: 'first-academic',
      title: 'Academic Baseline',
      category: 'Academic',
      tier: 'Bronze',
      unlocked: sortedAcademics.length >= 3,
      progressCurrent: Math.min(3, sortedAcademics.length),
      progressTarget: 3,
      progressPercent: clampPct(sortedAcademics.length, 3),
      detail: 'Log at least 3 academic assessments across subjects.',
      xpReward: 50,
    },
    {
      id: 'cbc-exceeding-scholar',
      title: 'CBC Exceeding Scholar',
      category: 'Academic',
      tier: 'Silver',
      unlocked: exceedingCount >= 2,
      progressCurrent: Math.min(2, exceedingCount),
      progressTarget: 2,
      progressPercent: clampPct(exceedingCount, 2),
      detail: 'Achieve Exceeding Expectations (80%+) in 2+ assessments.',
      xpReward: 100,
    },
    {
      id: 'honor-roll-mastery',
      title: 'Honor Roll Mastery',
      category: 'Academic',
      tier: 'Gold',
      unlocked: sortedAcademics.length >= 3 && academicAverage >= 80,
      progressCurrent: sortedAcademics.length >= 3 ? Math.min(80, academicAverage) : 0,
      progressTarget: 80,
      progressPercent: sortedAcademics.length >= 3 ? clampPct(academicAverage, 80) : 0,
      detail: 'Maintain an 80%+ academic average across 3+ logged exams.',
      xpReward: 150,
    },
    {
      id: 'holistic-explorer',
      title: 'Multidimensional Explorer',
      category: 'Extracurricular',
      tier: 'Bronze',
      unlocked: extracurriculars.length >= 2,
      progressCurrent: Math.min(2, extracurriculars.length),
      progressTarget: 2,
      progressPercent: clampPct(extracurriculars.length, 2),
      detail: 'Record 2+ clubs, sports, arts, or STEM activities.',
      xpReward: 60,
    },
    {
      id: 'leadership-distinction',
      title: 'Leadership & Distinction',
      category: 'Extracurricular',
      tier: 'Gold',
      unlocked: hasHighDistinction || leadershipSocialScore >= 80,
      progressCurrent: hasHighDistinction ? 80 : Math.min(80, leadershipSocialScore),
      progressTarget: 80,
      progressPercent: hasHighDistinction ? 100 : clampPct(leadershipSocialScore, 80),
      detail: 'Earn Regional/National distinction or reach 80+ Leadership score.',
      xpReward: 150,
    },
    {
      id: 'portfolio-builder',
      title: 'Portfolio Architect',
      category: 'Portfolio',
      tier: 'Silver',
      unlocked: portfolio.length >= 1,
      progressCurrent: Math.min(1, portfolio.length),
      progressTarget: 1,
      progressPercent: clampPct(portfolio.length, 1),
      detail: 'Publish a permanent project, research paper, or certificate.',
      xpReward: 100,
    },
    {
      id: 'goal-finisher',
      title: 'Milestone Achiever',
      category: 'Goals',
      tier: 'Silver',
      unlocked: completedGoalsCount >= 1,
      progressCurrent: Math.min(1, completedGoalsCount),
      progressTarget: 1,
      progressPercent: clampPct(completedGoalsCount, 1),
      detail: 'Reach 100% completion on a personal development goal.',
      xpReward: 120,
    },
    {
      id: 'educator-endorsed',
      title: 'Educator-Verified Excellence',
      category: 'Academic',
      tier: 'Gold',
      unlocked: verifiedTotalCount >= 2,
      progressCurrent: Math.min(2, verifiedTotalCount),
      progressTarget: 2,
      progressPercent: clampPct(verifiedTotalCount, 2),
      detail: 'Receive teacher verification or endorsement on 2+ records.',
      xpReward: 150,
    },
  ];

  const milestones = growthBadges.slice(0, 5).map((b) => ({
    id: b.id,
    title: b.title,
    unlocked: b.unlocked,
    detail: b.detail,
  }));

  const missingDimensions: string[] = [];
  if (sortedAcademics.length === 0) missingDimensions.push('Academic Records');
  if (extracurriculars.length === 0) missingDimensions.push('Extracurricular Activities');
  if (portfolio.length === 0) missingDimensions.push('Portfolio Artifacts');
  if (goals.length === 0) missingDimensions.push('Development Goals');
  if (verifiedTotalCount === 0) missingDimensions.push('Educator Verification');

  const evidencedCategories = 5 - missingDimensions.length;
  const dataCompletenessPct = Math.round((evidencedCategories / 5) * 100);
  const confidenceLevel: HolisticMetrics['confidenceLevel'] =
    dataCompletenessPct >= 80 && sortedAcademics.length >= 3 && extracurriculars.length >= 1
      ? 'High'
      : dataCompletenessPct >= 40 && (sortedAcademics.length >= 1 || extracurriculars.length >= 1)
        ? 'Moderate'
        : 'Low';

  const metricBreakdowns: MetricBreakdown[] = [
    {
      key: 'academic',
      label: 'Academic Mastery',
      score: academicAverage,
      weightPct: 32,
      dataPoints: sortedAcademics.length,
      hasDirectEvidence: sortedAcademics.length > 0,
      formulaNote:
        sortedAcademics.length > 0
          ? `Mean percentage across ${sortedAcademics.length} logged academic assessment(s).`
          : 'No academic assessments logged yet (0% baseline).',
      statusLabel:
        sortedAcademics.length > 0
          ? `${sortedAcademics.length} assessment(s)`
          : 'Missing academic evidence',
    },
    {
      key: 'practicalCreative',
      label: 'Practical & Creative',
      score: practicalCreativeScore,
      weightPct: 26,
      dataPoints: practicalAcademics.length + creativeActivities.length + portfolio.length,
      hasDirectEvidence:
        practicalAcademics.length > 0 || extracurriculars.length > 0 || portfolio.length > 0,
      formulaNote:
        '45% practical/project assessments + 35% activity recognition weight + up to 20 pts STEM/Arts & portfolio boost.',
      statusLabel:
        practicalAcademics.length + creativeActivities.length + portfolio.length > 0
          ? `${practicalAcademics.length} practicals, ${portfolio.length} portfolio items`
          : 'Estimated from baseline (no practical/portfolio logs)',
    },
    {
      key: 'leadershipSocial',
      label: 'Leadership & Collaboration',
      score: leadershipSocialScore,
      weightPct: 22,
      dataPoints: leadershipActs.length,
      hasDirectEvidence: leadershipActs.length > 0 || extracurriculars.length > 0,
      formulaNote:
        'Achievement weight across Leadership/Service roles + 4 pts per teacher-endorsed activity.',
      statusLabel:
        leadershipActs.length > 0
          ? `${leadershipActs.length} leadership/service role(s)`
          : extracurriculars.length > 0
            ? 'General extracurricular baseline'
            : 'Baseline estimate (no activity records logged)',
    },
    {
      key: 'consistency',
      label: 'Consistency & Habits',
      score: consistencyScore,
      weightPct: 20,
      dataPoints: extracurriculars.length || sortedAcademics.length,
      hasDirectEvidence: extracurriculars.length > 0 || sortedAcademics.length > 0,
      formulaNote:
        extracurriculars.length > 0
          ? 'Average weekly activity consistency score scaled to 100.'
          : 'Fallback proxy from assessment logging cadence (10 pts per record, max 80).',
      statusLabel:
        extracurriculars.length > 0
          ? `${extracurriculars.length} activity consistency log(s)`
          : sortedAcademics.length > 0
            ? 'Proxy from assessment cadence'
            : 'Missing consistency evidence',
    },
  ];

  const methodologySummary =
    'Weighted Holistic Index = 32% Academic Mastery + 26% Practical & Creative + 22% Leadership & Collaboration + 20% Consistency. Missing dimensions lower Evidence Confidence instead of hiding data gaps.';

  return {
    academicAverage,
    practicalCreativeScore,
    leadershipSocialScore,
    consistencyScore,
    goalMomentumScore,
    overallHolisticIndex,
    metricBreakdowns,
    dataCompletenessPct,
    confidenceLevel,
    missingDimensions,
    methodologySummary,
    subjectSummaries,
    termSeries,
    struggleSubjects,
    topStrengths,
    anomalies,
    cbcDistribution,
    computedXp,
    milestones,
    growthBadges,
  };
}
