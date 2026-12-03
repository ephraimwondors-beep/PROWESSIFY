import { jsPDF } from 'jspdf';
import type { HolisticMetrics } from './analytics';
import type {
  AcademicRecord,
  AiDevelopmentReport,
  CareerMilestone,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GrowthNewsletter,
  PortfolioItem,
  StudentProfile,
  StudentSkill,
} from '../types/prowessify';

export interface StudentPdfReportInput {
  student: StudentProfile;
  metrics: HolisticMetrics;
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  careerMilestones: CareerMilestone[];
  skills: StudentSkill[];
  focusSessions: FocusSession[];
  portfolioItems: PortfolioItem[];
  latestReport: AiDevelopmentReport | null;
  latestNewsletter: GrowthNewsletter | null;
}

const PLUM: [number, number, number] = [55, 0, 60];
const DARK_PLUM: [number, number, number] = [36, 0, 40];
const EMERALD: [number, number, number] = [4, 120, 87];
const NEON_MINT: [number, number, number] = [0, 255, 133];
const INK: [number, number, number] = [29, 29, 31];
const MUTED: [number, number, number] = [110, 110, 115];
const SURFACE: [number, number, number] = [245, 245, 247];
const BORDER: [number, number, number] = [225, 225, 230];

export function downloadStudentProgressPdf(input: StudentPdfReportInput): string {
  const {
    student,
    metrics,
    academics,
    extracurriculars,
    goals,
    careerMilestones,
    skills,
    focusSessions,
    portfolioItems,
    latestReport,
    latestNewsletter,
  } = input;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm <= pageHeight - 18) return;
    doc.addPage();
    y = margin + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(
      `Prowessify Holistic Progress Report · ${student.fullName}`,
      margin,
      margin
    );
    doc.setDrawColor(...BORDER);
    doc.line(margin, margin + 2.5, pageWidth - margin, margin + 2.5);
    y = margin + 10;
  };

  const drawSectionHeader = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setFillColor(...PLUM);
    doc.rect(margin, y, 2.5, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...INK);
    doc.text(title, margin + 5, y + 4.5);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text(subtitle, pageWidth - margin, y + 4.5, { align: 'right' });
    }
    y += 9;
  };

  // --- Top Hero Banner ---
  doc.setFillColor(...PLUM);
  doc.rect(0, 0, pageWidth, 40, 'F');
  doc.setFillColor(...NEON_MINT);
  doc.rect(0, 40, pageWidth, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NEON_MINT);
  doc.text('PROWESSIFY · HOLISTIC PROGRESS REPORT', margin, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(student.fullName, margin, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(235, 235, 240);
  const identityLine = [
    student.curriculum,
    student.gradeLevel,
    student.learningStyle,
    student.institutionName || 'Independent Learner',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(identityLine, margin, 28.5);

  const generatedLabel = `Generated ${new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })}`;
  doc.setFontSize(8.5);
  doc.text(`${generatedLabel}  ·  ID: ${student.linkCode}`, margin, 35);

  y = 49;

  // Student bio if present
  if (student.bio) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    const bioLines = doc.splitTextToSize(student.bio, contentWidth) as string[];
    doc.text(bioLines.slice(0, 3), margin, y);
    y += bioLines.slice(0, 3).length * 4.2 + 4;
  }

  // --- Executive KPI Cards ---
  drawSectionHeader('Executive Holistic Metrics', `${academics.length} assessments · ${skills.length} skills`);

  const kpis = [
    { label: 'Holistic Index', value: `${metrics.overallHolisticIndex}/100`, accent: PLUM },
    { label: 'Academic Average', value: `${metrics.academicAverage}%`, accent: INK },
    { label: 'Practical & Creative', value: `${metrics.practicalCreativeScore}/100`, accent: INK },
    { label: 'Leadership & Social', value: `${metrics.leadershipSocialScore}/100`, accent: EMERALD },
  ];

  const cardGap = 3.5;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  const cardHeight = 19;

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (cardWidth + cardGap);
    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text(kpi.label, x + 3.5, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, x + 3.5, y + 14.5);
  });
  y += cardHeight + 4;

  // Secondary activity strip
  const totalFocusMinutes = focusSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const deepWorkHours = (totalFocusMinutes / 60).toFixed(1);
  const completedGoalsCount = goals.filter((g) => g.status === 'Completed').length;
  const completedMilestonesCount = careerMilestones.filter((m) => m.status === 'Completed').length;

  doc.setFillColor(250, 250, 252);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, contentWidth, 16, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK);
  doc.text(
    `Development XP: ${metrics.computedXp} XP   |   Attendance: ${student.attendanceRate}%   |   Deep Work: ${deepWorkHours} hrs   |   Goals: ${completedGoalsCount}/${goals.length}   |   Milestones: ${completedMilestonesCount}/${careerMilestones.length}`,
    margin + 4,
    y + 6
  );
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  const missingNote =
    metrics.missingDimensions.length > 0
      ? `Missing evidence: ${metrics.missingDimensions.join(', ')}`
      : 'All holistic dimensions evidenced';
  doc.text(
    `Score Confidence: ${metrics.confidenceLevel} (${metrics.dataCompletenessPct}% evidence coverage)   |   ${missingNote}`.slice(0, 118),
    margin + 4,
    y + 12
  );
  y += 22;

  // --- Subject Breakdown ---
  drawSectionHeader('Subject Mastery Breakdown', `${metrics.subjectSummaries.length} subjects tracked`);
  if (metrics.subjectSummaries.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text('No academic subject records logged yet.', margin, y);
    y += 8;
  } else {
    // Table Header
    ensureSpace(12);
    doc.setFillColor(...DARK_PLUM);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('Subject', margin + 3, y + 4.8);
    doc.text('Assessments', margin + 78, y + 4.8);
    doc.text('Average', margin + 108, y + 4.8);
    doc.text('Latest', margin + 132, y + 4.8);
    doc.text('Standing', margin + 154, y + 4.8);
    y += 7;

    metrics.subjectSummaries.slice(0, 12).forEach((subj, idx) => {
      ensureSpace(7.5);
      if (idx % 2 === 1) {
        doc.setFillColor(...SURFACE);
        doc.rect(margin, y, contentWidth, 6.8, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(subj.subject.slice(0, 36), margin + 3, y + 4.6);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text(String(subj.count), margin + 82, y + 4.6);
      doc.setTextColor(...INK);
      doc.text(`${subj.average}%`, margin + 109, y + 4.6);
      doc.text(`${subj.latest}%`, margin + 133, y + 4.6);
      if (subj.status === 'Strong') doc.setTextColor(...EMERALD);
      else if (subj.status === 'Needs Support') doc.setTextColor(190, 18, 60);
      else doc.setTextColor(...MUTED);
      doc.text(subj.status, margin + 154, y + 4.6);
      y += 6.8;
    });
    y += 5;
  }

  // --- Recent Academic Assessments ---
  if (academics.length > 0) {
    drawSectionHeader('Recent Academic Assessments', `Showing latest ${Math.min(10, academics.length)} of ${academics.length}`);
    const recentAcademics = [...academics]
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 10);

    recentAcademics.forEach((rec) => {
      ensureSpace(9);
      doc.setDrawColor(...BORDER);
      doc.line(margin, y + 6.8, pageWidth - margin, y + 6.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...INK);
      doc.text(`${rec.subject} — ${rec.title}`.slice(0, 56), margin, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(`${rec.recordedAt} · ${rec.term}`, margin + 105, y + 4.5);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...PLUM);
      doc.text(
        `${rec.percentage}%${rec.verifiedByTeacher ? ' ✓' : ''}`,
        pageWidth - margin,
        y + 4.5,
        { align: 'right' }
      );
      y += 7.5;
    });
    y += 4;
  }

  // --- Development Goals ---
  drawSectionHeader('Personal Development Goals', `${goals.length} tracked`);
  if (goals.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text('No development goals recorded yet.', margin, y);
    y += 8;
  } else {
    goals.slice(0, 10).forEach((goal) => {
      ensureSpace(11);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...INK);
      doc.text(goal.title.slice(0, 68), margin, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...(goal.progress >= 100 ? EMERALD : PLUM));
      doc.text(`${goal.progress}% (${goal.status})`, pageWidth - margin, y + 4, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...MUTED);
      doc.text(`${goal.dimension} · Target: ${goal.targetMetric} · Due ${goal.dueDate}`.slice(0, 95), margin, y + 8);
      y += 10.5;
    });
    y += 3;
  }

  // --- Skills Portfolio ---
  drawSectionHeader('Skills Portfolio & Evidence', `${skills.length} documented`);
  if (skills.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text('No technical or soft skills documented yet.', margin, y);
    y += 8;
  } else {
    skills.slice(0, 14).forEach((skill) => {
      ensureSpace(9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(
        `${skill.name} (${skill.category})${skill.verifiedByTeacher ? ' · Verified' : ''}`,
        margin,
        y + 4
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...EMERALD);
      doc.text(skill.proficiency, pageWidth - margin, y + 4, { align: 'right' });
      if (skill.evidenceTitle || skill.evidenceUrl) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        doc.setTextColor(...MUTED);
        doc.text(
          `Evidence: ${(skill.evidenceTitle || skill.evidenceUrl).slice(0, 88)}`,
          margin + 2,
          y + 7.6
        );
        y += 9.5;
      } else {
        y += 6.5;
      }
    });
    y += 4;
  }

  // --- Career & Growth Roadmap Milestones ---
  if (careerMilestones.length > 0) {
    drawSectionHeader('Growth & Career Roadmap', `${careerMilestones.length} milestones`);
    careerMilestones.slice(0, 10).forEach((m) => {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(...INK);
      doc.text(`${m.title} (${m.careerTrack})`.slice(0, 68), margin, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...(m.status === 'Completed' ? EMERALD : PLUM));
      doc.text(`${m.progress}% · ${m.status}`, pageWidth - margin, y + 4, { align: 'right' });

      const tasksDone = (m.tasks || []).filter((t) => t.completed).length;
      const tasksTotal = (m.tasks || []).length;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      doc.setTextColor(...MUTED);
      doc.text(
        `${m.category} · Target ${m.targetDate}${tasksTotal > 0 ? ` · Checklist ${tasksDone}/${tasksTotal} tasks` : ''}`,
        margin,
        y + 7.8
      );
      y += 10;
    });
    y += 3;
  }

  // --- Extracurriculars & Portfolio ---
  if (extracurriculars.length > 0 || portfolioItems.length > 0) {
    drawSectionHeader(
      'Extracurriculars & Portfolio Artifacts',
      `${extracurriculars.length} activities · ${portfolioItems.length} artifacts`
    );
    extracurriculars.slice(0, 6).forEach((ext) => {
      ensureSpace(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...INK);
      doc.text(`${ext.title} — ${ext.role}`.slice(0, 65), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(
        `${ext.achievementLevel} (${ext.hoursPerWeek}h/wk)`,
        pageWidth - margin,
        y + 4,
        { align: 'right' }
      );
      y += 6.5;
    });
    portfolioItems.slice(0, 6).forEach((item) => {
      ensureSpace(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...PLUM);
      doc.text(`[${item.itemType}] ${item.title}`.slice(0, 65), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(
        `${item.dateCompleted}${item.verifiedByInstitution ? ' · Verified' : ''}`,
        pageWidth - margin,
        y + 4,
        { align: 'right' }
      );
      y += 6.5;
    });
    y += 4;
  }

  // --- Latest AI Executive Summary or Growth Newsletter ---
  if (latestReport || latestNewsletter) {
    const reviewLabel =
      latestReport?.reviewStatus === 'accepted'
        ? 'Verified & Accepted by Educator'
        : latestReport?.reviewStatus === 'rejected'
          ? 'Educator Requested Revision'
          : 'Pending Educator Review';
    drawSectionHeader(
      latestReport ? 'AI Development Advisory Summary' : 'Latest Growth Newsletter',
      latestReport ? reviewLabel : undefined
    );
    if (latestReport) {
      const summaryLines = doc.splitTextToSize(
        latestReport.executiveSummary,
        contentWidth
      ) as string[];
      ensureSpace(summaryLines.length * 4.3 + 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...INK);
      doc.text(summaryLines, margin, y);
      y += summaryLines.length * 4.3 + 4;

      if (latestReport.recommendedCareers && latestReport.recommendedCareers.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.setTextColor(...PLUM);
        const careersText = `Recommended Pathways: ${latestReport.recommendedCareers
          .slice(0, 3)
          .join(', ')}`;
        const careerLines = doc.splitTextToSize(careersText, contentWidth) as string[];
        ensureSpace(careerLines.length * 4.2 + 4);
        doc.text(careerLines, margin, y);
        y += careerLines.length * 4.2 + 4;
      }

      if (latestReport.reviewedByName) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...MUTED);
        doc.text(
          `Educator Review: ${reviewLabel} by ${latestReport.reviewedByName}${latestReport.reviewerNotes ? ` — ${latestReport.reviewerNotes}` : ''}`.slice(0, 115),
          margin,
          y
        );
        y += 5;
      }
    } else if (latestNewsletter) {
      const nlLines = doc.splitTextToSize(
        `${latestNewsletter.headline}: ${latestNewsletter.editorialSummary}`,
        contentWidth
      ) as string[];
      ensureSpace(nlLines.length * 4.3 + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...INK);
      doc.text(nlLines, margin, y);
      y += nlLines.length * 4.3 + 4;
    }
  }

  // --- Advisory Educational Disclaimer ---
  ensureSpace(16);
  doc.setFillColor(250, 248, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, contentWidth, 12, 2, 2, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.6);
  doc.setTextColor(...MUTED);
  const disclaimerText =
    latestReport?.advisoryDisclaimer ||
    'Advisory Notice: Prowessify holistic scores and AI insights support educational planning only and are not clinical, psychological, or medical diagnoses.';
  const disclaimerLines = doc.splitTextToSize(disclaimerText, contentWidth - 8) as string[];
  doc.text(disclaimerLines.slice(0, 2), margin + 4, y + 4.5);
  y += 15;

  // --- Page Footers ---
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text(
      `Prowessify Holistic Student Development Platform · Confidential Progress Summary`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const safeSlug =
    student.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'student';
  const filename = `${safeSlug}-prowessify-progress-report.pdf`;
  doc.save(filename);
  return filename;
}

export interface CustomPdfOptions {
  verifiedOnly: boolean;
  includeAcademics: boolean;
  includeSkillsPortfolio: boolean;
  includeGoalsMilestones: boolean;
  includeTimeline: boolean;
  reportTitle?: string;
}

export function downloadCustomStudentReportPdf(
  input: StudentPdfReportInput,
  options: CustomPdfOptions,
  timelineEvents: { title: string; subtitle: string; occurredAt: string; verified: boolean }[] = []
): string {
  const filteredAcademics = options.verifiedOnly
    ? input.academics.filter((a) => a.verifiedByTeacher)
    : input.academics;
  const filteredSkills = options.verifiedOnly
    ? input.skills.filter((s) => s.verifiedByTeacher)
    : input.skills;
  const filteredPortfolio = options.verifiedOnly
    ? input.portfolioItems.filter((p) => p.verifiedByInstitution)
    : input.portfolioItems;
  const filteredTimeline = options.verifiedOnly
    ? timelineEvents.filter((t) => t.verified)
    : timelineEvents;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm <= pageHeight - 18) return;
    doc.addPage();
    y = margin + 8;
  };

  doc.setFillColor(...PLUM);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...NEON_MINT);
  doc.rect(0, 34, pageWidth, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NEON_MINT);
  doc.text('PROWESSIFY · CUSTOM EVIDENCE REPORT', margin, 10);
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(options.reportTitle?.trim() || `${input.student.fullName} — Custom Report`, margin, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `${input.student.curriculum} · ${input.student.gradeLevel} · Filter: ${options.verifiedOnly ? 'Educator-Verified Only' : 'All Evidence'} · ${new Date().toISOString().slice(0, 10)}`,
    margin,
    28
  );
  y = 43;

  const drawTitle = (label: string, rightNote: string) => {
    ensureSpace(14);
    doc.setFillColor(...PLUM);
    doc.rect(margin, y, 2.5, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...INK);
    doc.text(label, margin + 5, y + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(rightNote, pageWidth - margin, y + 4.2, { align: 'right' });
    y += 8.5;
  };

  if (options.includeAcademics) {
    drawTitle('Academic Evidence', `${filteredAcademics.length} records`);
    if (filteredAcademics.length === 0) {
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED);
      doc.text('No academic records matching this filter.', margin, y);
      y += 7;
    } else {
      filteredAcademics.slice(0, 18).forEach((rec) => {
        ensureSpace(7);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...INK);
        doc.text(`${rec.subject} — ${rec.title}`.slice(0, 62), margin, y + 4);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...(rec.verifiedByTeacher ? EMERALD : MUTED));
        doc.text(
          `${rec.percentage}% · ${rec.recordedAt}${rec.verifiedByTeacher ? ' · Verified' : ''}`,
          pageWidth - margin,
          y + 4,
          { align: 'right' }
        );
        y += 6.5;
      });
      y += 4;
    }
  }

  if (options.includeSkillsPortfolio) {
    drawTitle('Skills & Portfolio Evidence', `${filteredSkills.length} skills · ${filteredPortfolio.length} artifacts`);
    filteredSkills.slice(0, 14).forEach((s) => {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(`${s.name} (${s.category})`.slice(0, 58), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...EMERALD);
      doc.text(`${s.proficiency}${s.verifiedByTeacher ? ' · Verified' : ''}`, pageWidth - margin, y + 4, { align: 'right' });
      y += 6.2;
    });
    filteredPortfolio.slice(0, 10).forEach((p) => {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...PLUM);
      doc.text(`[${p.itemType}] ${p.title}`.slice(0, 58), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text(`${p.dateCompleted}${p.verifiedByInstitution ? ' · Verified' : ''}`, pageWidth - margin, y + 4, { align: 'right' });
      y += 6.2;
    });
    y += 4;
  }

  if (options.includeGoalsMilestones) {
    drawTitle('Development Goals & Career Roadmap', `${input.goals.length} goals · ${input.careerMilestones.length} milestones`);
    input.goals.slice(0, 10).forEach((g) => {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(`${g.title} (${g.dimension})`.slice(0, 62), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...PLUM);
      doc.text(`${g.progress}% · ${g.status}`, pageWidth - margin, y + 4, { align: 'right' });
      y += 6.2;
    });
    input.careerMilestones.slice(0, 8).forEach((m) => {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(`${m.title} — ${m.careerTrack}`.slice(0, 62), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text(`${m.progress}% · ${m.targetDate}`, pageWidth - margin, y + 4, { align: 'right' });
      y += 6.2;
    });
    y += 4;
  }

  if (options.includeTimeline && filteredTimeline.length > 0) {
    drawTitle('Longitudinal Growth Timeline', `${Math.min(20, filteredTimeline.length)} entries`);
    filteredTimeline.slice(0, 20).forEach((ev) => {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.setTextColor(...INK);
      doc.text(ev.title.slice(0, 62), margin, y + 4);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      doc.text(`${ev.occurredAt.slice(0, 10)}${ev.verified ? ' · Verified' : ''}`, pageWidth - margin, y + 4, { align: 'right' });
      y += 6;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...MUTED);
    doc.text('Prowessify Custom Evidence Summary · Missing evidence is not equated with inability.', margin, pageHeight - 8);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const safeSlug =
    input.student.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'student';
  const filename = `${safeSlug}-prowessify-custom-report.pdf`;
  doc.save(filename);
  return filename;
}

