import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { computeHolisticMetrics } from '../lib/analytics';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import {
  addAcademicRecord,
  addDevelopmentGoal,
  addExtracurricularActivity,
  addInterventionFeedback,
  addPortfolioItem,
  deleteAcademicRecord,
  deleteExtracurricular,
  endorseExtracurricular,
  fetchStudentBundle,
  getClientSessionHeaders,
  resolveApiUrl,
  saveAiReport,
  sendCommunicationMessage,
  toggleParentalConsent,
  updateGoalProgress,
  updateStudentProfile,
  verifyAcademicRecord,
} from '../lib/apiClient';
import type {
  AcademicRecord,
  AiDevelopmentReport,
  CommunicationMessage,
  CompetencyBand,
  CurriculumSystem,
  DevelopmentGoal,
  ExtracurricularActivity,
  InterventionFeedback,
  LearningStyleType,
  PortfolioItem,
  StudentProfile,
  SupportedLanguage,
  UserAccount,
} from '../types/prowessify';
import { AiTutorPanel, CareerOpportunitiesPanel } from './AiTutorAndCareers';
import {
  AcademicTrendChart,
  HolisticRadarChart,
  SubjectBreakdownBars,
} from './AnalyticsCharts';
import reportCrestImg from '../assets/images/report_crest_emblem_1795499191602.jpg';

type StudentTab =
  | 'overview'
  | 'academics'
  | 'extracurriculars'
  | 'portfolio'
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
  const [portfolioItems, setPortfolioItems] = useState<PortfolioItem[]>([]);
  const [messages, setMessages] = useState<CommunicationMessage[]>([]);
  const [feedback, setFeedback] = useState<InterventionFeedback[]>([]);
  const [aiReports, setAiReports] = useState<AiDevelopmentReport[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  const isOwner = student.ownerUid === currentUser.uid;
  const isTeacher =
    student.linkedTeacherUids.includes(currentUser.uid) ||
    currentUser.role === 'teacher' ||
    currentUser.role === 'school_admin' ||
    currentUser.role === 'platform_owner';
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
  const [portIssuer, setPortIssuer] = useState(student.institutionName || 'School Innovation Lab');
  const [portDate, setPortDate] = useState('2026-11-01');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalDim, setGoalDim] = useState<DevelopmentGoal['dimension']>('Academic Mastery');
  const [goalMetric, setGoalMetric] = useState('');
  const [goalDue, setGoalDue] = useState('2026-12-15');

  // AI Analysis state
  const [runningAi, setRunningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Communication & Feedback state
  const [msgTopic, setMsgTopic] = useState('Progress Check-In');
  const [msgBody, setMsgBody] = useState('');
  const [fbTitle, setFbTitle] = useState('');
  const [fbRating, setFbRating] = useState(4);
  const [fbSummary, setFbSummary] = useState('');

  const loadBundle = async () => {
    setLoadingBundle(true);
    try {
      const bundle = await fetchStudentBundle(student.id);
      setAcademics(bundle.academics);
      setExtracurriculars(bundle.extracurriculars);
      setGoals(bundle.goals);
      setPortfolioItems(bundle.portfolioItems);
      setMessages(bundle.messages);
      setFeedback(bundle.feedback);
      setAiReports(bundle.aiReports);
    } finally {
      setLoadingBundle(false);
    }
  };

  useEffect(() => {
    loadBundle();
    setEditCurriculum(student.curriculum);
    setEditLearningStyle(student.learningStyle);
    setEditBio(student.bio || '');
    setEditInterests(student.interests.join(', '));
    setEditTalents(student.talents.join(', '));
    setEditA11yNeeds((student.accessibilityNeeds || []).join(', '));
  }, [student.id]);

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
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleAddAcademic = async (e: React.FormEvent) => {
    e.preventDefault();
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
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleAddExtra = async (e: React.FormEvent) => {
    e.preventDefault();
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
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addPortfolioItem(student.id, {
        title: portTitle,
        itemType: portType,
        summary: portSummary,
        skillsDemonstrated: portSkills.split(',').map((s) => s.trim()).filter(Boolean),
        artifactUrl: '',
        issuedBy: portIssuer,
        dateCompleted: portDate,
      });
      setPortTitle('');
      setPortSummary('');
      setPortSkills('');
      await loadBundle();
      hapticSuccess();
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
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
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleRunAiAnalysis = async () => {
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
      if (!resp.ok) throw new Error(data.error || 'AI analysis failed.');

      await saveAiReport(student.id, {
        audience,
        ...data,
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
    try {
      await sendCommunicationMessage(student.id, {
        topic: msgTopic,
        body: msgBody,
      });
      setMsgBody('');
      await loadBundle();
      hapticSuccess();
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTitle.trim() || !fbSummary.trim()) return;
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
    } catch (err) {
      hapticError();
      throw err;
    }
  };

  const copyLinkCode = () => {
    navigator.clipboard.writeText(student.linkCode);
    hapticSuccess();
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const tabs: { id: StudentTab; label: string }[] = [
    { id: 'overview', label: t(language, 'tabOverview') },
    { id: 'academics', label: t(language, 'tabAcademics') },
    { id: 'extracurriculars', label: t(language, 'tabExtracurriculars') },
    { id: 'portfolio', label: t(language, 'tabPortfolio') },
    { id: 'ai', label: t(language, 'tabAiInsights') },
    { id: 'tutor', label: t(language, 'tabTutor') },
    { id: 'careers', label: t(language, 'tabCareers') },
    { id: 'comms', label: t(language, 'tabComms') },
  ];

  const radarAxes = [
    { label: 'Academic', value: metrics.academicAverage },
    { label: 'Practical', value: metrics.practicalCreativeScore },
    { label: 'Leadership', value: metrics.leadershipSocialScore },
    { label: 'Consistency', value: metrics.consistencyScore },
    { label: 'Goal Momentum', value: metrics.goalMomentumScore },
  ];

  const filteredAcademics = academics.filter(
    (a) => currFilter === 'ALL' || (a.curriculumSystem || student.curriculum) === currFilter
  );

  return (
    <div className="space-y-6">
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
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-white/75">
            <span>
              Link Code:{' '}
              <button
                type="button"
                onClick={copyLinkCode}
                className="font-mono font-bold text-white hover:text-[#00FF85] inline-flex items-center gap-1 cursor-pointer"
              >
                {student.linkCode}
                <Copy className="w-3 h-3" />
                {copiedCode && <span className="text-[#00FF85] ml-1">Copied</span>}
              </button>
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                student.parentalConsentVerified
                  ? 'text-[#00FF85] font-semibold'
                  : 'text-amber-300 font-semibold'
              }
            >
              {student.parentalConsentVerified ? 'Parental Consent Verified' : 'Consent Pending'}
            </span>
            {isParent && (
              <button
                type="button"
                onClick={async () => {
                  await toggleParentalConsent(student.id, !student.parentalConsentVerified);
                  await onRefreshStudents();
                  hapticSuccess();
                }}
                className="text-[#00FF85] underline cursor-pointer"
              >
                {student.parentalConsentVerified ? 'Revoke Consent' : 'Verify Consent'}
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
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#00FF85] text-[#240028] text-xs font-bold rounded-xl hover:bg-[#34ffa0] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {runningAi ? 'Running AI Engine...' : t(language, 'runAiAnalysis')}
          </button>
        </div>
      </div>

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

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Multidimensional Potential Profile
                  </h3>
                  <HolisticRadarChart axes={radarAxes} primaryLabel={student.fullName.split(' ')[0]} />
                </div>

                <div className="lg:col-span-7 apple-card p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#1D1D1F]">
                      Academic Progression &amp; Anomalies
                    </h3>
                    <span className="text-xs text-[#6E6E73] font-mono tabular-nums">
                      {academics.length} assessments
                    </span>
                  </div>
                  <AcademicTrendChart series={metrics.termSeries} />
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

                  <div className="pt-4 border-t border-black/[0.06]">
                    <h4 className="text-sm font-bold text-[#1D1D1F] mb-2">Development Milestones</h4>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {metrics.milestones.map((m) => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-2xl border text-xs ${
                            m.unlocked
                              ? 'bg-[#047857]/[0.06] border-[#047857]/25 text-[#1D1D1F]'
                              : 'bg-[#F5F5F7] border-black/[0.06] text-[#6E6E73]'
                          }`}
                        >
                          <p className="font-semibold flex items-center gap-1.5">
                            <Award
                              className={`w-3.5 h-3.5 ${
                                m.unlocked ? 'text-[#047857]' : 'text-[#6E6E73]'
                              }`}
                            />
                            {m.title}
                          </p>
                          <p className="text-[11px] mt-0.5">{m.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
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
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Academic Ledger ({filteredAcademics.length})
                  </h3>
                  <select
                    value={currFilter}
                    onChange={(e) => {
                      hapticSelection();
                      setCurrFilter(e.target.value);
                    }}
                    className="px-3.5 py-2 min-h-[40px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl self-start"
                  >
                    <option value="ALL">All Curricula</option>
                    <option value="CBC">CBC</option>
                    <option value="8-4-4">8-4-4 Historical</option>
                    <option value="IGCSE">IGCSE</option>
                    <option value="IB">IB</option>
                  </select>
                </div>

                {filteredAcademics.length === 0 ? (
                  <p className="text-sm text-[#6E6E73] py-8 text-center">
                    No academic records logged yet.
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
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          placeholder="Skills (comma separated)"
                          value={portSkills}
                          onChange={(e) => setPortSkills(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                        <input
                          type="text"
                          placeholder="Issuing institution"
                          value={portIssuer}
                          onChange={(e) => setPortIssuer(e.target.value)}
                          className="px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                          className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs text-[#6E6E73]">
                            <span>
                              {item.itemType} · {item.issuedBy}
                            </span>
                            <span className="font-mono">{item.dateCompleted}</span>
                          </div>
                          <h4 className="font-bold text-sm text-[#1D1D1F]">{item.title}</h4>
                          <p className="text-xs text-[#6E6E73] leading-relaxed">{item.summary}</p>
                          {item.skillsDemonstrated.length > 0 && (
                            <p className="text-[11px] font-medium text-[#37003C] pt-1">
                              Skills: {item.skillsDemonstrated.join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="apple-card p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#1D1D1F]">Personal Development Goals</h3>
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
                          className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] text-[#6E6E73]">
                                {g.dimension} · Due {g.dueDate}
                              </p>
                              <h4 className="text-sm font-bold text-[#1D1D1F]">{g.title}</h4>
                              <p className="text-xs text-[#6E6E73]">{g.targetMetric}</p>
                            </div>
                            <span
                              className={`text-xs font-mono font-bold ${
                                g.status === 'Completed' ? 'text-[#047857]' : 'text-[#37003C]'
                              }`}
                            >
                              {g.status === 'Completed' ? 'Completed' : `${g.progress}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="10"
                            disabled={g.status === 'Completed'}
                            value={g.progress}
                            onChange={async (e) => {
                              const nextProgress = Number(e.target.value);
                              await updateGoalProgress(student.id, g.id, nextProgress);
                              await loadBundle();
                              if (nextProgress === 100) {
                                hapticSuccess();
                              } else {
                                hapticSelection();
                              }
                            }}
                            aria-label={`Progress for ${g.title}`}
                            className="w-full accent-[#37003C] cursor-pointer disabled:opacity-50"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: AI ANALYSIS & PRINTABLE REPORT */}
          {activeTab === 'ai' && (
            <div className="space-y-6">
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
                    disabled={runningAi}
                    className="px-5 py-3 min-h-[48px] bg-[#37003C] text-white text-sm font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-60 cursor-pointer"
                  >
                    {runningAi ? 'Synthesizing Report...' : 'Generate Holistic AI Report'}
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

                  <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] text-xs text-[#6E6E73] flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
                    <span>{latestReport.advisoryDisclaimer}</span>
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
            <CareerOpportunitiesPanel
              student={student}
              academics={academics}
              extracurriculars={extracurriculars}
              language={language}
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
  );
};
