import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Home,
  MessageSquare,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { computeHolisticMetrics } from '../lib/analytics';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import { downloadStudentProgressPdf } from '../lib/pdfReport';
import {
  addAcademicRecord,
  addDevelopmentGoal,
  addExtracurricularActivity,
  addInterventionFeedback,
  addPortfolioItem,
  deleteAcademicRecord,
  deleteDevelopmentGoal,
  deleteExtracurricular,
  deletePortfolioItem,
  endorseExtracurricular,
  fetchStudentBundle,
  getClientSessionHeaders,
  populateStarterSample,
  resolveApiUrl,
  reviewAiReport,
  revokeStudentLinkCode,
  rotateStudentLinkCode,
  saveAiReport,
  sendCommunicationMessage,
  updateGoalProgress,
  updateParentalConsent,
  updateStudentProfile,
  verifyAcademicRecord,
  verifyPortfolioItem,
} from '../lib/apiClient';
import type {
  AcademicInsightRecommendation,
  AcademicRecord,
  AiDevelopmentReport,
  CareerMilestone,
  CommunicationMessage,
  CompetencyBand,
  CurriculumSystem,
  DailyHabit,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GoalStreakCheckin,
  GrowthNewsletter,
  InterventionFeedback,
  LearningStyleType,
  PortfolioItem,
  StudentProfile,
  StudentSkill,
  SupportedLanguage,
  UserAccount,
} from '../types/prowessify';
import { AiInsightsPanel } from './AiInsightsPanel';
import { AiTutorPanel, CareerOpportunitiesPanel } from './AiTutorAndCareers';
import {
  AcademicTrendsChart,
  HolisticRadarChart,
  SubjectBreakdownBars,
} from './AnalyticsCharts';
import { CareerAiSimulationPanel } from './CareerAiSimulationPanel';
import { CareerMilestonesTimeline } from './CareerMilestonesTimeline';
import { DailyHabitsPanel } from './DailyHabitsPanel';
import { FocusTimerPanel } from './FocusTimerPanel';
import { GlobalChallengesPanel } from './GlobalChallengesPanel';
import { GoalStreakPanel } from './GoalStreakPanel';
import { GrowthCalendarPanel } from './GrowthCalendarPanel';
import { GrowthNewsletterPanel } from './GrowthNewsletterPanel';
import { GrowthRoadmapPanel } from './GrowthRoadmapPanel';
import { LearningLabsPanel } from './LearningLabsPanel';
import { IntelligenceWorkspacePanel } from './learning/IntelligenceWorkspacePanel';
import { PeerMentorshipPanel } from './PeerMentorshipPanel';
import { SkillsPortfolioPanel } from './SkillsPortfolioPanel';
import { StudentSpotlightPanel } from './StudentSpotlightPanel';
import { StudyCirclesPanel } from './StudyCirclesPanel';
import { ClassroomInstitutionalPanel } from './expansion/ClassroomInstitutionalPanel';
import { CommunityEquityPanel } from './expansion/CommunityEquityPanel';
import { GrowthMasteryPanel } from './expansion/GrowthMasteryPanel';
import { OpportunitiesHubPanel } from './expansion/OpportunitiesHubPanel';
import { PracticeStudioPanel } from './expansion/PracticeStudioPanel';
import { fetchCommunityEquityBundle } from '../lib/expansionApiClient';
import reportCrestImg from '../assets/images/report_crest_emblem_1795499191602.jpg';

type StudentTab =
  | 'overview'
  | 'academics'
  | 'learning_labs'
  | 'intelligence'
  | 'extracurriculars'
  | 'portfolio'
  | 'careers'
  | 'community'
  | 'classroom'
  | 'ai'
  | 'tutor'
  | 'comms';

interface StudentWorkspaceProps {
  student: StudentProfile;
  currentUser: UserAccount;
  language: SupportedLanguage;
  onRefreshStudents: () => Promise<void>;
}

export const StudentWorkspace: React.FC<StudentWorkspaceProps> = ({
  student,
  currentUser,
  language,
  onRefreshStudents,
}) => {
  const [activeTab, setActiveTab] = useState<StudentTab>('overview');
  const [loadingBundle, setLoadingBundle] = useState(true);
  const [academics, setAcademics] = useState<AcademicRecord[]>([]);
  const [extracurriculars, setExtracurriculars] = useState<ExtracurricularActivity[]>([]);
  const [goals, setGoals] = useState<DevelopmentGoal[]>([]);
  const [habits, setHabits] = useState<DailyHabit[]>([]);
  const [goalStreakCheckins, setGoalStreakCheckins] = useState<GoalStreakCheckin[]>([]);
  const [skills, setSkills] = useState<StudentSkill[]>([]);
  const [careerMilestones, setCareerMilestones] = useState<CareerMilestone[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [portfolioItems, setPortfolioItems] = useState<PortfolioItem[]>([]);
  const [messages, setMessages] = useState<CommunicationMessage[]>([]);
  const [feedback, setFeedback] = useState<InterventionFeedback[]>([]);
  const [aiReports, setAiReports] = useState<AiDevelopmentReport[]>([]);
  const [newsletters, setNewsletters] = useState<GrowthNewsletter[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [learningHubSection, setLearningHubSection] = useState<'labs' | 'practice'>('labs');
  const [careerHubSection, setCareerHubSection] = useState<'pathways' | 'opportunities'>('pathways');
  const [communityHubSection, setCommunityHubSection] = useState<
    'equity' | 'circles' | 'mentorship' | 'challenges'
  >('equity');
  const [aiHubSection, setAiHubSection] = useState<'report' | 'growth_mastery'>('report');

  const isGuest = Boolean(currentUser.isGuest);
  const isOwner = !isGuest && student.ownerUid === currentUser.uid;
  const isTeacher =
    !isGuest &&
    (student.linkedTeacherUids.includes(currentUser.uid) ||
      currentUser.role === 'teacher' ||
      currentUser.role === 'school_admin' ||
      currentUser.role === 'platform_owner');
  const isVerifiedEducator =
    !isGuest &&
    (currentUser.role === 'platform_owner' ||
      (currentUser.verificationStatus === 'verified' &&
        ((currentUser.role === 'teacher' && student.linkedTeacherUids.includes(currentUser.uid)) ||
          (currentUser.role === 'school_admin' &&
            Boolean(currentUser.institutionId) &&
            student.institutionId === currentUser.institutionId))));
  const isParent =
    !isGuest && (student.linkedParentUids.includes(currentUser.uid) || currentUser.role === 'parent');
  const canModify = !isGuest && (isOwner || isTeacher);

  // Edit profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [editCurriculum, setEditCurriculum] = useState<CurriculumSystem>(student.curriculum);
  const [editLearningStyle, setEditLearningStyle] = useState<LearningStyleType>(student.learningStyle);
  const [editBio, setEditBio] = useState(student.bio || '');
  const [editInterests, setEditInterests] = useState(student.interests.join(', '));
  const [editTalents, setEditTalents] = useState(student.talents.join(', '));
  const [editA11yNeeds, setEditA11yNeeds] = useState((student.accessibilityNeeds || []).join(', '));

  // Academic form state
  const [acadSubject, setAcadSubject] = useState('Mathematics');
  const [acadTitle, setAcadTitle] = useState('');
  const [acadType, setAcadType] = useState<AcademicRecord['assessmentType']>('Exam');
  const [acadCurriculum, setAcadCurriculum] = useState<CurriculumSystem>(student.curriculum);
  const [acadBand, setAcadBand] = useState<CompetencyBand>('Meeting Expectations');
  const [acadScore, setAcadScore] = useState('78');
  const [acadMax, setAcadMax] = useState('100');
  const [acadTerm, setAcadTerm] = useState('2026 Term 2');
  const [acadDate, setAcadDate] = useState('2026-11-15');
  const [acadNotes, setAcadNotes] = useState('');
  const [currFilter, setCurrFilter] = useState<string>('ALL');
  const [acadSearch, setAcadSearch] = useState('');

  // Extracurricular form state
  const [extTitle, setExtTitle] = useState('');
  const [extCategory, setExtCategory] =
    useState<ExtracurricularActivity['category']>('STEM & Competitions');
  const [extRole, setExtRole] = useState('');
  const [extLevel, setExtLevel] =
    useState<ExtracurricularActivity['achievementLevel']>('School Recognition');
  const [extHours, setExtHours] = useState('4');
  const [extConsistency, setExtConsistency] = useState('8');
  const [extNote, setExtNote] = useState('');
  const [extUrl, setExtUrl] = useState('');
  const [extDate, setExtDate] = useState('2026-10-20');

  // Portfolio & Goal forms
  const [portTitle, setPortTitle] = useState('');
  const [portType, setPortType] = useState<PortfolioItem['itemType']>('Project');
  const [portSummary, setPortSummary] = useState('');
  const [portSkills, setPortSkills] = useState('');
  const [portUrl, setPortUrl] = useState('');
  const [portIssuer, setPortIssuer] = useState(student.institutionName || 'School Innovation Lab');
  const [portDate, setPortDate] = useState('2026-11-01');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalDim, setGoalDim] = useState<DevelopmentGoal['dimension']>('Academic Mastery');
  const [goalMetric, setGoalMetric] = useState('');
  const [goalDue, setGoalDue] = useState('2026-12-15');

  // Workspace feedback & starter baseline
  const [workspaceNotice, setWorkspaceNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [loadingStarter, setLoadingStarter] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showTranscriptModal, setShowTranscriptModal] = useState(false);
  const [badgeFilter, setBadgeFilter] = useState<
    'all' | 'earned' | 'in_progress' | 'Academic' | 'Extracurricular'
  >('all');

  // AI Analysis, link management & methodology state
  const [runningAi, setRunningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [linkActionBusy, setLinkActionBusy] = useState(false);
  const [showMethodology, setShowMethodology] = useState(false);
  const [reviewNotesDraft, setReviewNotesDraft] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Communication & Feedback state
  const [msgTopic, setMsgTopic] = useState('Progress Check-In');
  const [msgBody, setMsgBody] = useState('');
  const [fbTitle, setFbTitle] = useState('');
  const [fbRating, setFbRating] = useState(4);
  const [fbSummary, setFbSummary] = useState('');

  const showError = useCallback((err: unknown, fallback: string) => {
    setWorkspaceNotice({
      type: 'error',
      message: err instanceof Error && err.message ? err.message : fallback,
    });
  }, []);

  const showSuccess = useCallback((message: string) => {
    setWorkspaceNotice({ type: 'success', message });
  }, []);

  const loadBundle = useCallback(async () => {
    setLoadingBundle(true);
    try {
      const bundle = await fetchStudentBundle(student.id);
      setAcademics(bundle.academics);
      setExtracurriculars(bundle.extracurriculars);
      setGoals(bundle.goals);
      setHabits(bundle.habits || []);
      setGoalStreakCheckins(bundle.goalStreakCheckins || []);
      setSkills(bundle.skills || []);
      setCareerMilestones(bundle.careerMilestones || []);
      setFocusSessions(bundle.focusSessions || []);
      setPortfolioItems(bundle.portfolioItems);
      setMessages(bundle.messages);
      setFeedback(bundle.feedback);
      setAiReports(bundle.aiReports);
      setNewsletters(bundle.newsletters || []);
    } catch (err) {
      showError(err, 'Unable to load student development records.');
    } finally {
      setLoadingBundle(false);
    }
  }, [student.id, showError]);

  useEffect(() => {
    void loadBundle();
    fetchCommunityEquityBundle(student.id)
      .then((ce) => {
        if (typeof window !== 'undefined' && ce.accessibilityPrefs) {
          window.dispatchEvent(new CustomEvent('prowessify:a11y-prefs', { detail: ce.accessibilityPrefs }));
        }
      })
      .catch(() => {
        // non-blocking a11y sync
      });
  }, [student.id, loadBundle]);

  useEffect(() => {
    setEditCurriculum(student.curriculum);
    setEditLearningStyle(student.learningStyle);
    setEditBio(student.bio || '');
    setEditInterests(student.interests.join(', '));
    setEditTalents(student.talents.join(', '));
    setEditA11yNeeds((student.accessibilityNeeds || []).join(', '));
  }, [
    student.id,
    student.curriculum,
    student.learningStyle,
    student.bio,
    student.interests,
    student.talents,
    student.accessibilityNeeds,
  ]);

  useEffect(() => {
    if (!showTranscriptModal) {
      document.body.classList.remove('printing-transcript');
      return;
    }
    const onAfterPrint = () => {
      document.body.classList.remove('printing-transcript');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('printing-transcript');
    };
  }, [showTranscriptModal]);

  const handlePrintTranscript = () => {
    hapticNav();
    document.body.classList.add('printing-transcript');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const metrics = computeHolisticMetrics(
    student,
    academics,
    extracurriculars,
    goals,
    portfolioItems
  );

  const latestReport = aiReports[0] ?? null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceNotice(null);
    try {
      await updateStudentProfile(student.id, {
        curriculum: editCurriculum,
        learningStyle: editLearningStyle,
        bio: editBio,
        interests: editInterests.split(',').map((s) => s.trim()).filter(Boolean),
        talents: editTalents.split(',').map((s) => s.trim()).filter(Boolean),
        accessibilityNeeds: editA11yNeeds.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setEditingProfile(false);
      await onRefreshStudents();
      hapticSuccess();
      showSuccess('Holistic student profile updated.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to update student profile.');
    }
  };

  const handleAddAcademic = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceNotice(null);
    try {
      await addAcademicRecord(student.id, {
        subject: acadSubject,
        title: acadTitle,
        assessmentType: acadType,
        curriculumSystem: acadCurriculum,
        competencyBand: acadBand,
        score: Number(acadScore),
        maxScore: Number(acadMax),
        term: acadTerm,
        recordedAt: acadDate,
        teacherNotes: acadNotes,
      });
      setAcadTitle('');
      setAcadNotes('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Academic assessment saved.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to save academic record.');
    }
  };

  const handleAddExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceNotice(null);
    try {
      await addExtracurricularActivity(student.id, {
        title: extTitle,
        category: extCategory,
        role: extRole,
        achievementLevel: extLevel,
        hoursPerWeek: Number(extHours),
        consistencyScore: Number(extConsistency),
        evidenceNote: extNote,
        evidenceUrl: extUrl,
        dateAchieved: extDate,
      });
      setExtTitle('');
      setExtRole('');
      setExtNote('');
      setExtUrl('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Extracurricular activity added.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to add extracurricular activity.');
    }
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceNotice(null);
    try {
      await addPortfolioItem(student.id, {
        title: portTitle,
        itemType: portType,
        summary: portSummary,
        skillsDemonstrated: portSkills.split(',').map((s) => s.trim()).filter(Boolean),
        artifactUrl: portUrl.trim(),
        issuedBy: portIssuer,
        dateCompleted: portDate,
      });
      setPortTitle('');
      setPortSummary('');
      setPortSkills('');
      setPortUrl('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Portfolio item published.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to publish portfolio artifact.');
    }
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceNotice(null);
    try {
      await addDevelopmentGoal(student.id, {
        title: goalTitle,
        dimension: goalDim,
        targetMetric: goalMetric,
        dueDate: goalDue,
      });
      setGoalTitle('');
      setGoalMetric('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Development goal added.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to add personal goal.');
    }
  };

  const handleCreateGoalFromInsight = async (rec: AcademicInsightRecommendation) => {
    setWorkspaceNotice(null);
    try {
      const due = new Date();
      due.setDate(due.getDate() + 14);
      const dueDateIso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(
        due.getDate()
      ).padStart(2, '0')}`;
      await addDevelopmentGoal(student.id, {
        title: `${rec.subjectOrArea}: ${rec.title}`.slice(0, 140),
        dimension: 'Academic Mastery',
        targetMetric: (rec.suggestedTargetMetric || rec.expectedOutcome).slice(0, 140),
        dueDate: dueDateIso,
      });
      await loadBundle();
      showSuccess('Goal created from AI Insight and synced with your Growth Calendar.');
    } catch (err) {
      showError(err, 'Unable to create goal from AI Insight.');
      throw err;
    }
  };

  const handlePopulateStarterSample = async () => {
    setLoadingStarter(true);
    setWorkspaceNotice(null);
    try {
      await populateStarterSample(student.id);
      await loadBundle();
      hapticSuccess();
      showSuccess('Loaded starter assessments, activities, portfolio artifact, and goal.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to load starter baseline.');
    } finally {
      setLoadingStarter(false);
    }
  };

  const handleExportCsv = () => {
    hapticNav();
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows: string[][] = [
      ['Section', 'Title / Subject', 'Category / Curriculum', 'Score / Metric', 'Date / Term', 'Verification'],
      [
        'Summary',
        student.fullName,
        `${student.curriculum} · ${student.gradeLevel}`,
        `Holistic Index ${metrics.overallHolisticIndex}/100`,
        `Academic Avg ${metrics.academicAverage}%`,
        student.parentalConsentVerified ? 'Consent Verified' : 'Consent Pending',
      ],
      ...academics.map((a) => [
        'Academic',
        `${a.subject} - ${a.title}`,
        `${a.curriculumSystem || student.curriculum} (${a.assessmentType})`,
        `${a.score}/${a.maxScore} (${a.percentage}%)`,
        `${a.term} (${a.recordedAt})`,
        a.verifiedByTeacher ? 'Verified' : 'Self-Logged',
      ]),
      ...extracurriculars.map((e) => [
        'Extracurricular',
        `${e.title} (${e.role})`,
        `${e.category} · ${e.achievementLevel}`,
        `${e.hoursPerWeek} hrs/wk · Consistency ${e.consistencyScore}/10`,
        e.dateAchieved,
        e.endorsedByTeacher ? 'Endorsed' : 'Logged',
      ]),
      ...goals.map((g) => [
        'Goal',
        g.title,
        g.dimension,
        `${g.progress}% (${g.status})`,
        `Due ${g.dueDate}`,
        g.targetMetric,
      ]),
    ];

    const csvContent = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${student.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-prowessify-record.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    hapticSuccess();
    showSuccess('Exported holistic student record as CSV.');
  };

  const handleDownloadPdfReport = () => {
    setGeneratingPdf(true);
    setWorkspaceNotice(null);
    try {
      const filename = downloadStudentProgressPdf({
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
        latestNewsletter: newsletters[0] ?? null,
      });
      hapticSuccess();
      showSuccess(`Downloaded progress report (${filename}).`);
    } catch (err) {
      hapticError();
      showError(err, 'Unable to generate PDF progress report.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    if (!student.parentalConsentVerified) {
      hapticError();
      setAiError(
        'Parental Consent Required: A linked Parent/Guardian must grant data consent before PROWESSIFY Intelligence holistic reports can be generated.'
      );
      return;
    }
    setRunningAi(true);
    setAiError(null);
    try {
      const audience =
        currentUser.role === 'parent'
          ? 'parent'
          : currentUser.role === 'teacher'
            ? 'teacher'
            : 'student';

      const resp = await fetch(resolveApiUrl('/api/ai/analyze'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          studentId: student.id,
          student,
          academics,
          extracurriculars,
          goals,
          portfolioItems,
          audience,
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant data consent before generating AI reports.'
          );
        }
        throw new Error(data.error || 'AI analysis failed.');
      }

      if (isGuest) {
        const transientReport: AiDevelopmentReport = {
          id: `guest_report_${Date.now()}`,
          studentId: student.id,
          studentOwnerUid: student.ownerUid,
          authorizedUids: [currentUser.uid],
          audience,
          generatedByUid: currentUser.uid,
          createdAt: new Date().toISOString(),
          overallPotentialIndex: Number(data.overallPotentialIndex ?? metrics.overallHolisticIndex),
          academicIndex: Number(data.academicIndex ?? metrics.academicAverage),
          practicalCreativeIndex: Number(data.practicalCreativeIndex ?? metrics.practicalCreativeScore),
          leadershipSocialIndex: Number(data.leadershipSocialIndex ?? metrics.leadershipSocialScore),
          consistencyIndex: Number(data.consistencyIndex ?? metrics.consistencyScore),
          executiveSummary: String(data.executiveSummary || ''),
          learningStyleInsight: String(data.learningStyleInsight || ''),
          hiddenStrengths: Array.isArray(data.hiddenStrengths) ? data.hiddenStrengths : [],
          learningPatterns: Array.isArray(data.learningPatterns) ? data.learningPatterns : [],
          recurringWeaknesses: Array.isArray(data.recurringWeaknesses) ? data.recurringWeaknesses : [],
          anomaliesDetected: Array.isArray(data.anomaliesDetected) ? data.anomaliesDetected : [],
          predictedDifficulties: Array.isArray(data.predictedDifficulties) ? data.predictedDifficulties : [],
          personalizedStrategies: Array.isArray(data.personalizedStrategies) ? data.personalizedStrategies : [],
          parentTeacherGuidance: String(data.parentTeacherGuidance || ''),
          recommendedCareers: Array.isArray(data.recommendedCareers) ? data.recommendedCareers : [],
          advisoryDisclaimer: String(
            data.advisoryDisclaimer || 'Sandbox preview only — not saved to persistent learner database.'
          ),
          modelUsed: data.modelUsed,
          dataSufficiency: data.dataSufficiency,
          limitations: Array.isArray(data.limitations) ? data.limitations : [],
          inputSummary: data.inputSummary,
          reviewStatus: 'pending_review',
        };
        setAiReports((prev) => [transientReport, ...prev]);
        setActiveTab('ai');
        setAiHubSection('report');
        showSuccess('Generated live holistic AI report in Guest Sandbox (not saved to database).');
        hapticSuccess();
        return;
      }

      await saveAiReport(student.id, {
        audience,
        ...data,
        modelUsed: data.modelUsed,
        dataSufficiency: data.dataSufficiency,
        limitations: data.limitations,
        inputSummary: data.inputSummary,
        advisoryDisclaimer: data.advisoryDisclaimer,
      });
      await loadBundle();
      setActiveTab('ai');
      setAiHubSection('report');
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI report.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setWorkspaceNotice(null);
    try {
      await sendCommunicationMessage(student.id, {
        topic: msgTopic,
        body: msgBody,
      });
      setMsgBody('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Message posted to communication log.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to send message.');
    }
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTitle.trim() || !fbSummary.trim()) return;
    setWorkspaceNotice(null);
    try {
      await addInterventionFeedback(student.id, {
        interventionTitle: fbTitle,
        effectivenessRating: fbRating,
        outcomeSummary: fbSummary,
      });
      setFbTitle('');
      setFbSummary('');
      await loadBundle();
      hapticSuccess();
      showSuccess('Intervention evaluation recorded.');
    } catch (err) {
      hapticError();
      showError(err, 'Unable to record intervention evaluation.');
    }
  };

  const copyLinkCode = () => {
    navigator.clipboard.writeText(student.linkCode);
    hapticSuccess();
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyParentInvite = () => {
    const shareOrigin =
      typeof window !== 'undefined'
        ? window.location.origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
        : '';
    const inviteUrl = `${shareOrigin}/?link=${encodeURIComponent(student.linkCode)}`;
    navigator.clipboard.writeText(inviteUrl);
    hapticSuccess();
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2200);
  };

  type StudentHubId = 'home' | 'study' | 'ai_hub' | 'growth' | 'connect';

  const workspaceHubs: {
    id: StudentHubId;
    label: string;
    shortLabel: string;
    description: string;
    icon: React.FC<{ className?: string }>;
    tabs: { id: StudentTab; label: string }[];
  }[] = [
    {
      id: 'home',
      label: 'Home',
      shortLabel: 'Home',
      description: 'Progress overview & academic records',
      icon: Home,
      tabs: [
        { id: 'overview', label: t(language, 'tabOverview') },
        { id: 'academics', label: t(language, 'tabAcademics') },
      ],
    },
    {
      id: 'study',
      label: 'Study',
      shortLabel: 'Study',
      description: 'Labs, practice exercises & mastery tracking',
      icon: BookOpen,
      tabs: [
        { id: 'learning_labs', label: 'Labs & Practice' },
        { id: 'intelligence', label: 'Mastery Engine' },
      ],
    },
    {
      id: 'ai_hub',
      label: 'AI Tutor',
      shortLabel: 'Tutor',
      description: 'Study tutor, reports & growth studio',
      icon: Sparkles,
      tabs: [
        { id: 'tutor', label: t(language, 'tabTutor') },
        { id: 'ai', label: t(language, 'tabAiInsights') },
      ],
    },
    {
      id: 'growth',
      label: 'Growth',
      shortLabel: 'Growth',
      description: 'Talents, portfolio goals & career paths',
      icon: Compass,
      tabs: [
        { id: 'extracurriculars', label: t(language, 'tabExtracurriculars') },
        { id: 'portfolio', label: t(language, 'tabPortfolio') },
        { id: 'careers', label: t(language, 'tabCareers') },
      ],
    },
    {
      id: 'connect',
      label: 'Connect',
      shortLabel: 'Connect',
      description: 'Community circles, messages & classroom',
      icon: MessageSquare,
      tabs: [
        { id: 'community', label: 'Community & Circles' },
        { id: 'comms', label: t(language, 'tabComms') },
        ...(student.institutionId && !isGuest
          ? [{ id: 'classroom' as const, label: 'School Classroom' }]
          : []),
      ],
    },
  ];

  const activeHub =
    workspaceHubs.find((hub) => hub.tabs.some((tab) => tab.id === activeTab)) || workspaceHubs[0];

  const totalDeepWorkMinutes = focusSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const deepWorkHours = (totalDeepWorkMinutes / 60).toFixed(1);

  const radarAxes = [
    { label: 'Academic', value: metrics.academicAverage },
    { label: 'Practical', value: metrics.practicalCreativeScore },
    { label: 'Leadership', value: metrics.leadershipSocialScore },
    { label: 'Consistency', value: metrics.consistencyScore },
    { label: 'Goal Momentum', value: metrics.goalMomentumScore },
  ];

  const normalizedAcadQuery = acadSearch.trim().toLowerCase();
  const filteredAcademics = academics.filter((a) => {
    const matchesCurr = currFilter === 'ALL' || (a.curriculumSystem || student.curriculum) === currFilter;
    const matchesSearch =
      !normalizedAcadQuery ||
      a.subject.toLowerCase().includes(normalizedAcadQuery) ||
      a.title.toLowerCase().includes(normalizedAcadQuery) ||
      a.term.toLowerCase().includes(normalizedAcadQuery) ||
      (a.competencyBand || '').toLowerCase().includes(normalizedAcadQuery);
    return matchesCurr && matchesSearch;
  });

  return (
    <>
      <div className="space-y-6 pb-24 md:pb-6 transcript-hide-on-print">
      {/* Student Identity Hero */}
      <div className="pf-hero-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-lg no-print">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
            <span className="font-bold text-emerald-300">{student.curriculum}</span>
            <span aria-hidden="true">·</span>
            <span>{student.gradeLevel}</span>
            <span aria-hidden="true">·</span>
            <span>{student.learningStyle}</span>
            <span aria-hidden="true">·</span>
            <span>{student.institutionName || 'Independent Learner'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">{student.fullName}</h1>
          <p className="text-sm text-white/80 max-w-2xl">
            {student.bio || 'Holistic student development portfolio and progress record.'}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-white/75">
            {isGuest ? (
              <span className="inline-flex items-center gap-2 text-emerald-300 font-semibold">
                Sample Learner Sandbox · Read-only records with interactive AI tools
              </span>
            ) : (
              <>
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span>Link Code:</span>
                  <button
                    type="button"
                    onClick={copyLinkCode}
                    className="font-mono font-bold text-white hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {student.linkCode || 'REVOKED'}
                    {student.linkCode && <Copy className="w-3 h-3" />}
                    {copiedCode && <span className="text-emerald-300 ml-1">Copied</span>}
                  </button>
                  {student.linkCodeExpiresAt && student.linkCode && (
                    <span className="text-[11px] text-white/60">
                      (exp {new Date(student.linkCodeExpiresAt).toLocaleDateString()})
                    </span>
                  )}
                  {(isOwner || isParent || isTeacher) && (
                    <>
                      <button
                        type="button"
                        disabled={linkActionBusy}
                        onClick={async () => {
                          setLinkActionBusy(true);
                          try {
                            await rotateStudentLinkCode(student.id);
                            await onRefreshStudents();
                            hapticSuccess();
                            showSuccess('Student Link Code rotated with a fresh 14-day expiry.');
                          } catch (err) {
                            hapticError();
                            showError(err, 'Unable to rotate Link Code.');
                          } finally {
                            setLinkActionBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] text-white cursor-pointer disabled:opacity-50"
                        title="Generate a new 8-character Link Code and invalidate previous codes"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        Rotate Code
                      </button>
                      {student.linkCode && (
                        <button
                          type="button"
                          disabled={linkActionBusy}
                          onClick={async () => {
                            setLinkActionBusy(true);
                            try {
                              await revokeStudentLinkCode(student.id);
                              await onRefreshStudents();
                              hapticSuccess();
                              showSuccess('Active Link Codes revoked. Rotate anytime to issue a new code.');
                            } catch (err) {
                              hapticError();
                              showError(err, 'Unable to revoke Link Code.');
                            } finally {
                              setLinkActionBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-[11px] text-rose-200 cursor-pointer disabled:opacity-50"
                          title="Revoke active Link Codes so no new guardians/teachers can link until rotated"
                        >
                          <Ban className="w-2.5 h-2.5" />
                          Revoke
                        </button>
                      )}
                    </>
                  )}
                </span>
                {student.linkCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={copyParentInvite}
                      className="text-white/90 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <Share2 className="w-3 h-3" />
                      {copiedInvite ? 'Parent Invite Copied' : 'Copy Parent Invite'}
                    </button>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span
                  className={
                    student.parentalConsentVerified
                      ? 'text-emerald-300 font-semibold'
                      : 'text-amber-200 font-semibold'
                  }
                >
                  {student.parentalConsentVerified
                    ? 'Parental Consent Verified'
                    : 'Consent Pending · AI Locked'}
                </span>
                {(isParent || currentUser.role === 'platform_owner') && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await updateParentalConsent(student.id, {
                          status: student.parentalConsentVerified ? 'withdrawn' : 'granted',
                          consentVersion: 'v2026.1',
                        });
                        await onRefreshStudents();
                        hapticSuccess();
                      } catch (err) {
                        hapticError();
                        showError(err, 'Unable to update parental consent.');
                      }
                    }}
                    className="text-emerald-300 underline cursor-pointer"
                  >
                    {student.parentalConsentVerified ? 'Withdraw Consent' : 'Grant Consent'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[11px] uppercase tracking-wider text-white/70">Potential Index</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-300">
              {metrics.overallHolisticIndex}/100
            </p>
          </div>

          {(isOwner || (!isGuest && (currentUser.role === 'school_admin' || currentUser.role === 'platform_owner'))) && (
            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setEditingProfile((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-white/10 border border-white/20 rounded-xl hover:bg-white/20 cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
          )}
          <button
            type="button"
            onClick={handleRunAiAnalysis}
            disabled={runningAi}
            title={
              student.parentalConsentVerified
                ? 'Run server-side Prowessify holistic analysis'
                : 'Requires guardian parental consent before running external AI profiling'
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-white text-[#1E1B4B] text-xs font-bold rounded-xl hover:bg-white/90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {runningAi ? 'Running AI Engine...' : t(language, 'runAiAnalysis')}
          </button>
        </div>
      </div>

      {workspaceNotice && (
        <div
          className={`p-4 rounded-2xl text-sm flex items-center justify-between gap-3 no-print ${
            workspaceNotice.type === 'error'
              ? 'bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-[var(--pf-danger)]'
              : 'bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-[var(--pf-success)]'
          }`}
        >
          <span>{workspaceNotice.message}</span>
          <button
            type="button"
            onClick={() => setWorkspaceNotice(null)}
            className="text-xs font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {aiError && (
        <div className="p-4 bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 rounded-2xl text-sm text-[var(--pf-danger)]">
          {aiError}
        </div>
      )}

      {/* Profile Editor Drawer */}
      {editingProfile && (
        <form onSubmit={handleSaveProfile} className="pf-card p-6 space-y-4 no-print">
          <h3 className="text-sm font-bold text-[var(--pf-ink)]">
            Update Holistic Profile &amp; Accommodations
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                Curriculum System
              </label>
              <select
                value={editCurriculum}
                onChange={(e) => setEditCurriculum(e.target.value as CurriculumSystem)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                Learning Style
              </label>
              <select
                value={editLearningStyle}
                onChange={(e) => setEditLearningStyle(e.target.value as LearningStyleType)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                Learning Support / Accessibility Needs
              </label>
              <input
                type="text"
                value={editA11yNeeds}
                onChange={(e) => setEditA11yNeeds(e.target.value)}
                placeholder="e.g., Extended Exam Time, Audio Notes"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Interests</label>
              <input
                type="text"
                value={editInterests}
                onChange={(e) => setEditInterests(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                Talents &amp; Demonstrated Strengths
              </label>
              <input
                type="text"
                value={editTalents}
                onChange={(e) => setEditTalents(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Personal Bio</label>
            <textarea
              rows={2}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="px-4 py-2 min-h-[44px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Primary 5-Hub Taskbar (Desktop) + Scoped Section Sub-Navigation */}
      <div className="space-y-3 no-print">
        <nav
          aria-label="Workspace main sections"
          className="hidden md:grid grid-cols-5 gap-2 p-1.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-2xl"
        >
          {workspaceHubs.map((hub) => {
            const Icon = hub.icon;
            const isActiveHub = activeHub.id === hub.id;
            return (
              <button
                key={hub.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  if (!isActiveHub) {
                    setActiveTab(hub.tabs[0].id);
                  }
                }}
                aria-current={isActiveHub ? 'page' : undefined}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 min-h-[52px] rounded-xl text-left transition-all duration-200 ease-out cursor-pointer ${
                  isActiveHub
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm border border-[var(--pf-border)]'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)] hover:bg-[var(--pf-surface)]/60 border border-transparent'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isActiveHub
                      ? 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)]'
                      : 'bg-[var(--pf-surface)] text-[var(--pf-muted)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold leading-tight truncate">{hub.label}</span>
                  <span className="block text-[11px] font-normal text-[var(--pf-muted)] truncate">
                    {hub.tabs.length} views
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-1">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl w-fit max-w-full">
            {activeHub.tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  setActiveTab(tab.id);
                }}
                className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-all duration-200 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--pf-muted)] hidden sm:block">{activeHub.description}</p>
        </div>
      </div>

      {loadingBundle ? (
        <div className="pf-card p-12 text-center text-sm text-[var(--pf-muted)]">
          Loading longitudinal development data...
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {academics.length === 0 && (isOwner || isTeacher) && (
                <div className="pf-card p-6 bg-[var(--pf-accent-soft)] border border-[var(--pf-border-strong)] flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[var(--pf-ink)]">
                      Ready to populate your holistic profile?
                    </h3>
                    <p className="text-xs text-[var(--pf-muted)] max-w-xl">
                      Log your first academic assessment or load a realistic starter baseline (4 subject records, 2 activities, 1 portfolio artifact, and 1 personal goal) to preview the analytics and AI report immediately.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('academics')}
                      className="px-4 py-2.5 min-h-[42px] text-xs font-semibold bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer whitespace-nowrap"
                    >
                      Log First Assessment
                    </button>
                    <button
                      type="button"
                      disabled={loadingStarter}
                      onClick={handlePopulateStarterSample}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {loadingStarter ? 'Loading Baseline...' : 'Load Example Baseline'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 no-print">
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setShowTranscriptModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Official Transcript
                </button>
                <button
                  type="button"
                  disabled={generatingPdf}
                  onClick={handleDownloadPdfReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-success)] text-white rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {generatingPdf ? 'Generating PDF...' : 'Download Report'}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                  Export Record CSV
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="pf-card p-5">
                  <p className="text-xs font-medium text-[var(--pf-muted)]">{t(language, 'holisticIndex')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-1">
                    {metrics.overallHolisticIndex}/100
                  </p>
                </div>
                <div className="pf-card p-5">
                  <p className="text-xs font-medium text-[var(--pf-muted)]">{t(language, 'academicAvg')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                    {metrics.academicAverage}%
                  </p>
                </div>
                <div className="pf-card p-5">
                  <p className="text-xs font-medium text-[var(--pf-muted)]">{t(language, 'practicalCreative')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                    {metrics.practicalCreativeScore}/100
                  </p>
                </div>
                <div className="pf-card p-5">
                  <p className="text-xs font-medium text-[var(--pf-muted)]">{t(language, 'leadershipScore')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                    {metrics.leadershipSocialScore}/100
                  </p>
                </div>
                <div className="pf-card p-5 col-span-2 lg:col-span-1">
                  <p className="text-xs font-medium text-[var(--pf-muted)]">Development XP</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-1">
                    {metrics.computedXp} XP
                  </p>
                </div>
              </div>

              {/* Holistic Scoring Transparency & Evidence Confidence */}
              <div className="pf-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-bold text-[var(--pf-ink)]">Evidence Confidence:</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        metrics.confidenceLevel === 'High'
                          ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                          : metrics.confidenceLevel === 'Moderate'
                            ? 'bg-[var(--pf-warning-soft)] text-[var(--pf-warning)]'
                            : 'bg-[var(--pf-danger-soft)] text-[var(--pf-danger)]'
                      }`}
                    >
                      {metrics.confidenceLevel} ({metrics.dataCompletenessPct}% coverage)
                    </span>
                    {metrics.missingDimensions.length > 0 && (
                      <span className="text-[var(--pf-muted)]">
                        Missing: {metrics.missingDimensions.join(', ')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setShowMethodology((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                  >
                    How Holistic Index Is Calculated
                    {showMethodology ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {showMethodology && (
                  <div className="pt-3 border-t border-[var(--pf-border)] space-y-3">
                    <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
                      {metrics.methodologySummary}
                    </p>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {metrics.metricBreakdowns.map((b) => (
                        <div
                          key={b.key}
                          className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[var(--pf-ink)]">{b.label}</span>
                            <span className="font-mono font-bold text-[var(--pf-accent)]">
                              {b.score}/100 ({b.weightPct}%)
                            </span>
                          </div>
                          <p
                            className={`text-[11px] font-semibold ${
                              b.hasDirectEvidence ? 'text-[var(--pf-success)]' : 'text-[var(--pf-warning)]'
                            }`}
                          >
                            {b.statusLabel}
                          </p>
                          <p className="text-[11px] text-[var(--pf-muted)] leading-relaxed">
                            {b.formulaNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Multidimensional Potential Profile
                  </h3>
                  <HolisticRadarChart axes={radarAxes} primaryLabel={student.fullName.split(' ')[0]} />
                </div>

                <div className="lg:col-span-7 pf-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-[var(--pf-ink)]">Academic Trends</h3>
                      <p className="text-xs text-[var(--pf-muted)]">
                        Grade progression across assessments and terms
                      </p>
                    </div>
                    <span className="text-xs text-[var(--pf-muted)] font-mono tabular-nums">
                      {academics.length} assessments
                    </span>
                  </div>
                  <AcademicTrendsChart academics={academics} termSeries={metrics.termSeries} />
                  {metrics.anomalies.length > 0 && (
                    <div className="p-4 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 space-y-1">
                      <p className="text-xs font-semibold text-[var(--pf-danger)] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-[var(--pf-danger)]" />
                        Performance Shift Detected
                      </p>
                      {metrics.anomalies.map((anom, i) => (
                        <p key={i} className="text-xs text-[var(--pf-ink)]">
                          {anom}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Subject Mastery &amp; Support Needs
                  </h3>
                  <SubjectBreakdownBars subjects={metrics.subjectSummaries} />
                </div>

                <div className="lg:col-span-6 pf-card p-6 space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-[var(--pf-ink)]">Strengths &amp; Growth Areas</h3>
                    <div className="grid sm:grid-cols-2 gap-4 mt-3">
                      <div>
                        <p className="text-xs font-semibold text-[var(--pf-success)] mb-1.5">
                          Identified Strengths
                        </p>
                        {metrics.topStrengths.length === 0 ? (
                          <p className="text-xs text-[var(--pf-muted)]">Add records to surface strengths.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-[var(--pf-ink)]">
                            {metrics.topStrengths.map((s) => (
                              <li key={s}>· {s}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[var(--pf-danger)] mb-1.5">
                          Subjects Needing Support
                        </p>
                        {metrics.struggleSubjects.length === 0 ? (
                          <p className="text-xs text-[var(--pf-muted)]">No acute academic risk flags.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-[var(--pf-ink)]">
                            {metrics.struggleSubjects.map((s) => (
                              <li key={s.subject}>
                                · {s.subject} ({s.average}%)
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[var(--pf-border)] space-y-2 text-xs text-[var(--pf-muted)]">
                    <div className="flex items-center justify-between">
                      <span>Badges Earned</span>
                      <span className="font-mono font-bold text-[var(--pf-accent)] tabular-nums">
                        {metrics.growthBadges.filter((b) => b.unlocked).length} /{' '}
                        {metrics.growthBadges.length} Unlocked
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Career Milestones</span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          setActiveTab('careers');
                        }}
                        className="font-mono font-bold text-[var(--pf-success)] hover:underline tabular-nums cursor-pointer"
                      >
                        {careerMilestones.filter((m) => m.status === 'Completed').length} /{' '}
                        {careerMilestones.length} Completed · Open Timeline
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Deep Work Logged</span>
                      <span className="font-mono font-bold text-[var(--pf-accent)] tabular-nums">
                        {deepWorkHours} hrs ({focusSessions.length} sessions)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Skills Documented</span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          setActiveTab('portfolio');
                        }}
                        className="font-mono font-bold text-[var(--pf-success)] hover:underline tabular-nums cursor-pointer"
                      >
                        {skills.length} Skills · Open Skills Portfolio →
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Peer Study Groups</span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          setActiveTab('community');
                          setCommunityHubSection('circles');
                        }}
                        className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                      >
                        Discover Study Circles →
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>1-on-1 Coaching</span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          setActiveTab('community');
                          setCommunityHubSection('mentorship');
                        }}
                        className="font-semibold text-[var(--pf-success)] hover:underline cursor-pointer"
                      >
                        Open Peer Mentorship →
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Weekly Missions</span>
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          setActiveTab('community');
                          setCommunityHubSection('challenges');
                        }}
                        className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                      >
                        Compete in Global Challenges →
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Insights: Academic Trends & Personalized Improvement Recommendations */}
              <AiInsightsPanel
                student={student}
                academics={academics}
                metrics={metrics}
                focusSessions={focusSessions}
                habits={habits}
                language={language}
                canEdit={isOwner || isTeacher}
                onCreateGoalFromInsight={handleCreateGoalFromInsight}
                onOpenAcademicsTab={() => setActiveTab('academics')}
                onOpenTutorTab={() => setActiveTab('tutor')}
              />

              {/* Pomodoro Focus Timer & Deep Work Tracker */}
              <FocusTimerPanel
                studentId={student.id}
                academics={academics}
                sessions={focusSessions}
                canEdit={isOwner || isTeacher}
                onSessionsChanged={setFocusSessions}
                onError={showError}
              />

              {/* Holistic Growth Calendar */}
              <GrowthCalendarPanel
                goals={goals}
                careerMilestones={careerMilestones}
                focusSessions={focusSessions}
                habits={habits}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />

              {/* Scrollable Interactive Long-Term Growth Roadmap */}
              <GrowthRoadmapPanel
                studentId={student.id}
                studentName={student.fullName}
                studentInterests={student.interests}
                milestones={careerMilestones}
                canEdit={isOwner || isTeacher}
                onMilestonesChanged={setCareerMilestones}
                onOpenCareersTab={() => {
                  hapticNav();
                  setActiveTab('careers');
                }}
                onError={showError}
              />

              {/* Daily Habits Momentum Tracker */}
              <DailyHabitsPanel
                studentId={student.id}
                habits={habits}
                canEdit={isOwner || isTeacher}
                onHabitsChanged={setHabits}
                onError={showError}
              />

              {/* Goal Streak Visual Consistency Calendar */}
              <GoalStreakPanel
                studentId={student.id}
                goals={goals}
                checkins={goalStreakCheckins}
                canEdit={isOwner || isTeacher}
                onCheckinsChanged={setGoalStreakCheckins}
                onError={showError}
                onOpenGoalsTab={() => {
                  hapticNav();
                  setActiveTab('portfolio');
                }}
              />

              {/* Weekly Growth Newsletter Dashboard Digest */}
              <GrowthNewsletterPanel
                student={student}
                newsletters={newsletters}
                language={language}
                canGenerate={isOwner || isTeacher || isParent}
                onNewslettersChanged={setNewsletters}
                onNavigateTab={(tab) => {
                  hapticNav();
                  setActiveTab(tab);
                }}
                onError={showError}
              />

              {/* Community Recognition: Student Spotlight */}
              <StudentSpotlightPanel
                student={student}
                currentUser={currentUser}
                onError={showError}
              />

              {/* Growth Badges Showcase */}
              <div className="pf-card p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
                  <div>
                    <p className="text-xs font-semibold text-[var(--pf-accent)]">
                      Achievement &amp; Engagement
                    </p>
                    <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">
                      Growth Badges
                    </h3>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      Earned automatically as you log assessments, lead activities, publish portfolio projects, and complete goals.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-[var(--pf-success)] tabular-nums">
                      +
                      {metrics.growthBadges
                        .filter((b) => b.unlocked)
                        .reduce((sum, b) => sum + b.xpReward, 0)}{' '}
                      Badge XP
                    </span>
                    <div
                      role="tablist"
                      aria-label="Filter growth badges"
                      className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] rounded-xl overflow-x-auto max-w-full"
                    >
                      {[
                        { id: 'all' as const, label: 'All' },
                        { id: 'earned' as const, label: 'Earned' },
                        { id: 'in_progress' as const, label: 'In Progress' },
                        { id: 'Academic' as const, label: 'Academic' },
                        { id: 'Extracurricular' as const, label: 'Activities' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={badgeFilter === tab.id}
                          onClick={() => {
                            hapticSelection();
                            setBadgeFilter(tab.id);
                          }}
                          className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            badgeFilter === tab.id
                              ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                              : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {metrics.growthBadges
                    .filter((b) => {
                      if (badgeFilter === 'earned') return b.unlocked;
                      if (badgeFilter === 'in_progress') return !b.unlocked;
                      if (badgeFilter === 'Academic' || badgeFilter === 'Extracurricular') {
                        return b.category === badgeFilter;
                      }
                      return true;
                    })
                    .map((badge) => {
                      const BadgeIcon =
                        badge.category === 'Academic'
                          ? BookOpen
                          : badge.category === 'Extracurricular'
                            ? Compass
                            : badge.category === 'Portfolio'
                              ? Award
                              : Target;
                      const iconTone = badge.unlocked
                        ? badge.tier === 'Gold'
                          ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                          : badge.tier === 'Silver'
                            ? 'bg-[var(--pf-success)] text-white'
                            : 'bg-[var(--pf-ink)] text-[var(--pf-surface)]'
                        : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border border-[var(--pf-border)]';

                      return (
                        <div
                          key={badge.id}
                          className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                            badge.unlocked
                              ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25'
                              : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]/85 border-[var(--pf-border)]'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}
                              >
                                {badge.unlocked && badge.tier === 'Gold' ? (
                                  <Trophy className="w-4 h-4" />
                                ) : (
                                  <BadgeIcon className="w-4 h-4" />
                                )}
                              </div>
                              <span
                                className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                                  badge.unlocked ? 'text-[var(--pf-success)]' : 'text-[var(--pf-muted)]'
                                }`}
                              >
                                {badge.unlocked && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                                {badge.unlocked ? 'Earned' : 'Locked'}
                              </span>
                            </div>

                            <div>
                              <p className="text-[11px] text-[var(--pf-muted)]">
                                {badge.category} · {badge.tier} · +{badge.xpReward} XP
                              </p>
                              <h4 className="text-sm font-bold text-[var(--pf-ink)] mt-0.5 leading-snug">
                                {badge.title}
                              </h4>
                            </div>

                            <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{badge.detail}</p>
                          </div>

                          <div className="space-y-1 pt-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--pf-muted)]">Progress</span>
                              <span className="font-mono font-semibold text-[var(--pf-ink)] tabular-nums">
                                {badge.progressCurrent}/{badge.progressTarget} ({badge.progressPercent}
                                %)
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${badge.title} progress`}
                              aria-valuenow={badge.progressPercent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-[var(--pf-surface)] border border-[var(--pf-border)] overflow-hidden"
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  badge.unlocked ? 'bg-[var(--pf-success)]' : 'bg-[var(--pf-accent)]/70'
                                }`}
                                style={{ width: `${badge.progressPercent}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ACADEMICS & CURRICULUM */}
          {activeTab === 'academics' && (
            <div className="space-y-6">
              {(isOwner || isTeacher) && (
                <form onSubmit={handleAddAcademic} className="pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Log Academic Assessment or Curriculum Record
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Subject</label>
                      <input
                        type="text"
                        required
                        value={acadSubject}
                        onChange={(e) => setAcadSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Assessment Title
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Mid-Term Calculus Exam or CBC Science Rubric"
                        value={acadTitle}
                        onChange={(e) => setAcadTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Format</label>
                      <select
                        value={acadType}
                        onChange={(e) => setAcadType(e.target.value as AcademicRecord['assessmentType'])}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="Exam">Exam</option>
                        <option value="Assignment">Assignment</option>
                        <option value="Project">Project</option>
                        <option value="Lab Practical">Lab Practical</option>
                        <option value="Quiz">Quiz</option>
                        <option value="CBC Competency Rubric">CBC Competency Rubric</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Curriculum System
                      </label>
                      <select
                        value={acadCurriculum}
                        onChange={(e) => setAcadCurriculum(e.target.value as CurriculumSystem)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="CBC">CBC</option>
                        <option value="8-4-4">8-4-4 (Historical / Track)</option>
                        <option value="IGCSE">IGCSE</option>
                        <option value="IB">IB</option>
                        <option value="National Standard">National Standard</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Competency Band
                      </label>
                      <select
                        value={acadBand}
                        onChange={(e) => setAcadBand(e.target.value as CompetencyBand)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="Exceeding Expectations">Exceeding Expectations</option>
                        <option value="Meeting Expectations">Meeting Expectations</option>
                        <option value="Approaching Expectations">Approaching Expectations</option>
                        <option value="Below Expectations">Below Expectations</option>
                        <option value="Graded">Numeric Graded Only</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Score</label>
                        <input
                          type="number"
                          required
                          min="0"
                          max="1000"
                          value={acadScore}
                          onChange={(e) => setAcadScore(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Out of</label>
                        <input
                          type="number"
                          required
                          min="1"
                          max="1000"
                          value={acadMax}
                          onChange={(e) => setAcadMax(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Term</label>
                        <input
                          type="text"
                          required
                          value={acadTerm}
                          onChange={(e) => setAcadTerm(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Date</label>
                        <input
                          type="date"
                          required
                          value={acadDate}
                          onChange={(e) => setAcadDate(e.target.value)}
                          className="w-full px-2.5 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                    </div>
                  </div>
                  {isTeacher && (
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Teacher Assessment Notes
                      </label>
                      <input
                        type="text"
                        value={acadNotes}
                        onChange={(e) => setAcadNotes(e.target.value)}
                        placeholder="Qualitative observation on methodology or pacing"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Save Assessment
                    </button>
                  </div>
                </form>
              )}

              <div className="pf-card p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[var(--pf-ink)]">Academic Trends</h3>
                    <p className="text-xs text-[var(--pf-muted)]">
                      Visualize score progression by assessment date, subject, or term average
                    </p>
                  </div>
                  <span className="text-xs text-[var(--pf-muted)] font-mono tabular-nums">
                    {academics.length} total
                  </span>
                </div>
                <AcademicTrendsChart academics={academics} termSeries={metrics.termSeries} />
              </div>

              <div className="pf-card p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Academic Ledger ({filteredAcademics.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={acadSearch}
                        onChange={(e) => setAcadSearch(e.target.value)}
                        placeholder="Search subject, title, term..."
                        className="pl-8 pr-3 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl w-52"
                      />
                    </div>
                    <select
                      value={currFilter}
                      onChange={(e) => {
                        hapticSelection();
                        setCurrFilter(e.target.value);
                      }}
                      className="px-3.5 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                    >
                      <option value="ALL">All Curricula</option>
                      <option value="CBC">CBC</option>
                      <option value="8-4-4">8-4-4 Historical</option>
                      <option value="IGCSE">IGCSE</option>
                      <option value="IB">IB</option>
                    </select>
                  </div>
                </div>

                {academics.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        ['Exceeding Expectations', 'text-[var(--pf-success)] bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25'],
                        ['Meeting Expectations', 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]/20'],
                        ['Approaching Expectations', 'text-[var(--pf-warning)] bg-[var(--pf-warning-soft)] border-[var(--pf-warning)]/25'],
                        ['Below Expectations', 'text-[var(--pf-danger)] bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25'],
                      ] as const
                    ).map(([band, tone]) => (
                      <div key={band} className={`px-3.5 py-2.5 rounded-xl border ${tone}`}>
                        <p className="text-[11px] font-medium truncate">{band}</p>
                        <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
                          {metrics.cbcDistribution[band] ?? 0}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {filteredAcademics.length === 0 ? (
                  <p className="text-sm text-[var(--pf-muted)] py-8 text-center">
                    No academic records match this filter yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                          <th className="py-2 pr-4 font-semibold">Assessment</th>
                          <th className="py-2 pr-4 font-semibold">Curriculum · Term</th>
                          <th className="py-2 pr-4 font-semibold text-right">Score</th>
                          <th className="py-2 pr-4 font-semibold">Verification</th>
                          <th className="py-2 text-right font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pf-border)]">
                        {filteredAcademics.map((rec) => (
                          <tr key={rec.id} className="hover:bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]/70 transition-colors">
                            <td className="py-3.5 pr-4">
                              <p className="font-semibold text-[var(--pf-ink)]">{rec.title}</p>
                              <p className="text-xs text-[var(--pf-muted)]">
                                {rec.subject} · {rec.assessmentType}
                                {rec.competencyBand && rec.competencyBand !== 'Graded'
                                  ? ` · ${rec.competencyBand}`
                                  : ''}
                              </p>
                              {rec.teacherNotes && (
                                <p className="text-xs text-[var(--pf-muted)] mt-1 italic">
                                  Note: {rec.teacherNotes}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-[var(--pf-muted)]">
                              {rec.curriculumSystem || student.curriculum} · {rec.term}
                              <div className="font-mono text-[var(--pf-muted)]/75">{rec.recordedAt}</div>
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono tabular-nums">
                              <span className="font-bold text-[var(--pf-ink)]">{rec.percentage}%</span>
                              <div className="text-[11px] text-[var(--pf-muted)]">
                                {rec.score}/{rec.maxScore}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 text-xs">
                              {rec.verifiedByTeacher ? (
                                <span className="inline-flex items-center gap-1 text-[var(--pf-success)] font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Verified
                                </span>
                              ) : (
                                <span className="text-[var(--pf-muted)]">Self-Logged</span>
                              )}
                            </td>
                            <td className="py-3.5 text-right space-x-2">
                              {isTeacher && !rec.verifiedByTeacher && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await verifyAcademicRecord(
                                      student.id,
                                      rec.id,
                                      rec.teacherNotes || 'Verified by educator.',
                                      true
                                    );
                                    await loadBundle();
                                    hapticSuccess();
                                  }}
                                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-xl hover:opacity-90 cursor-pointer"
                                >
                                  Verify
                                </button>
                              )}
                              {(isOwner || isTeacher) && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteAcademicRecord(student.id, rec.id);
                                    await loadBundle();
                                    hapticSelection();
                                  }}
                                  className="text-[var(--pf-muted)] hover:text-[var(--pf-danger)] p-2 cursor-pointer"
                                  aria-label={`Delete ${rec.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: TALENTS & EXTRACURRICULARS */}
          {activeTab === 'extracurriculars' && (
            <div className="space-y-6">
              {(isOwner || isTeacher) && (
                <form onSubmit={handleAddExtra} className="pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Record Extracurricular Activity or Talent Achievement
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Activity / Competition Title
                      </label>
                      <input
                        type="text"
                        required
                        value={extTitle}
                        onChange={(e) => setExtTitle(e.target.value)}
                        placeholder="e.g., National Robotics Olympiad"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Category</label>
                      <select
                        value={extCategory}
                        onChange={(e) =>
                          setExtCategory(e.target.value as ExtracurricularActivity['category'])
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="STEM & Competitions">STEM &amp; Competitions</option>
                        <option value="Leadership">Leadership</option>
                        <option value="Sports & Athletics">Sports &amp; Athletics</option>
                        <option value="Arts & Music">Arts &amp; Music</option>
                        <option value="Community Service">Community Service</option>
                        <option value="Clubs & Societies">Clubs &amp; Societies</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Role</label>
                      <input
                        type="text"
                        required
                        value={extRole}
                        onChange={(e) => setExtRole(e.target.value)}
                        placeholder="e.g., Team Captain"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Recognition Level
                      </label>
                      <select
                        value={extLevel}
                        onChange={(e) =>
                          setExtLevel(e.target.value as ExtracurricularActivity['achievementLevel'])
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="Participation">Participation</option>
                        <option value="School Recognition">School Recognition</option>
                        <option value="Regional Finalist">Regional Finalist</option>
                        <option value="National / Distinction">National / Distinction</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Hours / Week
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={extHours}
                        onChange={(e) => setExtHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Consistency (1-10)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={extConsistency}
                        onChange={(e) => setExtConsistency(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Date</label>
                      <input
                        type="date"
                        required
                        value={extDate}
                        onChange={(e) => setExtDate(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Supporting Evidence &amp; Impact
                      </label>
                      <input
                        type="text"
                        value={extNote}
                        onChange={(e) => setExtNote(e.target.value)}
                        placeholder="Describe measurable impact, initiative, or improvement"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Certificate / Evidence URL (Optional)
                      </label>
                      <input
                        type="text"
                        value={extUrl}
                        onChange={(e) => setExtUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Activity
                    </button>
                  </div>
                </form>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                {extracurriculars.length === 0 ? (
                  <div className="md:col-span-2 pf-card p-8 text-center text-sm text-[var(--pf-muted)]">
                    No extracurricular activities or talents logged yet.
                  </div>
                ) : (
                  extracurriculars.map((act) => (
                    <div key={act.id} className="pf-card p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[var(--pf-muted)]">
                            <span className="font-semibold text-[var(--pf-accent)]">{act.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{act.achievementLevel}</span>
                          </div>
                          <h4 className="text-base font-bold text-[var(--pf-ink)] mt-0.5">{act.title}</h4>
                          <p className="text-xs text-[var(--pf-muted)]">Role: {act.role}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isTeacher && !act.endorsedByTeacher && (
                            <button
                              type="button"
                              onClick={async () => {
                                await endorseExtracurricular(student.id, act.id, true);
                                await loadBundle();
                                hapticSuccess();
                              }}
                              className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-xl hover:opacity-90 cursor-pointer"
                            >
                              Endorse
                            </button>
                          )}
                          {(isOwner || isTeacher) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteExtracurricular(student.id, act.id);
                                await loadBundle();
                                hapticSelection();
                              }}
                              className="text-[var(--pf-muted)] hover:text-[var(--pf-danger)] p-2 cursor-pointer"
                              aria-label={`Delete ${act.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      {act.evidenceNote && <p className="text-sm text-[var(--pf-ink)]">{act.evidenceNote}</p>}
                      <div className="flex items-center justify-between text-xs text-[var(--pf-muted)] pt-2 border-t border-[var(--pf-border)] font-mono tabular-nums">
                        <span>
                          {act.hoursPerWeek} hrs/wk · Consistency {act.consistencyScore}/10
                        </span>
                        <span
                          className={
                            act.endorsedByTeacher
                              ? 'text-[var(--pf-success)] font-sans font-semibold'
                              : 'font-sans'
                          }
                        >
                          {act.endorsedByTeacher ? 'Educator Endorsed' : act.dateAchieved}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PORTFOLIO & GOALS */}
          {activeTab === 'portfolio' && (
            <div className="space-y-6">
              <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">Permanent Student Portfolio</h3>
                  {(isOwner || isTeacher) && (
                    <form
                      onSubmit={handleAddPortfolio}
                      className="space-y-3 pb-4 border-b border-[var(--pf-border)]"
                    >
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Project or Certification title"
                          value={portTitle}
                          onChange={(e) => setPortTitle(e.target.value)}
                          className="sm:col-span-2 px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                        <select
                          value={portType}
                          onChange={(e) => setPortType(e.target.value as PortfolioItem['itemType'])}
                          className="px-3 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        >
                          <option value="Project">Project</option>
                          <option value="Certification">Certification</option>
                          <option value="Research Paper">Research Paper</option>
                          <option value="Creative Artifact">Creative Artifact</option>
                          <option value="Award">Award</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        required
                        placeholder="Describe what was built, researched, or certified..."
                        value={portSummary}
                        onChange={(e) => setPortSummary(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                      <div className="grid sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Skills (comma separated)"
                          value={portSkills}
                          onChange={(e) => setPortSkills(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                        <input
                          type="url"
                          placeholder="Artifact / Certificate URL (https://...)"
                          value={portUrl}
                          onChange={(e) => setPortUrl(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          placeholder="Issuing institution"
                          value={portIssuer}
                          onChange={(e) => setPortIssuer(e.target.value)}
                          className="sm:col-span-2 px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                        <div className="flex gap-2">
                          <input
                            type="date"
                            required
                            value={portDate}
                            onChange={(e) => setPortDate(e.target.value)}
                            className="w-full px-2.5 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] shrink-0 cursor-pointer"
                          >
                            Publish
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {portfolioItems.length === 0 ? (
                    <p className="text-sm text-[var(--pf-muted)] py-6 text-center">
                      No portfolio items published yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {portfolioItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3 text-xs text-[var(--pf-muted)]">
                            <div>
                              <span>
                                {item.itemType} · {item.issuedBy}
                              </span>
                              <span className="ml-2 font-mono">{item.dateCompleted}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.verifiedByInstitution && (
                                <span className="inline-flex items-center gap-1 text-[var(--pf-success)] font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Verified
                                </span>
                              )}
                              {isTeacher && !item.verifiedByInstitution && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await verifyPortfolioItem(student.id, item.id, true);
                                      await loadBundle();
                                      hapticSuccess();
                                    } catch (err) {
                                      showError(err, 'Unable to verify portfolio item.');
                                    }
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-lg hover:opacity-90 cursor-pointer"
                                >
                                  Verify
                                </button>
                              )}
                              {(isOwner || isTeacher) && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await deletePortfolioItem(student.id, item.id);
                                      await loadBundle();
                                      hapticSelection();
                                    } catch (err) {
                                      showError(err, 'Unable to delete portfolio item.');
                                    }
                                  }}
                                  className="text-[var(--pf-muted)] hover:text-[var(--pf-danger)] p-1 cursor-pointer"
                                  aria-label={`Delete ${item.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <h4 className="font-bold text-sm text-[var(--pf-ink)]">{item.title}</h4>
                          <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{item.summary}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {item.skillsDemonstrated.length > 0 && (
                              <p className="text-[11px] font-medium text-[var(--pf-accent)]">
                                Skills: {item.skillsDemonstrated.join(' · ')}
                              </p>
                            )}
                            {item.artifactUrl && (
                              <a
                                href={item.artifactUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pf-accent)] hover:underline"
                              >
                                View Artifact
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="pf-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">Personal Development Goals</h3>
                  <GoalStreakPanel
                    variant="compact"
                    studentId={student.id}
                    goals={goals}
                    checkins={goalStreakCheckins}
                    canEdit={isOwner || isTeacher}
                    onCheckinsChanged={setGoalStreakCheckins}
                    onError={showError}
                  />
                  {canModify && (
                    <form
                      onSubmit={handleAddGoal}
                      className="space-y-3 pb-4 border-b border-[var(--pf-border)]"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Goal title (e.g., Master calculus integration)"
                        value={goalTitle}
                        onChange={(e) => setGoalTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={goalDim}
                          onChange={(e) =>
                            setGoalDim(e.target.value as DevelopmentGoal['dimension'])
                          }
                          className="px-3 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        >
                          <option value="Academic Mastery">Academic Mastery</option>
                          <option value="Practical & Creative">Practical &amp; Creative</option>
                          <option value="Leadership & Collaboration">Leadership &amp; Collaboration</option>
                          <option value="Extracurricular Consistency">Extracurricular Consistency</option>
                        </select>
                        <input
                          type="date"
                          required
                          value={goalDue}
                          onChange={(e) => setGoalDue(e.target.value)}
                          className="px-3 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          placeholder="Target metric (e.g., Score 80%+ on Term 3 mock)"
                          value={goalMetric}
                          onChange={(e) => setGoalMetric(e.target.value)}
                          className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] shrink-0 cursor-pointer"
                        >
                          Add Goal
                        </button>
                      </div>
                    </form>
                  )}

                  {goals.length === 0 ? (
                    <p className="text-sm text-[var(--pf-muted)] py-6 text-center">No goals created yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {goals.map((g) => (
                        <div
                          key={g.id}
                          className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] text-[var(--pf-muted)]">
                                {g.dimension} · Due {g.dueDate}
                              </p>
                              <h4 className="text-sm font-bold text-[var(--pf-ink)]">{g.title}</h4>
                              <p className="text-xs text-[var(--pf-muted)]">{g.targetMetric}</p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`text-xs font-mono font-bold ${
                                  g.status === 'Completed' ? 'text-[var(--pf-success)]' : 'text-[var(--pf-accent)]'
                                }`}
                              >
                                {g.status === 'Completed' ? 'Completed' : `${g.progress}%`}
                              </span>
                              {canModify && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await deleteDevelopmentGoal(student.id, g.id);
                                      await loadBundle();
                                      hapticSelection();
                                    } catch (err) {
                                      showError(err, 'Unable to remove goal.');
                                    }
                                  }}
                                  className="text-[var(--pf-muted)] hover:text-[var(--pf-danger)] p-1 cursor-pointer"
                                  aria-label={`Delete goal ${g.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="10"
                            disabled={!canModify || g.status === 'Completed'}
                            value={g.progress}
                            onChange={async (e) => {
                              try {
                                const nextProgress = Number(e.target.value);
                                await updateGoalProgress(student.id, g.id, nextProgress);
                                await loadBundle();
                                if (nextProgress === 100) {
                                  hapticSuccess();
                                } else {
                                  hapticSelection();
                                }
                              } catch (err) {
                                showError(err, 'Unable to update goal progress.');
                              }
                            }}
                            aria-label={`Progress for ${g.title}`}
                            className="w-full accent-[var(--pf-accent)] cursor-pointer disabled:opacity-50"
                          />
                          {canModify && g.status !== 'Completed' && (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const next = Math.min(100, g.progress + 10);
                                    await updateGoalProgress(student.id, g.id, next);
                                    await loadBundle();
                                    if (next === 100) hapticSuccess();
                                    else hapticSelection();
                                  } catch (err) {
                                    showError(err, 'Unable to increment goal progress.');
                                  }
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                              >
                                +10%
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await updateGoalProgress(student.id, g.id, 100);
                                    await loadBundle();
                                    hapticSuccess();
                                  } catch (err) {
                                    showError(err, 'Unable to complete goal.');
                                  }
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[var(--pf-success)] rounded-lg hover:opacity-90 cursor-pointer"
                              >
                                Complete
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <SkillsPortfolioPanel
              studentId={student.id}
              skills={skills}
              canEdit={isOwner || isTeacher}
              isTeacher={isTeacher}
              onSkillsChanged={setSkills}
              onError={showError}
            />
          </div>
          )}

          {/* TAB 5: AI ANALYSIS, GROWTH MASTERY & PRINTABLE REPORT */}
          {activeTab === 'ai' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl no-print w-fit">
                {(
                  [
                    { id: 'report', label: 'AI Holistic Report' },
                    { id: 'growth_mastery', label: 'Growth & Mastery Studio' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setAiHubSection(sub.id);
                    }}
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      aiHubSection === sub.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {aiHubSection === 'growth_mastery' ? (
                <GrowthMasteryPanel
                  student={student}
                  metrics={metrics}
                  academics={academics}
                  extracurriculars={extracurriculars}
                  goals={goals}
                  careerMilestones={careerMilestones}
                  skills={skills}
                  focusSessions={focusSessions}
                  portfolioItems={portfolioItems}
                  latestReport={latestReport}
                  latestNewsletter={newsletters[0] ?? null}
                  onSuccess={showSuccess}
                  onError={showError}
                />
              ) : (
                <>
                  {!student.parentalConsentVerified && (
                    <div className="p-4 rounded-2xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/30 text-xs text-[var(--pf-ink)] space-y-1">
                      <p className="font-bold text-[var(--pf-warning)]">Parental Consent Required for External AI Profiling</p>
                      <p>
                        New AI holistic reports are paused until a linked Parent/Guardian grants data consent in the Parent Portal.
                      </p>
                    </div>
                  )}

                  {!latestReport ? (
                    <div className="pf-card p-12 text-center space-y-3">
                      <Sparkles className="w-7 h-7 text-[var(--pf-accent)] mx-auto" />
                      <h3 className="text-lg font-bold text-[var(--pf-ink)]">
                        Generate Individual Development Report
                      </h3>
                      <p className="text-sm text-[var(--pf-muted)] max-w-lg mx-auto">
                        Run PROWESSIFY Intelligence to analyze learning styles, detect anomalies, surface hidden strengths, predict difficulties, and build tailored strategies.
                      </p>
                      <button
                        type="button"
                        onClick={handleRunAiAnalysis}
                        disabled={runningAi || !student.parentalConsentVerified}
                        className="px-5 py-3 min-h-[48px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        {runningAi
                          ? 'Synthesizing Report...'
                          : !student.parentalConsentVerified
                            ? 'Awaiting Parental Consent'
                            : 'Generate Holistic AI Report'}
                      </button>
                    </div>
                  ) : (
                    <div className="pf-card p-6 sm:p-8 space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--pf-border)]">
                        <div className="flex items-center gap-4">
                          <img
                            src={reportCrestImg}
                            alt="Prowessify Academic Crest"
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-2xl object-cover border border-[var(--pf-border)]"
                          />
                          <div>
                            <p className="text-xs font-semibold text-[var(--pf-accent)]">
                              Prowessify Individual Development Report
                            </p>
                            <h3 className="text-xl font-bold text-[var(--pf-ink)]">{student.fullName}</h3>
                            <p className="text-xs text-[var(--pf-muted)]">
                              {student.curriculum} · {student.gradeLevel} · Audience: {latestReport.audience}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 no-print">
                          <button
                            type="button"
                            onClick={() => {
                              hapticNav();
                              window.print();
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl hover:opacity-90 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print Report
                          </button>
                          <button
                            type="button"
                            onClick={handleRunAiAnalysis}
                            disabled={runningAi}
                            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {runningAi ? 'Refreshing...' : 'Re-Run Analysis'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                        <div className="p-4 rounded-2xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]">
                          <p className="text-[11px] opacity-80">Potential Index</p>
                          <p className="text-xl font-bold font-mono tabular-nums">
                            {latestReport.overallPotentialIndex}
                          </p>
                        </div>
                        <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                          <p className="text-[11px] text-[var(--pf-muted)]">Academic</p>
                          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                            {latestReport.academicIndex}
                          </p>
                        </div>
                        <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                          <p className="text-[11px] text-[var(--pf-muted)]">Practical/Creative</p>
                          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                            {latestReport.practicalCreativeIndex}
                          </p>
                        </div>
                        <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                          <p className="text-[11px] text-[var(--pf-muted)]">Leadership</p>
                          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                            {latestReport.leadershipSocialIndex}
                          </p>
                        </div>
                        <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                          <p className="text-[11px] text-[var(--pf-muted)]">Consistency</p>
                          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                            {latestReport.consistencyIndex}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-sm font-bold text-[var(--pf-ink)]">Executive Synthesis</h4>
                        <p className="text-sm text-[var(--pf-ink)]/90 leading-relaxed">
                          {latestReport.executiveSummary}
                        </p>
                        {latestReport.learningStyleInsight && (
                          <p className="text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-2xl p-3.5 mt-2">
                            <span className="font-semibold text-[var(--pf-ink)]">Learning Style &amp; Behaviour: </span>
                            {latestReport.learningStyleInsight}
                          </p>
                        )}
                      </div>

                      <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-[var(--pf-success)]">
                            Hidden Strengths &amp; Exceptional Abilities
                          </h4>
                          <ul className="space-y-1.5 text-sm text-[var(--pf-ink)]">
                            {latestReport.hiddenStrengths.map((item, i) => (
                              <li key={i}>· {item}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-[var(--pf-ink)]">Observed Learning Patterns</h4>
                          <ul className="space-y-1.5 text-sm text-[var(--pf-ink)]">
                            {latestReport.learningPatterns.map((item, i) => (
                              <li key={i}>· {item}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-[var(--pf-warning)]">
                            Recurring Weaknesses &amp; Anomalies
                          </h4>
                          <ul className="space-y-1.5 text-sm text-[var(--pf-ink)]">
                            {[...latestReport.recurringWeaknesses, ...latestReport.anomaliesDetected].map(
                              (item, i) => (
                                <li key={i}>· {item}</li>
                              )
                            )}
                          </ul>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-[var(--pf-danger)]">Predicted Areas of Difficulty</h4>
                          <ul className="space-y-1.5 text-sm text-[var(--pf-ink)]">
                            {latestReport.predictedDifficulties.map((item, i) => (
                              <li key={i}>· {item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-[var(--pf-border)]">
                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-[var(--pf-accent)]">
                            Personalized Learning Strategies
                          </h4>
                          <ul className="space-y-1.5 text-sm text-[var(--pf-ink)]">
                            {latestReport.personalizedStrategies.map((item, i) => (
                              <li key={i}>· {item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-3">
                          <div>
                            <h4 className="text-sm font-bold text-[var(--pf-ink)]">Parent &amp; Educator Guidance</h4>
                            <p className="text-sm text-[var(--pf-muted)] mt-1 leading-relaxed">
                              {latestReport.parentTeacherGuidance}
                            </p>
                          </div>
                          {latestReport.recommendedCareers && latestReport.recommendedCareers.length > 0 && (
                            <div>
                              <h4 className="text-xs font-bold text-[var(--pf-ink)]">Aligned Career Directions</h4>
                              <p className="text-xs text-[var(--pf-accent)] font-medium mt-1">
                                {latestReport.recommendedCareers.join(' · ')}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4 pt-4 border-t border-[var(--pf-border)]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`px-2.5 py-1 rounded-full font-semibold ${
                                latestReport.reviewStatus === 'accepted'
                                  ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                                  : latestReport.reviewStatus === 'rejected'
                                    ? 'bg-[var(--pf-danger-soft)] text-[var(--pf-danger)]'
                                    : 'bg-[var(--pf-warning-soft)] text-[var(--pf-warning)]'
                              }`}
                            >
                              {latestReport.reviewStatus === 'accepted'
                                ? 'Verified & Accepted by Educator'
                                : latestReport.reviewStatus === 'rejected'
                                  ? 'Educator Requested Revision'
                                  : 'Pending Educator Review'}
                            </span>
                            {latestReport.dataSufficiency && (
                              <span className="px-2.5 py-1 rounded-full bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] font-medium">
                                Data Sufficiency: {latestReport.dataSufficiency}
                              </span>
                            )}
                            {latestReport.modelUsed && (
                              <span className="font-mono text-[11px] text-[var(--pf-muted)]">
                                Model: {latestReport.modelUsed}
                              </span>
                            )}
                          </div>
                          {latestReport.reviewedByName && (
                            <span className="text-xs text-[var(--pf-muted)]">
                              Reviewed by {latestReport.reviewedByName}
                              {latestReport.reviewedAt
                                ? ` on ${new Date(latestReport.reviewedAt).toLocaleDateString()}`
                                : ''}
                            </span>
                          )}
                        </div>

                        {latestReport.reviewerNotes && (
                          <div className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] text-xs">
                            <span className="font-semibold">Educator Review Note: </span>
                            {latestReport.reviewerNotes}
                          </div>
                        )}

                        {latestReport.limitations && latestReport.limitations.length > 0 && (
                          <div className="p-3 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-ink)] space-y-1">
                            <p className="font-semibold text-[var(--pf-warning)]">Report Evidence Limitations</p>
                            <ul className="space-y-0.5 text-[11px]">
                              {latestReport.limitations.map((lim, i) => (
                                <li key={i}>· {lim}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {isVerifiedEducator && (
                          <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-3 no-print">
                            <p className="text-xs font-bold text-[var(--pf-ink)]">
                              Verified Educator Report Sign-Off
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <input
                                type="text"
                                value={reviewNotesDraft}
                                onChange={(e) => setReviewNotesDraft(e.target.value)}
                                placeholder="Add optional educator review comments for parent & student..."
                                className="flex-1 px-3.5 py-2 min-h-[40px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                              />
                              <button
                                type="button"
                                disabled={reviewBusy}
                                onClick={async () => {
                                  setReviewBusy(true);
                                  try {
                                    await reviewAiReport(student.id, latestReport.id, {
                                      reviewStatus: 'accepted',
                                      reviewerNotes: reviewNotesDraft.trim(),
                                    });
                                    setReviewNotesDraft('');
                                    await loadBundle();
                                    hapticSuccess();
                                    showSuccess('AI report verified and accepted.');
                                  } catch (err) {
                                    hapticError();
                                    showError(err, 'Unable to record educator review.');
                                  } finally {
                                    setReviewBusy(false);
                                  }
                                }}
                                className="px-4 py-2 min-h-[40px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                              >
                                Accept Report
                              </button>
                              <button
                                type="button"
                                disabled={reviewBusy}
                                onClick={async () => {
                                  setReviewBusy(true);
                                  try {
                                    await reviewAiReport(student.id, latestReport.id, {
                                      reviewStatus: 'rejected',
                                      reviewerNotes: reviewNotesDraft.trim(),
                                    });
                                    setReviewNotesDraft('');
                                    await loadBundle();
                                    hapticSuccess();
                                    showSuccess('AI report marked for revision.');
                                  } catch (err) {
                                    hapticError();
                                    showError(err, 'Unable to record educator review.');
                                  } finally {
                                    setReviewBusy(false);
                                  }
                                }}
                                className="px-4 py-2 min-h-[40px] bg-[var(--pf-danger-soft)] text-[var(--pf-danger)] border border-[var(--pf-danger)]/25 text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                              >
                                Request Revision
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs text-[var(--pf-muted)] flex items-start gap-2">
                          <ShieldCheck className="w-4 h-4 text-[var(--pf-success)] shrink-0 mt-0.5" />
                          <span>{latestReport.advisoryDisclaimer}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 6: AI TUTOR */}
          {activeTab === 'tutor' && (
            <AiTutorPanel
              student={student}
              language={language}
              suggestedSubject={metrics.struggleSubjects[0]?.subject || metrics.subjectSummaries[0]?.subject}
            />
          )}

          {/* TAB 7: CAREERS, MILESTONES & OPPORTUNITIES */}
          {activeTab === 'careers' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl no-print w-fit">
                {(
                  [
                    { id: 'pathways', label: 'Career Pathways & Milestones' },
                    { id: 'opportunities', label: 'Opportunities & Decision Lab' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setCareerHubSection(sub.id);
                    }}
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      careerHubSection === sub.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {careerHubSection === 'opportunities' ? (
                <OpportunitiesHubPanel student={student} currentUser={currentUser} />
              ) : (
                <>
                  <CareerAiSimulationPanel student={student} language={language} />
                  <CareerMilestonesTimeline
                    studentId={student.id}
                    studentInterests={student.interests}
                    milestones={careerMilestones}
                    canEdit={canModify}
                    onMilestonesChanged={setCareerMilestones}
                    onError={showError}
                  />
                  <CareerOpportunitiesPanel
                    student={student}
                    academics={academics}
                    extracurriculars={extracurriculars}
                    language={language}
                  />
                </>
              )}
            </div>
          )}

          {/* LEARNING LABS & PRACTICE STUDIO */}
          {activeTab === 'learning_labs' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl no-print w-fit">
                {(
                  [
                    { id: 'labs', label: 'Adaptive Labs, Cards & Notes' },
                    { id: 'practice', label: 'Practice Studio & PBL' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setLearningHubSection(sub.id);
                    }}
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      learningHubSection === sub.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {learningHubSection === 'practice' ? (
                <PracticeStudioPanel
                  student={student}
                  currentUser={currentUser}
                  onDataChanged={loadBundle}
                />
              ) : (
                <LearningLabsPanel
                  student={student}
                  canEdit={canModify}
                  isVerifiedEducator={isVerifiedEducator}
                  onSuccess={showSuccess}
                  onError={showError}
                />
              )}
            </div>
          )}

          {/* PROWESSIFY INTELLIGENCE (BKT MASTERY, 6-STATE REASONING EVALUATOR, HYBRID RAG & OFFLINE PACK) */}
          {activeTab === 'intelligence' && (
            <IntelligenceWorkspacePanel
              student={student}
              canEdit={canModify}
              isVerifiedEducator={isVerifiedEducator}
              isGuest={isGuest}
              onSuccess={showSuccess}
              onError={showError}
            />
          )}

          {/* COMMUNITY, CIRCLES, MENTORSHIP & CHALLENGES */}
          {activeTab === 'community' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl no-print w-fit">
                {(
                  [
                    { id: 'equity', label: 'Community & Inclusion' },
                    { id: 'circles', label: 'Study Circles' },
                    { id: 'mentorship', label: 'Peer Mentorship' },
                    { id: 'challenges', label: 'Global Challenges' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setCommunityHubSection(sub.id);
                    }}
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      communityHubSection === sub.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {communityHubSection === 'circles' ? (
                <StudyCirclesPanel
                  student={student}
                  academics={academics}
                  onError={showError}
                />
              ) : communityHubSection === 'mentorship' ? (
                <PeerMentorshipPanel
                  student={student}
                  academics={academics}
                  onError={showError}
                />
              ) : communityHubSection === 'challenges' ? (
                <GlobalChallengesPanel
                  student={student}
                  currentUser={currentUser}
                  onError={showError}
                />
              ) : (
                <CommunityEquityPanel
                  student={student}
                  currentUser={currentUser}
                  isVerifiedEducator={isVerifiedEducator}
                  onSuccess={showSuccess}
                  onError={showError}
                />
              )}
            </div>
          )}

          {/* SCHOOL CLASSROOM LIVE POLLS & ASSIGNMENTS (PHASE 5) */}
          {activeTab === 'classroom' && !isGuest && (
            <ClassroomInstitutionalPanel
              currentUser={currentUser}
              mode="student"
              student={student}
            />
          )}

          {/* TAB 8: COMMUNICATION & INTERVENTION FEEDBACK */}
          {activeTab === 'comms' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 pf-card p-6 space-y-4">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">
                  Student · Parent · Teacher Communication Log
                </h3>
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <p className="text-sm text-[var(--pf-muted)] py-6 text-center">
                      No messages yet. Start a discussion between learner, guardian, and educators.
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs text-[var(--pf-muted)]">
                          <span className="font-semibold text-[var(--pf-ink)]">
                            {m.senderName} · {m.senderRole}
                          </span>
                          <span>{m.topic}</span>
                        </div>
                        <p className="text-sm text-[var(--pf-ink)]">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                {isGuest ? (
                  <p className="text-xs text-[var(--pf-muted)] pt-3 border-t border-[var(--pf-border)]">
                    Read-only in Guest Sandbox. Sign in or create a free account to message teachers and parents.
                  </p>
                ) : (
                  <form onSubmit={handleSendMessage} className="space-y-3 pt-3 border-t border-[var(--pf-border)]">
                    <input
                      type="text"
                      required
                      placeholder="Topic"
                      value={msgTopic}
                      onChange={(e) => setMsgTopic(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Write a note to parent, teacher, or student..."
                        value={msgBody}
                        onChange={(e) => setMsgBody(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="lg:col-span-5 pf-card p-6 space-y-4">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">
                  Intervention &amp; Strategy Feedback
                </h3>
                {isGuest ? (
                  <p className="text-xs text-[var(--pf-muted)] pb-4 border-b border-[var(--pf-border)]">
                    Intervention evaluations are read-only in Guest Sandbox mode.
                  </p>
                ) : (
                  <form
                    onSubmit={handleAddFeedback}
                    className="space-y-3 pb-4 border-b border-[var(--pf-border)]"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Strategy or intervention evaluated"
                      value={fbTitle}
                      onChange={(e) => setFbTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                    />
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                        Effectiveness Rating: <span className="font-mono font-bold">{fbRating}/5</span>
                      </label>
                      <input
                        type="range"
                        min="1"
                        max="5"
                        value={fbRating}
                        onChange={(e) => setFbRating(Number(e.target.value))}
                        className="w-full accent-[var(--pf-accent)] cursor-pointer"
                      />
                    </div>
                    <textarea
                      rows={2}
                      required
                      placeholder="Outcome observed..."
                      value={fbSummary}
                      onChange={(e) => setFbSummary(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                    >
                      Record Evaluation
                    </button>
                  </form>
                )}

                <div className="space-y-2.5 max-h-64 overflow-y-auto">
                  {feedback.length === 0 ? (
                    <p className="text-xs text-[var(--pf-muted)] text-center py-4">
                      No evaluations recorded yet.
                    </p>
                  ) : (
                    feedback.map((f) => (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--pf-ink)]">{f.interventionTitle}</span>
                          <span className="font-mono font-bold text-[var(--pf-accent)]">
                            {f.effectivenessRating}/5
                          </span>
                        </div>
                        <p className="text-xs text-[var(--pf-muted)]">{f.outcomeSummary}</p>
                        <p className="text-[11px] text-[var(--pf-muted)]/75">
                          Evaluated by {f.authorName} · {f.authorRole}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
      </div>

      {/* Official Printable Holistic Transcript Modal */}
      {showTranscriptModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start justify-center p-4 sm:p-6 overflow-y-auto transcript-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Official Holistic Learner Transcript"
        >
          <div className="bg-[var(--pf-surface)] text-[var(--pf-ink)] rounded-2xl max-w-4xl w-full border border-[var(--pf-border)] shadow-2xl overflow-hidden transcript-sheet my-auto">
            {/* Modal Controls (hidden on print) */}
            <div className="px-6 py-4 bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border-b border-[var(--pf-border)] flex items-center justify-between gap-4 no-print">
              <div>
                <h2 className="text-sm font-bold text-[var(--pf-ink)]">
                  Official Holistic Learner Transcript
                </h2>
                <p className="text-xs text-[var(--pf-muted)]">
                  Formatted summary ready for printing or saving as PDF.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintTranscript}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranscriptModal(false)}
                  aria-label="Close transcript preview"
                  className="p-2 rounded-xl text-[var(--pf-muted)] hover:bg-[var(--pf-surface)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Transcript Document */}
            <div className="p-6 sm:p-8 space-y-6 text-[var(--pf-ink)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--pf-border)]">
                <div className="flex items-center gap-4">
                  <img
                    src={reportCrestImg}
                    alt="Prowessify Academic Crest"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-[var(--pf-border)]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[var(--pf-accent)]">
                      {student.institutionName || 'Prowessify Partner Institution'}
                    </p>
                    <h3 className="text-xl font-bold text-[var(--pf-ink)]">{student.fullName}</h3>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      {student.gradeLevel} · {student.curriculum} Track · {student.learningStyle}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right text-xs text-[var(--pf-muted)] space-y-0.5">
                  <p className="font-mono font-semibold text-[var(--pf-ink)]">
                    Record Code: {student.linkCode}
                  </p>
                  <p>
                    Consent: {student.parentalConsentVerified ? 'Verified' : 'Pending'} · Attendance:{' '}
                    <span className="font-mono tabular-nums">{student.attendanceRate}%</span>
                  </p>
                  <p className="font-mono tabular-nums">
                    Issued: {new Date().toISOString().slice(0, 10)}
                  </p>
                </div>
              </div>

              {/* Core Holistic Index Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                  <p className="text-[11px] text-[var(--pf-muted)]">Holistic Potential Index</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-accent)]">
                    {metrics.overallHolisticIndex}/100
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                  <p className="text-[11px] text-[var(--pf-muted)]">Academic Average</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                    {metrics.academicAverage}%
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                  <p className="text-[11px] text-[var(--pf-muted)]">Practical &amp; Creative</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)]">
                    {metrics.practicalCreativeScore}/100
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]">
                  <p className="text-[11px] text-[var(--pf-muted)]">Leadership &amp; Initiative</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-success)]">
                    {metrics.leadershipSocialScore}/100
                  </p>
                </div>
              </div>

              {/* Subject Assessment Table */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-[var(--pf-ink)]">Academic Assessments</h4>
                {academics.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">No assessments logged yet.</p>
                ) : (
                  <div className="overflow-x-auto border border-[var(--pf-border)] rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--pf-surface-subtle)] text-[var(--pf-muted)]">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Subject</th>
                          <th className="py-2.5 px-3 font-semibold">Assessment</th>
                          <th className="py-2.5 px-3 font-semibold">Term</th>
                          <th className="py-2.5 px-3 font-semibold">CBC Band</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Score</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pf-border)]">
                        {academics.map((rec) => {
                          const pct =
                            rec.maxScore > 0
                              ? Math.round((rec.score / rec.maxScore) * 100)
                              : 0;
                          return (
                            <tr key={rec.id}>
                              <td className="py-2 px-3 font-semibold text-[var(--pf-ink)]">
                                {rec.subject}
                              </td>
                              <td className="py-2 px-3 text-[var(--pf-muted)]">{rec.title}</td>
                              <td className="py-2 px-3 text-[var(--pf-muted)]">{rec.term}</td>
                              <td className="py-2 px-3 text-[var(--pf-accent)]">
                                {rec.competencyBand || 'Standard'}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-right tabular-nums">
                                {rec.score}/{rec.maxScore} ({pct}%)
                              </td>
                              <td className="py-2 px-3 text-right text-[var(--pf-muted)]">
                                {rec.verifiedByTeacher ? 'Verified' : 'Self-Logged'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Extracurriculars & Portfolio */}
              <div className="grid sm:grid-cols-2 gap-5 pt-2">
                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-[var(--pf-ink)]">
                    Extracurricular &amp; Leadership ({extracurriculars.length})
                  </h4>
                  {extracurriculars.length === 0 ? (
                    <p className="text-xs text-[var(--pf-muted)]">No extracurriculars recorded.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {extracurriculars.map((ext) => (
                        <li
                          key={ext.id}
                          className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]"
                        >
                          <p className="font-semibold text-[var(--pf-ink)]">
                            {ext.title} · {ext.role}
                          </p>
                          <p className="text-[var(--pf-muted)]">
                            {ext.category} · {ext.achievementLevel} ·{' '}
                            {ext.endorsedByTeacher ? 'Teacher Endorsed' : 'Pending Endorsement'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-[var(--pf-ink)]">
                    Portfolio Artifacts ({portfolioItems.length})
                  </h4>
                  {portfolioItems.length === 0 ? (
                    <p className="text-xs text-[var(--pf-muted)]">No portfolio items logged.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {portfolioItems.map((item) => (
                        <li
                          key={item.id}
                          className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]"
                        >
                          <p className="font-semibold text-[var(--pf-ink)]">
                            {item.title} · {item.itemType}
                          </p>
                          <p className="text-[var(--pf-muted)]">
                            {item.issuedBy} ·{' '}
                            {item.verifiedByInstitution ? 'Institution Verified' : 'Learner Logged'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Fixed 5-Hub Bottom Taskbar */}
      <nav
        aria-label="Student workspace taskbar"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 pf-glass border-t border-[var(--pf-border)] pb-safe no-print"
      >
        <div className="grid grid-cols-5 gap-1 px-1.5 py-1.5">
          {workspaceHubs.map((hub) => {
            const Icon = hub.icon;
            const isActiveHub = activeHub.id === hub.id;
            return (
              <button
                key={hub.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  if (!isActiveHub) {
                    setActiveTab(hub.tabs[0].id);
                  }
                }}
                aria-current={isActiveHub ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[50px] rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActiveHub
                    ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate max-w-full px-0.5">{hub.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
