import React, { useEffect, useState } from 'react';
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
  | 'practice_studio'
  | 'opportunities'
  | 'community'
  | 'growth_mastery'
  | 'classroom'
  | 'extracurriculars'
  | 'portfolio'
  | 'circles'
  | 'mentorship'
  | 'challenges'
  | 'ai'
  | 'tutor'
  | 'careers'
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

  const isOwner = student.ownerUid === currentUser.uid;
  const isTeacher =
    student.linkedTeacherUids.includes(currentUser.uid) ||
    currentUser.role === 'teacher' ||
    currentUser.role === 'school_admin' ||
    currentUser.role === 'platform_owner';
  const isVerifiedEducator =
    currentUser.role === 'platform_owner' ||
    (currentUser.verificationStatus === 'verified' &&
      ((currentUser.role === 'teacher' && student.linkedTeacherUids.includes(currentUser.uid)) ||
        (currentUser.role === 'school_admin' &&
          Boolean(currentUser.institutionId) &&
          student.institutionId === currentUser.institutionId)));
  const isParent = student.linkedParentUids.includes(currentUser.uid) || currentUser.role === 'parent';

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

  const showError = (err: unknown, fallback: string) => {
    setWorkspaceNotice({
      type: 'error',
      message: err instanceof Error && err.message ? err.message : fallback,
    });
  };

  const showSuccess = (message: string) => {
    setWorkspaceNotice({ type: 'success', message });
  };

  const loadBundle = async () => {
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
  };

  useEffect(() => {
    loadBundle();
    fetchCommunityEquityBundle(student.id)
      .then((ce) => {
        if (typeof window !== 'undefined' && ce.accessibilityPrefs) {
          window.dispatchEvent(new CustomEvent('prowessify:a11y-prefs', { detail: ce.accessibilityPrefs }));
        }
      })
      .catch(() => {
        // non-blocking a11y sync
      });
    setEditCurriculum(student.curriculum);
    setEditLearningStyle(student.learningStyle);
    setEditBio(student.bio || '');
    setEditInterests(student.interests.join(', '));
    setEditTalents(student.talents.join(', '));
    setEditA11yNeeds((student.accessibilityNeeds || []).join(', '));
  }, [student.id]);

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
        'Parental Consent Required: A linked Parent/Guardian must grant data consent before external Gemini AI holistic reports can be generated.'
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

  const tabs: { id: StudentTab; label: string }[] = [
    { id: 'overview', label: t(language, 'tabOverview') },
    { id: 'academics', label: t(language, 'tabAcademics') },
    { id: 'learning_labs', label: 'Learning Labs' },
    { id: 'practice_studio', label: 'Practice Studio' },
    { id: 'opportunities', label: 'Opportunities' },
    { id: 'community', label: 'Community & Equity' },
    { id: 'growth_mastery', label: 'Growth & Mastery' },
    ...(student.institutionId ? [{ id: 'classroom' as const, label: 'School Classroom' }] : []),
    { id: 'extracurriculars', label: t(language, 'tabExtracurriculars') },
    { id: 'portfolio', label: t(language, 'tabPortfolio') },
    { id: 'circles', label: 'Study Circles' },
    { id: 'mentorship', label: 'Peer Mentorship' },
    { id: 'challenges', label: 'Global Challenges' },
    { id: 'ai', label: t(language, 'tabAiInsights') },
    { id: 'tutor', label: t(language, 'tabTutor') },
    { id: 'careers', label: t(language, 'tabCareers') },
    { id: 'comms', label: t(language, 'tabComms') },
  ];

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
      <div className="space-y-6 transcript-hide-on-print">
      {/* Premier League Deep Plum Student Identity Hero */}
      <div className="pl-hero-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-lg no-print">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
            <span className="font-bold text-[#00FF85]">{student.curriculum}</span>
            <span aria-hidden="true">·</span>
            <span>{student.gradeLevel}</span>
            <span aria-hidden="true">·</span>
            <span>{student.learningStyle}</span>
            <span aria-hidden="true">·</span>
            <span>{student.institutionName || 'Independent Learner'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">{student.fullName}</h1>
          <p className="text-sm text-white/78 max-w-2xl">
            {student.bio || 'Holistic student development portfolio and progress record.'}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-white/75">
            <span className="inline-flex flex-wrap items-center gap-2">
              <span>Link Code:</span>
              <button
                type="button"
                onClick={copyLinkCode}
                className="font-mono font-bold text-white hover:text-[#00FF85] inline-flex items-center gap-1 cursor-pointer"
              >
                {student.linkCode || 'REVOKED'}
                {student.linkCode && <Copy className="w-3 h-3" />}
                {copiedCode && <span className="text-[#00FF85] ml-1">Copied</span>}
              </button>
              {student.linkCodeExpiresAt && student.linkCode && (
                <span className="text-[11px] text-white/55">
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#E90052]/25 hover:bg-[#E90052]/40 text-[11px] text-[#FFB3CA] cursor-pointer disabled:opacity-50"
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
                  className="text-white/90 hover:text-[#00FF85] inline-flex items-center gap-1 cursor-pointer font-medium"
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
                  ? 'text-[#00FF85] font-semibold'
                  : 'text-amber-300 font-semibold'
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
                className="text-[#00FF85] underline cursor-pointer"
              >
                {student.parentalConsentVerified ? 'Withdraw Consent' : 'Grant Consent'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[11px] uppercase tracking-wider text-white/65">Potential Index</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#00FF85]">
              {metrics.overallHolisticIndex}/100
            </p>
          </div>

          {(isOwner || currentUser.role === 'school_admin' || currentUser.role === 'platform_owner') && (
            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setEditingProfile((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-white/10 border border-white/20 rounded-xl hover:bg-white/18 cursor-pointer whitespace-nowrap"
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
                ? 'Run server-side Gemini holistic analysis'
                : 'Requires guardian parental consent before running external AI profiling'
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#00FF85] text-[#240028] text-xs font-bold rounded-xl hover:bg-[#34ffa0] disabled:opacity-60 cursor-pointer whitespace-nowrap"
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
              ? 'bg-[#E90052]/10 border border-[#E90052]/25 text-[#A6003A]'
              : 'bg-[#047857]/10 border border-[#047857]/25 text-[#047857]'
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
        <div className="p-4 bg-[#E90052]/10 border border-[#E90052]/25 rounded-2xl text-sm text-[#A6003A]">
          {aiError}
        </div>
      )}

      {/* Profile Editor Drawer */}
      {editingProfile && (
        <form onSubmit={handleSaveProfile} className="apple-card p-6 space-y-4 no-print">
          <h3 className="text-sm font-bold text-[#1D1D1F]">
            Update Holistic Profile &amp; Accommodations
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Curriculum System
              </label>
              <select
                value={editCurriculum}
                onChange={(e) => setEditCurriculum(e.target.value as CurriculumSystem)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Learning Style
              </label>
              <select
                value={editLearningStyle}
                onChange={(e) => setEditLearningStyle(e.target.value as LearningStyleType)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Learning Support / Accessibility Needs
              </label>
              <input
                type="text"
                value={editA11yNeeds}
                onChange={(e) => setEditA11yNeeds(e.target.value)}
                placeholder="e.g., Extended Exam Time, Audio Notes"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Interests</label>
              <input
                type="text"
                value={editInterests}
                onChange={(e) => setEditInterests(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Talents &amp; Demonstrated Strengths
              </label>
              <input
                type="text"
                value={editTalents}
                onChange={(e) => setEditTalents(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Personal Bio</label>
            <textarea
              rows={2}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="px-4 py-2 min-h-[44px] text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Apple Segmented Workspace Tab Strip */}
      <div className="flex items-center gap-1 p-1.5 bg-black/[0.05] rounded-2xl overflow-x-auto no-print">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              hapticNav();
              setActiveTab(tab.id);
            }}
            className={`px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-all ease-apple whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-[#37003C] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingBundle ? (
        <div className="apple-card p-12 text-center text-sm text-[#6E6E73]">
          Loading longitudinal development data...
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {academics.length === 0 && (isOwner || isTeacher) && (
                <div className="apple-card p-6 bg-gradient-to-r from-[#37003C]/[0.04] to-[#00FF85]/[0.08] border border-[#37003C]/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#1D1D1F]">
                      Ready to populate your holistic profile?
                    </h3>
                    <p className="text-xs text-[#6E6E73] max-w-xl">
                      Log your first academic assessment or load a realistic starter baseline (4 subject records, 2 activities, 1 portfolio artifact, and 1 personal goal) to preview the analytics and AI report immediately.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('academics')}
                      className="px-4 py-2.5 min-h-[42px] text-xs font-semibold bg-white border border-black/[0.08] rounded-xl text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer whitespace-nowrap"
                    >
                      Log First Assessment
                    </button>
                    <button
                      type="button"
                      disabled={loadingStarter}
                      onClick={handlePopulateStarterSample}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#00FF85]" />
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#00FF85]" />
                  Official Transcript
                </button>
                <button
                  type="button"
                  disabled={generatingPdf}
                  onClick={handleDownloadPdfReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[#047857] text-white rounded-xl hover:bg-[#065F46] disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#00FF85]" />
                  {generatingPdf ? 'Generating PDF...' : 'Download Report'}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-white border border-black/[0.08] rounded-xl text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#37003C]" />
                  Export Record CSV
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="apple-card p-5">
                  <p className="text-xs font-medium text-[#6E6E73]">{t(language, 'holisticIndex')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#37003C] mt-1">
                    {metrics.overallHolisticIndex}/100
                  </p>
                </div>
                <div className="apple-card p-5">
                  <p className="text-xs font-medium text-[#6E6E73]">{t(language, 'academicAvg')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                    {metrics.academicAverage}%
                  </p>
                </div>
                <div className="apple-card p-5">
                  <p className="text-xs font-medium text-[#6E6E73]">{t(language, 'practicalCreative')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                    {metrics.practicalCreativeScore}/100
                  </p>
                </div>
                <div className="apple-card p-5">
                  <p className="text-xs font-medium text-[#6E6E73]">{t(language, 'leadershipScore')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                    {metrics.leadershipSocialScore}/100
                  </p>
                </div>
                <div className="apple-card p-5 col-span-2 lg:col-span-1">
                  <p className="text-xs font-medium text-[#6E6E73]">Development XP</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#047857] mt-1">
                    {metrics.computedXp} XP
                  </p>
                </div>
              </div>

              {/* Holistic Scoring Transparency & Evidence Confidence */}
              <div className="apple-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-bold text-[#1D1D1F]">Evidence Confidence:</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        metrics.confidenceLevel === 'High'
                          ? 'bg-[#047857]/12 text-[#047857]'
                          : metrics.confidenceLevel === 'Moderate'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-[#E90052]/10 text-[#A6003A]'
                      }`}
                    >
                      {metrics.confidenceLevel} ({metrics.dataCompletenessPct}% coverage)
                    </span>
                    {metrics.missingDimensions.length > 0 && (
                      <span className="text-[#6E6E73]">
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#37003C] hover:underline cursor-pointer"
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
                  <div className="pt-3 border-t border-black/[0.06] space-y-3">
                    <p className="text-xs text-[#6E6E73] leading-relaxed">
                      {metrics.methodologySummary}
                    </p>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {metrics.metricBreakdowns.map((b) => (
                        <div
                          key={b.key}
                          className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#1D1D1F]">{b.label}</span>
                            <span className="font-mono font-bold text-[#37003C]">
                              {b.score}/100 ({b.weightPct}%)
                            </span>
                          </div>
                          <p
                            className={`text-[11px] font-semibold ${
                              b.hasDirectEvidence ? 'text-[#047857]' : 'text-amber-700'
                            }`}
                          >
                            {b.statusLabel}
                          </p>
                          <p className="text-[11px] text-[#6E6E73] leading-relaxed">
                            {b.formulaNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Multidimensional Potential Profile
                  </h3>
                  <HolisticRadarChart axes={radarAxes} primaryLabel={student.fullName.split(' ')[0]} />
                </div>

                <div className="lg:col-span-7 apple-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-[#1D1D1F]">Academic Trends</h3>
                      <p className="text-xs text-[#6E6E73]">
                        Grade progression across assessments and terms
                      </p>
                    </div>
                    <span className="text-xs text-[#6E6E73] font-mono tabular-nums">
                      {academics.length} assessments
                    </span>
                  </div>
                  <AcademicTrendsChart academics={academics} termSeries={metrics.termSeries} />
                  {metrics.anomalies.length > 0 && (
                    <div className="p-4 rounded-2xl bg-[#E90052]/8 border border-[#E90052]/25 space-y-1">
                      <p className="text-xs font-semibold text-[#A6003A] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-[#E90052]" />
                        Performance Shift Detected
                      </p>
                      {metrics.anomalies.map((anom, i) => (
                        <p key={i} className="text-xs text-[#1D1D1F]">
                          {anom}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Subject Mastery &amp; Support Needs
                  </h3>
                  <SubjectBreakdownBars subjects={metrics.subjectSummaries} />
                </div>

                <div className="lg:col-span-6 apple-card p-6 space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-[#1D1D1F]">Strengths &amp; Growth Areas</h3>
                    <div className="grid sm:grid-cols-2 gap-4 mt-3">
                      <div>
                        <p className="text-xs font-semibold text-[#047857] mb-1.5">
                          Identified Strengths
                        </p>
                        {metrics.topStrengths.length === 0 ? (
                          <p className="text-xs text-[#6E6E73]">Add records to surface strengths.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-[#1D1D1F]">
                            {metrics.topStrengths.map((s) => (
                              <li key={s}>· {s}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#E90052] mb-1.5">
                          Subjects Needing Support
                        </p>
                        {metrics.struggleSubjects.length === 0 ? (
                          <p className="text-xs text-[#6E6E73]">No acute academic risk flags.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-[#1D1D1F]">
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

                  <div className="pt-4 border-t border-black/[0.06] space-y-2 text-xs text-[#6E6E73]">
                    <div className="flex items-center justify-between">
                      <span>Badges Earned</span>
                      <span className="font-mono font-bold text-[#37003C] tabular-nums">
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
                        className="font-mono font-bold text-[#047857] hover:underline tabular-nums cursor-pointer"
                      >
                        {careerMilestones.filter((m) => m.status === 'Completed').length} /{' '}
                        {careerMilestones.length} Completed · Open Timeline
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Deep Work Logged</span>
                      <span className="font-mono font-bold text-[#37003C] tabular-nums">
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
                        className="font-mono font-bold text-[#047857] hover:underline tabular-nums cursor-pointer"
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
                          setActiveTab('circles');
                        }}
                        className="font-semibold text-[#37003C] hover:underline cursor-pointer"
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
                          setActiveTab('mentorship');
                        }}
                        className="font-semibold text-[#047857] hover:underline cursor-pointer"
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
                          setActiveTab('challenges');
                        }}
                        className="font-semibold text-[#37003C] hover:underline cursor-pointer"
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
              <div className="apple-card p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-black/[0.06]">
                  <div>
                    <p className="text-xs font-semibold text-[#37003C]">
                      Achievement &amp; Engagement
                    </p>
                    <h3 className="text-lg font-bold text-[#1D1D1F] mt-0.5">
                      Growth Badges
                    </h3>
                    <p className="text-xs text-[#6E6E73] mt-0.5">
                      Earned automatically as you log assessments, lead activities, publish portfolio projects, and complete goals.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-[#047857] tabular-nums">
                      +
                      {metrics.growthBadges
                        .filter((b) => b.unlocked)
                        .reduce((sum, b) => sum + b.xpReward, 0)}{' '}
                      Badge XP
                    </span>
                    <div
                      role="tablist"
                      aria-label="Filter growth badges"
                      className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl overflow-x-auto max-w-full"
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
                              ? 'bg-white text-[#37003C] shadow-sm'
                              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
                          ? 'bg-[#37003C] text-[#00FF85]'
                          : badge.tier === 'Silver'
                            ? 'bg-[#047857] text-white'
                            : 'bg-[#1D1D1F] text-[#00FF85]'
                        : 'bg-white text-[#6E6E73] border border-black/[0.08]';

                      return (
                        <div
                          key={badge.id}
                          className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                            badge.unlocked
                              ? 'bg-[#047857]/[0.05] border-[#047857]/25'
                              : 'bg-[#F5F5F7]/85 border-black/[0.06]'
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
                                  badge.unlocked ? 'text-[#047857]' : 'text-[#6E6E73]'
                                }`}
                              >
                                {badge.unlocked && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                                {badge.unlocked ? 'Earned' : 'Locked'}
                              </span>
                            </div>

                            <div>
                              <p className="text-[11px] text-[#6E6E73]">
                                {badge.category} · {badge.tier} · +{badge.xpReward} XP
                              </p>
                              <h4 className="text-sm font-bold text-[#1D1D1F] mt-0.5 leading-snug">
                                {badge.title}
                              </h4>
                            </div>

                            <p className="text-xs text-[#6E6E73] leading-relaxed">{badge.detail}</p>
                          </div>

                          <div className="space-y-1 pt-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#6E6E73]">Progress</span>
                              <span className="font-mono font-semibold text-[#1D1D1F] tabular-nums">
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
                              className="h-1.5 w-full rounded-full bg-white border border-black/[0.06] overflow-hidden"
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  badge.unlocked ? 'bg-[#047857]' : 'bg-[#37003C]/65'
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
                <form onSubmit={handleAddAcademic} className="apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Log Academic Assessment or Curriculum Record
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Subject</label>
                      <input
                        type="text"
                        required
                        value={acadSubject}
                        onChange={(e) => setAcadSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Assessment Title
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Mid-Term Calculus Exam or CBC Science Rubric"
                        value={acadTitle}
                        onChange={(e) => setAcadTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Format</label>
                      <select
                        value={acadType}
                        onChange={(e) => setAcadType(e.target.value as AcademicRecord['assessmentType'])}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Curriculum System
                      </label>
                      <select
                        value={acadCurriculum}
                        onChange={(e) => setAcadCurriculum(e.target.value as CurriculumSystem)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      >
                        <option value="CBC">CBC</option>
                        <option value="8-4-4">8-4-4 (Historical / Track)</option>
                        <option value="IGCSE">IGCSE</option>
                        <option value="IB">IB</option>
                        <option value="National Standard">National Standard</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Competency Band
                      </label>
                      <select
                        value={acadBand}
                        onChange={(e) => setAcadBand(e.target.value as CompetencyBand)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Score</label>
                        <input
                          type="number"
                          required
                          min="0"
                          max="1000"
                          value={acadScore}
                          onChange={(e) => setAcadScore(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Out of</label>
                        <input
                          type="number"
                          required
                          min="1"
                          max="1000"
                          value={acadMax}
                          onChange={(e) => setAcadMax(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Term</label>
                        <input
                          type="text"
                          required
                          value={acadTerm}
                          onChange={(e) => setAcadTerm(e.target.value)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Date</label>
                        <input
                          type="date"
                          required
                          value={acadDate}
                          onChange={(e) => setAcadDate(e.target.value)}
                          className="w-full px-2.5 py-2.5 min-h-[44px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                    </div>
                  </div>
                  {isTeacher && (
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Teacher Assessment Notes
                      </label>
                      <input
                        type="text"
                        value={acadNotes}
                        onChange={(e) => setAcadNotes(e.target.value)}
                        placeholder="Qualitative observation on methodology or pacing"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Save Assessment
                    </button>
                  </div>
                </form>
              )}

              <div className="apple-card p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#1D1D1F]">Academic Trends</h3>
                    <p className="text-xs text-[#6E6E73]">
                      Visualize score progression by assessment date, subject, or term average
                    </p>
                  </div>
                  <span className="text-xs text-[#6E6E73] font-mono tabular-nums">
                    {academics.length} total
                  </span>
                </div>
                <AcademicTrendsChart academics={academics} termSeries={metrics.termSeries} />
              </div>

              <div className="apple-card p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Academic Ledger ({filteredAcademics.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={acadSearch}
                        onChange={(e) => setAcadSearch(e.target.value)}
                        placeholder="Search subject, title, term..."
                        className="pl-8 pr-3 py-2 min-h-[40px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl w-52"
                      />
                    </div>
                    <select
                      value={currFilter}
                      onChange={(e) => {
                        hapticSelection();
                        setCurrFilter(e.target.value);
                      }}
                      className="px-3.5 py-2 min-h-[40px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                        ['Exceeding Expectations', 'text-[#047857] bg-[#047857]/8 border-[#047857]/20'],
                        ['Meeting Expectations', 'text-[#37003C] bg-[#37003C]/6 border-[#37003C]/15'],
                        ['Approaching Expectations', 'text-[#B45309] bg-[#B45309]/8 border-[#B45309]/20'],
                        ['Below Expectations', 'text-[#E90052] bg-[#E90052]/8 border-[#E90052]/20'],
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
                  <p className="text-sm text-[#6E6E73] py-8 text-center">
                    No academic records match this filter yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-black/[0.06] text-xs text-[#6E6E73]">
                          <th className="py-2 pr-4 font-semibold">Assessment</th>
                          <th className="py-2 pr-4 font-semibold">Curriculum · Term</th>
                          <th className="py-2 pr-4 font-semibold text-right">Score</th>
                          <th className="py-2 pr-4 font-semibold">Verification</th>
                          <th className="py-2 text-right font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.06]">
                        {filteredAcademics.map((rec) => (
                          <tr key={rec.id} className="hover:bg-[#F5F5F7]/70 transition-colors">
                            <td className="py-3.5 pr-4">
                              <p className="font-semibold text-[#1D1D1F]">{rec.title}</p>
                              <p className="text-xs text-[#6E6E73]">
                                {rec.subject} · {rec.assessmentType}
                                {rec.competencyBand && rec.competencyBand !== 'Graded'
                                  ? ` · ${rec.competencyBand}`
                                  : ''}
                              </p>
                              {rec.teacherNotes && (
                                <p className="text-xs text-[#6E6E73] mt-1 italic">
                                  Note: {rec.teacherNotes}
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-[#6E6E73]">
                              {rec.curriculumSystem || student.curriculum} · {rec.term}
                              <div className="font-mono text-[#6E6E73]/75">{rec.recordedAt}</div>
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono tabular-nums">
                              <span className="font-bold text-[#1D1D1F]">{rec.percentage}%</span>
                              <div className="text-[11px] text-[#6E6E73]">
                                {rec.score}/{rec.maxScore}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 text-xs">
                              {rec.verifiedByTeacher ? (
                                <span className="inline-flex items-center gap-1 text-[#047857] font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Verified
                                </span>
                              ) : (
                                <span className="text-[#6E6E73]">Self-Logged</span>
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
                                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#37003C] bg-[#37003C]/8 rounded-xl hover:bg-[#37003C]/14 cursor-pointer"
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
                                  className="text-[#6E6E73] hover:text-[#E90052] p-2 cursor-pointer"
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
                <form onSubmit={handleAddExtra} className="apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Record Extracurricular Activity or Talent Achievement
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Activity / Competition Title
                      </label>
                      <input
                        type="text"
                        required
                        value={extTitle}
                        onChange={(e) => setExtTitle(e.target.value)}
                        placeholder="e.g., National Robotics Olympiad"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Category</label>
                      <select
                        value={extCategory}
                        onChange={(e) =>
                          setExtCategory(e.target.value as ExtracurricularActivity['category'])
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Role</label>
                      <input
                        type="text"
                        required
                        value={extRole}
                        onChange={(e) => setExtRole(e.target.value)}
                        placeholder="e.g., Team Captain"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Recognition Level
                      </label>
                      <select
                        value={extLevel}
                        onChange={(e) =>
                          setExtLevel(e.target.value as ExtracurricularActivity['achievementLevel'])
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      >
                        <option value="Participation">Participation</option>
                        <option value="School Recognition">School Recognition</option>
                        <option value="Regional Finalist">Regional Finalist</option>
                        <option value="National / Distinction">National / Distinction</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Hours / Week
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={extHours}
                        onChange={(e) => setExtHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Consistency (1-10)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={extConsistency}
                        onChange={(e) => setExtConsistency(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Date</label>
                      <input
                        type="date"
                        required
                        value={extDate}
                        onChange={(e) => setExtDate(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Supporting Evidence &amp; Impact
                      </label>
                      <input
                        type="text"
                        value={extNote}
                        onChange={(e) => setExtNote(e.target.value)}
                        placeholder="Describe measurable impact, initiative, or improvement"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Certificate / Evidence URL (Optional)
                      </label>
                      <input
                        type="text"
                        value={extUrl}
                        onChange={(e) => setExtUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Activity
                    </button>
                  </div>
                </form>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                {extracurriculars.length === 0 ? (
                  <div className="md:col-span-2 apple-card p-8 text-center text-sm text-[#6E6E73]">
                    No extracurricular activities or talents logged yet.
                  </div>
                ) : (
                  extracurriculars.map((act) => (
                    <div key={act.id} className="apple-card p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
                            <span className="font-semibold text-[#37003C]">{act.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{act.achievementLevel}</span>
                          </div>
                          <h4 className="text-base font-bold text-[#1D1D1F] mt-0.5">{act.title}</h4>
                          <p className="text-xs text-[#6E6E73]">Role: {act.role}</p>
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
                              className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#37003C] bg-[#37003C]/8 rounded-xl hover:bg-[#37003C]/14 cursor-pointer"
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
                              className="text-[#6E6E73] hover:text-[#E90052] p-2 cursor-pointer"
                              aria-label={`Delete ${act.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      {act.evidenceNote && <p className="text-sm text-[#1D1D1F]">{act.evidenceNote}</p>}
                      <div className="flex items-center justify-between text-xs text-[#6E6E73] pt-2 border-t border-black/[0.06] font-mono tabular-nums">
                        <span>
                          {act.hoursPerWeek} hrs/wk · Consistency {act.consistencyScore}/10
                        </span>
                        <span
                          className={
                            act.endorsedByTeacher
                              ? 'text-[#047857] font-sans font-semibold'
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
                <div className="apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">Permanent Student Portfolio</h3>
                  {(isOwner || isTeacher) && (
                    <form
                      onSubmit={handleAddPortfolio}
                      className="space-y-3 pb-4 border-b border-black/[0.06]"
                    >
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Project or Certification title"
                          value={portTitle}
                          onChange={(e) => setPortTitle(e.target.value)}
                          className="sm:col-span-2 px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                        <select
                          value={portType}
                          onChange={(e) => setPortType(e.target.value as PortfolioItem['itemType'])}
                          className="px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                        className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                      <div className="grid sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Skills (comma separated)"
                          value={portSkills}
                          onChange={(e) => setPortSkills(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                        <input
                          type="url"
                          placeholder="Artifact / Certificate URL (https://...)"
                          value={portUrl}
                          onChange={(e) => setPortUrl(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          placeholder="Issuing institution"
                          value={portIssuer}
                          onChange={(e) => setPortIssuer(e.target.value)}
                          className="sm:col-span-2 px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                        <div className="flex gap-2">
                          <input
                            type="date"
                            required
                            value={portDate}
                            onChange={(e) => setPortDate(e.target.value)}
                            className="w-full px-2.5 py-2.5 min-h-[44px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] shrink-0 cursor-pointer"
                          >
                            Publish
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {portfolioItems.length === 0 ? (
                    <p className="text-sm text-[#6E6E73] py-6 text-center">
                      No portfolio items published yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {portfolioItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3 text-xs text-[#6E6E73]">
                            <div>
                              <span>
                                {item.itemType} · {item.issuedBy}
                              </span>
                              <span className="ml-2 font-mono">{item.dateCompleted}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.verifiedByInstitution && (
                                <span className="inline-flex items-center gap-1 text-[#047857] font-semibold">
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
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[#37003C] bg-[#37003C]/8 rounded-lg hover:bg-[#37003C]/14 cursor-pointer"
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
                                  className="text-[#6E6E73] hover:text-[#E90052] p-1 cursor-pointer"
                                  aria-label={`Delete ${item.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <h4 className="font-bold text-sm text-[#1D1D1F]">{item.title}</h4>
                          <p className="text-xs text-[#6E6E73] leading-relaxed">{item.summary}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {item.skillsDemonstrated.length > 0 && (
                              <p className="text-[11px] font-medium text-[#37003C]">
                                Skills: {item.skillsDemonstrated.join(' · ')}
                              </p>
                            )}
                            {item.artifactUrl && (
                              <a
                                href={item.artifactUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#37003C] hover:underline"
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
                <div className="apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">Personal Development Goals</h3>
                  <GoalStreakPanel
                    variant="compact"
                    studentId={student.id}
                    goals={goals}
                    checkins={goalStreakCheckins}
                    canEdit={isOwner || isTeacher}
                    onCheckinsChanged={setGoalStreakCheckins}
                    onError={showError}
                  />
                  <form
                    onSubmit={handleAddGoal}
                    className="space-y-3 pb-4 border-b border-black/[0.06]"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Goal title (e.g., Master calculus integration)"
                      value={goalTitle}
                      onChange={(e) => setGoalTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={goalDim}
                        onChange={(e) =>
                          setGoalDim(e.target.value as DevelopmentGoal['dimension'])
                        }
                        className="px-3 py-2.5 min-h-[44px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                        className="px-3 py-2.5 min-h-[44px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Target metric (e.g., Score 80%+ on Term 3 mock)"
                        value={goalMetric}
                        onChange={(e) => setGoalMetric(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] shrink-0 cursor-pointer"
                      >
                        Add Goal
                      </button>
                    </div>
                  </form>

                  {goals.length === 0 ? (
                    <p className="text-sm text-[#6E6E73] py-6 text-center">No goals created yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {goals.map((g) => (
                        <div
                          key={g.id}
                          className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] text-[#6E6E73]">
                                {g.dimension} · Due {g.dueDate}
                              </p>
                              <h4 className="text-sm font-bold text-[#1D1D1F]">{g.title}</h4>
                              <p className="text-xs text-[#6E6E73]">{g.targetMetric}</p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`text-xs font-mono font-bold ${
                                  g.status === 'Completed' ? 'text-[#047857]' : 'text-[#37003C]'
                                }`}
                              >
                                {g.status === 'Completed' ? 'Completed' : `${g.progress}%`}
                              </span>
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
                                className="text-[#6E6E73] hover:text-[#E90052] p-1 cursor-pointer"
                                aria-label={`Delete goal ${g.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="10"
                            disabled={g.status === 'Completed'}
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
                            className="w-full accent-[#37003C] cursor-pointer disabled:opacity-50"
                          />
                          {g.status !== 'Completed' && (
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
                                className="px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] bg-white border border-black/[0.08] rounded-lg hover:bg-black/[0.04] cursor-pointer"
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
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#047857] rounded-lg hover:bg-[#065f46] cursor-pointer"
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

          {/* TAB 5: AI ANALYSIS & PRINTABLE REPORT */}
          {activeTab === 'ai' && (
            <div className="space-y-6">
              {!student.parentalConsentVerified && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300/70 text-xs text-amber-900 space-y-1">
                  <p className="font-bold">Parental Consent Required for External Gemini AI</p>
                  <p>
                    New AI holistic reports are paused until a linked Parent/Guardian grants data consent in the Parent Portal.
                  </p>
                </div>
              )}

              {!latestReport ? (
                <div className="apple-card p-12 text-center space-y-3">
                  <Sparkles className="w-7 h-7 text-[#37003C] mx-auto" />
                  <h3 className="text-lg font-bold text-[#1D1D1F]">
                    Generate Individual Development Report
                  </h3>
                  <p className="text-sm text-[#6E6E73] max-w-lg mx-auto">
                    Run Prowessify&apos;s Gemini AI Engine to analyze learning styles, detect anomalies, surface hidden strengths, predict difficulties, and build tailored strategies.
                  </p>
                  <button
                    type="button"
                    onClick={handleRunAiAnalysis}
                    disabled={runningAi || !student.parentalConsentVerified}
                    className="px-5 py-3 min-h-[48px] bg-[#37003C] text-white text-sm font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-50 cursor-pointer"
                  >
                    {runningAi
                      ? 'Synthesizing Report...'
                      : !student.parentalConsentVerified
                        ? 'Awaiting Parental Consent'
                        : 'Generate Holistic AI Report'}
                  </button>
                </div>
              ) : (
                <div className="apple-card p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/[0.06]">
                    <div className="flex items-center gap-4">
                      <img
                        src={reportCrestImg}
                        alt="Prowessify Academic Crest"
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-2xl object-cover border border-black/[0.08]"
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#37003C]">
                          Prowessify Individual Development Report
                        </p>
                        <h3 className="text-xl font-bold text-[#1D1D1F]">{student.fullName}</h3>
                        <p className="text-xs text-[#6E6E73]">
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[#F5F5F7] border border-black/[0.08] rounded-xl text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Report
                      </button>
                      <button
                        type="button"
                        onClick={handleRunAiAnalysis}
                        disabled={runningAi}
                        className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] disabled:opacity-60 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#00FF85]" />
                        {runningAi ? 'Refreshing...' : 'Re-Run Analysis'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                    <div className="p-4 rounded-2xl bg-[#37003C] text-white">
                      <p className="text-[11px] text-white/70">Potential Index</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#00FF85]">
                        {latestReport.overallPotentialIndex}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
                      <p className="text-[11px] text-[#6E6E73]">Academic</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#1D1D1F]">
                        {latestReport.academicIndex}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
                      <p className="text-[11px] text-[#6E6E73]">Practical/Creative</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#1D1D1F]">
                        {latestReport.practicalCreativeIndex}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
                      <p className="text-[11px] text-[#6E6E73]">Leadership</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#1D1D1F]">
                        {latestReport.leadershipSocialIndex}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
                      <p className="text-[11px] text-[#6E6E73]">Consistency</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#1D1D1F]">
                        {latestReport.consistencyIndex}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-bold text-[#1D1D1F]">Executive Synthesis</h4>
                    <p className="text-sm text-[#1D1D1F]/90 leading-relaxed">
                      {latestReport.executiveSummary}
                    </p>
                    {latestReport.learningStyleInsight && (
                      <p className="text-xs text-[#6E6E73] bg-[#F5F5F7] border border-black/[0.06] rounded-2xl p-3.5 mt-2">
                        <span className="font-semibold text-[#1D1D1F]">Learning Style &amp; Behaviour: </span>
                        {latestReport.learningStyleInsight}
                      </p>
                    )}
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#047857]">
                        Hidden Strengths &amp; Exceptional Abilities
                      </h4>
                      <ul className="space-y-1.5 text-sm text-[#1D1D1F]">
                        {latestReport.hiddenStrengths.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#1D1D1F]">Observed Learning Patterns</h4>
                      <ul className="space-y-1.5 text-sm text-[#1D1D1F]">
                        {latestReport.learningPatterns.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#B45309]">
                        Recurring Weaknesses &amp; Anomalies
                      </h4>
                      <ul className="space-y-1.5 text-sm text-[#1D1D1F]">
                        {[...latestReport.recurringWeaknesses, ...latestReport.anomaliesDetected].map(
                          (item, i) => (
                            <li key={i}>· {item}</li>
                          )
                        )}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#E90052]">Predicted Areas of Difficulty</h4>
                      <ul className="space-y-1.5 text-sm text-[#1D1D1F]">
                        {latestReport.predictedDifficulties.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-black/[0.06]">
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-[#37003C]">
                        Personalized Learning Strategies
                      </h4>
                      <ul className="space-y-1.5 text-sm text-[#1D1D1F]">
                        {latestReport.personalizedStrategies.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-[#1D1D1F]">Parent &amp; Educator Guidance</h4>
                        <p className="text-sm text-[#6E6E73] mt-1 leading-relaxed">
                          {latestReport.parentTeacherGuidance}
                        </p>
                      </div>
                      {latestReport.recommendedCareers && latestReport.recommendedCareers.length > 0 && (
                        <div>
                          <h4 className="text-xs font-bold text-[#1D1D1F]">Aligned Career Directions</h4>
                          <p className="text-xs text-[#37003C] font-medium mt-1">
                            {latestReport.recommendedCareers.join(' · ')}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-black/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2.5 py-1 rounded-full font-semibold ${
                            latestReport.reviewStatus === 'accepted'
                              ? 'bg-[#047857]/12 text-[#047857]'
                              : latestReport.reviewStatus === 'rejected'
                                ? 'bg-[#E90052]/10 text-[#A6003A]'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {latestReport.reviewStatus === 'accepted'
                            ? 'Verified & Accepted by Educator'
                            : latestReport.reviewStatus === 'rejected'
                              ? 'Educator Requested Revision'
                              : 'Pending Educator Review'}
                        </span>
                        {latestReport.dataSufficiency && (
                          <span className="px-2.5 py-1 rounded-full bg-[#F5F5F7] text-[#1D1D1F] font-medium">
                            Data Sufficiency: {latestReport.dataSufficiency}
                          </span>
                        )}
                        {latestReport.modelUsed && (
                          <span className="font-mono text-[11px] text-[#6E6E73]">
                            Model: {latestReport.modelUsed}
                          </span>
                        )}
                      </div>
                      {latestReport.reviewedByName && (
                        <span className="text-xs text-[#6E6E73]">
                          Reviewed by {latestReport.reviewedByName}
                          {latestReport.reviewedAt
                            ? ` on ${new Date(latestReport.reviewedAt).toLocaleDateString()}`
                            : ''}
                        </span>
                      )}
                    </div>

                    {latestReport.reviewerNotes && (
                      <div className="p-3 rounded-xl bg-[#F5F5F7] border border-black/[0.06] text-xs text-[#1D1D1F]">
                        <span className="font-semibold">Educator Review Note: </span>
                        {latestReport.reviewerNotes}
                      </div>
                    )}

                    {latestReport.limitations && latestReport.limitations.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 text-xs text-amber-950 space-y-1">
                        <p className="font-semibold">Report Evidence Limitations</p>
                        <ul className="space-y-0.5 text-[11px]">
                          {latestReport.limitations.map((lim, i) => (
                            <li key={i}>· {lim}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {isVerifiedEducator && (
                      <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.08] space-y-3 no-print">
                        <p className="text-xs font-bold text-[#1D1D1F]">
                          Verified Educator Report Sign-Off
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            value={reviewNotesDraft}
                            onChange={(e) => setReviewNotesDraft(e.target.value)}
                            placeholder="Add optional educator review comments for parent & student..."
                            className="flex-1 px-3.5 py-2 min-h-[40px] text-xs bg-white border border-black/[0.08] rounded-xl"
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
                            className="px-4 py-2 min-h-[40px] bg-[#047857] text-white text-xs font-semibold rounded-xl hover:bg-[#065f46] disabled:opacity-60 cursor-pointer whitespace-nowrap"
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
                            className="px-4 py-2 min-h-[40px] bg-[#E90052]/10 text-[#A6003A] border border-[#E90052]/25 text-xs font-semibold rounded-xl hover:bg-[#E90052]/20 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            Request Revision
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] text-xs text-[#6E6E73] flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                      <span>{latestReport.advisoryDisclaimer}</span>
                    </div>
                  </div>
                </div>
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

          {/* TAB 7: CAREERS & SCHOLARSHIPS */}
          {activeTab === 'careers' && (
            <div className="space-y-6">
              <CareerAiSimulationPanel student={student} language={language} />
              <CareerMilestonesTimeline
                studentId={student.id}
                studentInterests={student.interests}
                milestones={careerMilestones}
                canEdit={isOwner || isTeacher}
                onMilestonesChanged={setCareerMilestones}
                onError={showError}
              />
              <CareerOpportunitiesPanel
                student={student}
                academics={academics}
                extracurriculars={extracurriculars}
                language={language}
              />
            </div>
          )}

          {/* TAB 8: PEER-LED STUDY CIRCLES */}
          {activeTab === 'circles' && (
            <StudyCirclesPanel
              student={student}
              academics={academics}
              onError={showError}
            />
          )}

          {/* TAB 9: PEER MENTORSHIP */}
          {activeTab === 'mentorship' && (
            <PeerMentorshipPanel
              student={student}
              academics={academics}
              onError={showError}
            />
          )}

          {/* TAB 10: GLOBAL CHALLENGES */}
          {activeTab === 'challenges' && (
            <GlobalChallengesPanel
              student={student}
              currentUser={currentUser}
              onError={showError}
            />
          )}

          {/* LEARNING LABS (PHASE 1: ADAPTIVE PATH, SM-2, KNOWLEDGE LIBRARY, DIAGNOSTICS & ERROR JOURNAL) */}
          {activeTab === 'learning_labs' && (
            <LearningLabsPanel
              student={student}
              canEdit={isOwner || isTeacher}
              isVerifiedEducator={isVerifiedEducator}
              onSuccess={showSuccess}
              onError={showError}
            />
          )}

          {/* PRACTICE STUDIO (PHASE 2: SUBJECT WORKSPACES, PBL, SIMULATIONS, FINANCE, PRACTICAL) */}
          {activeTab === 'practice_studio' && (
            <PracticeStudioPanel
              student={student}
              currentUser={currentUser}
              onDataChanged={loadBundle}
            />
          )}

          {/* OPPORTUNITIES & FUTURE PREP (PHASE 3 & F85 DECISION SIMULATOR) */}
          {activeTab === 'opportunities' && (
            <OpportunitiesHubPanel student={student} currentUser={currentUser} />
          )}

          {/* COMMUNITY, CO-CREATION & INCLUSION (PHASE 4) */}
          {activeTab === 'community' && (
            <CommunityEquityPanel
              student={student}
              currentUser={currentUser}
              isVerifiedEducator={isVerifiedEducator}
              onSuccess={showSuccess}
              onError={showError}
            />
          )}

          {/* GROWTH & MASTERY (PHASE 6 & CUSTOM REPORT BUILDER) */}
          {activeTab === 'growth_mastery' && (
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
          )}

          {/* SCHOOL CLASSROOM LIVE POLLS & ASSIGNMENTS (PHASE 5) */}
          {activeTab === 'classroom' && (
            <ClassroomInstitutionalPanel
              currentUser={currentUser}
              mode="student"
              student={student}
            />
          )}

          {/* TAB 8: COMMUNICATION & INTERVENTION FEEDBACK */}
          {activeTab === 'comms' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 apple-card p-6 space-y-4">
                <h3 className="text-base font-bold text-[#1D1D1F]">
                  Student · Parent · Teacher Communication Log
                </h3>
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <p className="text-sm text-[#6E6E73] py-6 text-center">
                      No messages yet. Start a discussion between learner, guardian, and educators.
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs text-[#6E6E73]">
                          <span className="font-semibold text-[#1D1D1F]">
                            {m.senderName} · {m.senderRole}
                          </span>
                          <span>{m.topic}</span>
                        </div>
                        <p className="text-sm text-[#1D1D1F]">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="space-y-3 pt-3 border-t border-black/[0.06]">
                  <input
                    type="text"
                    required
                    placeholder="Topic"
                    value={msgTopic}
                    onChange={(e) => setMsgTopic(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Write a note to parent, teacher, or student..."
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              </div>

              <div className="lg:col-span-5 apple-card p-6 space-y-4">
                <h3 className="text-base font-bold text-[#1D1D1F]">
                  Intervention &amp; Strategy Feedback
                </h3>
                <form
                  onSubmit={handleAddFeedback}
                  className="space-y-3 pb-4 border-b border-black/[0.06]"
                >
                  <input
                    type="text"
                    required
                    placeholder="Strategy or intervention evaluated"
                    value={fbTitle}
                    onChange={(e) => setFbTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                  />
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                      Effectiveness Rating: <span className="font-mono font-bold">{fbRating}/5</span>
                    </label>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={fbRating}
                      onChange={(e) => setFbRating(Number(e.target.value))}
                      className="w-full accent-[#37003C] cursor-pointer"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder="Outcome observed..."
                    value={fbSummary}
                    onChange={(e) => setFbSummary(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
                  >
                    Record Evaluation
                  </button>
                </form>

                <div className="space-y-2.5 max-h-64 overflow-y-auto">
                  {feedback.length === 0 ? (
                    <p className="text-xs text-[#6E6E73] text-center py-4">
                      No evaluations recorded yet.
                    </p>
                  ) : (
                    feedback.map((f) => (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#1D1D1F]">{f.interventionTitle}</span>
                          <span className="font-mono font-bold text-[#37003C]">
                            {f.effectivenessRating}/5
                          </span>
                        </div>
                        <p className="text-xs text-[#6E6E73]">{f.outcomeSummary}</p>
                        <p className="text-[11px] text-[#6E6E73]/75">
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
          <div className="bg-white rounded-2xl max-w-4xl w-full border border-black/[0.08] shadow-2xl overflow-hidden transcript-sheet my-auto">
            {/* Modal Controls (hidden on print) */}
            <div className="px-6 py-4 bg-[#F5F5F7] border-b border-black/[0.06] flex items-center justify-between gap-4 no-print">
              <div>
                <h2 className="text-sm font-bold text-[#1D1D1F]">
                  Official Holistic Learner Transcript
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  Formatted summary ready for printing or saving as PDF.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintTranscript}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#00FF85]" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranscriptModal(false)}
                  aria-label="Close transcript preview"
                  className="p-2 rounded-xl text-[#6E6E73] hover:bg-black/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Transcript Document */}
            <div className="p-6 sm:p-8 space-y-6 text-[#1D1D1F]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/[0.1]">
                <div className="flex items-center gap-4">
                  <img
                    src={reportCrestImg}
                    alt="Prowessify Academic Crest"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-black/[0.08]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#37003C]">
                      {student.institutionName || 'Prowessify Partner Institution'}
                    </p>
                    <h3 className="text-xl font-bold text-[#1D1D1F]">{student.fullName}</h3>
                    <p className="text-xs text-[#6E6E73] mt-0.5">
                      {student.gradeLevel} · {student.curriculum} Track · {student.learningStyle}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right text-xs text-[#6E6E73] space-y-0.5">
                  <p className="font-mono font-semibold text-[#1D1D1F]">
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
                <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]">
                  <p className="text-[11px] text-[#6E6E73]">Holistic Potential Index</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#37003C]">
                    {metrics.overallHolisticIndex}/100
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]">
                  <p className="text-[11px] text-[#6E6E73]">Academic Average</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#1D1D1F]">
                    {metrics.academicAverage}%
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]">
                  <p className="text-[11px] text-[#6E6E73]">Practical &amp; Creative</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#1D1D1F]">
                    {metrics.practicalCreativeScore}/100
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]">
                  <p className="text-[11px] text-[#6E6E73]">Leadership &amp; Initiative</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#047857]">
                    {metrics.leadershipSocialScore}/100
                  </p>
                </div>
              </div>

              {/* Subject Assessment Table */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-[#1D1D1F]">Academic Assessments</h4>
                {academics.length === 0 ? (
                  <p className="text-xs text-[#6E6E73]">No assessments logged yet.</p>
                ) : (
                  <div className="overflow-x-auto border border-black/[0.08] rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F5F5F7] text-[#6E6E73]">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Subject</th>
                          <th className="py-2.5 px-3 font-semibold">Assessment</th>
                          <th className="py-2.5 px-3 font-semibold">Term</th>
                          <th className="py-2.5 px-3 font-semibold">CBC Band</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Score</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.06]">
                        {academics.map((rec) => {
                          const pct =
                            rec.maxScore > 0
                              ? Math.round((rec.score / rec.maxScore) * 100)
                              : 0;
                          return (
                            <tr key={rec.id}>
                              <td className="py-2 px-3 font-semibold text-[#1D1D1F]">
                                {rec.subject}
                              </td>
                              <td className="py-2 px-3 text-[#52525B]">{rec.title}</td>
                              <td className="py-2 px-3 text-[#6E6E73]">{rec.term}</td>
                              <td className="py-2 px-3 text-[#37003C]">
                                {rec.competencyBand || 'Standard'}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-right tabular-nums">
                                {rec.score}/{rec.maxScore} ({pct}%)
                              </td>
                              <td className="py-2 px-3 text-right text-[#6E6E73]">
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
                  <h4 className="text-sm font-bold text-[#1D1D1F]">
                    Extracurricular &amp; Leadership ({extracurriculars.length})
                  </h4>
                  {extracurriculars.length === 0 ? (
                    <p className="text-xs text-[#6E6E73]">No extracurriculars recorded.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {extracurriculars.map((ext) => (
                        <li
                          key={ext.id}
                          className="p-2.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]"
                        >
                          <p className="font-semibold text-[#1D1D1F]">
                            {ext.title} · {ext.role}
                          </p>
                          <p className="text-[#6E6E73]">
                            {ext.category} · {ext.achievementLevel} ·{' '}
                            {ext.endorsedByTeacher ? 'Teacher Endorsed' : 'Pending Endorsement'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-[#1D1D1F]">
                    Portfolio Artifacts ({portfolioItems.length})
                  </h4>
                  {portfolioItems.length === 0 ? (
                    <p className="text-xs text-[#6E6E73]">No portfolio items logged.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {portfolioItems.map((item) => (
                        <li
                          key={item.id}
                          className="p-2.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06]"
                        >
                          <p className="font-semibold text-[#1D1D1F]">
                            {item.title} · {item.itemType}
                          </p>
                          <p className="text-[#6E6E73]">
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
    </>
  );
};
