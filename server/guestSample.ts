import type {
  AcademicRecord,
  AiDevelopmentReport,
  CareerMilestone,
  CommunityAndEquityBundle,
  CurriculumSystem,
  DailyHabit,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GoalStreakCheckin,
  GrowthNewsletter,
  LearningStyleType,
  PortfolioItem,
  StudentProfile,
  StudentSkill,
  UserAccount,
} from "../src/types/prowessify.ts";
import type { ReasoningEvaluationResult, StudentKnowledgeState } from "./intelligence/types.ts";

export const GUEST_EXPLORER_UID = "guest_explorer";
export const GUEST_EXPLORER_EMAIL = "guest-explorer@prowessify.sandbox";
export const GUEST_SAMPLE_STUDENT_ID = "guest_sample_student";

export function buildGuestUserAccount(): UserAccount {
  const now = new Date().toISOString();
  return {
    uid: GUEST_EXPLORER_UID,
    email: GUEST_EXPLORER_EMAIL,
    firstName: "Guest",
    lastName: "Explorer",
    displayName: "Guest Explorer",
    role: "student",
    isGuest: true,
    accountStatus: "active",
    accountState: "active",
    verificationStatus: "verified",
    emailVerified: true,
    phoneVerified: false,
    linkedProviders: ["password"],
    onboardingCompleted: true,
    themeMode: "light",
    institutionId: "inst_guest_sandbox",
    institutionName: "PROWESSIFY Interactive Sandbox",
    country: "Kenya",
    classGrade: "Grade 10",
    preferredLanguage: "en",
    accessibilityMode: "standard",
    createdAt: now,
    updatedAt: now,
  };
}

export const GUEST_SAMPLE_STUDENT: StudentProfile = {
  id: GUEST_SAMPLE_STUDENT_ID,
  ownerUid: GUEST_EXPLORER_UID,
  fullName: "Amara Kamau (Guest Sample)",
  gradeLevel: "Grade 10",
  curriculum: "CBC" as CurriculumSystem,
  learningStyle: "Kinesthetic-Practical" as LearningStyleType,
  institutionId: "inst_guest_sandbox",
  institutionName: "PROWESSIFY Sandbox Academy",
  bio: "Explore a curated sample learner profile across Mathematics, STEM Lab prototyping, reasoning diagnostics, and pathway planning. Create a free account anytime to save your own records.",
  interests: ["Renewable Energy", "Applied Mathematics", "Civic Technology", "Data Storytelling"],
  talents: ["Systems Prototyping", "Analytical Reasoning", "Peer Collaboration"],
  accessibilityNeeds: [],
  parentalConsentVerified: true,
  consentStatus: "granted",
  linkCodeExpiresAt: undefined,
  xpPoints: 1420,
  streakDays: 6,
  earnedMilestones: ["First Verified Lab Practical", "5-Day Focus Streak"],
  linkCode: "SANDBOX-ONLY",
  lastLinkCodeUsed: "SANDBOX-ONLY",
  linkedParentUids: [],
  linkedTeacherUids: [],
  cohortTag: "Guest Sandbox Cohort",
  attendanceRate: 96,
  createdAt: "2026-09-01T08:00:00.000Z",
  updatedAt: "2026-11-28T10:30:00.000Z",
};

export function getGuestSampleStudentBundle() {
  const academics: AcademicRecord[] = [
    {
      id: "guest_acad_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Mathematics",
      title: "Linear Equations & Modeling Continuous Assessment 1",
      assessmentType: "Quiz",
      curriculumSystem: "CBC",
      competencyBand: "Meeting Expectations",
      score: 74,
      maxScore: 100,
      percentage: 74,
      term: "2026 Term 2",
      recordedAt: "2026-09-18",
      enteredByUid: GUEST_EXPLORER_UID,
      enteredByRole: "teacher",
      verifiedByTeacher: true,
      teacherNotes: "Strong algebraic setup; occasional sign transposition slip on multi-step brackets.",
    },
    {
      id: "guest_acad_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Mathematics",
      title: "Quadratic Systems & Ratios Benchmark",
      assessmentType: "Exam",
      curriculumSystem: "CBC",
      competencyBand: "Exceeding Expectations",
      score: 86,
      maxScore: 100,
      percentage: 86,
      term: "2026 Term 3",
      recordedAt: "2026-11-10",
      enteredByUid: GUEST_EXPLORER_UID,
      enteredByRole: "teacher",
      verifiedByTeacher: true,
      teacherNotes: "Clear step-by-step substitution and verified solution checks.",
    },
    {
      id: "guest_acad_3",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Physics",
      title: "Energy Conversion & Solar Efficiency Practical",
      assessmentType: "Lab Practical",
      curriculumSystem: "CBC",
      competencyBand: "Exceeding Expectations",
      score: 91,
      maxScore: 100,
      percentage: 91,
      term: "2026 Term 3",
      recordedAt: "2026-11-14",
      enteredByUid: GUEST_EXPLORER_UID,
      enteredByRole: "teacher",
      verifiedByTeacher: true,
      teacherNotes: "Constructed repeatable irradiance measurement jig and uncertainty table.",
    },
    {
      id: "guest_acad_4",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Chemistry",
      title: "Stoichiometry & Limiting Reagents Assessment",
      assessmentType: "Exam",
      curriculumSystem: "CBC",
      competencyBand: "Meeting Expectations",
      score: 79,
      maxScore: 100,
      percentage: 79,
      term: "2026 Term 3",
      recordedAt: "2026-11-16",
      enteredByUid: GUEST_EXPLORER_UID,
      enteredByRole: "teacher",
      verifiedByTeacher: true,
      teacherNotes: "Solid molar ratios; practice unit conversion checks on diluted solutions.",
    },
    {
      id: "guest_acad_5",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "English",
      title: "Evidence-Based Policy Argument Essay",
      assessmentType: "Project",
      curriculumSystem: "CBC",
      competencyBand: "Exceeding Expectations",
      score: 84,
      maxScore: 100,
      percentage: 84,
      term: "2026 Term 3",
      recordedAt: "2026-11-19",
      enteredByUid: GUEST_EXPLORER_UID,
      enteredByRole: "teacher",
      verifiedByTeacher: true,
      teacherNotes: "Well-structured thesis with explicit counter-evidence qualification.",
    },
  ];

  const extracurriculars: ExtracurricularActivity[] = [
    {
      id: "guest_ext_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Clean Energy & Solar Microgrid Club",
      category: "STEM & Competitions",
      role: "Prototype Lead",
      achievementLevel: "Regional Finalist",
      hoursPerWeek: 4,
      consistencyScore: 9,
      evidenceNote: "Built low-cost solar charge monitor calibrated against multimeter baselines.",
      evidenceUrl: "",
      dateAchieved: "2026-10-22",
      endorsedByTeacher: true,
      enteredByUid: GUEST_EXPLORER_UID,
    },
    {
      id: "guest_ext_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Civic Debate & Policy Circle",
      category: "Clubs & Societies",
      role: "Research Speaker",
      achievementLevel: "School Recognition",
      hoursPerWeek: 3,
      consistencyScore: 8,
      evidenceNote: "Presented evidence briefs on rural water sensor sustainability.",
      evidenceUrl: "",
      dateAchieved: "2026-10-08",
      endorsedByTeacher: true,
      enteredByUid: GUEST_EXPLORER_UID,
    },
    {
      id: "guest_ext_3",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Junior Maths Peer Mentorship",
      category: "Community Service",
      role: "Peer Coach",
      achievementLevel: "School Recognition",
      hoursPerWeek: 2,
      consistencyScore: 9,
      evidenceNote: "Guided Grade 8 learners through worked ratio and equation problems.",
      evidenceUrl: "",
      dateAchieved: "2026-11-05",
      endorsedByTeacher: false,
      enteredByUid: GUEST_EXPLORER_UID,
    },
  ];

  const goals: DevelopmentGoal[] = [
    {
      id: "guest_goal_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Master quadratic modeling and eliminate sign-distribution slips",
      dimension: "Academic Mastery",
      targetMetric: "Score >= 85% across 3 consecutive algebra problem sets",
      progress: 82,
      status: "Active",
      dueDate: "2026-12-18",
      ownerUid: GUEST_EXPLORER_UID,
      createdAt: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "guest_goal_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Document solar irradiance hardware calibration portfolio",
      dimension: "Practical & Creative",
      targetMetric: "Publish full lab notebook + error bars",
      progress: 100,
      status: "Completed",
      dueDate: "2026-11-15",
      ownerUid: GUEST_EXPLORER_UID,
      createdAt: "2026-09-12T08:00:00.000Z",
    },
    {
      id: "guest_goal_3",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Run 4 spaced-recall review blocks weekly before exams",
      dimension: "Extracurricular Consistency",
      targetMetric: "4 sessions/week for 6 weeks",
      progress: 68,
      status: "Active",
      dueDate: "2026-12-20",
      ownerUid: GUEST_EXPLORER_UID,
      createdAt: "2026-10-15T08:00:00.000Z",
    },
  ];

  const habits: DailyHabit[] = [
    {
      id: "guest_hab_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "25-minute Worked Mathematics Step-Check",
      category: "Academic Focus",
      cueOrTime: "16:30 after school",
      targetDaysPerWeek: 5,
      completedDates: [
        "2026-11-23",
        "2026-11-24",
        "2026-11-25",
        "2026-11-26",
        "2026-11-27",
        "2026-11-28",
      ],
      currentStreak: 6,
      bestStreak: 8,
      createdByUid: GUEST_EXPLORER_UID,
      createdAt: "2026-10-01T08:00:00.000Z",
    },
    {
      id: "guest_hab_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Summarize 1 scientific claim with assumption check",
      category: "Reading & Research",
      cueOrTime: "19:30 evening study",
      targetDaysPerWeek: 4,
      completedDates: ["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"],
      currentStreak: 4,
      bestStreak: 5,
      createdByUid: GUEST_EXPLORER_UID,
      createdAt: "2026-10-04T08:00:00.000Z",
    },
  ];

  const goalStreakCheckins: GoalStreakCheckin[] = [
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      dateIso: "2026-11-27",
      goalIds: ["guest_goal_1"],
      note: "Completed physics efficiency uncertainty derivation.",
      updatedAt: "2026-11-27T17:00:00.000Z",
    },
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      dateIso: "2026-11-28",
      goalIds: ["guest_goal_1", "guest_goal_3"],
      note: "Tested back-substitution method on quadratic systems.",
      updatedAt: "2026-11-28T16:20:00.000Z",
    },
  ];

  const skills: StudentSkill[] = [
    {
      id: "guest_sk_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      name: "Algebraic Modeling & Transposition",
      category: "Technical",
      proficiency: "Advanced",
      evidenceTitle: "Quadratic Systems & Linear Modeling Benchmarks",
      evidenceUrl: "",
      evidenceNote: "Demonstrated across Quiz 1 & Benchmark 2.",
      verifiedByTeacher: true,
      createdByUid: GUEST_EXPLORER_UID,
      updatedAt: "2026-11-20T09:00:00.000Z",
    },
    {
      id: "guest_sk_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      name: "Experimental Design & Error Analysis",
      category: "Technical",
      proficiency: "Advanced",
      evidenceTitle: "Solar Microgrid Irradiance Calibration Lab",
      evidenceUrl: "",
      evidenceNote: "Solar charge efficiency lab report with uncertainty bars.",
      verifiedByTeacher: true,
      createdByUid: GUEST_EXPLORER_UID,
      updatedAt: "2026-11-18T09:00:00.000Z",
    },
    {
      id: "guest_sk_3",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      name: "Evidence-Grounded Persuasive Communication",
      category: "Soft Skill",
      proficiency: "Proficient",
      evidenceTitle: "Policy Argument Essay & Debate Circle",
      evidenceUrl: "",
      evidenceNote: "Policy essay & Civic Debate circle.",
      verifiedByTeacher: false,
      createdByUid: GUEST_EXPLORER_UID,
      updatedAt: "2026-11-19T09:00:00.000Z",
    },
  ];

  const newsletters: GrowthNewsletter[] = [
    {
      id: "guest_news_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      weekLabel: "Sample Weekly Digest",
      headline: "Strong Physics Practical Mastery & Steady Algebra Gains",
      editorialSummary:
        "Amara raised Mathematics benchmark performance by +12 points through explicit intermediate-step verification while leading the Solar Microgrid Club calibration build.",
      milestonesReached: [
        "Published Solar Microgrid Calibration Notebook (Verified)",
        "Reached 86% on Quadratic Systems Benchmark",
      ],
      topSkillsDeveloped: ["Algebraic Modeling", "Experimental Uncertainty Analysis"],
      learningRecommendations: [
        "Schedule two 15-minute stoichiometry unit-conversion recall checks.",
        "Continue back-substituting solved roots into original equations.",
      ],
      weeklyMetrics: {
        deepWorkHours: 3.3,
        goalStreakDays: 6,
        goalsCompletedCount: 1,
        skillsDocumentedCount: 3,
      },
      createdAt: "2026-11-24T12:00:00.000Z",
    },
  ];

  const careerMilestones: CareerMilestone[] = [
    {
      id: "guest_cm_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Build Working Clean-Energy Telemetry Portfolio",
      careerTrack: "Renewable Energy Systems Engineering",
      category: "Capstone Project",
      targetDate: "2027-03-15",
      progress: 70,
      status: "In Progress",
      notes: "Strong alignment with Renewable Energy Systems Engineering track.",
      evidenceUrl: "",
      tasks: [
        { id: "t1", title: "Calibrate voltage & irradiance sensors", completed: true },
        { id: "t2", title: "Document outdoor test dataset & efficiency curve", completed: false },
      ],
      createdByUid: GUEST_EXPLORER_UID,
      createdAt: "2026-10-10T08:00:00.000Z",
    },
  ];

  const focusSessions: FocusSession[] = [
    {
      id: "guest_fs_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Mathematics",
      sessionLabel: "Quadratic Factoring & Root Check",
      durationMinutes: 50,
      sessionMode: "50m Deep Block",
      completedAt: "2026-11-27T15:30:00.000Z",
      createdByUid: GUEST_EXPLORER_UID,
    },
    {
      id: "guest_fs_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      subject: "Physics",
      sessionLabel: "Solar Sensor Error Bars Review",
      durationMinutes: 25,
      sessionMode: "25m Focus",
      completedAt: "2026-11-26T16:00:00.000Z",
      createdByUid: GUEST_EXPLORER_UID,
    },
  ];

  const portfolioItems: PortfolioItem[] = [
    {
      id: "guest_port_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "Low-Cost Solar Microgrid Voltage & Output Logger",
      itemType: "Project",
      summary:
        "Designed a weather-sealed irradiance and battery-charge monitoring rig with step-by-step error calibration.",
      skillsDemonstrated: ["Experimental Design", "Data Calibration", "Systems Engineering"],
      artifactUrl: "",
      issuedBy: "PROWESSIFY Sandbox Academy STEM Lab",
      dateCompleted: "2026-11-12",
      verifiedByInstitution: true,
      createdByUid: GUEST_EXPLORER_UID,
    },
    {
      id: "guest_port_2",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      title: "County Rural Water Quality Sensor Feasibility Brief",
      itemType: "Research Paper",
      summary:
        "Evaluated cost, calibration drift, and community maintenance requirements for school-hosted turbidity probes.",
      skillsDemonstrated: ["Evidence Analysis", "Technical Writing", "Civic Problem-Solving"],
      artifactUrl: "",
      issuedBy: "Civic Debate & Policy Circle",
      dateCompleted: "2026-10-25",
      verifiedByInstitution: true,
      createdByUid: GUEST_EXPLORER_UID,
    },
  ];

  const aiReports: AiDevelopmentReport[] = [
    {
      id: "guest_rep_1",
      studentId: GUEST_SAMPLE_STUDENT_ID,
      studentOwnerUid: GUEST_EXPLORER_UID,
      authorizedUids: [GUEST_EXPLORER_UID],
      generatedByUid: GUEST_EXPLORER_UID,
      audience: "student",
      overallPotentialIndex: 88,
      academicIndex: 84,
      practicalCreativeIndex: 91,
      leadershipSocialIndex: 87,
      consistencyIndex: 89,
      learningStyleInsight:
        "Kinesthetic-Practical learner thriving when abstract algebraic formulas are paired directly with hardware measurement experiments.",
      executiveSummary:
        "Amara demonstrates strong kinesthetic-practical and analytical synthesis, translating physics and algebra concepts effectively into documented engineering prototypes (+12% term growth in Mathematics).",
      learningPatterns: [
        "Higher mastery when algebraic equations are verified by back-substitution or lab data.",
        "Peer coaching in Mathematics consolidates multi-step reasoning stability.",
      ],
      recurringWeaknesses: [
        "Occasional sign transposition slip under rapid bracket expansion.",
        "Chemistry unit conversion pacing under timed exam conditions.",
      ],
      anomaliesDetected: [
        "Practical Physics lab mastery (91%) exceeds Chemistry timed test accuracy (79%) by +12 points.",
      ],
      predictedDifficulties: [
        "Multi-step limiting reagent calculations when mole ratios combine diluted concentrations.",
      ],
      hiddenStrengths: [
        "Consistent cross-domain transfer from algebraic modeling into experimental physics error calibration.",
        "Peer mentorship leadership reinforces conceptual retention.",
      ],
      personalizedStrategies: [
        "Spend 10 minutes per problem set back-substituting final quadratic roots before submission.",
        "Run three spaced-recall mole-ratio unit conversions twice weekly.",
        "Document outdoor solar microgrid benchmark curves with explicit error bars.",
      ],
      recommendedCareers: [
        "Renewable Energy Systems Engineering",
        "Civic Environmental Instrumentation",
        "Applied Computational Physics",
      ],
      parentTeacherGuidance:
        "Encourage independent lab documentation while keeping lightweight timed check-ins for multi-step calculations.",
      advisoryDisclaimer:
        "Guest Explorer Sample Report — Advisory educational guidance only, not a clinical or formal placement determination.",
      modelUsed: "prowessify-edu-core-v1",
      dataSufficiency: "rich",
      limitations: [
        "Sample Guest Explorer dataset — create your own account to analyze live personal assessments.",
      ],
      reviewStatus: "accepted",
      createdAt: "2026-11-25T09:00:00.000Z",
    },
  ];

  return {
    academics,
    extracurriculars,
    goals,
    habits,
    goalStreakCheckins,
    skills,
    newsletters,
    careerMilestones,
    focusSessions,
    portfolioItems,
    messages: [],
    feedback: [],
    aiReports,
  };
}

export function getGuestKnowledgeSnapshot(): {
  states: StudentKnowledgeState[];
  prerequisiteGaps: Array<{
    targetTopic: string;
    missingOrWeakPrereq: string;
    prereqLabel: string;
    prereqMastery: number | null;
    reason: string;
  }>;
  recommendedNextFocus: {
    topicKey: string;
    subject: string;
    recommendedDifficulty: "foundational" | "standard" | "challenging";
    rationale: string;
  }[];
  dataSufficiencyNote: string;
} {
  const now = "2026-11-28T10:00:00.000Z";
  const states: StudentKnowledgeState[] = [
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      topicKey: "math_arithmetic_operations",
      subject: "Mathematics",
      curriculum: "CBC",
      pKnow: 0.91,
      pTransit: 0.18,
      pSlip: 0.1,
      pGuess: 0.2,
      halfLifeDays: 28,
      retentionEstimate: 0.96,
      attemptsCount: 9,
      masteryLabel: "Mastered",
      evidenceSources: ["academics:verified", "reasoning_eval:2026-11"],
      updatedAt: now,
    },
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      topicKey: "math_linear_equations",
      subject: "Mathematics",
      curriculum: "CBC",
      pKnow: 0.84,
      pTransit: 0.18,
      pSlip: 0.1,
      pGuess: 0.2,
      halfLifeDays: 18,
      retentionEstimate: 0.91,
      attemptsCount: 7,
      masteryLabel: "Proficient",
      evidenceSources: ["academics:quiz1", "reasoning_eval"],
      updatedAt: now,
    },
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      topicKey: "physics_kinematics_forces",
      subject: "Physics",
      curriculum: "CBC",
      pKnow: 0.88,
      pTransit: 0.18,
      pSlip: 0.1,
      pGuess: 0.2,
      halfLifeDays: 24,
      retentionEstimate: 0.94,
      attemptsCount: 6,
      masteryLabel: "Mastered",
      evidenceSources: ["lab_practical:solar_rig"],
      updatedAt: now,
    },
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      topicKey: "math_quadratic_equations",
      subject: "Mathematics",
      curriculum: "CBC",
      pKnow: 0.64,
      pTransit: 0.18,
      pSlip: 0.1,
      pGuess: 0.2,
      halfLifeDays: 9,
      retentionEstimate: 0.82,
      attemptsCount: 4,
      masteryLabel: "Developing",
      evidenceSources: ["benchmark_set"],
      updatedAt: now,
    },
    {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      topicKey: "chemistry_moles_stoichiometry",
      subject: "Chemistry",
      curriculum: "CBC",
      pKnow: 0.56,
      pTransit: 0.18,
      pSlip: 0.1,
      pGuess: 0.2,
      halfLifeDays: 7,
      retentionEstimate: 0.78,
      attemptsCount: 3,
      masteryLabel: "Developing",
      evidenceSources: ["stoichiometry_quiz"],
      updatedAt: now,
    },
  ];

  return {
    states,
    prerequisiteGaps: [
      {
        targetTopic: "chemistry_moles_stoichiometry",
        missingOrWeakPrereq: "math_commercial_arithmetic_ratios",
        prereqLabel: "Ratios, Proportions & Multi-Step Budgets",
        prereqMastery: null,
        reason:
          "No direct diagnostic ratio drills logged yet to confirm stoichiometry prerequisite fluency.",
      },
    ],
    recommendedNextFocus: [
      {
        topicKey: "chemistry_moles_stoichiometry",
        subject: "Chemistry",
        recommendedDifficulty: "standard",
        rationale:
          "Developing mastery (56%) — focus on molar-ratio scaling before limiting-reagent multi-steps.",
      },
      {
        topicKey: "math_quadratic_equations",
        subject: "Mathematics",
        recommendedDifficulty: "standard",
        rationale:
          "Developing mastery (64%) — practice discriminant & completing-the-square verification.",
      },
    ],
    dataSufficiencyNote:
      "Guest Explorer Preview (5 curated curriculum topics). Sign in with your own account to track live BKT updates across your assignments.",
  };
}

export const GUEST_SAMPLE_REASONING_EVALUATIONS: ReasoningEvaluationResult[] = [
  {
    id: "guest_eval_1",
    studentId: GUEST_SAMPLE_STUDENT_ID,
    domain: "mathematical_reasoning",
    promptOrTask: "Solve x^2 - 6x + 5 = 0 using any valid algebraic method and explain each step.",
    studentWork:
      "Step 1: Complete the square: (x - 3)^2 - 9 + 5 = 0. Step 2: (x - 3)^2 = 4. Step 3: x - 3 = +/- 2, so x = 5 or x = 1. Check: 5^2 - 30 + 5 = 0.",
    answerStatus: "correct",
    reasoningClassification: "valid_alternative_method",
    masteryScore: 95,
    confidence: 0.92,
    strengths: [
      "Used completing-the-square as a rigorous alternative to factoring.",
      "Verified final solution via back-substitution into original equation.",
    ],
    gapsAndMisconceptions: [],
    nextLearningRecommendation:
      "Advance to quadratics with non-unit leading coefficients (a != 1).",
    evidenceCitations: [
      "[CBC-MATH-10] Quadratic Equations & Completing the Square: Valid alternative derivation earns full method credit when intermediate identities hold.",
    ],
    aiGenerated: true,
    executionMode: "local_deterministic_hybrid",
    modelVersion: "prowessify-local-hybrid-v1",
    limitationNote: "Guest Explorer interactive sample evaluation (not persisted to database).",
    challengeStatus: "none",
    createdAt: "2026-11-26T14:20:00.000Z",
    updatedAt: "2026-11-26T14:20:00.000Z",
  },
  {
    id: "guest_eval_2",
    studentId: GUEST_SAMPLE_STUDENT_ID,
    domain: "evidence_evaluation",
    promptOrTask:
      "Evaluate a study claiming a new solar pump doubles crop yield after testing 8 farms in one rainy month.",
    studentWork:
      "The pilot only checked 8 farms during a rainy month without a control group, so rainfall rather than the pump could explain the yield increase; however, further controlled multi-season testing is needed.",
    answerStatus: "correct",
    reasoningClassification: "correct_valid_reasoning",
    masteryScore: 90,
    confidence: 0.88,
    strengths: [
      "Identified confounding environmental variable (rainfall) and small sample limitation.",
      "Recommended controlled multi-season follow-up.",
    ],
    gapsAndMisconceptions: [],
    nextLearningRecommendation:
      "Practice designing balanced experimental control criteria for agricultural field studies.",
    evidenceCitations: [
      "[CBC-CT-10] Evidence Quality & Confounding Variables: Correlation in uncontrolled small samples cannot establish causal efficacy.",
    ],
    aiGenerated: true,
    executionMode: "local_deterministic_hybrid",
    modelVersion: "prowessify-local-hybrid-v1",
    limitationNote: "Guest Explorer interactive sample evaluation (not persisted to database).",
    challengeStatus: "none",
    createdAt: "2026-11-24T11:10:00.000Z",
    updatedAt: "2026-11-24T11:10:00.000Z",
  },
];

export function getGuestSampleCommunityBundle(): CommunityAndEquityBundle {
  return {
    collabDocs: [],
    discussions: [],
    peerExplanations: [],
    publications: [],
    debates: [],
    crossSchoolProjects: [],
    interestCommunities: [],
    events: [
      {
        id: "guest_evt_1",
        title: "Regional Youth Clean-Energy & Applied Maths Showcase",
        organizerName: "East Africa STEM Educator Collective",
        institutionId: "inst_guest_sandbox",
        eventDate: "2026-12-12",
        eventMode: "hybrid",
        description:
          "Read-only Guest Preview event listing. Create an account to RSVP or publish student work.",
        requiresGuardianRsvp: false,
      },
    ],
    representationEntries: [],
    translations: [],
    accessibilityPrefs: {
      studentId: GUEST_SAMPLE_STUDENT_ID,
      fontScale: 1,
      reducedMotion: false,
      lowBandwidthMode: false,
      ttsRate: 1,
      preferredTtsVoice: "default",
      highContrast: false,
      dyslexiaFont: false,
      updatedAt: "2026-11-28T10:00:00.000Z",
    },
  };
}
