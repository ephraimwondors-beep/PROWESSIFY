export type UserRole =
  | 'student'
  | 'parent'
  | 'teacher'
  | 'school_admin'
  | 'stakeholder'
  | 'platform_owner';
export type AccountStatus = 'active' | 'suspended' | 'disabled';
export type AccountState =
  | 'new_account'
  | 'email_verification_pending'
  | 'active'
  | 'suspended'
  | 'disabled'
  | 'pending_educator_verification'
  | 'pending_institution_verification'
  | 'consent_pending'
  | 'consent_withdrawn'
  | 'deletion_requested'
  | 'deletion_completed';
export type AuthProviderId = 'password' | 'google.com' | 'phone';
export type ThemePreference = 'light' | 'dark' | 'system';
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

export interface NotificationPreferences {
  emailProgressDigests: boolean;
  securityAlerts: boolean;
  guardianUpdates: boolean;
  productAnnouncements: boolean;
}

export interface PrivacyPreferences {
  directoryVisible: boolean;
  allowBenchmarkComparisons: boolean;
  sharePortfolioWithVerifiedEducators: boolean;
}

export interface OnboardingProfileData {
  completedSteps: string[];
  skippedAt?: string;
  goalsFocus?: string;
  careerInterests?: string[];
  preferredSubjects?: string[];
  relationshipToStudent?: string;
  departmentFocus?: string;
  stakeholderAffiliation?: string;
}

export interface UserAccount {
  uid: string;
  firebaseUid?: string;
  email: string;
  firstName?: string;
  lastName?: string;
  displayName: string;
  photoUrl?: string;
  role: UserRole;
  isGuest?: boolean;
  accountStatus: AccountStatus;
  accountState?: AccountState;
  verificationStatus: VerificationStatus;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  linkedProviders?: AuthProviderId[];
  onboardingCompleted?: boolean;
  onboardingData?: OnboardingProfileData;
  notificationPrefs?: NotificationPreferences;
  privacyPrefs?: PrivacyPreferences;
  themeMode?: ThemePreference;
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
  tokenVersion?: number;
  lastLoginAt?: string;
  lastPasswordChangeAt?: string;
  termsAcceptedAt?: string;
  privacyAcceptedAt?: string;
  deletionRequestedAt?: string;
  suspendedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthSessionInfo {
  jti: string;
  deviceLabel: string;
  browser: string;
  os: string;
  ipMasked: string;
  providerId: string;
  rememberMe: boolean;
  isCurrent: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface LoginHistoryEvent {
  id: string;
  eventType: string;
  providerId: string;
  success: boolean;
  deviceSummary: string;
  ipMasked: string;
  reason?: string;
  createdAt: string;
}

export interface SecurityAlertItem {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  actionLabel?: string;
}

export interface LinkedSwitchAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  institutionName?: string;
  verificationStatus: VerificationStatus;
  isCurrent: boolean;
}

export interface FirebaseConfigStatus {
  configured: boolean;
  projectId: string;
  authDomain: string;
  firestoreDatabaseId: string;
  providers: {
    emailPassword: { enabledInApp: boolean; consoleRequired: boolean };
    google: { enabledInApp: boolean; provisionedByPlatform: boolean };
    phoneOtp: { enabledInApp: boolean; consoleRequired: boolean; requiresBillingForSms: boolean };
  };
  appCheckReady: boolean;
  adminVerifierReady?: boolean;
  setupGuide: string[];
}

export interface AuthFunnelAnalyticsSummary {
  totalUsers: number;
  verifiedUsers: number;
  emailVerifiedUsers: number;
  pendingVerificationUsers: number;
  suspendedUsers: number;
  disabledUsers: number;
  onboardingCompletedUsers: number;
  activeSessionsCount: number;
  loginAttempts24h: number;
  loginSuccesses24h: number;
  loginFailures24h: number;
  loginSuccessRatePct: number;
  emailVerificationRatePct: number;
  providerBreakdown: {
    password: number;
    google: number;
    phone: number;
  };
  registrationFunnel: {
    started: number;
    submitted: number;
    accountCreated: number;
    emailVerified: number;
    onboardingCompleted: number;
  };
  recentFailuresAndAlerts: LoginHistoryEvent[];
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
  actorRole?: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  context?: Record<string, unknown>;
  createdAt?: unknown;
}

export interface SystemConfig {
  mfaPinHash?: string;
  mfaTotpEnabled?: boolean;
  mfaTotpSecretEncrypted?: string;
  mfaTotpPendingSecretEncrypted?: string;
  aiModel?: string;
  aiAdvisoryThreshold?: number;
  maintenanceMode?: boolean;
  lastBackupAt?: string;
  updatedAt?: unknown;
}

export interface DatabaseStorageMetrics {
  databaseBasename: string;
  usingExternalVolume: boolean;
  ephemeralStorageRisk: boolean;
  ephemeralStorageNote: string;
  journalMode: string;
  mainFileBytes: number;
  walFileBytes: number;
  shmFileBytes: number;
  totalActiveBytes: number;
  totalActiveMb: number;
  warningThresholdMb: number;
  warningExceeded: boolean;
  walCheckpointRecommended: boolean;
  backupCount: number;
  backupTotalBytes: number;
  latestBackupAt: string | null;
  latestBackupBytes: number;
}

export type ConsentStatus = 'pending' | 'granted' | 'withdrawn' | 'invalid';

export interface ParentalConsentRecord {
  id: string;
  studentId: string;
  parentUid: string;
  parentEmail?: string;
  status: ConsentStatus;
  consentVersion: string;
  consentMethod: string;
  note?: string;
  grantedAt?: string;
  withdrawnAt?: string;
  createdAt: string;
  updatedAt: string;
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
  consentStatus?: ConsentStatus;
  linkCodeExpiresAt?: string;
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

export type AiReportReviewStatus = 'pending_review' | 'accepted' | 'rejected';
export type AiDataSufficiency = 'insufficient' | 'limited' | 'moderate' | 'rich';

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
  modelUsed?: string;
  dataSufficiency?: AiDataSufficiency;
  limitations?: string[];
  inputSummary?: Record<string, unknown>;
  reviewStatus?: AiReportReviewStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewerNotes?: string;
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

// --- Phase 1: Foundation & Learning Intelligence ---

export type ReviewRating = 'easy' | 'good' | 'difficult' | 'impossible';

export interface SpacedRepetitionCard {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  sourceNoteId?: string;
  subject: string;
  curriculum: CurriculumSystem;
  topicKey?: string;
  front: string;
  back: string;
  hint: string;
  tags: string[];
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  lastRating?: ReviewRating;
  lastReviewedAt?: string;
  nextReviewAt: string;
  reviewHistoryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RetentionAnalytics {
  totalCards: number;
  dueNowCount: number;
  masteredCount: number;
  youngCount: number;
  learningCount: number;
  averageEaseFactor: number;
  retentionRatePct: number;
  totalReviews: number;
}

export interface KnowledgeNote {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  title: string;
  subject: string;
  curriculum: CurriculumSystem;
  topicKey?: string;
  contentMarkdown: string;
  summary: string;
  tags: string[];
  linkedNoteIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type TopicMasteryClassification =
  | 'Strong'
  | 'Needs Practice'
  | 'Confirmed Prerequisite Gap'
  | 'Possible Gap'
  | 'Insufficient Evidence';

export interface LearningTopicSeed {
  topicKey: string;
  title: string;
  subject: string;
  curriculum: CurriculumSystem;
  gradeBand: string;
  orderIndex: number;
  estimatedMinutes: number;
  summary: string;
  prerequisiteKeys: string[];
  diagnosticPrompt: string;
  diagnosticOptions: string[];
  correctOptionIndex: number;
  diagnosticExplanation: string;
}

export interface EvaluatedLearningTopic extends LearningTopicSeed {
  classification: TopicMasteryClassification;
  masteryScore: number;
  evidenceCount: number;
  hasConfirmedGap: boolean;
  priorityRank: number;
  studentPinned: boolean;
  educatorNote: string;
  recommendationReason: string;
  missingPrerequisites: {
    topicKey: string;
    title: string;
    classification: TopicMasteryClassification;
  }[];
}

export interface LearningPathSnapshot {
  topics: EvaluatedLearningTopic[];
  recommendedNext: EvaluatedLearningTopic[];
  summary: {
    strongCount: number;
    needsPracticeCount: number;
    confirmedGapCount: number;
    possibleGapCount: number;
    insufficientEvidenceCount: number;
  };
}

export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type CalibrationBucket = 'Well-Calibrated' | 'Overconfident' | 'Underconfident';
export type ErrorCategory = 'conceptual' | 'calculation' | 'misread' | 'incomplete_reasoning';

export interface DiagnosticAttempt {
  id: string;
  studentId: string;
  topicKey: string;
  topicTitle: string;
  subject: string;
  curriculum: CurriculumSystem;
  selectedOptionIndex: number;
  isCorrect: boolean;
  confidenceLevel: ConfidenceLevel;
  calibrationBucket: CalibrationBucket;
  explanation: string;
  createdAt: string;
}

export interface CalibrationSummary {
  totalAttempts: number;
  accuracyPct: number;
  wellCalibratedCount: number;
  overconfidentCount: number;
  underconfidentCount: number;
  calibrationScorePct: number;
}

export interface ErrorJournalEntry {
  id: string;
  studentId: string;
  studentOwnerUid: string;
  attemptId?: string;
  topicKey?: string;
  subject: string;
  title: string;
  category: ErrorCategory;
  whatHappened: string;
  rootCause: string;
  correctionStrategy: string;
  resolved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ErrorPatternSummary {
  category: ErrorCategory;
  count: number;
  unresolvedCount: number;
  topSubjects: string[];
}

export interface LearningLabsBundle {
  notes: KnowledgeNote[];
  cards: SpacedRepetitionCard[];
  retentionAnalytics: RetentionAnalytics;
  learningPath: LearningPathSnapshot;
  diagnosticAttempts: DiagnosticAttempt[];
  calibrationSummary: CalibrationSummary;
  errorJournal: ErrorJournalEntry[];
  errorPatterns: ErrorPatternSummary[];
}

// --- Phase 1 Studios: F04 Concept Explainer, F05 Question Generator, F12 Critical Thinking, F13 Problem-Solving ---

export type ConceptComplexity = 'intuitive' | 'standard' | 'advanced';

export interface ConceptExplanation {
  id: string;
  studentId: string;
  topicKey?: string;
  subject: string;
  curriculum: CurriculumSystem;
  concept: string;
  complexityLevel: ConceptComplexity;
  attemptNumber: number;
  intuitiveExplanation: string;
  stepByStepBreakdown: string[];
  advancedTreatment: string;
  visualAnalogy: string;
  followUpQuestion?: string;
  followUpAnswer?: string;
  modelUsed: string;
  createdAt: string;
}

export type GeneratedQuestionType =
  | 'multiple_choice'
  | 'short_answer'
  | 'structured'
  | 'numerical';
export type QuestionDifficulty = 'foundational' | 'standard' | 'challenging';

export interface GeneratedQuestion {
  id: string;
  studentId: string;
  topicKey?: string;
  subject: string;
  curriculum: CurriculumSystem;
  questionType: GeneratedQuestionType;
  difficulty: QuestionDifficulty;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  markingCriteria: string[];
  sourceOrigin: 'ai_generated' | 'educator_authored';
  teacherApproved: boolean;
  approvedByUid?: string;
  createdAt: string;
}

export interface QuestionAttempt {
  id: string;
  questionId: string;
  studentId: string;
  studentAnswer: string;
  isCorrect: boolean | null;
  selfScorePct: number;
  educatorFeedback: string;
  createdAt: string;
}

export interface CriticalThinkingScenario {
  scenarioKey: string;
  title: string;
  category: string;
  difficulty: 'foundational' | 'intermediate' | 'advanced';
  scenarioText: string;
  claimToEvaluate: string;
  keyAssumptionHints: string[];
  evidenceFlawHints: string[];
  balancedConclusionHints: string[];
}

export interface CriticalThinkingSubmission {
  id: string;
  studentId: string;
  scenarioKey: string;
  scenarioTitle: string;
  difficulty: string;
  identifiedAssumption: string;
  evidenceEvaluation: string;
  justifiedConclusion: string;
  rubricScorePct: number;
  reasoningStrengths: string[];
  improvementAreas: string[];
  educatorObservation: string;
  reviewedByUid?: string;
  createdAt: string;
}

export interface ProblemSolvingScenario {
  problemKey: string;
  title: string;
  subject: string;
  difficulty: 'foundational' | 'intermediate' | 'advanced';
  problemPrompt: string;
  allowedStrategies: string[];
  expectedConcepts: string[];
  referenceOutcome: string;
}

export interface ProblemSolvingSubmission {
  id: string;
  studentId: string;
  problemKey: string;
  problemTitle: string;
  subject: string;
  problemStatementNotes: string;
  availableInfo: string;
  strategySelected: string;
  workingSteps: string;
  finalOutcome: string;
  strategyScorePct: number;
  executionScorePct: number;
  processFeedback: string;
  educatorObservation: string;
  reviewedByUid?: string;
  createdAt: string;
}

export interface LearningStudiosBundle {
  explanations: ConceptExplanation[];
  questions: GeneratedQuestion[];
  questionAttempts: QuestionAttempt[];
  criticalScenarios: CriticalThinkingScenario[];
  criticalSubmissions: CriticalThinkingSubmission[];
  problemScenarios: ProblemSolvingScenario[];
  problemSubmissions: ProblemSolvingSubmission[];
}

// --- PHASE 2: PRACTICAL INTELLIGENCE (F07-F10, F21-F30) ---

export interface MathWorkspaceSession {
  id: string;
  studentId: string;
  subject: string;
  topicTitle: string;
  equationOrExpression: string;
  stepsShown: string[];
  finalExpression: string;
  graphFormula: string;
  stepValidationNotes: string[];
  ruleMasteryPct: number;
  educatorFeedback: string;
  createdAt: string;
}

export interface ReadingLabAttempt {
  id: string;
  studentId: string;
  passageKey: string;
  passageTitle: string;
  genre: string;
  annotations: string[];
  vocabularyNotes: string[];
  comprehensionAnswer: string;
  inferenceAnswer: string;
  rubricScorePct: number;
  feedbackSummary: string;
  createdAt: string;
}

export interface WritingLabDraft {
  id: string;
  studentId: string;
  promptTitle: string;
  genre: string;
  draftNumber: number;
  parentDraftId?: string;
  independentNoAiMode: boolean;
  contentText: string;
  wordCount: number;
  structureNotes: string;
  educatorRubricScore?: number;
  educatorFeedback: string;
  savedToLibrary: boolean;
  createdAt: string;
}

export interface ScientificLabRun {
  id: string;
  studentId: string;
  experimentTitle: string;
  discipline: string;
  labMode: 'simulated' | 'physical_observation';
  hypothesis: string;
  independentVar: string;
  dependentVar: string;
  controlVars: string[];
  recordedObservations: string;
  conclusionText: string;
  reasoningScorePct: number;
  createdAt: string;
}

export interface RealWorldProblem {
  id: string;
  title: string;
  domain: string;
  regionScope: string;
  problemKind: 'real_civic' | 'fictional_case';
  difficulty: 'foundational' | 'intermediate' | 'advanced';
  summary: string;
  constraints: string[];
  sourceReference: string;
  verifiedDate: string;
}

export interface PblProject {
  id: string;
  studentId: string;
  title: string;
  problemId?: string;
  currentStage: 'research' | 'design' | 'prototype' | 'test' | 'published';
  researchNotes: string;
  designPlan: string;
  prototypeNotes: string;
  testFindings: string;
  skillsTargeted: string[];
  portfolioItemId?: string;
  updatedAt: string;
  createdAt: string;
}

export interface InnovationLogEntry {
  id: string;
  studentId: string;
  inventionTitle: string;
  iterationNumber: number;
  hypothesisOrGoal: string;
  whatFailedOrChanged: string;
  nextDesignAdjustment: string;
  ipOwnershipNotice: string;
  isPrivate: boolean;
  createdAt: string;
}

export interface DigitalSimulationRun {
  id: string;
  studentId: string;
  simType: 'projectile_motion' | 'population_ecology' | 'supply_demand_kes' | 'circuit_ohms';
  parametersJson: Record<string, number>;
  outputsJson: Record<string, number | string>;
  studentInterpretation: string;
  createdAt: string;
}

export interface EntrepreneurshipPlan {
  id: string;
  studentId: string;
  ventureName: string;
  targetProblem: string;
  valueProposition: string;
  unitPriceKes: number;
  unitCostKes: number;
  fixedMonthlyCostKes: number;
  projectedMonthlyUnits: number;
  breakEvenUnits: number;
  projectedMonthlyNetKes: number;
  riskNotes: string;
  createdAt: string;
}

export interface FinancialLiteracyRun {
  id: string;
  studentId: string;
  scenarioName: string;
  monthlyIncomeKes: number;
  needsKes: number;
  wantsKes: number;
  savingsKes: number;
  mobileMoneyFeePct: number;
  annualInterestPct: number;
  monthsHorizon: number;
  projectedBalanceKes: number;
  healthNote: string;
  createdAt: string;
}

export interface ResearchProject {
  id: string;
  studentId: string;
  researchQuestion: string;
  methodologyType: 'survey' | 'literature_review' | 'field_measurement' | 'comparative_case';
  methodologySummary: string;
  sources: { title: string; urlOrRef: string; credibilityScore: number; verifiedNote: string }[];
  findingsSummary: string;
  createdAt: string;
}

export interface CommunityFieldworkEntry {
  id: string;
  studentId: string;
  researchProjectId?: string;
  title: string;
  locationContext: string;
  observationNotes: string;
  safetyPlan: string;
  guardianApproved: boolean;
  educatorApproved: boolean;
  approvedByUid?: string;
  createdAt: string;
}

export interface PracticalAssessment {
  id: string;
  studentId: string;
  skillName: string;
  taskTitle: string;
  criterionScores: { criterion: string; score: number; maxScore: number }[];
  totalPct: number;
  assessorUid: string;
  assessorName: string;
  assessorNotes: string;
  createdAt: string;
}

export interface WorkExposureLog {
  id: string;
  studentId: string;
  organizationName: string;
  roleShadowed: string;
  exposureType: 'job_shadow' | 'internship' | 'industry_visit' | 'career_talk';
  hoursLogged: number;
  reflectionNotes: string;
  supervisorName: string;
  verifiedByEducator: boolean;
  dateCompleted: string;
  createdAt: string;
}

export interface PracticeStudioBundle {
  mathSessions: MathWorkspaceSession[];
  readingAttempts: ReadingLabAttempt[];
  writingDrafts: WritingLabDraft[];
  scientificRuns: ScientificLabRun[];
  realWorldProblems: RealWorldProblem[];
  pblProjects: PblProject[];
  innovationLogs: InnovationLogEntry[];
  simulations: DigitalSimulationRun[];
  entrepreneurshipPlans: EntrepreneurshipPlan[];
  financialRuns: FinancialLiteracyRun[];
  researchProjects: ResearchProject[];
  fieldworkEntries: CommunityFieldworkEntry[];
  practicalAssessments: PracticalAssessment[];
  workExposureLogs: WorkExposureLog[];
}

// --- PHASE 3: OPPORTUNITIES & FUTURE PREPARATION (F31-F40) ---

export interface VerifiedOpportunity {
  id: string;
  kind: 'scholarship' | 'institution' | 'competition';
  title: string;
  provider: string;
  country: string;
  curriculumFit: string[];
  levelOrTrack: string;
  deadlineOrWindow: string;
  estimatedCostOrAward: string;
  entryRequirements: string;
  careerOutcomes: string[];
  officialUrl: string;
  verificationDate: string;
  sourceVerified: boolean;
}

export interface OpportunityApplication {
  id: string;
  studentId: string;
  opportunityId: string;
  opportunityTitle: string;
  kind: 'scholarship' | 'institution' | 'competition';
  status: 'saved' | 'in_progress' | 'submitted' | 'awarded';
  readinessNotes: string;
  targetDate: string;
  updatedAt: string;
}

export interface CareerRealityProfile {
  id: string;
  careerTitle: string;
  sector: string;
  dailyTasks: string[];
  requiredCompetencies: string[];
  entryQualifications: string;
  compensationRangeKes: string;
  salarySourceNote: string;
  outlookSummary: string;
  verifiedDate: string;
}

export interface CareerDayRun {
  id: string;
  studentId: string;
  careerProfileId: string;
  careerTitle: string;
  scenarioPrompt: string;
  chosenAction: string;
  reasoningNotes: string;
  advisoryFeedback: string;
  createdAt: string;
}

export interface FuturePathwayScenario {
  id: string;
  studentId: string;
  scenarioName: string;
  primaryRoute: string;
  backupRoute: string;
  estimatedTotalCostKes: number;
  durationYears: number;
  keyAssumptions: string[];
  contingencyPlan: string;
  createdAt: string;
}

export interface ApprenticeshipListing {
  id: string;
  title: string;
  organization: string;
  sector: string;
  location: string;
  stipendKes: string;
  minAgeYears: number;
  safeguardingVerified: boolean;
  institutionId: string;
  deadlineDate: string;
  description: string;
  createdAt: string;
}

export interface ApprenticeshipApplication {
  id: string;
  listingId: string;
  listingTitle: string;
  studentId: string;
  motivationNote: string;
  guardianApproved: boolean;
  institutionApproved: boolean;
  status: 'pending_guardian' | 'pending_institution' | 'approved' | 'declined';
  createdAt: string;
}

export interface VerifiedMentor {
  id: string;
  fullName: string;
  profession: string;
  sector: string;
  bio: string;
  institutionId: string;
  safeguardingCleared: boolean;
  availableTopics: string[];
}

export interface MentorConnection {
  id: string;
  mentorId: string;
  mentorName: string;
  studentId: string;
  goalTopic: string;
  guardianApproved: boolean;
  status: 'pending_guardian' | 'active' | 'completed';
  createdAt: string;
}

export interface OpportunitiesBundle {
  opportunities: VerifiedOpportunity[];
  applications: OpportunityApplication[];
  careerProfiles: CareerRealityProfile[];
  careerDayRuns: CareerDayRun[];
  pathwayScenarios: FuturePathwayScenario[];
  apprenticeships: ApprenticeshipListing[];
  apprenticeshipApplications: ApprenticeshipApplication[];
  mentors: VerifiedMentor[];
  mentorConnections: MentorConnection[];
}

// --- PHASE 4: COLLABORATION, ACCESSIBILITY & INCLUSION (F41-F59) ---

export interface CollabDocRevision {
  id: string;
  docId: string;
  editorUid: string;
  editorName: string;
  summary: string;
  charDelta: number;
  createdAt: string;
}

export interface CollabDocument {
  id: string;
  circleId: string;
  title: string;
  contentMarkdown: string;
  version: number;
  lastEditedByName: string;
  updatedAt: string;
  revisions: CollabDocRevision[];
}

export interface DiscussionReply {
  id: string;
  discussionId: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  body: string;
  isAcceptedAnswer: boolean;
  reportedFlag: boolean;
  createdAt: string;
}

export interface AcademicDiscussion {
  id: string;
  subject: string;
  title: string;
  questionBody: string;
  authorUid: string;
  authorName: string;
  reportedCount: number;
  replies: DiscussionReply[];
  createdAt: string;
}

export interface PeerExplanation {
  id: string;
  subject: string;
  conceptTitle: string;
  explanationText: string;
  authorUid: string;
  authorName: string;
  verifiedByEducator: boolean;
  verifiedByUid?: string;
  helpfulCount: number;
  createdAt: string;
}

export interface StudentPublication {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  abstractText: string;
  bodyMarkdown: string;
  citations: string[];
  reviewStatus: 'submitted' | 'revisions_requested' | 'published';
  reviewerNotes: string;
  reviewedByUid?: string;
  createdAt: string;
}

export interface DebateSession {
  id: string;
  motion: string;
  stance: 'for' | 'against';
  openingStatement: string;
  rebuttalPoints: string;
  counterargumentResponse: string;
  rubricFeedback: string;
  studentId: string;
  createdAt: string;
}

export interface CrossSchoolProject {
  id: string;
  title: string;
  theme: string;
  hostInstitutionId: string;
  hostInstitutionName: string;
  participatingInstitutions: string[];
  guardianConsentRequired: boolean;
  status: 'open' | 'active' | 'completed';
  createdAt: string;
}

export interface InterestCommunity {
  id: string;
  name: string;
  interestCategory: string;
  description: string;
  moderationLevel: 'educator_moderated' | 'admin_verified';
  memberCount: number;
  joined: boolean;
}

export interface EducationalEvent {
  id: string;
  title: string;
  organizerName: string;
  institutionId: string;
  eventDate: string;
  eventMode: 'in_person' | 'virtual' | 'hybrid';
  description: string;
  requiresGuardianRsvp: boolean;
  rsvpStatus?: 'pending_guardian' | 'confirmed' | 'declined';
}

export interface StudentRepresentationEntry {
  id: string;
  institutionId: string;
  category: 'curriculum' | 'facilities' | 'wellbeing' | 'equity' | 'technology';
  title: string;
  feedbackBody: string;
  isAnonymous: boolean;
  authorDisplay: string;
  status: 'submitted' | 'under_review' | 'addressed';
  adminResponse: string;
  createdAt: string;
}

export interface AccessibilityPreferences {
  studentId: string;
  fontScale: number;
  reducedMotion: boolean;
  lowBandwidthMode: boolean;
  ttsRate: number;
  preferredTtsVoice: string;
  highContrast: boolean;
  dyslexiaFont: boolean;
  updatedAt: string;
}

export interface ContentTranslationRecord {
  id: string;
  studentId: string;
  sourceText: string;
  targetLanguage: SupportedLanguage;
  translatedText: string;
  createdAt: string;
}

export interface ResourceAccessibilityAudit {
  resourceId: string;
  hasAltTextCheck: boolean;
  headingStructureOk: boolean;
  readabilitySummary: string;
  multimodalFormats: string[];
  isOpenOerFree: boolean;
  estimatedCostKes: number;
  issuesFound: string[];
}

export interface CommunityAndEquityBundle {
  collabDocs: CollabDocument[];
  discussions: AcademicDiscussion[];
  peerExplanations: PeerExplanation[];
  publications: StudentPublication[];
  debates: DebateSession[];
  crossSchoolProjects: CrossSchoolProject[];
  interestCommunities: InterestCommunity[];
  events: EducationalEvent[];
  representationEntries: StudentRepresentationEntry[];
  accessibilityPrefs: AccessibilityPreferences;
  translations: ContentTranslationRecord[];
}

// --- PHASE 5: CLASSROOM & INSTITUTIONAL INTELLIGENCE (F19, F60-F70) ---

export interface CurriculumOutcome {
  id: string;
  curriculum: CurriculumSystem;
  subject: string;
  gradeBand: string;
  outcomeCode: string;
  description: string;
  covered: boolean;
  evidenceNote: string;
}

export interface LessonVersion {
  id: string;
  title: string;
  subject: string;
  curriculum: CurriculumSystem;
  versionNumber: number;
  status: 'draft' | 'published';
  sourceOrigin: 'educator_authored' | 'ai_assisted_reviewed';
  contentMarkdown: string;
  authorName: string;
  updatedAt: string;
}

export interface AssessmentRubric {
  id: string;
  title: string;
  subject: string;
  criteria: { name: string; weightPct: number; descriptor: string }[];
  createdByName: string;
  createdAt: string;
}

export interface ClassAssignment {
  id: string;
  title: string;
  subject: string;
  curriculum: CurriculumSystem;
  dueDate: string;
  rubricId?: string;
  instructions: string;
  teacherName: string;
  submissionCount: number;
  mySubmission?: AssignmentSubmission;
  createdAt: string;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  submissionText: string;
  extensionRequestedUntil?: string;
  scorePct?: number;
  rubricBreakdownJson?: Record<string, number>;
  educatorFeedback: string;
  status: 'submitted' | 'extension_requested' | 'graded';
  submittedAt: string;
}

export interface LivePollSession {
  id: string;
  questionPrompt: string;
  options: string[];
  isActive: boolean;
  createdByName: string;
  tallies: number[];
  totalResponses: number;
  createdAt: string;
}

export interface TeachingExperiment {
  id: string;
  title: string;
  hypothesis: string;
  strategyUsed: string;
  cohortObservation: string;
  confoundingFactors: string;
  conclusion: string;
  educatorName: string;
  createdAt: string;
}

export interface LearningDifficultyAlert {
  id: string;
  studentId: string;
  studentName: string;
  subject: string;
  patternSummary: string;
  evidenceCount: number;
  interventionStatus: 'open' | 'educator_reviewing' | 'supported';
  educatorActionNote: string;
  createdAt: string;
}

export interface SchoolResourceItem {
  id: string;
  institutionId: string;
  itemName: string;
  category: 'lab_kit' | 'textbook_set' | 'device_cart' | 'library_room';
  quantityTotal: number;
  quantityAvailable: number;
  locationNote: string;
}

export interface SchoolResourceBooking {
  id: string;
  resourceId: string;
  resourceName: string;
  bookedByName: string;
  bookingDate: string;
  purpose: string;
  status: 'reserved' | 'completed' | 'cancelled';
}

export interface InstitutionalProgramme {
  id: string;
  institutionId: string;
  programmeName: string;
  objective: string;
  participantsCount: number;
  outcomeSummary: string;
  status: 'active' | 'completed';
  updatedAt: string;
}

export interface TeacherCpdRecord {
  id: string;
  teacherUid: string;
  teacherName: string;
  institutionId: string;
  workshopTitle: string;
  hoursCompleted: number;
  reflectionNotes: string;
  verifiedByAdmin: boolean;
  completedDate: string;
}

export interface ClassKnowledgeGapSummary {
  topicKey: string;
  topicTitle: string;
  subject: string;
  studentsTested: number;
  gapCount: number;
  avgConfidenceAccuracyPct: number;
}

export interface EquityInsightsSummary {
  totalStudents: number;
  lowBandwidthAdoptionCount: number;
  missingAccommodationsCount: number;
  resourceAvailabilityGapSubjects: string[];
  curriculumCoveragePct: number;
}

export interface InstitutionalSuiteBundle {
  outcomes: CurriculumOutcome[];
  lessons: LessonVersion[];
  rubrics: AssessmentRubric[];
  assignments: ClassAssignment[];
  livePolls: LivePollSession[];
  teachingExperiments: TeachingExperiment[];
  difficultyAlerts: LearningDifficultyAlert[];
  classKnowledgeGaps: ClassKnowledgeGapSummary[];
  schoolResources: SchoolResourceItem[];
  resourceBookings: SchoolResourceBooking[];
  programmes: InstitutionalProgramme[];
  cpdRecords: TeacherCpdRecord[];
  equityInsights: EquityInsightsSummary;
}

// --- PHASE 6: MEASUREMENT & PERSONAL DEVELOPMENT (F15, F16, F18, F20, F71-F90) ---

export interface CognitivePuzzleRun {
  id: string;
  studentId: string;
  puzzleType: 'pattern' | 'spatial' | 'numerical' | 'logical';
  difficulty: 'foundational' | 'intermediate' | 'advanced';
  prompt: string;
  isCorrect: boolean;
  strategyNote: string;
  createdAt: string;
}

export interface TransferAssessment {
  id: string;
  studentId: string;
  sourceConcept: string;
  newContextScenario: string;
  studentResponse: string;
  transferScorePct: number;
  feedback: string;
  createdAt: string;
}

export interface LearningExperiment {
  id: string;
  studentId: string;
  title: string;
  methodA: string;
  methodB: string;
  metricTracked: string;
  resultSummary: string;
  status: 'active' | 'concluded';
  createdAt: string;
}

export interface RecommendationFeedback {
  id: string;
  studentId: string;
  recommendationId: string;
  recommendationTitle: string;
  evidenceSummary: string;
  rating: 'useful' | 'not_useful';
  comment: string;
  createdAt: string;
}

export interface PersonalChallenge {
  id: string;
  studentId: string;
  title: string;
  targetDays: number;
  completedDays: number;
  reflectionPrompt: string;
  latestReflection: string;
  status: 'active' | 'completed';
  createdAt: string;
}

export interface CuriosityBrief {
  id: string;
  title: string;
  fieldsConnected: string[];
  hookQuestion: string;
  explorationSummary: string;
  savedToLibrary?: boolean;
}

export interface DecisionJournalEntry {
  id: string;
  studentId: string;
  decisionTitle: string;
  optionsConsidered: string;
  expectedOutcome: string;
  hindsightReflection: string;
  createdAt: string;
}

export interface ValuesReflection {
  id: string;
  studentId: string;
  coreValues: string[];
  motivationReflection: string;
  communityImpactGoal: string;
  createdAt: string;
}

export interface CitizenshipMediaRun {
  id: string;
  studentId: string;
  labKind: 'digital_citizenship' | 'media_literacy';
  scenarioKey: string;
  scenarioTitle: string;
  learnerAnalysis: string;
  scorePct: number;
  keyTakeaway: string;
  createdAt: string;
}

export interface IndependentProject {
  id: string;
  studentId: string;
  title: string;
  passionTopic: string;
  milestones: { label: string; done: boolean }[];
  reflectionNotes: string;
  createdAt: string;
}

export interface StudyStrategyGuide {
  id: string;
  name: string;
  evidenceRating: string;
  bestFor: string;
  howToApply: string;
}

export interface TimelineEventItem {
  id: string;
  kind: 'academic' | 'extracurricular' | 'portfolio' | 'diagnostic' | 'error_journal' | 'pbl' | 'milestone';
  title: string;
  subtitle: string;
  occurredAt: string;
  verified: boolean;
}

export interface ExamReadinessTopic {
  topicKey: string;
  topicTitle: string;
  subject: string;
  readinessPct: number;
  uncertaintyLabel: 'High Confidence Evidence' | 'Moderate Evidence' | 'Limited Data';
  recommendedAction: string;
}

export interface SkillReliabilitySummary {
  skillName: string;
  proficiency: SkillProficiency;
  reliabilityIndexPct: number;
  evidenceSources: string[];
}

export interface EvidenceGraphNode {
  id: string;
  label: string;
  nodeType: 'competency' | 'artifact' | 'assessment' | 'note';
  verified: boolean;
  linkedIds: string[];
}

export interface GrowthAndMasteryBundle {
  timeline: TimelineEventItem[];
  examReadiness: ExamReadinessTopic[];
  skillReliability: SkillReliabilitySummary[];
  evidenceGraph: EvidenceGraphNode[];
  cognitiveRuns: CognitivePuzzleRun[];
  transferAssessments: TransferAssessment[];
  learningExperiments: LearningExperiment[];
  recommendationFeedback: RecommendationFeedback[];
  personalChallenges: PersonalChallenge[];
  curiosityBriefs: CuriosityBrief[];
  decisionJournal: DecisionJournalEntry[];
  valuesReflections: ValuesReflection[];
  citizenshipMediaRuns: CitizenshipMediaRun[];
  independentProjects: IndependentProject[];
  strategyLibrary: StudyStrategyGuide[];
  celebrationPrivacyPublic: boolean;
}

// --- PHASE 7: PLATFORM ECOSYSTEM & DEVELOPER CONSOLE (F91-F100) ---

export interface MarketplaceListing {
  id: string;
  resourceId?: string;
  title: string;
  authorName: string;
  institutionName: string;
  licenseType: 'open_educational_resource' | 'institutional_share' | 'commercial_pending_gateway';
  priceKes: number;
  versionTag: string;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  moderatorNote: string;
  createdAt: string;
}

export interface InstitutionalIntegrationConfig {
  id: string;
  institutionId: string;
  institutionName: string;
  providerType: 'lti_1_3' | 'canvas_lms' | 'moodle' | 'google_classroom' | 'custom_sis_webhook';
  endpointUrl: string;
  status: 'unconfigured_needs_credentials' | 'sandbox_validated' | 'disabled';
  lastValidatedAt?: string;
  setupInstructions: string;
}

export interface DeveloperApiKeySummary {
  id: string;
  label: string;
  keyPrefix: string;
  scopes: string[];
  status: 'active' | 'revoked';
  lastUsedAt?: string;
  createdAt: string;
}

export interface FeatureFlagConfig {
  flagKey: string;
  description: string;
  enabled: boolean;
  rolloutPercentage: number;
  targetInstitutions: string[];
  updatedAt: string;
}

export interface AbExperimentConfig {
  id: string;
  experimentKey: string;
  title: string;
  linkedFlagKey: string;
  variantA: string;
  variantB: string;
  variantACount: number;
  variantBCount: number;
  ethicalGuardrailNote: string;
  status: 'draft' | 'running' | 'paused' | 'concluded';
  createdAt: string;
}

export interface SystemIncident {
  id: string;
  title: string;
  severity: 'minor' | 'major' | 'critical';
  status: 'investigating' | 'identified' | 'monitoring' | 'resolved';
  publicSummary: string;
  internalNotes: string;
  openedAt: string;
  resolvedAt?: string;
}

export interface ResearchHypothesis {
  id: string;
  title: string;
  hypothesisStatement: string;
  stage: 'proposed' | 'observing' | 'validated' | 'archived';
  linkedRoadmapVotes: number;
  findingsSummary: string;
  updatedAt: string;
}

export interface DataQualitySnapshot {
  checkedAt: string;
  sqliteIntegrity: string;
  totalStudents: number;
  studentsMissingConsent: number;
  unverifiedEducators: number;
  orphanRecordsCount: number;
  duplicateEmailCount: number;
}

export interface PlatformAnalyticsSnapshot {
  totalUsers: number;
  totalStudents: number;
  totalAcademics: number;
  totalLearningArtifacts: number;
  activeInstitutions: number;
  roleBreakdown: Record<string, number>;
  dailySignupsLast7Days: { date: string; count: number }[];
}

export interface AccountLifecycleSummary {
  activeAccounts: number;
  suspendedAccounts: number;
  softDeletedAccounts: number;
  pendingResetsCount: number;
}

export interface DeveloperEcosystemBundle {
  marketplaceListings: MarketplaceListing[];
  integrations: InstitutionalIntegrationConfig[];
  apiKeys: DeveloperApiKeySummary[];
  featureFlags: FeatureFlagConfig[];
  experiments: AbExperimentConfig[];
  incidents: SystemIncident[];
  hypotheses: ResearchHypothesis[];
  dataQuality: DataQualitySnapshot;
  analytics: PlatformAnalyticsSnapshot;
  lifecycle: AccountLifecycleSummary;
}

// --- CROSS-PLATFORM APPS, DOWNLOAD CENTRE & RELEASE MANAGEMENT ---

export type AppPlatform = 'android' | 'windows';

export type ReleaseChannel = 'stable' | 'beta' | 'developer';

export type SignatureStatus = 'unsigned' | 'debug_signed' | 'release_signed';

export type AppPackageType =
  | 'apk'
  | 'aab'
  | 'nsis-installer'
  | 'portable-exe'
  | 'web-launcher-legacy';

export interface AppReleaseNotes {
  features: string[];
  improvements: string[];
  bugFixes: string[];
  securityUpdates: string[];
  knownIssues: string[];
}

export interface AppReleaseRecord {
  id: string;
  platform: AppPlatform;
  version: string;
  versionCode: number;
  channel: ReleaseChannel;
  architecture: string;
  packageType: AppPackageType;
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string;
  minOsVersion: string;
  releaseNotes: AppReleaseNotes;
  signedStatus: SignatureStatus;
  signerSubject: string;
  artifactVerified: boolean;
  deprecated: boolean;
  minSupportedVersion: string;
  downloadCount: number;
  publishedAt: string;
  updatedAt: string;
}

export interface ReleaseCheckUpdateResponse {
  platform: AppPlatform;
  channel: ReleaseChannel;
  currentVersion: string;
  updateAvailable: boolean;
  forceUpdate: boolean;
  minSupportedVersion: string;
  latestRelease: AppReleaseRecord | null;
}

export interface DiskArtifactDiagnostic {
  platform: AppPlatform;
  relativePath: string;
  filename: string;
  exists: boolean;
  verified: boolean;
  sizeBytes: number;
  sha256: string;
  signedStatus: SignatureStatus;
  signerSubject: string;
  architecture: string;
  packageType: AppPackageType;
  detailNote: string;
}

export interface VersionDistributionRow {
  platform: AppPlatform;
  appVersion: string;
  channel: ReleaseChannel;
  installations: number;
  lastSeenAt: string;
}

export interface DeveloperReleaseDashboardData {
  releases: AppReleaseRecord[];
  diskArtifacts: DiskArtifactDiagnostic[];
  versionDistribution: VersionDistributionRow[];
  totalDownloads: number;
  activeChannels: ReleaseChannel[];
}

// --- PROWESSIFY INTELLIGENCE TYPES ---

export type IntelligenceExecutionMode =
  | 'open_weight_http'
  | 'hosted_gemini_api'
  | 'local_deterministic_hybrid'
  | 'test_adapter';

export type InferenceProviderKind =
  | 'vllm'
  | 'tgi'
  | 'ollama'
  | 'llamacpp'
  | 'gemini_hosted'
  | 'local_hybrid'
  | 'test_adapter';

export type CognitiveDomain =
  | 'mathematical_reasoning'
  | 'critical_thinking'
  | 'problem_solving'
  | 'reading_comprehension'
  | 'writing'
  | 'scientific_reasoning'
  | 'argument_construction'
  | 'evidence_evaluation'
  | 'conceptual_understanding'
  | 'application';

export type ReasoningClassification =
  | 'correct_valid_reasoning'
  | 'correct_flawed_or_lucky'
  | 'incorrect_partial_valid'
  | 'conceptual_misconception'
  | 'arithmetic_or_execution_slip'
  | 'valid_alternative_method';

export interface OptionalIntelligenceServiceState {
  configured: boolean;
  enabled: boolean;
  status: 'configured' | 'disabled' | 'invalid_url';
  mode?: string;
  modelId: string;
  contract?: string;
  message: string;
}

export interface IntelligenceStatusSummary {
  executionMode: IntelligenceExecutionMode;
  provider: InferenceProviderKind;
  inferenceConfigured: boolean;
  hostedAiConfigured?: boolean;
  hostedModelId?: string;
  sttConfigured: boolean;
  embeddingsConfigured: boolean;
  activeModelId: string;
  edgeModelId: string;
  circuitBreakerOpen: boolean;
  consecutiveFailures: number;
  lastError: string;
  optionalServices?: {
    inference: OptionalIntelligenceServiceState;
    embeddings: OptionalIntelligenceServiceState;
    stt: OptionalIntelligenceServiceState;
  };
}

export interface CurriculumFactSnippet {
  chunkId: string;
  documentId: string;
  title: string;
  curriculum: CurriculumSystem | 'General';
  subject: string;
  topicKey: string;
  gradeBand: string;
  sourceUrl: string;
  license: string;
  verified: boolean;
  score: number;
  snippet: string;
  label: '[Retrieved Curriculum Fact]';
}

export interface BktKnowledgeState {
  studentId: string;
  topicKey: string;
  subject: string;
  curriculum: string;
  pKnow: number;
  pTransit: number;
  pSlip: number;
  pGuess: number;
  halfLifeDays: number;
  retentionEstimate: number;
  attemptsCount: number;
  masteryLabel: 'Insufficient Evidence' | 'Emerging' | 'Developing' | 'Proficient' | 'Mastered';
  evidenceSources: string[];
  updatedAt: string;
}

export interface PrerequisiteGap {
  targetTopic: string;
  missingOrWeakPrereq: string;
  prereqLabel: string;
  prereqMastery: number | null;
  reason: string;
}

export interface StudentKnowledgeSnapshot {
  states: BktKnowledgeState[];
  prerequisiteGaps: PrerequisiteGap[];
  recommendedNextFocus: Array<{
    topicKey: string;
    subject: string;
    recommendedDifficulty: 'foundational' | 'standard' | 'challenging';
    rationale: string;
  }>;
  dataSufficiencyNote: string;
}

export interface ReasoningEvaluationRecord {
  id: string;
  studentId: string;
  domain: CognitiveDomain;
  promptOrTask: string;
  studentWork: string;
  answerStatus: 'correct' | 'partially_correct' | 'incorrect' | 'unverified';
  reasoningClassification: ReasoningClassification;
  masteryScore: number;
  confidence: number;
  strengths: string[];
  gapsAndMisconceptions: string[];
  nextLearningRecommendation: string;
  evidenceCitations: string[];
  aiGenerated: boolean;
  executionMode: IntelligenceExecutionMode;
  modelVersion: string;
  limitationNote?: string;
  challengeStatus: 'none' | 'challenged' | 'upheld' | 'overridden';
  challengeReason?: string;
  educatorOverride?: {
    overrideClassification?: ReasoningClassification;
    overrideMasteryScore?: number;
    reviewerNotes?: string;
    reviewedByUid?: string;
    reviewedAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface OfflineEdgeRuntimeTarget {
  platform: 'android_capacitor' | 'windows_electron' | 'web_pwa';
  engine: string;
  recommendedModel: string;
  quantization: string;
  approxDownloadMb: number;
  minRamGb: number;
  localEndpointDefault: string;
  offlineCapabilities: string[];
}

export interface OfflineEdgeManifest {
  edgeRuntimeTargets: OfflineEdgeRuntimeTarget[];
  supportedFeaturesWithoutInternet: string[];
  featuresRequiringServerSync: string[];
}

export interface OfflineCurriculumPack {
  generatedAt: string;
  curriculumFilter: string;
  manifest: OfflineEdgeManifest;
  kbSnippets: Array<{
    documentId: string;
    curriculum: string;
    subject: string;
    topicKey: string;
    title: string;
    content: string;
  }>;
  knowledgeStates: BktKnowledgeState[];
  recommendedNextFocus: StudentKnowledgeSnapshot['recommendedNextFocus'];
}

export interface EducatorClassAnalytics {
  institutionId: string;
  studentsCount: number;
  evaluationsAnalyzed: number;
  misconceptionClusters: Array<{
    classification: string;
    domain: string;
    count: number;
    sampleMisconception: string;
    suggestedIntervention: string;
  }>;
  differentiatedGroups: Array<{
    groupName: string;
    criterion: string;
    studentCount: number;
    recommendedInstruction: string;
    aiGenerated: true;
  }>;
  advisoryNotice: string;
}

export interface RegisteredAiModel {
  id: string;
  family: string;
  version: string;
  parameterCount: string;
  tier: 'edge' | 'fast' | 'mid' | 'primary' | 'auxiliary';
  provider: InferenceProviderKind;
  license: string;
  status: 'registered' | 'staged' | 'active' | 'canary' | 'archived';
  canaryPct: number;
  deploymentRole: string;
  config: Record<string, unknown>;
  evalSummary: Record<string, unknown>;
  updatedAt: string;
}

export interface RegisteredDataset {
  id: string;
  name: string;
  category: string;
  sourceUrl: string;
  license: string;
  complianceClass: 'training_eligible_commercial' | 'rag_reference_noncommercial_only' | 'excluded';
  commercialTrainingAllowed: boolean;
  attributionRequired: boolean;
  splitPolicy: string;
  version: string;
  status: 'pending' | 'curated' | 'approved' | 'quarantined';
  recordCount: number;
  trainCount: number;
  evalCount: number;
  qualityScore: number;
  provenance: Record<string, unknown>;
  updatedAt: string;
}

export interface TrainingJobRecord {
  id: string;
  baseModel: string;
  method: 'sft' | 'lora' | 'qlora' | 'dpo';
  datasetVersion: string;
  hyperparams: Record<string, unknown>;
  status: 'queued' | 'ready_for_gpu' | 'completed' | 'failed' | 'promoted';
  baselineMetrics: Record<string, unknown>;
  evalMetrics: Record<string, unknown>;
  promotedModelId: string;
  notes: string;
  createdAt: string;
}

export interface EvalRunRecord {
  id: string;
  modelVersion: string;
  suiteName: string;
  overallScorePct: number;
  reasoningPct: number;
  pedagogicalPct: number;
  hallucinationRatePct: number;
  calibrationError: number;
  adversarialPassPct: number;
  gatePassed: boolean;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface DeploymentRuntimeConfig {
  provider: InferenceProviderKind;
  inferenceUrl: string;
  sttUrl: string;
  embeddingsUrl: string;
  defaultModelId: string;
  edgeModelId: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  circuitBreakerFailureThreshold: number;
  circuitBreakerCooldownMs: number;
  enablePromptInjectionGuard: boolean;
  enableClinicalGuard: boolean;
  updatedAt?: string;
}

export interface ServiceHealthProbeResult {
  configured: boolean;
  enabled: boolean;
  reachable: boolean;
  status: 'healthy' | 'unreachable' | 'disabled';
  endpoint: string;
  latencyMs: number;
  detail: string;
}

export interface EnvironmentValidationReportSummary {
  productionMode: boolean;
  requiredProductionSecrets: {
    sessionSigningKey: { ready: boolean; source: 'env' | 'runtime_file' | 'test_ephemeral' };
    totpEncryption: { ready: boolean; source: 'env' | 'runtime_file' | 'test_ephemeral' };
    previousTotpEncryption: { configured: boolean; status: 'active_rotation' | 'unset' };
  };
  optionalRecoverySecret: {
    developerRecoveryToken: {
      configured: boolean;
      source: 'env' | 'runtime_file' | 'unset';
      status: 'configured' | 'not_configured';
      message: string;
    };
  };
  optionalServices: {
    inferenceService: {
      envVar: 'PROWESSIFY_INFERENCE_URL';
      configured: boolean;
      enabled: boolean;
      status: 'configured' | 'disabled' | 'invalid_url';
      message: string;
    };
    embeddingsService: {
      envVar: 'PROWESSIFY_EMBEDDINGS_URL';
      configured: boolean;
      enabled: boolean;
      status: 'configured' | 'disabled' | 'invalid_url';
      message: string;
    };
    sttService: {
      envVar: 'PROWESSIFY_STT_URL';
      configured: boolean;
      enabled: boolean;
      status: 'configured' | 'disabled' | 'invalid_url';
      message: string;
    };
  };
  warnings: string[];
}

export interface DeveloperAiOverview {
  inferenceStatus: IntelligenceStatusSummary;
  deployment: DeploymentRuntimeConfig;
  optionalServices?: IntelligenceStatusSummary['optionalServices'];
  environmentValidation?: EnvironmentValidationReportSummary;
  models: RegisteredAiModel[];
  datasets: RegisteredDataset[];
  trainingJobs: TrainingJobRecord[];
  evalRuns: EvalRunRecord[];
  kbDocsCount: number;
  edgeManifest: OfflineEdgeManifest;
  performance: {
    totalCalls: number;
    avgLatencyMs: number;
    totalTokensIn: number;
    totalTokensOut: number;
    totalCostUsd: number;
    errorCount: number;
    injectionFlags: number;
    localHybridCalls: number;
    moduleBreakdown: Array<{ module: string; calls: number; avgLatencyMs: number }>;
    recentLogs: Array<{
      id: string;
      task_type: string;
      module_routed: string;
      model_id: string;
      provider: string;
      offline_mode: number;
      prompt_injection_flagged: number;
      latency_ms: number;
      tokens_in: number;
      tokens_out: number;
      cost_estimate_usd: number;
      schema_valid: number;
      outcome: string;
      error_code: string;
      created_at: string;
    }>;
  };
}

export interface DesktopLocalInferenceProbe {
  ollamaAvailable: boolean;
  llamaCppAvailable: boolean;
  models: string[];
  probedAt: string;
}

declare global {
  interface Window {
    prowessifyDesktop?: {
      isDesktopApp: boolean;
      platform: string;
      probeLocalInference?: () => Promise<DesktopLocalInferenceProbe>;
    };
  }
}





