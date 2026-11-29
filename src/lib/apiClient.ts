import { Capacitor } from '@capacitor/core';
import type {
  AcademicInsightsFocusLens,
  AcademicInsightsResponse,
  AcademicRecord,
  AccessibilityMode,
  AiDevelopmentReport,
  AuditLog,
  CareerMilestone,
  CareerMilestoneCategory,
  CareerMilestoneStatus,
  CareerMilestoneTask,
  ChallengeCategory,
  ChallengeLeaderboardEntry,
  CommunicationMessage,
  CurriculumSystem,
  DailyHabit,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GlobalChallenge,
  GoalStreakCheckin,
  GrowthNewsletter,
  HabitCategory,
  Institution,
  InterventionFeedback,
  LearningResource,
  LearningStyleType,
  MentorshipPostType,
  MentorshipStatus,
  PeerMentorshipPost,
  PortfolioItem,
  SkillCategory,
  SkillProficiency,
  SpotlightCategory,
  StudentProfile,
  StudentSkill,
  StudentSpotlight,
  StudyCircle,
  SupportedLanguage,
  SystemConfig,
  TeacherLevel,
  UserAccount,
  UserRole,
  VerificationStatus,
} from '../types/prowessify';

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
  if (configuredBase) {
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

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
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
    const errMsg =
      typeof parsed.error === 'string' && parsed.error && !parsed.error.trimStart().startsWith('<')
        ? parsed.error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  if (text && !jsonValid) {
    throw new Error('Server returned a non-JSON API response.');
  }
  return parsed as T;
}

export interface RegisterAccountInput {
  category: 'student' | 'parent' | 'teacher' | 'school_admin';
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

export async function loginWithEmail(email: string, password: string): Promise<UserAccount> {
  const data = await apiFetch<{ user?: UserAccount; token?: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!data?.user || typeof data.user.role !== 'string') {
    throw new Error('Sign-in response did not include a valid user account.');
  }
  if (data.token) setClientSessionToken(data.token);
  return data.user;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
  } finally {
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

export async function toggleParentalConsent(studentId: string, verified: boolean): Promise<void> {
  await apiFetch(`/api/students/${encodeURIComponent(studentId)}/consent`, {
    method: 'PATCH',
    body: JSON.stringify({ verified }),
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
}> {
  return apiFetch('/api/developer/bootstrap-status', { method: 'GET' });
}

export async function bootstrapPlatformOwner(params: {
  email: string;
  password: string;
  mfaPin: string;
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
}): Promise<{ user: UserAccount; token: string; hasMfaPin: boolean }> {
  const data = await apiFetch<{ user: UserAccount; token: string; hasMfaPin: boolean }>(
    '/api/developer/login',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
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

export async function verifyDeveloperPin(pin: string): Promise<{ token: string }> {
  const data = await apiFetch<{ verified: boolean; token: string }>('/api/developer/verify-mfa', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
  if (data.token) setClientSessionToken(data.token);
  return data;
}

export async function fetchDeveloperConfig(): Promise<SystemConfig & { hasMfaPin?: boolean }> {
  const data = await apiFetch<{ config: SystemConfig & { hasMfaPin?: boolean } }>(
    '/api/developer/config',
    { method: 'GET' }
  );
  return data.config;
}

export async function saveDeveloperConfig(patch: Partial<SystemConfig>): Promise<SystemConfig> {
  const data = await apiFetch<{ config: SystemConfig }>('/api/developer/config', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.config;
}

export async function listAllUsersForDeveloper(): Promise<UserAccount[]> {
  const data = await apiFetch<{ users: UserAccount[] }>('/api/developer/users', {
    method: 'GET',
  });
  return data.users;
}

export async function developerUpdateUserAccount(params: {
  targetUid: string;
  updates: Partial<{
    accountStatus: 'active' | 'suspended';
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

export async function listAuditLogs(): Promise<AuditLog[]> {
  const data = await apiFetch<{ auditLogs: AuditLog[] }>('/api/developer/audit-logs', {
    method: 'GET',
  });
  return data.auditLogs;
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


