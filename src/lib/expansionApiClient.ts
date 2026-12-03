import { apiFetch } from './apiClient';
import type {
  AccessibilityPreferences,
  AssignmentSubmission,
  CommunityAndEquityBundle,
  DeveloperEcosystemBundle,
  GrowthAndMasteryBundle,
  InstitutionalSuiteBundle,
  MarketplaceListing,
  OpportunitiesBundle,
  PracticeStudioBundle,
  ResourceAccessibilityAudit,
  SupportedLanguage,
} from '../types/prowessify';

// --- F56: OFFLINE MUTATION QUEUE & SYNCHRONISATION ---

const OFFLINE_MUTATION_QUEUE_KEY = 'prowessify_offline_queue_v1';

export interface QueuedOfflineMutation {
  id: string;
  url: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body: string;
  label: string;
  queuedAt: string;
}

export function getOfflineQueue(): QueuedOfflineMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_MUTATION_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as QueuedOfflineMutation[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: QueuedOfflineMutation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_MUTATION_QUEUE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('prowessify:offline-queue-change'));
  } catch {
    // ignore storage quota issue
  }
}

export function queueOfflineMutation(entry: Omit<QueuedOfflineMutation, 'id' | 'queuedAt'>): QueuedOfflineMutation {
  const item: QueuedOfflineMutation = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
  };
  const next = [...getOfflineQueue(), item];
  saveOfflineQueue(next);
  return item;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, remaining: queue.length };
  }
  const remaining: QueuedOfflineMutation[] = [];
  let synced = 0;
  for (const item of queue) {
    try {
      await apiFetch(item.url, { method: item.method, body: item.body });
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }
  saveOfflineQueue(remaining);
  return { synced, remaining: remaining.length };
}

export async function apiFetchOrQueue<T>(
  url: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  payload: unknown,
  label: string
): Promise<{ queued: true } | { queued: false; data: T }> {
  const body = JSON.stringify(payload);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    queueOfflineMutation({ url, method, body, label });
    return { queued: true };
  }
  try {
    const data = await apiFetch<T>(url, { method, body });
    return { queued: false, data };
  } catch (err) {
    if (err instanceof TypeError) {
      queueOfflineMutation({ url, method, body, label });
      return { queued: true };
    }
    throw err;
  }
}

// --- PHASE 2: PRACTICE STUDIO ---

export interface PracticeStudioResponse extends PracticeStudioBundle {
  readingPassages: {
    passageKey: string;
    title: string;
    genre: string;
    text: string;
    keyThemes: string[];
  }[];
}

export async function fetchPracticeStudioBundle(studentId: string): Promise<PracticeStudioResponse> {
  return apiFetch<PracticeStudioResponse>(`/api/students/${encodeURIComponent(studentId)}/practice-studio`);
}

export async function submitMathSession(
  studentId: string,
  payload: { subject: string; topicTitle: string; equationOrExpression: string; stepsShown: string[]; finalExpression: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/math`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitReadingLabAttempt(
  studentId: string,
  payload: { passageKey: string; annotations: string[]; vocabularyNotes: string[]; comprehensionAnswer: string; inferenceAnswer: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/reading`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitWritingDraft(
  studentId: string,
  payload: { promptTitle: string; genre: string; contentText: string; structureNotes?: string; parentDraftId?: string; independentNoAiMode: boolean; saveToLibrary: boolean }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/writing`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reviewWritingDraft(
  studentId: string,
  draftId: string,
  payload: { educatorRubricScore: number; educatorFeedback: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/writing/${encodeURIComponent(draftId)}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function submitScientificLabRun(
  studentId: string,
  payload: { experimentTitle: string; discipline: string; labMode: 'simulated' | 'physical_observation'; hypothesis: string; independentVar: string; dependentVar: string; controlVars: string[]; recordedObservations: string; conclusionText: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/science`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createPblProject(
  studentId: string,
  payload: { title: string; problemId?: string; researchNotes: string; skillsTargeted: string[] }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/pbl`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updatePblProject(
  studentId: string,
  projectId: string,
  payload: { currentStage?: 'research' | 'design' | 'prototype' | 'test' | 'published'; researchNotes?: string; designPlan?: string; prototypeNotes?: string; testFindings?: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/pbl/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function submitInnovationLog(
  studentId: string,
  payload: { inventionTitle: string; hypothesisOrGoal: string; whatFailedOrChanged: string; nextDesignAdjustment: string; isPrivate: boolean }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/innovation`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runDigitalSimulation(
  studentId: string,
  payload: { simType: 'projectile_motion' | 'population_ecology' | 'supply_demand_kes' | 'circuit_ohms'; parameters: Record<string, number>; studentInterpretation: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/simulations`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function saveEntrepreneurshipPlan(
  studentId: string,
  payload: { ventureName: string; targetProblem: string; valueProposition: string; unitPriceKes: number; unitCostKes: number; fixedMonthlyCostKes: number; projectedMonthlyUnits: number; riskNotes: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/entrepreneurship`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function saveFinancialLiteracyRun(
  studentId: string,
  payload: { scenarioName: string; monthlyIncomeKes: number; needsKes: number; wantsKes: number; savingsKes: number; mobileMoneyFeePct: number; annualInterestPct: number; monthsHorizon: number }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/financial-literacy`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createResearchProject(
  studentId: string,
  payload: { researchQuestion: string; methodologyType: 'survey' | 'literature_review' | 'field_measurement' | 'comparative_case'; methodologySummary: string; findingsSummary?: string; sourceTitle?: string; sourceRef?: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/research`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function addResearchSource(
  studentId: string,
  projectId: string,
  payload: { title: string; urlOrRef: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/research/${encodeURIComponent(projectId)}/sources`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCommunityFieldwork(
  studentId: string,
  payload: { title: string; locationContext: string; observationNotes: string; safetyPlan: string; researchProjectId?: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/fieldwork`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function approveCommunityFieldwork(
  studentId: string,
  entryId: string,
  kind: 'guardian' | 'educator'
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/fieldwork/${encodeURIComponent(entryId)}/approve`, {
    method: 'PATCH',
    body: JSON.stringify({ kind }),
  });
}

export async function recordPracticalAssessment(
  studentId: string,
  payload: { skillName: string; taskTitle: string; criterionScores: { criterion: string; score: number; maxScore: number }[]; assessorNotes: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/practical-assessments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logWorkExposure(
  studentId: string,
  payload: { organizationName: string; roleShadowed: string; exposureType: 'job_shadow' | 'internship' | 'industry_visit' | 'career_talk'; hoursLogged: number; reflectionNotes: string; supervisorName: string; dateCompleted: string }
): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/work-exposure`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyWorkExposure(studentId: string, logId: string): Promise<PracticeStudioResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/practice-studio/work-exposure/${encodeURIComponent(logId)}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

// --- PHASE 3: OPPORTUNITIES & FUTURE PREPARATION ---

export interface OpportunitiesResponse extends OpportunitiesBundle {
  skillsGaps: Record<string, { matched: string[]; developing: string[]; gapSummary: string }>;
  careerDayScenarios: Record<string, { prompt: string; actions: string[] }>;
}

export async function fetchOpportunitiesBundle(studentId: string): Promise<OpportunitiesResponse> {
  return apiFetch<OpportunitiesResponse>(`/api/students/${encodeURIComponent(studentId)}/opportunities`);
}

export async function trackOpportunity(
  studentId: string,
  payload: { opportunityId: string; status: 'saved' | 'in_progress' | 'submitted' | 'awarded'; readinessNotes?: string; targetDate?: string }
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/track`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCareerDayRun(
  studentId: string,
  payload: { careerProfileId: string; chosenAction: string; reasoningNotes: string }
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/career-day`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function saveFuturePathwayScenario(
  studentId: string,
  payload: { scenarioName: string; primaryRoute: string; backupRoute: string; estimatedTotalCostKes: number; durationYears: number; keyAssumptions: string[]; contingencyPlan: string }
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/scenarios`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function applyForApprenticeship(
  studentId: string,
  payload: { listingId: string; motivationNote: string }
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/apprenticeships/apply`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function approveApprenticeship(
  studentId: string,
  appId: string,
  gate: 'guardian' | 'institution'
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/apprenticeships/${encodeURIComponent(appId)}/approve`, {
    method: 'PATCH',
    body: JSON.stringify({ gate }),
  });
}

export async function requestMentorConnection(
  studentId: string,
  payload: { mentorId: string; goalTopic: string }
): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/mentors/request`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function guardianApproveMentorConnection(studentId: string, connId: string): Promise<OpportunitiesResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/opportunities/mentors/${encodeURIComponent(connId)}/guardian-approve`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

// --- PHASE 4: COLLABORATION, ACCESSIBILITY & INCLUSION ---

export async function fetchCommunityEquityBundle(studentId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch<CommunityAndEquityBundle>(`/api/students/${encodeURIComponent(studentId)}/community-equity`);
}

export async function createCollabDoc(
  studentId: string,
  payload: { circleId?: string; title: string; contentMarkdown: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/docs`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCollabDoc(
  studentId: string,
  docId: string,
  payload: { contentMarkdown: string; summary: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/docs/${encodeURIComponent(docId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function createDiscussionThread(
  studentId: string,
  payload: { subject: string; title: string; questionBody: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/discussions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function replyDiscussionThread(
  studentId: string,
  discId: string,
  body: string
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/discussions/${encodeURIComponent(discId)}/replies`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export async function acceptDiscussionReply(studentId: string, discId: string, replyId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/discussions/${encodeURIComponent(discId)}/replies/${encodeURIComponent(replyId)}/accept`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

export async function reportDiscussionThread(studentId: string, discId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/discussions/${encodeURIComponent(discId)}/report`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function submitPeerExplanation(
  studentId: string,
  payload: { subject: string; conceptTitle: string; explanationText: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/peer-explanations`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyPeerExplanation(studentId: string, expId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/peer-explanations/${encodeURIComponent(expId)}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

export async function markExplanationHelpful(studentId: string, expId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/peer-explanations/${encodeURIComponent(expId)}/helpful`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function submitStudentPublication(
  studentId: string,
  payload: { title: string; abstractText: string; bodyMarkdown: string; citations: string[] }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/publications`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reviewStudentPublication(
  pubId: string,
  payload: { reviewStatus: 'published' | 'revisions_requested'; reviewerNotes: string }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/community-equity/publications/${encodeURIComponent(pubId)}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function submitDebateSession(
  studentId: string,
  payload: { motion: string; stance: 'for' | 'against'; openingStatement: string; rebuttalPoints: string; counterargumentResponse: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/debates`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createCrossSchoolProject(
  studentId: string,
  payload: { title: string; theme: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/cross-school`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleInterestCommunity(studentId: string, commId: string): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/communities/${encodeURIComponent(commId)}/toggle`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function createEducationalEvent(
  studentId: string,
  payload: { title: string; eventDate: string; eventMode: 'in_person' | 'virtual' | 'hybrid'; description: string }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/events`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function rsvpEducationalEvent(
  studentId: string,
  eventId: string,
  status: 'pending_guardian' | 'confirmed' | 'declined'
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/events/${encodeURIComponent(eventId)}/rsvp`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
}

export async function submitRepresentationEntry(
  studentId: string,
  payload: { category: 'curriculum' | 'facilities' | 'wellbeing' | 'equity' | 'technology'; title: string; feedbackBody: string; isAnonymous: boolean }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/representation`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function respondRepresentationEntry(
  entryId: string,
  payload: { status: 'under_review' | 'addressed'; adminResponse: string }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/community-equity/representation/${encodeURIComponent(entryId)}/respond`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function updateAccessibilityPrefs(
  studentId: string,
  prefs: Partial<AccessibilityPreferences>
): Promise<CommunityAndEquityBundle> {
  const updated = await apiFetch<CommunityAndEquityBundle>(`/api/students/${encodeURIComponent(studentId)}/community-equity/accessibility`, {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('prowessify:a11y-prefs', { detail: updated.accessibilityPrefs }));
  }
  return updated;
}

export async function translateStudyContent(
  studentId: string,
  payload: { sourceText: string; targetLanguage: SupportedLanguage }
): Promise<CommunityAndEquityBundle> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/community-equity/translate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchResourceAccessibilityAudits(): Promise<ResourceAccessibilityAudit[]> {
  const data = await apiFetch<{ audits: ResourceAccessibilityAudit[] }>('/api/resources/accessibility-audit');
  return data.audits;
}

// --- PHASE 5: INSTITUTIONAL & CLASSROOM INTELLIGENCE ---

export async function fetchInstitutionalSuite(institutionId?: string): Promise<InstitutionalSuiteBundle> {
  const qs = institutionId ? `?institutionId=${encodeURIComponent(institutionId)}` : '';
  return apiFetch<InstitutionalSuiteBundle>(`/api/institutional/suite${qs}`);
}

export async function toggleCurriculumCoverage(
  outcomeId: string,
  payload: { covered: boolean; evidenceNote?: string; institutionId?: string }
): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/outcomes/${encodeURIComponent(outcomeId)}/coverage`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function createLessonVersion(payload: {
  title: string;
  subject: string;
  curriculum: string;
  status: 'draft' | 'published';
  sourceOrigin: 'educator_authored' | 'ai_assisted_reviewed';
  contentMarkdown: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/lessons', { method: 'POST', body: JSON.stringify(payload) });
}

export async function createAssessmentRubric(payload: {
  title: string;
  subject: string;
  criteria: { name: string; weightPct: number; descriptor: string }[];
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/rubrics', { method: 'POST', body: JSON.stringify(payload) });
}

export async function createClassAssignment(payload: {
  title: string;
  subject: string;
  curriculum: string;
  dueDate: string;
  rubricId?: string;
  instructions: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/assignments', { method: 'POST', body: JSON.stringify(payload) });
}

export async function fetchAssignmentSubmissions(assignmentId: string): Promise<AssignmentSubmission[]> {
  const data = await apiFetch<{ submissions: AssignmentSubmission[] }>(
    `/api/institutional/assignments/${encodeURIComponent(assignmentId)}/submissions`
  );
  return data.submissions;
}

export async function submitClassAssignment(
  assignmentId: string,
  payload: { studentId?: string; submissionText: string; extensionRequestedUntil?: string }
): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/assignments/${encodeURIComponent(assignmentId)}/submit`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function gradeAssignmentSubmission(
  submissionId: string,
  payload: { scorePct: number; educatorFeedback: string }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/institutional/submissions/${encodeURIComponent(submissionId)}/grade`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function createLivePoll(payload: { questionPrompt: string; options: string[] }): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/polls', { method: 'POST', body: JSON.stringify(payload) });
}

export async function voteLivePoll(pollId: string, selectedIndex: number): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/polls/${encodeURIComponent(pollId)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ selectedIndex }),
  });
}

export async function closeLivePoll(pollId: string): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/polls/${encodeURIComponent(pollId)}/close`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

export async function createTeachingExperiment(payload: {
  title: string;
  hypothesis: string;
  strategyUsed: string;
  cohortObservation: string;
  confoundingFactors: string;
  conclusion?: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/experiments', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updateDifficultyAlert(
  alertId: string,
  payload: { interventionStatus: 'open' | 'educator_reviewing' | 'supported'; educatorActionNote: string }
): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/difficulty-alerts/${encodeURIComponent(alertId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function addSchoolInventoryItem(payload: {
  itemName: string;
  category: 'lab_kit' | 'textbook_set' | 'device_cart' | 'library_room';
  quantityTotal: number;
  locationNote: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/resources', { method: 'POST', body: JSON.stringify(payload) });
}

export async function bookSchoolInventoryItem(
  resourceId: string,
  payload: { bookingDate: string; purpose: string }
): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/resources/${encodeURIComponent(resourceId)}/book`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function addInstitutionalProgramme(payload: {
  programmeName: string;
  objective: string;
  participantsCount: number;
  outcomeSummary: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/programmes', { method: 'POST', body: JSON.stringify(payload) });
}

export async function logTeacherCpd(payload: {
  workshopTitle: string;
  hoursCompleted: number;
  reflectionNotes: string;
  completedDate: string;
}): Promise<InstitutionalSuiteBundle> {
  return apiFetch('/api/institutional/cpd', { method: 'POST', body: JSON.stringify(payload) });
}

export async function verifyTeacherCpd(cpdId: string): Promise<InstitutionalSuiteBundle> {
  return apiFetch(`/api/institutional/cpd/${encodeURIComponent(cpdId)}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

// --- PHASE 6: GROWTH, MEASUREMENT & PERSONAL DEVELOPMENT ---

export interface GrowthMasteryResponse extends GrowthAndMasteryBundle {
  cognitivePuzzleBank: {
    key: string;
    puzzleType: 'pattern' | 'spatial' | 'numerical' | 'logical';
    difficulty: 'foundational' | 'intermediate' | 'advanced';
    prompt: string;
    explanation: string;
  }[];
  citizenshipScenarioBank: {
    scenarioKey: string;
    labKind: 'digital_citizenship' | 'media_literacy';
    title: string;
    prompt: string;
    keyTakeaway: string;
  }[];
  lastExplanation?: string;
}

export async function fetchGrowthMasteryBundle(studentId: string): Promise<GrowthMasteryResponse> {
  return apiFetch<GrowthMasteryResponse>(`/api/students/${encodeURIComponent(studentId)}/growth-mastery`);
}

export async function submitCognitivePuzzle(
  studentId: string,
  payload: { puzzleKey: string; answer: string; strategyNote?: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/puzzles`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitTransferAssessment(
  studentId: string,
  payload: { sourceConcept: string; newContextScenario: string; studentResponse: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/transfer`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createLearningExperiment(
  studentId: string,
  payload: { title: string; methodA: string; methodB: string; metricTracked: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/experiments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function concludeLearningExperiment(
  studentId: string,
  expId: string,
  resultSummary: string
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/experiments/${encodeURIComponent(expId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'concluded', resultSummary }),
  });
}

export async function submitRecommendationFeedback(
  studentId: string,
  payload: { recommendationId: string; recommendationTitle: string; evidenceSummary: string; rating: 'useful' | 'not_useful'; comment?: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/recommendation-feedback`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createPersonalChallenge(
  studentId: string,
  payload: { title: string; targetDays: number; reflectionPrompt: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/challenges`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function checkinPersonalChallenge(
  studentId: string,
  chalId: string,
  latestReflection: string
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/challenges/${encodeURIComponent(chalId)}/checkin`, {
    method: 'POST',
    body: JSON.stringify({ latestReflection }),
  });
}

export async function saveCuriosityBriefToLibrary(studentId: string, briefId: string): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/curiosity/${encodeURIComponent(briefId)}/save`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function addDecisionJournalEntry(
  studentId: string,
  payload: { decisionTitle: string; optionsConsidered: string; expectedOutcome: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/decisions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function addDecisionHindsight(
  studentId: string,
  entryId: string,
  hindsightReflection: string
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/decisions/${encodeURIComponent(entryId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ hindsightReflection }),
  });
}

export async function toggleCelebrationPrivacy(studentId: string, isPublic: boolean): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/celebration-privacy`, {
    method: 'PATCH',
    body: JSON.stringify({ public: isPublic }),
  });
}

export async function submitValuesReflection(
  studentId: string,
  payload: { coreValues: string[]; motivationReflection: string; communityImpactGoal: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/values`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCitizenshipScenario(
  studentId: string,
  payload: { scenarioKey: string; learnerAnalysis: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/citizenship`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createIndependentProject(
  studentId: string,
  payload: { title: string; passionTopic: string; milestones: string[]; reflectionNotes: string }
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/independent-projects`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleIndependentProjectMilestone(
  studentId: string,
  projId: string,
  index: number
): Promise<GrowthMasteryResponse> {
  return apiFetch(`/api/students/${encodeURIComponent(studentId)}/growth-mastery/independent-projects/${encodeURIComponent(projId)}/toggle`, {
    method: 'PATCH',
    body: JSON.stringify({ index }),
  });
}

// --- PHASE 7: ECOSYSTEM & DEVELOPER CONSOLE ---

export async function fetchMarketplaceListings(): Promise<MarketplaceListing[]> {
  const data = await apiFetch<{ listings: MarketplaceListing[] }>('/api/marketplace');
  return data.listings;
}

export async function submitMarketplaceListing(payload: {
  title: string;
  licenseType: 'open_educational_resource' | 'institutional_share' | 'commercial_pending_gateway';
  priceKes?: number;
  versionTag: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiFetch('/api/marketplace/submit', { method: 'POST', body: JSON.stringify(payload) });
}

export async function fetchPublicSystemStatus(): Promise<{
  overallStatus: string;
  activeIncidents: { id: string; title: string; severity: string; status: string; publicSummary: string; openedAt: string }[];
  checkedAt: string;
}> {
  return apiFetch('/api/public/status');
}

export async function fetchDeveloperEcosystemBundle(): Promise<DeveloperEcosystemBundle> {
  return apiFetch<DeveloperEcosystemBundle>('/api/developer/ecosystem');
}

export async function moderateMarketplaceListing(
  listingId: string,
  payload: { moderationStatus: 'approved' | 'rejected' | 'pending'; moderatorNote?: string }
): Promise<DeveloperEcosystemBundle> {
  return apiFetch(`/api/developer/ecosystem/marketplace/${encodeURIComponent(listingId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function saveDeveloperIntegration(payload: {
  institutionId: string;
  institutionName: string;
  providerType: 'lti_1_3' | 'canvas_lms' | 'moodle' | 'google_classroom' | 'custom_sis_webhook';
  endpointUrl: string;
  status: 'unconfigured_needs_credentials' | 'sandbox_validated' | 'disabled';
  setupInstructions: string;
}): Promise<DeveloperEcosystemBundle> {
  return apiFetch('/api/developer/ecosystem/integrations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function mintDeveloperApiKey(payload: {
  label: string;
  scopes: string[];
}): Promise<{ rawKey: string; ecosystem: DeveloperEcosystemBundle }> {
  return apiFetch('/api/developer/ecosystem/api-keys', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeDeveloperApiKey(keyId: string): Promise<DeveloperEcosystemBundle> {
  return apiFetch(`/api/developer/ecosystem/api-keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
    body: JSON.stringify({}),
  });
}

export async function upsertFeatureFlag(
  flagKey: string,
  payload: { description: string; enabled: boolean; rolloutPercentage: number; targetInstitutions?: string[] }
): Promise<DeveloperEcosystemBundle> {
  return apiFetch(`/api/developer/ecosystem/feature-flags/${encodeURIComponent(flagKey)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function createAbExperiment(payload: {
  experimentKey: string;
  title: string;
  linkedFlagKey: string;
  variantA: string;
  variantB: string;
  ethicalGuardrailNote: string;
}): Promise<DeveloperEcosystemBundle> {
  return apiFetch('/api/developer/ecosystem/experiments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAbExperimentStatus(
  expKey: string,
  status: 'draft' | 'running' | 'paused' | 'concluded'
): Promise<DeveloperEcosystemBundle> {
  return apiFetch(`/api/developer/ecosystem/experiments/${encodeURIComponent(expKey)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function openSystemIncident(payload: {
  title: string;
  severity: 'minor' | 'major' | 'critical';
  publicSummary: string;
  internalNotes?: string;
}): Promise<DeveloperEcosystemBundle> {
  return apiFetch('/api/developer/ecosystem/incidents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSystemIncidentStatus(
  incId: string,
  status: 'investigating' | 'identified' | 'monitoring' | 'resolved'
): Promise<DeveloperEcosystemBundle> {
  return apiFetch(`/api/developer/ecosystem/incidents/${encodeURIComponent(incId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function createResearchHypothesis(payload: {
  title: string;
  hypothesisStatement: string;
  stage: 'proposed' | 'observing' | 'validated' | 'archived';
  findingsSummary?: string;
}): Promise<DeveloperEcosystemBundle> {
  return apiFetch('/api/developer/ecosystem/research', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
