export type UserRole = 'student' | 'parent' | 'teacher' | 'school_admin' | 'platform_owner';
export type AccountStatus = 'active' | 'suspended';
export type VerificationStatus = 'verified' | 'pending' | 'rejected';
export type TeacherLevel = 1 | 2 | 3 | 4 | 5;
export type SupportedLanguage = 'en' | 'sw' | 'fr';
export type AccessibilityMode = 'standard' | 'high-contrast' | 'dyslexia-friendly';
export type CurriculumSystem = 'CBC' | '8-4-4' | 'IGCSE' | 'IB' | 'National Standard';
export type LearningStyleType =
  | 'Visual-Spatial'
  | 'Kinesthetic-Practical'
  | 'Analytical-Sequential'
  | 'Collaborative-Verbal';

export type CompetencyBand =
  | 'Exceeding Expectations'
  | 'Meeting Expectations'
  | 'Approaching Expectations'
  | 'Below Expectations'
  | 'Graded';

export const TEACHER_LEVEL_LABELS: Record<TeacherLevel, string> = {
  1: 'Level 1 · Subject Teacher',
  2: 'Level 2 · Class Teacher',
  3: 'Level 3 · Head of Department (HOD)',
  4: 'Level 4 · Deputy Principal',
  5: 'Level 5 · Principal',
};

export const TEACHER_LEVEL_PERMISSIONS: Record<TeacherLevel, string[]> = {
  1: ['view_assigned_students', 'enter_exam_results', 'upload_assignments', 'assess_performance', 'provide_feedback', 'upload_resources'],
  2: ['view_assigned_students', 'enter_exam_results', 'upload_assignments', 'assess_performance', 'provide_feedback', 'upload_resources', 'manage_class', 'view_class_performance', 'monitor_attendance', 'generate_class_reports', 'communicate_parents', 'monitor_extracurriculars'],
  3: ['view_assigned_students', 'enter_exam_results', 'upload_assignments', 'assess_performance', 'provide_feedback', 'upload_resources', 'manage_department_teachers', 'view_department_performance', 'monitor_subject_trends', 'review_department_reports', 'coordinate_assessments'],
  4: ['monitor_school_academics', 'access_department_reports', 'supervise_teachers', 'review_school_stats', 'monitor_school_progress', 'assist_management'],
  5: ['access_school_analytics', 'manage_school_staff', 'approve_teacher_accounts', 'assign_positions', 'manage_classes_departments', 'view_institution_students', 'generate_institutional_reports', 'manage_institutional_settings'],
};

export const BLUEPRINT_LIMITS = {
  DISPLAY_NAME_MAX: 100,
  BIO_MAX: 600,
  SUBJECT_MAX: 60,
  TITLE_MAX: 120,
  GOAL_TITLE_MAX: 140,
  TERM_MAX: 40,
  NOTES_MAX: 500,
  EVIDENCE_NOTE_MAX: 600,
  URL_MAX: 300,
  MESSAGE_BODY_MAX: 1500,
  FEEDBACK_SUMMARY_MAX: 800,
  RESOURCE_SUMMARY_MAX: 600,
  RESOURCE_CONTENT_MAX: 5000,
  ARRAY_TAGS_MAX: 12,
  MILESTONES_MAX: 20,
} as const;

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  verificationStatus: VerificationStatus;
  institutionId?: string;
  institutionName?: string;
  teacherLevel?: TeacherLevel;
  teacherDesignation?: string;
  department?: string;
  assignedClass?: string;
  permissions?: string[];
  phone?: string;
  country?: string;
  dateOfBirth?: string;
  educationalLevel?: string;
  classGrade?: string;
  studentIdNumber?: string;
  linkedStudentHint?: string;
  teachingSubjects?: string;
  qualifications?: string;
  adminPosition?: string;
  schoolRegistrationCode?: string;
  preferredLanguage?: SupportedLanguage;
  accessibilityMode?: AccessibilityMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Institution {
  id: string;
  name: string;
  type: 'Primary' | 'Secondary' | 'High School' | 'University' | 'Academy';
  region: string;
  country?: string;
  schoolCode?: string;
  status: 'pending' | 'verified' | 'suspended';
  departments?: string[];
  classes?: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

export interface SystemConfig {
  mfaPinHash?: string;
  aiModel?: string;
  aiAdvisoryThreshold?: number;
  maintenanceMode?: boolean;
  lastBackupAt?: string;
  updatedAt?: unknown;
}

export interface StudentProfile {
  id: string;
  ownerUid: string;
  fullName: string;
  gradeLevel: string;
  curriculum: CurriculumSystem;
  learningStyle: LearningStyleType;
  institutionId?: string;
  institutionName?: string;
  bio?: string;
  interests: string[];
  talents: string[];
  accessibilityNeeds?: string[];
  parentalConsentVerified: boolean;
  xpPoints: number;
  streakDays: number;
  earnedMilestones: string[];
  linkCode: string;
  lastLinkCodeUsed: string;
  linkedParentUids: string[];
  linkedTeacherUids: string[];
  cohortTag?: string;
  attendanceRate?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicRecord {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  subject: string;
  title: string;
  assessmentType: 'Exam' | 'Assignment' | 'Project' | 'Lab Practical' | 'Quiz' | 'CBC Competency Rubric';
  curriculumSystem?: CurriculumSystem;
  competencyBand?: CompetencyBand;
  score: number;
  maxScore: number;
  percentage: number;
  term: string;
  recordedAt: string;
  enteredByUid: string;
  enteredByRole: 'student' | 'teacher' | 'admin';
  verifiedByTeacher: boolean;
  teacherNotes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExtracurricularActivity {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  title: string;
  category:
    | 'Leadership'
    | 'STEM & Competitions'
    | 'Sports & Athletics'
    | 'Arts & Music'
    | 'Community Service'
    | 'Clubs & Societies';
  role: string;
  achievementLevel: 'Participation' | 'School Recognition' | 'Regional Finalist' | 'National / Distinction';
  hoursPerWeek: number;
  consistencyScore: number;
  evidenceNote: string;
  evidenceUrl: string;
  dateAchieved: string;
  endorsedByTeacher: boolean;
  enteredByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DevelopmentGoal {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  title: string;
  dimension:
    | 'Academic Mastery'
    | 'Practical & Creative'
    | 'Leadership & Collaboration'
    | 'Extracurricular Consistency';
  targetMetric: string;
  progress: number;
  status: 'Active' | 'Completed';
  dueDate: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HabitCategory =
  | 'Academic Focus'
  | 'Reading & Research'
  | 'Creative Practice'
  | 'Wellness & Balance'
  | 'Leadership & Service';

export interface DailyHabit {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  title: string;
  category: HabitCategory;
  cueOrTime: string;
  targetDaysPerWeek: number;
  completedDates: string[];
  currentStreak: number;
  bestStreak: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CareerMilestoneCategory =
  | 'Skill & Certification'
  | 'Job Shadowing & Mentorship'
  | 'Internship & Volunteering'
  | 'University & Scholarship Prep'
  | 'Capstone Project';

export type CareerMilestoneStatus = 'Planned' | 'In Progress' | 'Completed';

export interface CareerMilestoneTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface CareerMilestone {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  title: string;
  careerTrack: string;
  category: CareerMilestoneCategory;
  targetDate: string;
  progress: number;
  status: CareerMilestoneStatus;
  notes: string;
  evidenceUrl: string;
  tasks?: CareerMilestoneTask[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyCircle {
  id: string;
  name: string;
  subject: string;
  curriculum: string;
  focusTags: string[];
  meetingCadence: string;
  description: string;
  maxMembers: number;
  memberCount: number;
  memberNames: string[];
  isMember: boolean;
  isLead: boolean;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
}

export type MentorshipPostType = 'offer' | 'request';
export type MentorshipStatus = 'Open' | 'Matched' | 'Completed';

export interface PeerMentorshipPost {
  id: string;
  postType: MentorshipPostType;
  subject: string;
  curriculum: string;
  topicSummary: string;
  availability: string;
  authorUid: string;
  authorName: string;
  partnerUid: string;
  partnerName: string;
  status: MentorshipStatus;
  isAuthor: boolean;
  isPartner: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FocusSession {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  subject: string;
  sessionLabel: string;
  durationMinutes: number;
  sessionMode: '25m Focus' | '50m Deep Block' | 'Custom';
  completedAt: string;
  createdByUid: string;
  createdAt?: unknown;
}

export type SpotlightCategory =
  | 'Academic Breakthrough'
  | 'STEM & Engineering'
  | 'Leadership & Community'
  | 'Creative & Arts'
  | 'Athletics & Resilience';

export interface StudentSpotlight {
  id: string;
  title: string;
  category: SpotlightCategory;
  curriculum: string;
  summary: string;
  impactMetric: string;
  artifactUrl: string;
  studentName: string;
  submittedByUid: string;
  featured: boolean;
  applauseCount: number;
  hasApplauded: boolean;
  isOwner: boolean;
  createdAt?: unknown;
}

export type ChallengeCategory =
  | 'Academic Sprint'
  | 'Deep Work'
  | 'STEM & Problem Solving'
  | 'Reading & Communication'
  | 'Community & Habits';

export interface GlobalChallenge {
  id: string;
  title: string;
  category: ChallengeCategory;
  weekLabel: string;
  unitLabel: string;
  targetValue: number;
  xpReward: number;
  description: string;
  endsAt: string;
  participantCount: number;
  myProgress: number;
  myCompleted: boolean;
  isJoined: boolean;
  createdByUid: string;
  createdAt?: unknown;
}

export interface ChallengeLeaderboardEntry {
  rank: number;
  userUid: string;
  displayName: string;
  totalXp: number;
  completedChallenges: number;
  totalProgressUnits: number;
  isCurrentUser: boolean;
}

export type CareerSimulationScenarioType =
  | 'University & Scholarship Interview'
  | 'Internship & Technical Screening'
  | 'Stakeholder Pitch & Demo'
  | 'Team Conflict & Leadership'
  | 'Custom Scenario';

export interface CareerSimulationEvaluation {
  clarity: number;
  structure: number;
  professionalTone: number;
  evidenceAndImpact: number;
  strengths: string[];
  actionableImprovements: string[];
  polishedRewrite: string;
}

export interface CareerSimulationTurn {
  role: 'interviewer' | 'student';
  speakerName: string;
  text: string;
  evaluation?: CareerSimulationEvaluation;
}

export interface PortfolioItem {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  title: string;
  itemType: 'Project' | 'Certification' | 'Research Paper' | 'Creative Artifact' | 'Award';
  summary: string;
  skillsDemonstrated: string[];
  artifactUrl: string;
  issuedBy: string;
  dateCompleted: string;
  verifiedByInstitution: boolean;
  createdByUid: string;
  createdAt?: unknown;
}

export interface CommunicationMessage {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  topic: string;
  body: string;
  createdAt?: unknown;
}

export interface InterventionFeedback {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  interventionTitle: string;
  effectivenessRating: number;
  outcomeSummary: string;
  createdAt?: unknown;
}

export interface AiDevelopmentReport {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  authorizedUids: string[];
  generatedByUid: string;
  audience: 'student' | 'parent' | 'teacher';
  overallPotentialIndex: number;
  academicIndex: number;
  practicalCreativeIndex: number;
  leadershipSocialIndex: number;
  consistencyIndex: number;
  learningStyleInsight?: string;
  executiveSummary: string;
  learningPatterns: string[];
  recurringWeaknesses: string[];
  anomaliesDetected: string[];
  predictedDifficulties: string[];
  hiddenStrengths: string[];
  personalizedStrategies: string[];
  recommendedCareers?: string[];
  parentTeacherGuidance: string;
  advisoryDisclaimer: string;
  createdAt?: unknown;
}

export interface LearningResource {
  id: string;
  title: string;
  subject: string;
  curriculum: 'CBC' | '8-4-4' | 'IGCSE' | 'IB' | 'General';
  resourceType: 'Study Notes' | 'Past Paper' | 'Practice Set' | 'Textbook Guide' | 'Video Lesson';
  gradeBand: string;
  summary: string;
  contentMarkdown: string;
  offlineReady: boolean;
  createdByUid: string;
  createdAt?: unknown;
}

export interface CareerOpportunitiesResponse {
  careers: {
    title: string;
    fitScore: number;
    rationale: string;
    keySkillsToBuild: string[];
  }[];
  universityPrograms: {
    programName: string;
    institutionExample: string;
    region: string;
    admissionBenchmark: string;
    matchReason: string;
  }[];
  scholarships: {
    name: string;
    focusArea: string;
    eligibilityCriteria: string;
    preparationTip: string;
  }[];
}

export type AcademicInsightsFocusLens = 'all' | 'recovery' | 'assessments' | 'habits';

export interface AcademicInsightSubjectSignal {
  subject: string;
  averagePct: number;
  trajectory: 'Rising' | 'Steady' | 'Declining';
  diagnosis: string;
}

export interface AcademicInsightRecommendation {
  title: string;
  subjectOrArea: string;
  priority: 'High' | 'Medium' | 'Quick Win';
  actionStep: string;
  expectedOutcome: string;
  suggestedTargetMetric: string;
}

export interface AcademicInsightsResponse {
  trendDirection: 'Improving' | 'Steady' | 'Mixed' | 'Needs Attention';
  headlineInsight: string;
  momentumSummary: string;
  subjectSignals: AcademicInsightSubjectSignal[];
  recommendations: AcademicInsightRecommendation[];
  weeklyStudyFocus: string;
  generatedAt: string;
}

export interface GoalStreakCheckin {
  studentId: string;
  dateIso: string;
  goalIds: string[];
  note: string;
  updatedAt?: string;
}

export type SkillCategory = 'Technical' | 'Soft Skill';
export type SkillProficiency = 'Developing' | 'Proficient' | 'Advanced' | 'Mastery';

export interface StudentSkill {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency;
  evidenceTitle: string;
  evidenceUrl: string;
  evidenceNote: string;
  verifiedByTeacher: boolean;
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GrowthNewsletterMetrics {
  deepWorkHours: number;
  goalStreakDays: number;
  goalsCompletedCount: number;
  skillsDocumentedCount: number;
}

export interface GrowthNewsletter {
  id: string;
  studentId: string;
  weekLabel: string;
  headline: string;
  editorialSummary: string;
  milestonesReached: string[];
  topSkillsDeveloped: string[];
  learningRecommendations: string[];
  weeklyMetrics: GrowthNewsletterMetrics;
  createdAt: string;
}




