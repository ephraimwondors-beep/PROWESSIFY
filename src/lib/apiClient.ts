import { Capacitor } from '@capacitor/core';
import type {
  AcademicInsightsFocusLens,
  AcademicInsightsResponse,
  AcademicRecord,
  AccessibilityMode,
  AiDevelopmentReport,
  AiReportReviewStatus,
  AuditLog,
  AuthFunnelAnalyticsSummary,
  AuthProviderId,
  AuthSessionInfo,
  CalibrationSummary,
  CareerMilestone,
  CareerMilestoneCategory,
  CareerMilestoneStatus,
  CareerMilestoneTask,
  ChallengeCategory,
  ChallengeLeaderboardEntry,
  CommunicationMessage,
  ConceptComplexity,
  ConceptExplanation,
  ConfidenceLevel,
  ConsentStatus,
  CriticalThinkingSubmission,
  CurriculumSystem,
  DailyHabit,
  DevelopmentGoal,
  DiagnosticAttempt,
  ErrorCategory,
  ErrorJournalEntry,
  ErrorPatternSummary,
  ExtracurricularActivity,
  FirebaseConfigStatus,
  FocusSession,
  GeneratedQuestion,
  GeneratedQuestionType,
  GlobalChallenge,
  GoalStreakCheckin,
  GrowthNewsletter,
  HabitCategory,
  Institution,
  InterventionFeedback,
  KnowledgeNote,
  LearningLabsBundle,
  LearningPathSnapshot,
  LearningResource,
  LearningStudiosBundle,
  LearningStyleType,
  LinkedSwitchAccount,
  LoginHistoryEvent,
  MentorshipPostType,
  MentorshipStatus,
  NotificationPreferences,
  OnboardingProfileData,
  ParentalConsentRecord,
  PeerMentorshipPost,
  PortfolioItem,
  PrivacyPreferences,
  ProblemSolvingSubmission,
  QuestionAttempt,
  QuestionDifficulty,
  RetentionAnalytics,
  ReviewRating,
  SecurityAlertItem,
  SkillCategory,
  SkillProficiency,
  SpacedRepetitionCard,
  SpotlightCategory,
  StudentProfile,
  StudentSkill,
  StudentSpotlight,
  StudyCircle,
  SupportedLanguage,
  SystemConfig,
  TeacherLevel,
  ThemePreference,
  UserAccount,
  UserRole,
  VerificationStatus,
} from '../types/prowessify';
import { firebaseSignOutCurrentUser } from './firebase';

export const PLATFORM_OWNER_EMAIL = 'ephraimwondors@gmail.com';
const NATIVE_TOKEN_KEY = 'prowessify_native_session_v1';
const DEFAULT_NATIVE_API_BASE =
  'https://ais-pre-bzvugtfypn7pwjduxaozas-198353619895.europe-west2.run.app';

export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & { prowessifyDesktop?: { isDesktopApp?: boolean } };
  return Boolean(win.prowessifyDesktop?.isDesktopApp);
}

function isPackagedClient(): boolean {
  return Capacitor.isNativePlatform() || isDesktopApp();
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const configuredBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (configuredBase && /^https?:\/\/[^/\s]+/i.test(configuredBase)) {
    return `${configuredBase.replace(/\/+$/, '')}${normalizedPath}`;
  }
  if (isPackagedClient()) {
    return `${DEFAULT_NATIVE_API_BASE}${normalizedPath}`;
  }
  return normalizedPath;
}

function readInitialNativeToken(): string | null {
  try {
    if (isPackagedClient() && typeof window !== 'undefined') {
      return window.localStorage.getItem(NATIVE_TOKEN_KEY);
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

// In-memory session token on web; persisted locally inside packaged Android/Windows shells
let inMemoryToken: string | null = readInitialNativeToken();

export function setClientSessionToken(token: string | null) {
  inMemoryToken = token;
  try {
    if (isPackagedClient() && typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(NATIVE_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(NATIVE_TOKEN_KEY);
      }
    }
  } catch {
    // ignore storage access issues
  }
}

export function getClientSessionHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'prowessify',
    ...extra,
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(resolveApiUrl(url), {
    credentials: 'include',
    ...init,
    headers: getClientSessionHeaders(init?.headers as Record<string, string> | undefined),
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  let jsonValid = false;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
      jsonValid = true;
    } catch {
      parsed = { error: text };
    }
  }
  if (!res.ok) {
    const code = typeof parsed.code === 'string' ? parsed.code : undefined;
    const isAuthAttemptRoute =
      url.startsWith('/api/auth/login') ||
      url.startsWith('/api/auth/register') ||
      url.startsWith('/api/auth/guest') ||
      url.startsWith('/api/auth/firebase/exchange') ||
      url.startsWith('/api/developer/login') ||
      url.startsWith('/api/developer/bootstrap');
    if (
      !isAuthAttemptRoute &&
      (res.status === 401 || code === 'ACCOUNT_SUSPENDED' || code === 'ACCOUNT_DISABLED')
    ) {
      setClientSessionToken(null);
    }
    const errMsg =
      typeof parsed.error === 'string' && parsed.error && !parsed.error.trimStart().startsWith('<')
        ? parsed.error
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status, code);
  }
  if (text && !jsonValid) {
    throw new ApiError('Server returned a non-JSON API response.', res.status);
  }
  return parsed as T;
}

export interface RegisterAccountInput {
  category: 'student' | 'parent' | 'teacher' | 'school_admin' | 'stakeholder';
  firstName?: string;
  lastName?: string;
  displayName: string;
  email: string;
  password: string;
  language: SupportedLanguage;
  accessibilityMode: AccessibilityMode;
  country: string;
  phone?: string;
  dateOfBirth?: string;
  institutionId?: string;
  institutionName?: string;
  educationalLevel?: string;
  classGrade?: string;
  studentIdNumber?: string;
  curriculum?: CurriculumSystem;
  learningStyle?: LearningStyleType;
  linkedStudentHint?: string;
  linkCode?: string;
  teachingSubjects?: string;
  qualifications?: string;
  teacherLevel?: TeacherLevel;
  adminPosition?: string;
  schoolRegistrationCode?: string;
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
}

export async function fetchSystemHealth(): Promise<{
  status: string;
  maintenanceMode?: boolean;
}> {
  return apiFetch('/api/health', { method: 'GET' });
}

export interface PublicImpactMetrics {
  activeStudents: number;
  partnerInstitutions: number;
  verifiedArtifacts: number;
}

export async function fetchPublicImpact(): Promise<PublicImpactMetrics> {
  return apiFetch<PublicImpactMetrics>('/api/public/impact', { method: 'GET' });
}

export interface RoadmapVotesResponse {
  counts: Record<string, number>;
  userVotes: string[];
}

export async function fetchRoadmapVotes(voterId: string): Promise<RoadmapVotesResponse> {
  const qs = voterId ? `?voterId=${encodeURIComponent(voterId)}` : '';
  return apiFetch<RoadmapVotesResponse>(`/api/public/roadmap-votes${qs}`, { method: 'GET' });
}

export async function toggleRoadmapVote(
  milestoneKey: string,
  voterId: string
): Promise<{ milestoneKey: string; voted: boolean; count: number }> {
  return apiFetch('/api/public/roadmap-votes', {
    method: 'POST',
    body: JSON.stringify({ milestoneKey, voterId }),
  });
}

export async function fetchCurrentSession(): Promise<{
  user: UserAccount;
  mfaVerified: boolean;
} | null> {
  try {
    const data = await apiFetch<{ user?: UserAccount; mfaVerified?: boolean; token?: string }>(
      '/api/auth/me',
      { method: 'GET' }
    );
    if (!data?.user || typeof data.user.role !== 'string') {
      return null;
    }
    if (data.token) {
      setClientSessionToken(data.token);
    }
    return { user: data.user, mfaVerified: Boolean(data.mfaVerified) };
  } catch {
    return null;
  }
}

export async function registerWithEmail(payload: RegisterAccountInput): Promise<UserAccount> {
  const data = await apiFetch<{ user?: UserAccount; token?: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!data?.user || typeof data.user.role !== 'string') {
    throw new Error('Registration response did not include a valid user account.');
  }
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

export async function loginWithEmail(
  email: string,
  password: string,
  rememberMe = false
): Promise<UserAccount> {
  const data = await apiFetch<{ user?: UserAccount; token?: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, rememberMe }),
  });
  if (!data?.user || typeof data.user.role !== 'string') {
    throw new Error('Sign-in response did not include a valid user account.');
  }
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

export async function exchangeFirebaseToken(params: {
  idToken: string;
  rememberMe?: boolean;
  isRegistration?: boolean;
  category?: RegisterAccountInput['category'];
  firstName?: string;
  lastName?: string;
  displayName?: string;
  country?: string;
  phone?: string;
  language?: SupportedLanguage;
  accessibilityMode?: AccessibilityMode;
  themeMode?: ThemePreference;
  institutionId?: string;
  institutionName?: string;
  classGrade?: string;
  curriculum?: CurriculumSystem;
  learningStyle?: LearningStyleType;
  linkCode?: string;
  teachingSubjects?: string;
  adminPosition?: string;
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
}): Promise<{ user: UserAccount; isNewUser: boolean }> {
  const data = await apiFetch<{
    user?: UserAccount;
    token?: string;
    isNewUser?: boolean;
  }>('/api/auth/firebase/exchange', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!data?.user || typeof data.user.role !== 'string') {
    throw new Error('Firebase identity exchange did not return a valid PROWESSIFY account.');
  }
  if (data.token) setClientSessionToken(data.token);
  return { user: data.user, isNewUser: Boolean(data.isNewUser) };
}

export async function syncFirebaseVerification(idToken: string): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/sync-verification', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
  return data.user;
}

export async function linkAuthProvider(params: {
  idToken: string;
  providerId?: AuthProviderId;
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/providers/link', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.user;
}

export async function unlinkAuthProvider(providerId: AuthProviderId): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/providers/unlink', {
    method: 'POST',
    body: JSON.stringify({ providerId }),
  });
  return data.user;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
  } finally {
    await firebaseSignOutCurrentUser();
    setClientSessionToken(null);
  }
}

export async function requestPasswordReset(email: string): Promise<string> {
  const data = await apiFetch<{ message: string }>('/api/auth/reset-password-request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return data.message;
}

export async function updateUserPreferences(patch: {
  preferredLanguage?: SupportedLanguage;
  accessibilityMode?: AccessibilityMode;
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.user;
}

export async function updateUserProfileSettings(patch: {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  photoUrl?: string;
  country?: string;
  phone?: string;
  preferredLanguage?: SupportedLanguage;
  accessibilityMode?: AccessibilityMode;
  themeMode?: ThemePreference;
  notificationPrefs?: Partial<NotificationPreferences>;
  privacyPrefs?: Partial<PrivacyPreferences>;
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.user;
}

export async function saveOnboardingProgress(
  payload: Partial<OnboardingProfileData> & {
    completed?: boolean;
    skip?: boolean;
    category?: RegisterAccountInput['category'];
    classGrade?: string;
    curriculum?: CurriculumSystem;
    learningStyle?: LearningStyleType;
    country?: string;
    institutionId?: string;
    institutionName?: string;
    teachingSubjects?: string;
    adminPosition?: string;
    linkCode?: string;
  }
): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/onboarding', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount; token?: string }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

export async function reauthenticateSession(params: {
  password?: string;
  idToken?: string;
}): Promise<{ verified: boolean; method: string; reauthenticatedAt: string }> {
  return apiFetch('/api/auth/reauthenticate', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchSecurityCentre(): Promise<{
  user: UserAccount;
  activeSessions: AuthSessionInfo[];
  loginHistory: LoginHistoryEvent[];
  securityAlerts: SecurityAlertItem[];
  firebaseStatus: FirebaseConfigStatus;
}> {
  return apiFetch('/api/auth/security-centre', { method: 'GET' });
}

export async function revokeAuthSession(jti: string): Promise<{ ok: boolean; revokedCurrent: boolean }> {
  return apiFetch(`/api/auth/sessions/${encodeURIComponent(jti)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function revokeOtherAuthSessions(): Promise<{ ok: boolean; user: UserAccount }> {
  const data = await apiFetch<{ ok: boolean; token?: string; user: UserAccount }>(
    '/api/auth/sessions/revoke-others',
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  if (data.token) setClientSessionToken(data.token);
  return { ok: data.ok, user: data.user };
}

export async function fetchLinkedSwitchAccounts(): Promise<LinkedSwitchAccount[]> {
  const data = await apiFetch<{ accounts: LinkedSwitchAccount[] }>('/api/auth/linked-accounts', {
    method: 'GET',
  });
  return data.accounts || [];
}

export async function linkExistingSwitchAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: boolean; linkedUid: string }> {
  return apiFetch('/api/auth/linked-accounts', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function switchActiveAccount(targetUid: string): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount; token?: string }>('/api/auth/switch-account', {
    method: 'POST',
    body: JSON.stringify({ targetUid }),
  });
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

export async function requestAccountDeletion(): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/request-deletion', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return data.user;
}

export async function cancelAccountDeletion(): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>('/api/auth/cancel-deletion', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return data.user;
}

export async function exportMyAccountData(): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>('/api/auth/export-my-data', {
    method: 'GET',
  });
}

export async function deleteMyAccount(
  passwordOrParams: string | { password?: string; reauthIdToken?: string }
): Promise<{ ok: boolean }> {
  const payload =
    typeof passwordOrParams === 'string'
      ? { password: passwordOrParams }
      : passwordOrParams;
  const data = await apiFetch<{ ok: boolean }>('/api/auth/delete-account', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  await firebaseSignOutCurrentUser();
  setClientSessionToken(null);
  return data;
}

export async function fetchFirebaseConfigStatus(): Promise<FirebaseConfigStatus> {
  return apiFetch<FirebaseConfigStatus>('/api/auth/firebase/config-status', { method: 'GET' });
}

export async function recordAuthFunnelStage(
  stage: 'started' | 'role_selected' | 'submitted' | 'created' | 'email_verified' | 'onboarding_completed' | 'abandoned',
  providerId: AuthProviderId = 'password'
): Promise<void> {
  await apiFetch('/api/auth/funnel', {
    method: 'POST',
    body: JSON.stringify({ stage, providerId }),
  }).catch(() => undefined);
}

export interface GuestExploreShowcase {
  guestMode: boolean;
  notice: string;
  stats: {
    verifiedInstitutions: number;
    trackedProfiles: number;
    supportedCurricula: string[];
  };
  sampleLearner: {
    alias: string;
    gradeLevel: string;
    learningStyle: string;
    holisticIndices: { dimension: string; score: number }[];
    samplePathways: string[];
  };
  highlights: string[];
}

export async function fetchGuestExploreShowcase(): Promise<GuestExploreShowcase> {
  return apiFetch<GuestExploreShowcase>('/api/public/guest-explore', { method: 'GET' });
}

export async function enterGuestExplorer(): Promise<UserAccount> {
  const data = await apiFetch<{ user?: UserAccount; token?: string }>('/api/auth/guest', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!data?.user || typeof data.user.role !== 'string') {
    throw new Error('Unable to start Guest Explorer session.');
  }
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

// --- Institutions ---
export async function listInstitutions(): Promise<Institution[]> {
  const data = await apiFetch<{ institutions: Institution[] }>('/api/institutions', {
    method: 'GET',
  });
  return data.institutions;
}

export async function createInstitution(params: {
  name: string;
  type: Institution['type'];
  region: string;
  country?: string;
  schoolCode?: string;
  status?: Institution['status'];
}): Promise<Institution> {
  const data = await apiFetch<{ institution: Institution }>('/api/institutions', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.institution;
}

export async function updateInstitutionStructure(
  institutionId: string,
  updates: { departments?: string[]; classes?: string[] }
): Promise<Institution> {
  const data = await apiFetch<{ institution: Institution }>(
    `/api/institutions/${encodeURIComponent(institutionId)}/structure`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return data.institution;
}

export async function listInstitutionUsers(institutionId: string): Promise<UserAccount[]> {
  const data = await apiFetch<{ users: UserAccount[] }>(
    `/api/institutions/${encodeURIComponent(institutionId)}/users`,
    { method: 'GET' }
  );
  return data.users;
}

export async function updateInstitutionStaffMember(params: {
  targetUid: string;
  updates: {
    verificationStatus?: VerificationStatus;
    teacherLevel?: TeacherLevel;
    department?: string;
    assignedClass?: string;
  };
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>(
    `/api/institutions/staff/${encodeURIComponent(params.targetUid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(params.updates),
    }
  );
  return data.user;
}

// --- Students & Subcollections ---
export async function listAccessibleStudents(): Promise<StudentProfile[]> {
  const data = await apiFetch<{ students: StudentProfile[] }>('/api/students', {
    method: 'GET',
  });
  return data.students;
}

export async function createStudentProfile(params: {
  fullName: string;
  gradeLevel: string;
  curriculum: CurriculumSystem;
  learningStyle: LearningStyleType;
  institutionId?: string;
  institutionName?: string;
  bio?: string;
  interests?: string[];
  talents?: string[];
  accessibilityNeeds?: string[];
  parentalConsentVerified?: boolean;
  linkedTeacherUids?: string[];
  cohortTag?: string;
}): Promise<StudentProfile> {
  const data = await apiFetch<{ student: StudentProfile }>('/api/students', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.student;
}

export async function updateStudentProfile(
  studentId: string,
  updates: Partial<{
    curriculum: CurriculumSystem;
    learningStyle: LearningStyleType;
    bio: string;
    interests: string[];
    talents: string[];
    accessibilityNeeds: string[];
    attendanceRate: number;
  }>
): Promise<StudentProfile> {
  const data = await apiFetch<{ student: StudentProfile }>(
    `/api/students/${encodeURIComponent(studentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );
  return data.student;
}

export async function linkAccountToStudentByCode(params: {
  code: string;
  linkAs: 'parent' | 'teacher';
}): Promise<string> {
  const data = await apiFetch<{ studentName: string }>('/api/students/link', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.studentName;
}

export async function rotateStudentLinkCode(studentId: string): Promise<{
  linkCode: string;
  expiresAt: string;
  student: StudentProfile;
}> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/link-code/rotate`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function revokeStudentLinkCode(studentId: string): Promise<{
  ok: boolean;
  student: StudentProfile;
}> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/link-code`, {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

export async function getParentalConsentHistory(studentId: string): Promise<{
  studentId: string;
  consentStatus: ConsentStatus;
  verified: boolean;
  latest: ParentalConsentRecord | null;
  history: ParentalConsentRecord[];
}> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/consent`, {
    method: 'GET',
  });
}

export async function updateParentalConsent(
  studentId: string,
  payload: {
    status: 'granted' | 'withdrawn';
    consentVersion?: string;
    note?: string;
  }
): Promise<{ student: StudentProfile; consentRecord: ParentalConsentRecord }> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/consent`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function toggleParentalConsent(studentId: string, verified: boolean): Promise<void> {
  await updateParentalConsent(studentId, {
    status: verified ? 'granted' : 'withdrawn',
    consentVersion: 'v2026.1',
  });
}

export interface StudentBundle {
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  habits: DailyHabit[];
  goalStreakCheckins: GoalStreakCheckin[];
  skills: StudentSkill[];
  careerMilestones: CareerMilestone[];
  focusSessions: FocusSession[];
  portfolioItems: PortfolioItem[];
  messages: CommunicationMessage[];
  feedback: InterventionFeedback[];
  aiReports: AiDevelopmentReport[];
  newsletters: GrowthNewsletter[];
}

export async function fetchStudentBundle(studentId: string): Promise<StudentBundle> {
  return apiFetch<StudentBundle>(`/api/students/${encodeURIComponent(studentId)}/bundle`, {
    method: 'GET',
  });
}

export async function addAcademicRecord(
  studentId: string,
  record: {
    subject: string;
    title: string;
    assessmentType: AcademicRecord['assessmentType'];
    curriculumSystem?: CurriculumSystem;
    competencyBand?: AcademicRecord['competencyBand'];
    score: number;
    maxScore: number;
    term: string;
    recordedAt: string;
    teacherNotes?: string;
  }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/academics`,
    {
      method: 'POST',
      body: JSON.stringify(record),
    }
  );
  return data.id;
}

export async function verifyAcademicRecord(
  studentId: string,
  recordId: string,
  teacherNotes: string,
  verified: boolean
): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/academics/${encodeURIComponent(recordId)}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify({ teacherNotes, verified }),
    }
  );
}

export async function deleteAcademicRecord(studentId: string, recordId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/academics/${encodeURIComponent(recordId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function addExtracurricularActivity(
  studentId: string,
  activity: {
    title: string;
    category: ExtracurricularActivity['category'];
    role: string;
    achievementLevel: ExtracurricularActivity['achievementLevel'];
    hoursPerWeek: number;
    consistencyScore: number;
    evidenceNote: string;
    evidenceUrl: string;
    dateAchieved: string;
  }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/extracurriculars`,
    {
      method: 'POST',
      body: JSON.stringify(activity),
    }
  );
  return data.id;
}

export async function endorseExtracurricular(
  studentId: string,
  activityId: string,
  endorsed: boolean
): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/extracurriculars/${encodeURIComponent(activityId)}/endorse`,
    {
      method: 'PATCH',
      body: JSON.stringify({ endorsed }),
    }
  );
}

export async function deleteExtracurricular(studentId: string, activityId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/extracurriculars/${encodeURIComponent(activityId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function addPortfolioItem(
  studentId: string,
  item: {
    title: string;
    itemType: PortfolioItem['itemType'];
    summary: string;
    skillsDemonstrated: string[];
    artifactUrl: string;
    issuedBy: string;
    dateCompleted: string;
  }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/portfolio`,
    {
      method: 'POST',
      body: JSON.stringify(item),
    }
  );
  return data.id;
}

export async function verifyPortfolioItem(
  studentId: string,
  itemId: string,
  verified: boolean
): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/portfolio/${encodeURIComponent(itemId)}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify({ verified }),
    }
  );
}

export async function deletePortfolioItem(studentId: string, itemId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/portfolio/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function addStudentSkill(
  studentId: string,
  payload: {
    name: string;
    category: SkillCategory;
    proficiency: SkillProficiency;
    evidenceTitle?: string;
    evidenceUrl?: string;
    evidenceNote?: string;
  }
): Promise<StudentSkill> {
  const data = await apiFetch<{ skill: StudentSkill }>(
    `/api/students/${encodeURIComponent(studentId)}/skills`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.skill;
}

export async function updateStudentSkill(
  studentId: string,
  skillId: string,
  patch: Partial<{
    proficiency: SkillProficiency;
    evidenceTitle: string;
    evidenceUrl: string;
    evidenceNote: string;
  }>
): Promise<StudentSkill> {
  const data = await apiFetch<{ skill: StudentSkill }>(
    `/api/students/${encodeURIComponent(studentId)}/skills/${encodeURIComponent(skillId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.skill;
}

export async function verifyStudentSkill(
  studentId: string,
  skillId: string,
  verified: boolean
): Promise<StudentSkill> {
  const data = await apiFetch<{ skill: StudentSkill }>(
    `/api/students/${encodeURIComponent(studentId)}/skills/${encodeURIComponent(skillId)}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify({ verified }),
    }
  );
  return data.skill;
}

export async function deleteStudentSkill(studentId: string, skillId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/skills/${encodeURIComponent(skillId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function addDevelopmentGoal(
  studentId: string,
  goal: {
    title: string;
    dimension: DevelopmentGoal['dimension'];
    targetMetric: string;
    dueDate: string;
  }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/goals`,
    {
      method: 'POST',
      body: JSON.stringify(goal),
    }
  );
  return data.id;
}

export async function updateGoalProgress(
  studentId: string,
  goalId: string,
  progress: number
): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/goals/${encodeURIComponent(goalId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ progress }),
    }
  );
}

export async function deleteDevelopmentGoal(studentId: string, goalId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/goals/${encodeURIComponent(goalId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function toggleGoalStreakDate(
  studentId: string,
  payload: {
    date: string;
    completed?: boolean;
    goalIds?: string[];
    note?: string;
  }
): Promise<GoalStreakCheckin[]> {
  const data = await apiFetch<{ goalStreakCheckins: GoalStreakCheckin[] }>(
    `/api/students/${encodeURIComponent(studentId)}/goal-streak/toggle`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.goalStreakCheckins;
}

export async function addDailyHabit(
  studentId: string,
  habit: {
    title: string;
    category: HabitCategory;
    cueOrTime: string;
    targetDaysPerWeek: number;
  }
): Promise<DailyHabit> {
  const data = await apiFetch<{ habit: DailyHabit }>(
    `/api/students/${encodeURIComponent(studentId)}/habits`,
    {
      method: 'POST',
      body: JSON.stringify(habit),
    }
  );
  return data.habit;
}

export async function toggleDailyHabitDate(
  studentId: string,
  habitId: string,
  date: string,
  completed?: boolean
): Promise<DailyHabit> {
  const data = await apiFetch<{ habit: DailyHabit }>(
    `/api/students/${encodeURIComponent(studentId)}/habits/${encodeURIComponent(habitId)}/toggle`,
    {
      method: 'PATCH',
      body: JSON.stringify({ date, completed }),
    }
  );
  return data.habit;
}

export async function deleteDailyHabit(studentId: string, habitId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/habits/${encodeURIComponent(habitId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function addCareerMilestone(
  studentId: string,
  milestone: {
    title: string;
    careerTrack: string;
    category: CareerMilestoneCategory;
    targetDate: string;
    progress?: number;
    status?: CareerMilestoneStatus;
    notes?: string;
    evidenceUrl?: string;
    tasks?: CareerMilestoneTask[];
  }
): Promise<CareerMilestone> {
  const data = await apiFetch<{ milestone: CareerMilestone }>(
    `/api/students/${encodeURIComponent(studentId)}/career-milestones`,
    {
      method: 'POST',
      body: JSON.stringify(milestone),
    }
  );
  return data.milestone;
}

export async function updateCareerMilestone(
  studentId: string,
  milestoneId: string,
  patch: {
    progress?: number;
    status?: CareerMilestoneStatus;
    notes?: string;
    evidenceUrl?: string;
    targetDate?: string;
    tasks?: CareerMilestoneTask[];
  }
): Promise<CareerMilestone> {
  const data = await apiFetch<{ milestone: CareerMilestone }>(
    `/api/students/${encodeURIComponent(studentId)}/career-milestones/${encodeURIComponent(milestoneId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.milestone;
}

export async function deleteCareerMilestone(
  studentId: string,
  milestoneId: string
): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/career-milestones/${encodeURIComponent(milestoneId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

export async function listStudyCircles(): Promise<StudyCircle[]> {
  const data = await apiFetch<{ circles: StudyCircle[] }>('/api/study-circles', {
    method: 'GET',
  });
  return data.circles;
}

export async function createStudyCircle(payload: {
  name: string;
  subject: string;
  curriculum: string;
  focusTags: string[];
  meetingCadence: string;
  description: string;
  maxMembers?: number;
}): Promise<StudyCircle> {
  const data = await apiFetch<{ circle: StudyCircle }>('/api/study-circles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.circle;
}

export async function joinStudyCircle(circleId: string): Promise<StudyCircle> {
  const data = await apiFetch<{ circle: StudyCircle }>(
    `/api/study-circles/${encodeURIComponent(circleId)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  return data.circle;
}

export async function leaveStudyCircle(circleId: string): Promise<StudyCircle> {
  const data = await apiFetch<{ circle: StudyCircle }>(
    `/api/study-circles/${encodeURIComponent(circleId)}/join`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
  return data.circle;
}

export async function deleteStudyCircle(circleId: string): Promise<void> {
  await apiFetch(`/api/study-circles/${encodeURIComponent(circleId)}`, {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

// --- Peer Mentorship ---
export async function listPeerMentorshipPosts(): Promise<PeerMentorshipPost[]> {
  const data = await apiFetch<{ posts: PeerMentorshipPost[] }>('/api/peer-mentorship', {
    method: 'GET',
  });
  return data.posts;
}

export async function createPeerMentorshipPost(payload: {
  postType: MentorshipPostType;
  subject: string;
  curriculum: string;
  topicSummary: string;
  availability: string;
}): Promise<PeerMentorshipPost> {
  const data = await apiFetch<{ post: PeerMentorshipPost }>('/api/peer-mentorship', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.post;
}

export async function acceptPeerMentorshipPost(postId: string): Promise<PeerMentorshipPost> {
  const data = await apiFetch<{ post: PeerMentorshipPost }>(
    `/api/peer-mentorship/${encodeURIComponent(postId)}/accept`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  return data.post;
}

export async function updatePeerMentorshipStatus(
  postId: string,
  status: MentorshipStatus
): Promise<PeerMentorshipPost> {
  const data = await apiFetch<{ post: PeerMentorshipPost }>(
    `/api/peer-mentorship/${encodeURIComponent(postId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
  return data.post;
}

export async function deletePeerMentorshipPost(postId: string): Promise<void> {
  await apiFetch(`/api/peer-mentorship/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

// --- Focus Timer / Deep Work Sessions ---
export async function logFocusSession(
  studentId: string,
  payload: {
    subject: string;
    sessionLabel: string;
    durationMinutes: number;
    sessionMode: FocusSession['sessionMode'];
    completedAt?: string;
  }
): Promise<FocusSession> {
  const data = await apiFetch<{ session: FocusSession }>(
    `/api/students/${encodeURIComponent(studentId)}/focus-sessions`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.session;
}

export async function deleteFocusSession(studentId: string, sessionId: string): Promise<void> {
  await apiFetch(
    `/api/students/${encodeURIComponent(studentId)}/focus-sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({}),
    }
  );
}

// --- Student Spotlight ---
export async function listStudentSpotlights(): Promise<StudentSpotlight[]> {
  const data = await apiFetch<{ spotlights: StudentSpotlight[] }>('/api/student-spotlights', {
    method: 'GET',
  });
  return data.spotlights;
}

export async function createStudentSpotlight(payload: {
  title: string;
  category: SpotlightCategory;
  curriculum: string;
  summary: string;
  impactMetric: string;
  artifactUrl?: string;
  studentName?: string;
}): Promise<StudentSpotlight> {
  const data = await apiFetch<{ spotlight: StudentSpotlight }>('/api/student-spotlights', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.spotlight;
}

export async function toggleSpotlightApplause(spotlightId: string): Promise<StudentSpotlight> {
  const data = await apiFetch<{ spotlight: StudentSpotlight }>(
    `/api/student-spotlights/${encodeURIComponent(spotlightId)}/applaud`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  return data.spotlight;
}

export async function deleteStudentSpotlight(spotlightId: string): Promise<void> {
  await apiFetch(`/api/student-spotlights/${encodeURIComponent(spotlightId)}`, {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

// --- Global Challenges & Friendly Leaderboard ---
export interface GlobalChallengesResponse {
  challenges: GlobalChallenge[];
  leaderboard: ChallengeLeaderboardEntry[];
}

export async function fetchGlobalChallenges(): Promise<GlobalChallengesResponse> {
  return apiFetch<GlobalChallengesResponse>('/api/global-challenges', {
    method: 'GET',
  });
}

export async function createGlobalChallenge(payload: {
  title: string;
  category: ChallengeCategory;
  weekLabel: string;
  unitLabel: string;
  targetValue: number;
  xpReward: number;
  description: string;
  endsAt?: string;
}): Promise<GlobalChallengesResponse> {
  return apiFetch<GlobalChallengesResponse>('/api/global-challenges', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function joinGlobalChallenge(
  challengeId: string
): Promise<GlobalChallengesResponse> {
  return apiFetch<GlobalChallengesResponse>(
    `/api/global-challenges/${encodeURIComponent(challengeId)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function updateGlobalChallengeProgress(
  challengeId: string,
  progressValue: number
): Promise<GlobalChallengesResponse> {
  return apiFetch<GlobalChallengesResponse>(
    `/api/global-challenges/${encodeURIComponent(challengeId)}/progress`,
    {
      method: 'PATCH',
      body: JSON.stringify({ progressValue }),
    }
  );
}

export async function populateStarterSample(studentId: string): Promise<void> {
  await apiFetch(`/api/students/${encodeURIComponent(studentId)}/starter-sample`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function sendCommunicationMessage(
  studentId: string,
  msg: { topic: string; body: string }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify(msg),
    }
  );
  return data.id;
}

export async function addInterventionFeedback(
  studentId: string,
  fb: { interventionTitle: string; effectivenessRating: number; outcomeSummary: string }
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/feedback`,
    {
      method: 'POST',
      body: JSON.stringify(fb),
    }
  );
  return data.id;
}

export async function saveAiReport(
  studentId: string,
  report: Omit<AiDevelopmentReport, 'id' | 'studentId' | 'studentOwnerUid' | 'authorizedUids' | 'createdAt' | 'generatedByUid'>
): Promise<string> {
  const data = await apiFetch<{ id: string }>(
    `/api/students/${encodeURIComponent(studentId)}/ai-reports`,
    {
      method: 'POST',
      body: JSON.stringify(report),
    }
  );
  return data.id;
}

export async function reviewAiReport(
  studentId: string,
  reportId: string,
  payload: { reviewStatus: AiReportReviewStatus; reviewerNotes?: string }
): Promise<AiDevelopmentReport> {
  const data = await apiFetch<{ report: AiDevelopmentReport }>(
    `/api/students/${encodeURIComponent(studentId)}/ai-reports/${encodeURIComponent(reportId)}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.report;
}

// --- Resource Library & Sample Cohort ---
export async function listLearningResources(): Promise<LearningResource[]> {
  const data = await apiFetch<{ resources: LearningResource[] }>('/api/resources', {
    method: 'GET',
  });
  return data.resources;
}

export async function addLearningResource(resItem: {
  title: string;
  subject: string;
  curriculum: LearningResource['curriculum'];
  resourceType: LearningResource['resourceType'];
  gradeBand: string;
  summary: string;
  contentMarkdown: string;
  offlineReady: boolean;
}): Promise<string> {
  const data = await apiFetch<{ id: string }>('/api/resources', {
    method: 'POST',
    body: JSON.stringify(resItem),
  });
  return data.id;
}

export async function seedSampleCohort(): Promise<void> {
  await apiFetch('/api/seed-cohort', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// --- Developer Console APIs ---
export async function fetchDeveloperBootstrapStatus(): Promise<{
  ownerEmail: string;
  needsBootstrap: boolean;
  hasMfaPin: boolean;
  hasTotp?: boolean;
  firebaseConfigured?: boolean;
  hasResetTokenConfigured?: boolean;
  bootstrapRequiresProof?: boolean;
}> {
  return apiFetch('/api/developer/bootstrap-status', { method: 'GET' });
}

export async function resetDeveloperAccess(params: {
  email?: string;
  newPassword: string;
  newMfaPin: string;
  firebaseIdToken?: string;
  recoveryToken?: string;
}): Promise<{ reset: boolean; verificationMethod: string; user: UserAccount; token: string }> {
  const data = await apiFetch<{
    reset: boolean;
    verificationMethod: string;
    user: UserAccount;
    token: string;
  }>('/api/developer/reset-access', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function bootstrapPlatformOwner(params: {
  email: string;
  password: string;
  mfaPin: string;
  recoveryToken?: string;
  firebaseIdToken?: string;
}): Promise<{ user: UserAccount; token: string }> {
  const data = await apiFetch<{ user: UserAccount; token: string }>('/api/developer/bootstrap', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function loginDeveloperOwner(params: {
  email: string;
  password: string;
}): Promise<{ user: UserAccount; token: string; hasMfaPin: boolean; hasTotp?: boolean }> {
  const data = await apiFetch<{
    user: UserAccount;
    token: string;
    hasMfaPin: boolean;
    hasTotp?: boolean;
  }>('/api/developer/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function setupDeveloperPin(pin: string): Promise<{ token: string }> {
  const data = await apiFetch<{ verified: boolean; token: string }>('/api/developer/setup-pin', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function verifyDeveloperPin(
  pinOrCode: string,
  mode: 'pin' | 'totp' = 'pin'
): Promise<{ token: string; method?: 'totp' | 'pin' }> {
  const data = await apiFetch<{ verified: boolean; token: string; method?: 'totp' | 'pin' }>(
    '/api/developer/verify-mfa',
    {
      method: 'POST',
      body: JSON.stringify(mode === 'totp' ? { code: pinOrCode } : { pin: pinOrCode }),
    }
  );
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function initiateDeveloperTotpSetup(): Promise<{
  secret: string;
  otpauthUri: string;
}> {
  return apiFetch('/api/developer/mfa/totp/setup', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function enableDeveloperTotp(code: string): Promise<{ enabled: boolean }> {
  return apiFetch('/api/developer/mfa/totp/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function disableDeveloperTotp(pin: string): Promise<{ enabled: boolean }> {
  return apiFetch('/api/developer/mfa/totp/disable', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export async function fetchDeveloperDbHealth(): Promise<import('../types/prowessify').DatabaseStorageMetrics> {
  const data = await apiFetch<{ metrics: import('../types/prowessify').DatabaseStorageMetrics }>(
    '/api/developer/db-health',
    { method: 'GET' }
  );
  return data.metrics;
}

export async function runDeveloperDbMaintenance(action: 'checkpoint' | 'backup'): Promise<{
  ok: boolean;
  action: 'checkpoint' | 'backup';
  metrics: import('../types/prowessify').DatabaseStorageMetrics;
}> {
  return apiFetch('/api/developer/db-maintenance', {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export async function fetchDeveloperConfig(): Promise<
  SystemConfig & { hasMfaPin?: boolean; mfaTotpEnabled?: boolean }
> {
  const data = await apiFetch<{
    config: SystemConfig & { hasMfaPin?: boolean; mfaTotpEnabled?: boolean };
  }>('/api/developer/config', { method: 'GET' });
  return data.config;
}

export async function saveDeveloperConfig(patch: Partial<SystemConfig>): Promise<SystemConfig> {
  const data = await apiFetch<{ config: SystemConfig }>('/api/developer/config', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.config;
}

export async function listAllUsersForDeveloper(params?: {
  limit?: number;
  offset?: number;
}): Promise<UserAccount[]> {
  const res = await fetchDeveloperUsersPage(params);
  return res.users;
}

export async function fetchDeveloperUsersPage(params?: {
  limit?: number;
  offset?: number;
}): Promise<{
  users: UserAccount[];
  pagination: { total: number; limit: number; offset: number };
}> {
  const search = new URLSearchParams();
  if (params?.limit !== undefined) search.set('limit', String(params.limit));
  if (params?.offset !== undefined) search.set('offset', String(params.offset));
  const qs = search.toString() ? `?${search.toString()}` : '';
  return apiFetch(`/api/developer/users${qs}`, { method: 'GET' });
}

export interface PasswordResetRequestItem {
  id: string;
  email: string;
  status: string;
  requestedAt: string;
}

export async function listDeveloperPasswordResetRequests(): Promise<PasswordResetRequestItem[]> {
  const data = await apiFetch<{ requests: PasswordResetRequestItem[] }>(
    '/api/developer/password-reset-requests',
    { method: 'GET' }
  );
  return data.requests;
}

export async function developerResetUserPassword(
  targetUid: string,
  newPassword?: string
): Promise<{ ok: boolean; email: string; temporaryPassword?: string }> {
  return apiFetch(`/api/developer/users/${encodeURIComponent(targetUid)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify(newPassword ? { newPassword } : {}),
  });
}

export async function developerUpdateUserAccount(params: {
  targetUid: string;
  updates: Partial<{
    accountStatus: 'active' | 'suspended' | 'disabled';
    suspendedReason: string;
    verificationStatus: VerificationStatus;
    role: UserRole;
    teacherLevel: TeacherLevel;
    institutionId: string;
    institutionName: string;
  }>;
}): Promise<UserAccount> {
  const data = await apiFetch<{ user: UserAccount }>(
    `/api/developer/users/${encodeURIComponent(params.targetUid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(params.updates),
    }
  );
  return data.user;
}

export async function developerUpdateInstitutionStatus(params: {
  institutionId: string;
  status: Institution['status'];
}): Promise<void> {
  await apiFetch(
    `/api/developer/institutions/${encodeURIComponent(params.institutionId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: params.status }),
    }
  );
}

export async function listAuditLogs(params?: {
  limit?: number;
  offset?: number;
}): Promise<AuditLog[]> {
  const res = await fetchAuditLogsPage(params);
  return res.auditLogs;
}

export async function fetchAuditLogsPage(params?: {
  limit?: number;
  offset?: number;
}): Promise<{
  auditLogs: AuditLog[];
  pagination: { total: number; limit: number; offset: number };
}> {
  const search = new URLSearchParams();
  if (params?.limit !== undefined) search.set('limit', String(params.limit));
  if (params?.offset !== undefined) search.set('offset', String(params.offset));
  const qs = search.toString() ? `?${search.toString()}` : '';
  return apiFetch(`/api/developer/audit-logs${qs}`, { method: 'GET' });
}

export async function fetchAcademicAiInsights(params: {
  studentId: string;
  focusLens: AcademicInsightsFocusLens;
  language: SupportedLanguage;
}): Promise<AcademicInsightsResponse> {
  return apiFetch<AcademicInsightsResponse>('/api/ai/academic-insights', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function generateGrowthNewsletter(
  studentId: string,
  language: SupportedLanguage
): Promise<GrowthNewsletter> {
  const data = await apiFetch<{ newsletter: GrowthNewsletter }>(
    `/api/students/${encodeURIComponent(studentId)}/growth-newsletter/generate`,
    {
      method: 'POST',
      body: JSON.stringify({ language }),
    }
  );
  return data.newsletter;
}

// --- Phase 1: Foundation & Learning Intelligence (Learning Labs) ---

export async function fetchLearningLabsBundle(studentId: string): Promise<LearningLabsBundle> {
  return apiFetch<LearningLabsBundle>(
    `/api/students/${encodeURIComponent(studentId)}/learning-labs`
  );
}

export async function exportKnowledgeLibraryText(
  studentId: string,
  format: 'json' | 'markdown'
): Promise<string> {
  const res = await fetch(
    resolveApiUrl(
      `/api/students/${encodeURIComponent(studentId)}/knowledge-notes/export?format=${encodeURIComponent(format)}`
    ),
    {
      method: 'GET',
      credentials: 'include',
      headers: getClientSessionHeaders(),
    }
  );
  const text = await res.text();
  if (!res.ok) {
    throw new ApiError(`Unable to export knowledge library (${res.status})`, res.status);
  }
  return text;
}

export async function createKnowledgeNote(
  studentId: string,
  payload: {
    title: string;
    subject: string;
    curriculum: CurriculumSystem;
    topicKey?: string;
    summary?: string;
    contentMarkdown: string;
    tags?: string[];
    linkedNoteIds?: string[];
  }
): Promise<{ note: KnowledgeNote; notes: KnowledgeNote[] }> {
  return apiFetch<{ note: KnowledgeNote; notes: KnowledgeNote[] }>(
    `/api/students/${encodeURIComponent(studentId)}/knowledge-notes`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteKnowledgeNote(studentId: string, noteId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/students/${encodeURIComponent(studentId)}/knowledge-notes/${encodeURIComponent(noteId)}`,
    { method: 'DELETE' }
  );
}

export async function convertNoteToFlashcard(
  studentId: string,
  noteId: string,
  payload?: { front?: string; back?: string; hint?: string }
): Promise<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }> {
  return apiFetch<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }>(
    `/api/students/${encodeURIComponent(studentId)}/knowledge-notes/${encodeURIComponent(noteId)}/to-flashcard`,
    {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }
  );
}

export async function createFlashcard(
  studentId: string,
  payload: {
    subject: string;
    curriculum: CurriculumSystem;
    topicKey?: string;
    sourceNoteId?: string;
    front: string;
    back: string;
    hint?: string;
    tags?: string[];
  }
): Promise<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }> {
  return apiFetch<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }>(
    `/api/students/${encodeURIComponent(studentId)}/flashcards`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function reviewFlashcard(
  studentId: string,
  cardId: string,
  rating: ReviewRating
): Promise<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }> {
  return apiFetch<{ card: SpacedRepetitionCard; retentionAnalytics: RetentionAnalytics }>(
    `/api/students/${encodeURIComponent(studentId)}/flashcards/${encodeURIComponent(cardId)}/review`,
    {
      method: 'POST',
      body: JSON.stringify({ rating }),
    }
  );
}

export async function deleteFlashcard(studentId: string, cardId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/students/${encodeURIComponent(studentId)}/flashcards/${encodeURIComponent(cardId)}`,
    { method: 'DELETE' }
  );
}

export async function updateLearningPathTopic(
  studentId: string,
  topicKey: string,
  payload: {
    priorityRank?: number;
    studentPinned?: boolean;
    educatorNote?: string;
  }
): Promise<{ learningPath: LearningPathSnapshot }> {
  return apiFetch<{ learningPath: LearningPathSnapshot }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-path/${encodeURIComponent(topicKey)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function submitDiagnosticCheck(
  studentId: string,
  topicKey: string,
  payload: {
    selectedOptionIndex: number;
    confidenceLevel: ConfidenceLevel;
  }
): Promise<{
  attempt: DiagnosticAttempt;
  calibrationSummary: CalibrationSummary;
  learningPath: LearningPathSnapshot;
}> {
  return apiFetch<{
    attempt: DiagnosticAttempt;
    calibrationSummary: CalibrationSummary;
    learningPath: LearningPathSnapshot;
  }>(
    `/api/students/${encodeURIComponent(studentId)}/diagnostics/${encodeURIComponent(topicKey)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function createErrorJournalEntry(
  studentId: string,
  payload: {
    attemptId?: string;
    topicKey?: string;
    subject: string;
    title: string;
    category: ErrorCategory;
    whatHappened: string;
    rootCause?: string;
    correctionStrategy: string;
  }
): Promise<{
  entry: ErrorJournalEntry;
  errorPatterns: ErrorPatternSummary[];
  learningPath: LearningPathSnapshot;
}> {
  return apiFetch<{
    entry: ErrorJournalEntry;
    errorPatterns: ErrorPatternSummary[];
    learningPath: LearningPathSnapshot;
  }>(`/api/students/${encodeURIComponent(studentId)}/error-journal`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateErrorJournalEntry(
  studentId: string,
  entryId: string,
  payload: {
    resolved?: boolean;
    correctionStrategy?: string;
    rootCause?: string;
  }
): Promise<{
  entry: ErrorJournalEntry;
  errorPatterns: ErrorPatternSummary[];
  learningPath: LearningPathSnapshot;
}> {
  return apiFetch<{
    entry: ErrorJournalEntry;
    errorPatterns: ErrorPatternSummary[];
    learningPath: LearningPathSnapshot;
  }>(
    `/api/students/${encodeURIComponent(studentId)}/error-journal/${encodeURIComponent(entryId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteErrorJournalEntry(studentId: string, entryId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/students/${encodeURIComponent(studentId)}/error-journal/${encodeURIComponent(entryId)}`,
    { method: 'DELETE' }
  );
}

// --- Phase 1 Studios: F04 Concept Explainer, F05 Question Generator, F12 Critical Thinking, F13 Problem-Solving ---

export async function fetchLearningStudiosBundle(
  studentId: string
): Promise<LearningStudiosBundle> {
  return apiFetch<LearningStudiosBundle>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios`
  );
}

export async function generateConceptExplanation(
  studentId: string,
  payload: {
    concept: string;
    subject: string;
    complexityLevel: ConceptComplexity;
    topicKey?: string;
    priorExplanationId?: string;
  }
): Promise<{ explanation: ConceptExplanation }> {
  return apiFetch<{ explanation: ConceptExplanation }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/explain`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function askConceptFollowUp(
  studentId: string,
  explanationId: string,
  question: string
): Promise<{ explanation: ConceptExplanation }> {
  return apiFetch<{ explanation: ConceptExplanation }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/explain/${encodeURIComponent(explanationId)}/followup`,
    {
      method: 'POST',
      body: JSON.stringify({ question }),
    }
  );
}

export async function generatePracticeQuestions(
  studentId: string,
  payload: {
    subject: string;
    topicFocus: string;
    topicKey?: string;
    questionType: GeneratedQuestionType;
    difficulty: QuestionDifficulty;
    quantity: number;
  }
): Promise<{ questions: GeneratedQuestion[] }> {
  return apiFetch<{ questions: GeneratedQuestion[] }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/questions/generate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function submitQuestionAttempt(
  studentId: string,
  questionId: string,
  studentAnswer: string
): Promise<{ attempt: QuestionAttempt; question: GeneratedQuestion }> {
  return apiFetch<{ attempt: QuestionAttempt; question: GeneratedQuestion }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/questions/${encodeURIComponent(questionId)}/attempt`,
    {
      method: 'POST',
      body: JSON.stringify({ studentAnswer }),
    }
  );
}

export async function approveGeneratedQuestion(
  studentId: string,
  questionId: string,
  approved: boolean
): Promise<{ question: GeneratedQuestion }> {
  return apiFetch<{ question: GeneratedQuestion }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/questions/${encodeURIComponent(questionId)}/approve`,
    {
      method: 'PATCH',
      body: JSON.stringify({ approved }),
    }
  );
}

export async function submitCriticalThinking(
  studentId: string,
  payload: {
    scenarioKey: string;
    identifiedAssumption: string;
    evidenceEvaluation: string;
    justifiedConclusion: string;
  }
): Promise<{ submission: CriticalThinkingSubmission }> {
  return apiFetch<{ submission: CriticalThinkingSubmission }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/critical-thinking/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function reviewCriticalThinkingSubmission(
  studentId: string,
  subId: string,
  educatorObservation: string
): Promise<{ submission: CriticalThinkingSubmission }> {
  return apiFetch<{ submission: CriticalThinkingSubmission }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/critical-thinking/${encodeURIComponent(subId)}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ educatorObservation }),
    }
  );
}

export async function submitProblemSolving(
  studentId: string,
  payload: {
    problemKey: string;
    problemStatementNotes: string;
    availableInfo: string;
    strategySelected: string;
    workingSteps: string;
    finalOutcome: string;
  }
): Promise<{ submission: ProblemSolvingSubmission }> {
  return apiFetch<{ submission: ProblemSolvingSubmission }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/problem-solving/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function reviewProblemSolvingSubmission(
  studentId: string,
  subId: string,
  educatorObservation: string
): Promise<{ submission: ProblemSolvingSubmission }> {
  return apiFetch<{ submission: ProblemSolvingSubmission }>(
    `/api/students/${encodeURIComponent(studentId)}/learning-studios/problem-solving/${encodeURIComponent(subId)}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ educatorObservation }),
    }
  );
}

export async function fetchDeveloperAuthAnalytics(): Promise<AuthFunnelAnalyticsSummary> {
  const data = await apiFetch<{ analytics: AuthFunnelAnalyticsSummary }>(
    '/api/developer/auth-analytics',
    { method: 'GET' }
  );
  return data.analytics;
}

// =========================================================================
// PROWESSIFY INTELLIGENCE API CLIENT
// =========================================================================

export async function fetchIntelligenceStatus(): Promise<{
  systemName: string;
  status: import('../types/prowessify').IntelligenceStatusSummary;
  edgeManifest: import('../types/prowessify').OfflineEdgeManifest;
}> {
  return apiFetch('/api/intelligence/status', { method: 'GET' });
}

export async function queryCurriculumKnowledgeApi(payload: {
  query: string;
  curriculum?: string;
  subject?: string;
  studentId?: string;
}): Promise<{
  executionMode: import('../types/prowessify').IntelligenceExecutionMode;
  modelUsed: string;
  retrievedFacts: import('../types/prowessify').CurriculumFactSnippet[];
  aiExplanation: string;
  explanationLabel: '[AI Explanation]';
  promptInjectionFlagged: boolean;
}> {
  return apiFetch('/api/intelligence/knowledge/query', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchStudentKnowledgeStateApi(
  studentId: string
): Promise<import('../types/prowessify').StudentKnowledgeSnapshot> {
  return apiFetch(`/api/intelligence/students/${encodeURIComponent(studentId)}/knowledge-state`, {
    method: 'GET',
  });
}

export async function fetchReasoningEvaluationsApi(
  studentId: string
): Promise<{ evaluations: import('../types/prowessify').ReasoningEvaluationRecord[] }> {
  return apiFetch(`/api/intelligence/students/${encodeURIComponent(studentId)}/reasoning-evaluations`, {
    method: 'GET',
  });
}

export async function evaluateStudentReasoningApi(
  studentId: string,
  payload: {
    domain: import('../types/prowessify').CognitiveDomain;
    subject?: string;
    promptOrTask: string;
    studentWork: string;
    referenceAnswer?: string;
    acceptedMethods?: string[];
  }
): Promise<{
  evaluation: import('../types/prowessify').ReasoningEvaluationRecord;
  knowledgeSnapshot: import('../types/prowessify').StudentKnowledgeSnapshot;
}> {
  return apiFetch(`/api/intelligence/students/${encodeURIComponent(studentId)}/evaluate-reasoning`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function challengeReasoningEvaluationApi(
  studentId: string,
  evalId: string,
  reason: string
): Promise<{ evaluation: import('../types/prowessify').ReasoningEvaluationRecord }> {
  return apiFetch(
    `/api/intelligence/students/${encodeURIComponent(studentId)}/reasoning-evaluations/${encodeURIComponent(evalId)}/challenge`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export async function overrideReasoningEvaluationApi(
  studentId: string,
  evalId: string,
  payload: {
    action: 'overridden' | 'upheld';
    overrideClassification?: import('../types/prowessify').ReasoningClassification;
    overrideMasteryScore?: number;
    reviewerNotes?: string;
  }
): Promise<{ evaluation: import('../types/prowessify').ReasoningEvaluationRecord }> {
  return apiFetch(
    `/api/intelligence/students/${encodeURIComponent(studentId)}/reasoning-evaluations/${encodeURIComponent(evalId)}/override`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchOfflineIntelligencePackApi(
  studentId: string,
  curriculum?: string
): Promise<import('../types/prowessify').OfflineCurriculumPack> {
  const qs = curriculum ? `?curriculum=${encodeURIComponent(curriculum)}` : '';
  return apiFetch(`/api/intelligence/students/${encodeURIComponent(studentId)}/offline-pack${qs}`, {
    method: 'GET',
  });
}

export async function setStudentTrainingOptInApi(
  studentId: string,
  payload: { studentOptIn: boolean; revoke?: boolean }
): Promise<{
  studentId: string;
  eligibleForAnonymizedExport: boolean;
}> {
  return apiFetch(`/api/intelligence/students/${encodeURIComponent(studentId)}/training-optin`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchEducatorClassAnalyticsApi(): Promise<
  import('../types/prowessify').EducatorClassAnalytics
> {
  return apiFetch('/api/intelligence/educator/class-analytics', { method: 'GET' });
}

export async function draftEducatorRubricApi(payload: {
  subject: string;
  curriculum: string;
  topic: string;
  gradeBand: string;
}): Promise<{
  draft: {
    title: string;
    samplePrompt: string;
    criteria: Array<{ criterion: string; exceeding: string; meeting: string; developing: string }>;
    aiGenerated: true;
    requiresEducatorApproval: true;
    modelUsed: string;
  };
}> {
  return apiFetch('/api/intelligence/educator/rubric-draft', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchDeveloperAiOverviewApi(): Promise<
  import('../types/prowessify').DeveloperAiOverview
> {
  return apiFetch('/api/developer/ai/overview', { method: 'GET' });
}

export async function registerDeveloperAiModelApi(payload: {
  id: string;
  family: string;
  version: string;
  parameterCount: string;
  tier?: string;
  provider?: string;
  license?: string;
  status?: string;
  canaryPct?: number;
  deploymentRole?: string;
}): Promise<{ model: import('../types/prowessify').RegisteredAiModel }> {
  return apiFetch('/api/developer/ai/models', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateDeveloperAiModelApi(
  modelId: string,
  payload: { status?: string; canaryPct?: number }
): Promise<{ model: import('../types/prowessify').RegisteredAiModel }> {
  return apiFetch(`/api/developer/ai/models/${encodeURIComponent(modelId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function registerDeveloperDatasetApi(payload: {
  name: string;
  category: string;
  license: string;
  sourceUrl?: string;
  version?: string;
  recordCount?: number;
}): Promise<{ dataset: import('../types/prowessify').RegisteredDataset }> {
  return apiFetch('/api/developer/ai/datasets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function curatePilotDatasetsApi(): Promise<{
  report: {
    filesScanned: number;
    rawRecords: number;
    licenseRejected: number;
    exactDuplicatesRemoved: number;
    nearDuplicatesRemoved: number;
    curatedTotal: number;
    trainCount: number;
    evalCount: number;
    leakageVerifiedZeroOverlap: boolean;
    avgQualityScore: number;
    domainsCovered: string[];
  };
  datasets: import('../types/prowessify').RegisteredDataset[];
}> {
  return apiFetch('/api/developer/ai/datasets/curate-pilot', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function fetchAnonymizedExportStatsApi(): Promise<{
  optedInLearnersCount: number;
  exportedRecordsCount: number;
}> {
  return apiFetch('/api/developer/ai/datasets/anonymized-export', { method: 'GET' });
}

export async function createDeveloperTrainingJobApi(payload: {
  baseModel: string;
  method: 'sft' | 'lora' | 'qlora' | 'dpo';
  datasetId: string;
  notes?: string;
}): Promise<{ job: import('../types/prowessify').TrainingJobRecord }> {
  return apiFetch('/api/developer/ai/training-jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function promoteDeveloperTrainingJobApi(
  jobId: string,
  targetModelId?: string
): Promise<{ promoted: boolean; reason?: string; modelId?: string }> {
  return apiFetch(`/api/developer/ai/training-jobs/${encodeURIComponent(jobId)}/promote`, {
    method: 'POST',
    body: JSON.stringify({ targetModelId }),
  });
}

export async function runDeveloperAiEvalApi(payload?: {
  modelVersion?: string;
  suiteName?: string;
}): Promise<{
  run: import('../types/prowessify').EvalRunRecord;
  cases: Array<{
    id: string;
    category: string;
    passed: boolean;
    score: number;
    notes: string;
  }>;
  rag: {
    queriesTested: number;
    recallAt3: number;
    mrr: number;
  };
}> {
  return apiFetch('/api/developer/ai/evaluations/run', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
  });
}

export async function updateDeveloperDeploymentApi(
  payload: Partial<import('../types/prowessify').DeploymentRuntimeConfig> & {
    resetCircuitBreaker?: boolean;
  }
): Promise<{
  deployment: import('../types/prowessify').DeploymentRuntimeConfig;
  status: import('../types/prowessify').IntelligenceStatusSummary;
}> {
  return apiFetch('/api/developer/ai/deployment', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function probeDeveloperInferenceHealthApi(
  service: 'all' | 'inference' | 'embeddings' | 'stt' = 'all'
): Promise<{
  health: {
    reachable: boolean;
    provider: string;
    endpoint: string;
    latencyMs: number;
    detail: string;
  };
  services?: {
    inference: import('../types/prowessify').ServiceHealthProbeResult;
    embeddings: import('../types/prowessify').ServiceHealthProbeResult;
    stt: import('../types/prowessify').ServiceHealthProbeResult;
  };
  status: import('../types/prowessify').IntelligenceStatusSummary;
}> {
  return apiFetch('/api/developer/ai/deployment/probe', {
    method: 'POST',
    body: JSON.stringify({ service }),
  });
}



