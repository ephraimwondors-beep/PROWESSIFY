import { describe, expect, it } from 'vitest';
import { computeHolisticMetrics } from '../src/lib/analytics.ts';
import type {
  AcademicRecord,
  DevelopmentGoal,
  ExtracurricularActivity,
  PortfolioItem,
  StudentProfile,
} from '../src/types/prowessify.ts';

function makeStudent(overrides: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: 'stu_test_1',
    ownerUid: 'usr_stu_1',
    fullName: 'Amina Wanjiku',
    gradeLevel: 'Grade 10',
    curriculum: 'CBC',
    learningStyle: 'Visual-Spatial',
    institutionId: 'inst_1',
    institutionName: 'Nairobi Academy',
    bio: 'Curious learner',
    interests: ['Robotics', 'Debate'],
    talents: ['Systems Design', 'Public Speaking'],
    accessibilityNeeds: [],
    parentalConsentVerified: true,
    xpPoints: 100,
    streakDays: 4,
    earnedMilestones: [],
    linkCode: 'PRW-ABCD1234',
    lastLinkCodeUsed: '',
    linkedParentUids: ['usr_par_1'],
    linkedTeacherUids: ['usr_tch_1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('computeHolisticMetrics transparency & calculations', () => {
  it('flags missing evidence honestly and reports Low confidence on empty student profiles', () => {
    const metrics = computeHolisticMetrics(makeStudent(), [], [], [], []);

    expect(metrics.academicAverage).toBe(0);
    expect(metrics.dataCompletenessPct).toBe(0);
    expect(metrics.confidenceLevel).toBe('Low');
    expect(metrics.missingDimensions).toEqual([
      'Academic Records',
      'Extracurricular Activities',
      'Portfolio Artifacts',
      'Development Goals',
      'Educator Verification',
    ]);
    expect(metrics.metricBreakdowns).toHaveLength(4);
    expect(metrics.metricBreakdowns.find((m) => m.key === 'academic')?.hasDirectEvidence).toBe(false);
    expect(metrics.methodologySummary).toContain('Weighted Holistic Index');
  });

  it('computes High confidence, dimension breakdowns, and detects term & subject anomaly drops', () => {
    const academics: AcademicRecord[] = [
      {
        id: 'a1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        subject: 'Mathematics',
        title: 'CAT 1',
        assessmentType: 'Quiz',
        curriculumSystem: 'CBC',
        competencyBand: 'Exceeding Expectations',
        score: 88,
        maxScore: 100,
        percentage: 88,
        term: 'Term 1',
        recordedAt: '2026-01-15',
        enteredByUid: 'usr_tch_1',
        enteredByRole: 'teacher',
        verifiedByTeacher: true,
        teacherNotes: '',
        createdAt: '2026-01-15T00:00:00Z',
        updatedAt: '2026-01-15T00:00:00Z',
      },
      {
        id: 'a2',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        subject: 'Physics',
        title: 'Lab Practical 1',
        assessmentType: 'Lab Practical',
        curriculumSystem: 'CBC',
        competencyBand: 'Exceeding Expectations',
        score: 82,
        maxScore: 100,
        percentage: 82,
        term: 'Term 1',
        recordedAt: '2026-02-01',
        enteredByUid: 'usr_tch_1',
        enteredByRole: 'teacher',
        verifiedByTeacher: true,
        teacherNotes: '',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
      {
        id: 'a3',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        subject: 'Mathematics',
        title: 'Midterm Exam',
        assessmentType: 'Exam',
        curriculumSystem: 'CBC',
        competencyBand: 'Approaching Expectations',
        score: 64,
        maxScore: 100,
        percentage: 64,
        term: 'Term 2',
        recordedAt: '2026-05-10',
        enteredByUid: 'usr_tch_1',
        enteredByRole: 'teacher',
        verifiedByTeacher: false,
        teacherNotes: '',
        createdAt: '2026-05-10T00:00:00Z',
        updatedAt: '2026-05-10T00:00:00Z',
      },
    ];

    const extracurriculars: ExtracurricularActivity[] = [
      {
        id: 'e1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        title: 'Robotics Club',
        category: 'STEM & Competitions',
        role: 'Team Captain',
        achievementLevel: 'Regional Finalist',
        hoursPerWeek: 4,
        consistencyScore: 9,
        evidenceNote: 'Designed autonomous rover',
        evidenceUrl: '',
        dateAchieved: '2026-03-01',
        endorsedByTeacher: true,
        enteredByUid: 'usr_stu_1',
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
    ];

    const goals: DevelopmentGoal[] = [
      {
        id: 'g1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        title: 'Master Quadratics',
        dimension: 'Academic Mastery',
        targetMetric: '85%+',
        progress: 100,
        status: 'Completed',
        dueDate: '2026-06-30',
        ownerUid: 'usr_stu_1',
        createdAt: '2026-01-10T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
    ];

    const portfolio: PortfolioItem[] = [
      {
        id: 'p1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        title: 'Solar Irrigation Prototype',
        itemType: 'Project',
        summary: 'Built sensor-based irrigation controller',
        skillsDemonstrated: ['Embedded C', 'Systems Design'],
        artifactUrl: 'https://example.org/solar',
        issuedBy: 'Robotics Fair',
        dateCompleted: '2026-03-15',
        verifiedByInstitution: true,
        createdByUid: 'usr_stu_1',
        createdAt: '2026-03-15T00:00:00Z',
      },
    ];

    const metrics = computeHolisticMetrics(
      makeStudent(),
      academics,
      extracurriculars,
      goals,
      portfolio
    );

    expect(metrics.dataCompletenessPct).toBe(100);
    expect(metrics.confidenceLevel).toBe('High');
    expect(metrics.missingDimensions).toEqual([]);
    expect(metrics.academicAverage).toBe(78); // (88 + 82 + 64) / 3 = 78
    expect(metrics.anomalies.some((a) => a.includes('Term 2'))).toBe(true);
    expect(metrics.anomalies.some((a) => a.includes('Mathematics'))).toBe(true);
    expect(metrics.struggleSubjects.some((s) => s.subject === 'Mathematics')).toBe(true);
    expect(metrics.cbcDistribution['Exceeding Expectations']).toBe(2);
    expect(metrics.cbcDistribution['Approaching Expectations']).toBe(1);
    expect(metrics.metricBreakdowns.every((b) => b.hasDirectEvidence)).toBe(true);
  });

  it('caps Moderate confidence when dimensions are missing', () => {
    const academics: AcademicRecord[] = [
      {
        id: 'a1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        subject: 'Biology',
        title: 'Quiz 1',
        assessmentType: 'Quiz',
        curriculumSystem: 'CBC',
        competencyBand: 'Meeting Expectations',
        score: 72,
        maxScore: 100,
        percentage: 72,
        term: 'Term 1',
        recordedAt: '2026-02-01',
        enteredByUid: 'usr_stu_1',
        enteredByRole: 'student',
        verifiedByTeacher: false,
        teacherNotes: '',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
    ];
    const portfolio: PortfolioItem[] = [
      {
        id: 'p1',
        studentId: 'stu_test_1',
        studentOwnerUid: 'usr_stu_1',
        authorizedUids: ['usr_stu_1'],
        title: 'Lab Essay',
        itemType: 'Research Paper',
        summary: 'Cells overview',
        skillsDemonstrated: ['Research'],
        artifactUrl: '',
        issuedBy: 'Self',
        dateCompleted: '2026-02-05',
        verifiedByInstitution: false,
        createdByUid: 'usr_stu_1',
        createdAt: '2026-02-05T00:00:00Z',
      },
    ];

    const metrics = computeHolisticMetrics(makeStudent(), academics, [], [], portfolio);
    expect(metrics.dataCompletenessPct).toBe(40);
    expect(metrics.confidenceLevel).toBe('Moderate');
    expect(metrics.missingDimensions).toContain('Extracurricular Activities');
    expect(metrics.missingDimensions).toContain('Educator Verification');
  });
});
