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
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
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
  saveAiReport,
  sendCommunicationMessage,
  syncStudentSubcollectionAccess,
  toggleParentalConsent,
  updateGoalProgress,
  updateStudentProfile,
  verifyAcademicRecord,
} from '../lib/firestoreService';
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

  // Permissions
  const isOwner = student.ownerUid === currentUser.uid;
  const isTeacher =
    student.linkedTeacherUids.includes(currentUser.uid) || currentUser.role === 'teacher' || (currentUser.role === 'school_admin' || currentUser.role === 'platform_owner');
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
  const [extCategory, setExtCategory] = useState<ExtracurricularActivity['category']>('STEM & Competitions');
  const [extRole, setExtRole] = useState('');
  const [extLevel, setExtLevel] = useState<ExtracurricularActivity['achievementLevel']>('School Recognition');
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
      const isPlatformOwner =
        currentUser.role === 'platform_owner' ||
        currentUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      if (isOwner && (student.linkedParentUids.length > 0 || student.linkedTeacherUids.length > 0)) {
        await syncStudentSubcollectionAccess(student, currentUser.uid);
      }
      const bundle = await fetchStudentBundle(student.id, currentUser.uid, isPlatformOwner);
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
  };

  const handleAddAcademic = async (e: React.FormEvent) => {
    e.preventDefault();
    const canVerifyDirectly = isTeacher && (student.linkedTeacherUids.includes(currentUser.uid) || (currentUser.role === 'school_admin' || currentUser.role === 'platform_owner'));
    await addAcademicRecord(student, {
      subject: acadSubject,
      title: acadTitle,
      assessmentType: acadType,
      curriculumSystem: acadCurriculum,
      competencyBand: acadBand,
      score: Number(acadScore),
      maxScore: Number(acadMax),
      term: acadTerm,
      recordedAt: acadDate,
      enteredByUid: currentUser.uid,
      enteredByRole: canVerifyDirectly ? ((currentUser.role === 'school_admin' || currentUser.role === 'platform_owner') ? 'admin' : 'teacher') : 'student',
      verifiedByTeacher: canVerifyDirectly,
      teacherNotes: acadNotes,
    });
    setAcadTitle('');
    setAcadNotes('');
    await loadBundle();
  };

  const handleAddExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    const isLinkedT = student.linkedTeacherUids.includes(currentUser.uid) || (currentUser.role === 'school_admin' || currentUser.role === 'platform_owner');
    await addExtracurricularActivity(student, {
      title: extTitle,
      category: extCategory,
      role: extRole,
      achievementLevel: extLevel,
      hoursPerWeek: Number(extHours),
      consistencyScore: Number(extConsistency),
      evidenceNote: extNote,
      evidenceUrl: extUrl,
      dateAchieved: extDate,
      endorsedByTeacher: isLinkedT,
      enteredByUid: currentUser.uid,
    });
    setExtTitle('');
    setExtRole('');
    setExtNote('');
    setExtUrl('');
    await loadBundle();
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    const isLinkedT = student.linkedTeacherUids.includes(currentUser.uid) || (currentUser.role === 'school_admin' || currentUser.role === 'platform_owner');
    await addPortfolioItem(student, {
      title: portTitle,
      itemType: portType,
      summary: portSummary,
      skillsDemonstrated: portSkills.split(',').map((s) => s.trim()).filter(Boolean),
      artifactUrl: '',
      issuedBy: portIssuer,
      dateCompleted: portDate,
      verifiedByInstitution: isLinkedT,
      createdByUid: currentUser.uid,
    });
    setPortTitle('');
    setPortSummary('');
    setPortSkills('');
    await loadBundle();
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDevelopmentGoal(student, {
      title: goalTitle,
      dimension: goalDim,
      targetMetric: goalMetric,
      dueDate: goalDue,
      ownerUid: currentUser.uid,
    });
    setGoalTitle('');
    setGoalMetric('');
    await loadBundle();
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

      const resp = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

      await saveAiReport(student, {
        generatedByUid: currentUser.uid,
        audience,
        ...data,
      });
      await loadBundle();
      setActiveTab('ai');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI report.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    await sendCommunicationMessage(student, {
      senderUid: currentUser.uid,
      senderName: currentUser.displayName,
      senderRole: currentUser.role,
      topic: msgTopic,
      body: msgBody,
    });
    setMsgBody('');
    await loadBundle();
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTitle.trim() || !fbSummary.trim()) return;
    await addInterventionFeedback(student, {
      authorUid: currentUser.uid,
      authorName: currentUser.displayName,
      authorRole: currentUser.role,
      interventionTitle: fbTitle,
      effectivenessRating: fbRating,
      outcomeSummary: fbSummary,
    });
    setFbTitle('');
    setFbSummary('');
    await loadBundle();
  };

  const copyLinkCode = () => {
    navigator.clipboard.writeText(student.linkCode);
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
      {/* Student Identity Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 no-print">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-blue-700">{student.curriculum}</span>
            <span aria-hidden="true">·</span>
            <span>{student.gradeLevel}</span>
            <span aria-hidden="true">·</span>
            <span>{student.learningStyle}</span>
            <span aria-hidden="true">·</span>
            <span>{student.institutionName || 'Independent Learner'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{student.fullName}</h1>
          <p className="text-sm text-slate-600 max-w-2xl">{student.bio || 'Holistic development workspace.'}</p>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500">
            <span>
              Link Code:{' '}
              <button
                type="button"
                onClick={copyLinkCode}
                className="font-mono font-semibold text-slate-800 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
              >
                {student.linkCode}
                <Copy className="w-3 h-3" />
                {copiedCode && <span className="text-emerald-700 ml-1">Copied</span>}
              </button>
            </span>
            <span aria-hidden="true">·</span>
            <span className={student.parentalConsentVerified ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {student.parentalConsentVerified ? 'Parental Consent Verified' : 'Consent Pending'}
            </span>
            {isParent && (
              <button
                type="button"
                onClick={async () => {
                  await toggleParentalConsent(student.id, !student.parentalConsentVerified);
                  await onRefreshStudents();
                }}
                className="text-blue-700 underline cursor-pointer"
              >
                {student.parentalConsentVerified ? 'Revoke Consent' : 'Verify Consent'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {(isOwner || currentUser.role === 'school_admin' || currentUser.role === 'platform_owner') && (
            <button
              type="button"
              onClick={() => setEditingProfile((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
          )}
          <button
            type="button"
            onClick={handleRunAiAnalysis}
            disabled={runningAi}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {runningAi ? 'Running AI Engine...' : t(language, 'runAiAnalysis')}
          </button>
        </div>
      </div>

      {aiError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {aiError}
        </div>
      )}

      {/* Profile Editor Drawer */}
      {editingProfile && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 no-print"
        >
          <h3 className="text-sm font-bold text-slate-900">Update Holistic Profile & Accommodations</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Curriculum System</label>
              <select
                value={editCurriculum}
                onChange={(e) => setEditCurriculum(e.target.value as CurriculumSystem)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Learning Style</label>
              <select
                value={editLearningStyle}
                onChange={(e) => setEditLearningStyle(e.target.value as LearningStyleType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Learning Support / Accessibility Needs</label>
              <input
                type="text"
                value={editA11yNeeds}
                onChange={(e) => setEditA11yNeeds(e.target.value)}
                placeholder="e.g., Extended Exam Time, Audio Notes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interests</label>
              <input
                type="text"
                value={editInterests}
                onChange={(e) => setEditInterests(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Talents & Demonstrated Strengths</label>
              <input
                type="text"
                value={editTalents}
                onChange={(e) => setEditTalents(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Personal Bio</label>
            <textarea
              rows={2}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Workspace Tab Strip */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto no-print">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingBundle ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          Loading longitudinal development data...
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 4-Dimension Holistic KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t(language, 'holisticIndex')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                    {metrics.overallHolisticIndex}/100
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t(language, 'academicAvg')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {metrics.academicAverage}%
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t(language, 'practicalCreative')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {metrics.practicalCreativeScore}/100
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">{t(language, 'leadershipScore')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {metrics.leadershipSocialScore}/100
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5 col-span-2 lg:col-span-1">
                  <p className="text-xs text-slate-500">Development XP</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {metrics.computedXp} XP
                  </p>
                </div>
              </div>

              {/* Charts Split */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h3 className="text-base font-bold text-slate-900">Multidimensional Potential Profile</h3>
                  <HolisticRadarChart axes={radarAxes} primaryLabel={student.fullName.split(' ')[0]} />
                </div>

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">Academic Progression & Anomalies</h3>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {academics.length} assessments
                    </span>
                  </div>
                  <AcademicTrendChart series={metrics.termSeries} />
                  {metrics.anomalies.length > 0 && (
                    <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                      <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        Performance Shift Detected
                      </p>
                      {metrics.anomalies.map((anom, i) => (
                        <p key={i} className="text-xs text-amber-900">{anom}</p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Subject Breakdown + Strengths/Gaps + Milestones */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h3 className="text-base font-bold text-slate-900">Subject Mastery & Support Needs</h3>
                  <SubjectBreakdownBars subjects={metrics.subjectSummaries} />
                </div>

                <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Strengths & Growth Areas</h3>
                    <div className="grid sm:grid-cols-2 gap-4 mt-3">
                      <div>
                        <p className="text-xs font-medium text-emerald-700 mb-1.5">Identified Strengths</p>
                        {metrics.topStrengths.length === 0 ? (
                          <p className="text-xs text-slate-500">Add records to surface strengths.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-slate-700">
                            {metrics.topStrengths.map((s) => (
                              <li key={s}>· {s}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-medium text-amber-700 mb-1.5">Subjects Needing Support</p>
                        {metrics.struggleSubjects.length === 0 ? (
                          <p className="text-xs text-slate-500">No acute academic risk flags.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-slate-700">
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

                  <div className="pt-4 border-t border-slate-100">
                    <h4 className="text-sm font-bold text-slate-900 mb-2">Development Milestones</h4>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {metrics.milestones.map((m) => (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-lg border text-xs ${
                            m.unlocked
                              ? 'bg-emerald-50/70 border-emerald-200 text-slate-900'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <p className="font-semibold flex items-center gap-1.5">
                            <Award className={`w-3.5 h-3.5 ${m.unlocked ? 'text-emerald-700' : 'text-slate-400'}`} />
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
                <form
                  onSubmit={handleAddAcademic}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <h3 className="text-base font-bold text-slate-900">
                    Log Academic Assessment or Curriculum Record
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                      <input
                        type="text"
                        required
                        value={acadSubject}
                        onChange={(e) => setAcadSubject(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Title</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Mid-Term Calculus Exam or CBC Science Rubric"
                        value={acadTitle}
                        onChange={(e) => setAcadTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Format</label>
                      <select
                        value={acadType}
                        onChange={(e) => setAcadType(e.target.value as AcademicRecord['assessmentType'])}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                      <label className="block text-xs font-medium text-slate-700 mb-1">Curriculum System</label>
                      <select
                        value={acadCurriculum}
                        onChange={(e) => setAcadCurriculum(e.target.value as CurriculumSystem)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="CBC">CBC</option>
                        <option value="8-4-4">8-4-4 (Historical / Track)</option>
                        <option value="IGCSE">IGCSE</option>
                        <option value="IB">IB</option>
                        <option value="National Standard">National Standard</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Competency Band</label>
                      <select
                        value={acadBand}
                        onChange={(e) => setAcadBand(e.target.value as CompetencyBand)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                        <label className="block text-xs font-medium text-slate-700 mb-1">Score</label>
                        <input
                          type="number"
                          required
                          min="0"
                          max="1000"
                          value={acadScore}
                          onChange={(e) => setAcadScore(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Out of</label>
                        <input
                          type="number"
                          required
                          min="1"
                          max="1000"
                          value={acadMax}
                          onChange={(e) => setAcadMax(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Term</label>
                        <input
                          type="text"
                          required
                          value={acadTerm}
                          onChange={(e) => setAcadTerm(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                        <input
                          type="date"
                          required
                          value={acadDate}
                          onChange={(e) => setAcadDate(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                  {isTeacher && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Assessment Notes</label>
                      <input
                        type="text"
                        value={acadNotes}
                        onChange={(e) => setAcadNotes(e.target.value)}
                        placeholder="Qualitative observation on methodology or pacing"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Save Assessment
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Academic Ledger ({filteredAcademics.length})
                  </h3>
                  <select
                    value={currFilter}
                    onChange={(e) => setCurrFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white self-start"
                  >
                    <option value="ALL">All Curricula</option>
                    <option value="CBC">CBC</option>
                    <option value="8-4-4">8-4-4 Historical</option>
                    <option value="IGCSE">IGCSE</option>
                    <option value="IB">IB</option>
                  </select>
                </div>

                {filteredAcademics.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    No academic records logged yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 pr-4 font-medium">Assessment</th>
                          <th className="py-2 pr-4 font-medium">Curriculum · Term</th>
                          <th className="py-2 pr-4 font-medium text-right">Score</th>
                          <th className="py-2 pr-4 font-medium">Verification</th>
                          <th className="py-2 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAcademics.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50">
                            <td className="py-3 pr-4">
                              <p className="font-medium text-slate-900">{rec.title}</p>
                              <p className="text-xs text-slate-500">
                                {rec.subject} · {rec.assessmentType}
                                {rec.competencyBand && rec.competencyBand !== 'Graded' ? ` · ${rec.competencyBand}` : ''}
                              </p>
                              {rec.teacherNotes && (
                                <p className="text-xs text-slate-600 mt-1 italic">Note: {rec.teacherNotes}</p>
                              )}
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-600">
                              {rec.curriculumSystem || student.curriculum} · {rec.term}
                              <div className="font-mono text-slate-400">{rec.recordedAt}</div>
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              <span className="font-bold text-slate-900">{rec.percentage}%</span>
                              <div className="text-[11px] text-slate-500">
                                {rec.score}/{rec.maxScore}
                              </div>
                            </td>
                            <td className="py-3 pr-4 text-xs">
                              {rec.verifiedByTeacher ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Verified
                                </span>
                              ) : (
                                <span className="text-slate-500">Self-Logged</span>
                              )}
                            </td>
                            <td className="py-3 text-right space-x-2">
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
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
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
                                  }}
                                  className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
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
                <form
                  onSubmit={handleAddExtra}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <h3 className="text-base font-bold text-slate-900">
                    Record Extracurricular Activity or Talent Achievement
                  </h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Activity / Competition Title</label>
                      <input
                        type="text"
                        required
                        value={extTitle}
                        onChange={(e) => setExtTitle(e.target.value)}
                        placeholder="e.g., National Robotics Olympiad"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                      <select
                        value={extCategory}
                        onChange={(e) => setExtCategory(e.target.value as ExtracurricularActivity['category'])}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="STEM & Competitions">STEM & Competitions</option>
                        <option value="Leadership">Leadership</option>
                        <option value="Sports & Athletics">Sports & Athletics</option>
                        <option value="Arts & Music">Arts & Music</option>
                        <option value="Community Service">Community Service</option>
                        <option value="Clubs & Societies">Clubs & Societies</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                      <input
                        type="text"
                        required
                        value={extRole}
                        onChange={(e) => setExtRole(e.target.value)}
                        placeholder="e.g., Team Captain"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Recognition Level</label>
                      <select
                        value={extLevel}
                        onChange={(e) => setExtLevel(e.target.value as ExtracurricularActivity['achievementLevel'])}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Participation">Participation</option>
                        <option value="School Recognition">School Recognition</option>
                        <option value="Regional Finalist">Regional Finalist</option>
                        <option value="National / Distinction">National / Distinction</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Hours / Week</label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        value={extHours}
                        onChange={(e) => setExtHours(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Consistency (1-10)</label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={extConsistency}
                        onChange={(e) => setExtConsistency(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                      <input
                        type="date"
                        required
                        value={extDate}
                        onChange={(e) => setExtDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Evidence & Impact</label>
                      <input
                        type="text"
                        value={extNote}
                        onChange={(e) => setExtNote(e.target.value)}
                        placeholder="Describe measurable impact, initiative, or improvement"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Certificate / Evidence URL (Optional)</label>
                      <input
                        type="text"
                        value={extUrl}
                        onChange={(e) => setExtUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Activity
                    </button>
                  </div>
                </form>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                {extracurriculars.length === 0 ? (
                  <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                    No extracurricular activities or talents logged yet.
                  </div>
                ) : (
                  extracurriculars.map((act) => (
                    <div key={act.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-medium text-blue-700">{act.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{act.achievementLevel}</span>
                          </div>
                          <h4 className="text-base font-bold text-slate-900 mt-0.5">{act.title}</h4>
                          <p className="text-xs text-slate-600">Role: {act.role}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isTeacher && !act.endorsedByTeacher && (
                            <button
                              type="button"
                              onClick={async () => {
                                await endorseExtracurricular(student.id, act.id, true);
                                await loadBundle();
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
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
                              }}
                              className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                              aria-label={`Delete ${act.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      {act.evidenceNote && <p className="text-sm text-slate-700">{act.evidenceNote}</p>}
                      <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono tabular-nums">
                        <span>{act.hoursPerWeek} hrs/wk · Consistency {act.consistencyScore}/10</span>
                        <span className={act.endorsedByTeacher ? 'text-emerald-700 font-sans font-medium' : 'font-sans'}>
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
              {/* Student Permanent Portfolio */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h3 className="text-base font-bold text-slate-900">Permanent Student Portfolio</h3>
                  {(isOwner || isTeacher) && (
                    <form onSubmit={handleAddPortfolio} className="space-y-3 pb-4 border-b border-slate-100">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          placeholder="Project or Certification title"
                          value={portTitle}
                          onChange={(e) => setPortTitle(e.target.value)}
                          className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <select
                          value={portType}
                          onChange={(e) => setPortType(e.target.value as PortfolioItem['itemType'])}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          placeholder="Skills (comma separated)"
                          value={portSkills}
                          onChange={(e) => setPortSkills(e.target.value)}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          placeholder="Issuing institution"
                          value={portIssuer}
                          onChange={(e) => setPortIssuer(e.target.value)}
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <div className="flex gap-2">
                          <input
                            type="date"
                            required
                            value={portDate}
                            onChange={(e) => setPortDate(e.target.value)}
                            className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 shrink-0 cursor-pointer"
                          >
                            Publish
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {portfolioItems.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">No portfolio items published yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {portfolioItems.map((item) => (
                        <div key={item.id} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>{item.itemType} · {item.issuedBy}</span>
                            <span className="font-mono">{item.dateCompleted}</span>
                          </div>
                          <h4 className="font-bold text-sm text-slate-900">{item.title}</h4>
                          <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                          {item.skillsDemonstrated.length > 0 && (
                            <p className="text-[11px] text-blue-700 pt-1">
                              Skills: {item.skillsDemonstrated.join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Personal Development Goals */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h3 className="text-base font-bold text-slate-900">Personal Development Goals</h3>
                  <form onSubmit={handleAddGoal} className="space-y-3 pb-4 border-b border-slate-100">
                    <input
                      type="text"
                      required
                      placeholder="Goal title (e.g., Master calculus integration)"
                      value={goalTitle}
                      onChange={(e) => setGoalTitle(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={goalDim}
                        onChange={(e) => setGoalDim(e.target.value as DevelopmentGoal['dimension'])}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Academic Mastery">Academic Mastery</option>
                        <option value="Practical & Creative">Practical & Creative</option>
                        <option value="Leadership & Collaboration">Leadership & Collaboration</option>
                        <option value="Extracurricular Consistency">Extracurricular Consistency</option>
                      </select>
                      <input
                        type="date"
                        required
                        value={goalDue}
                        onChange={(e) => setGoalDue(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Target metric (e.g., Score 80%+ on Term 3 mock)"
                        value={goalMetric}
                        onChange={(e) => setGoalMetric(e.target.value)}
                        className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 shrink-0 cursor-pointer"
                      >
                        Add Goal
                      </button>
                    </div>
                  </form>

                  {goals.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">No goals created yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {goals.map((g) => (
                        <div key={g.id} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] text-slate-500">
                                {g.dimension} · Due {g.dueDate}
                              </p>
                              <h4 className="text-sm font-bold text-slate-900">{g.title}</h4>
                              <p className="text-xs text-slate-600">{g.targetMetric}</p>
                            </div>
                            <span
                              className={`text-xs font-mono font-semibold ${
                                g.status === 'Completed' ? 'text-emerald-700' : 'text-blue-700'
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
                              await updateGoalProgress(student.id, g.id, Number(e.target.value));
                              await loadBundle();
                            }}
                            aria-label={`Progress for ${g.title}`}
                            className="w-full accent-blue-700 cursor-pointer disabled:opacity-50"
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
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
                  <Sparkles className="w-7 h-7 text-blue-700 mx-auto" />
                  <h3 className="text-lg font-bold text-slate-900">
                    Generate Individual Development Report
                  </h3>
                  <p className="text-sm text-slate-600 max-w-lg mx-auto">
                    Run Prowessify&apos;s Gemini AI Engine to analyze learning styles, detect anomalies, identify hidden strengths, predict upcoming difficulties, and generate personalized strategies.
                  </p>
                  <button
                    type="button"
                    onClick={handleRunAiAnalysis}
                    disabled={runningAi}
                    className="px-5 py-2.5 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {runningAi ? 'Synthesizing Report...' : 'Generate Holistic AI Report'}
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
                  {/* Report Masthead */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
                    <div className="flex items-center gap-4">
                      <img
                        src={reportCrestImg}
                        alt="Prowessify Academic Crest"
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                      />
                      <div>
                        <p className="text-xs font-medium text-blue-700">
                          Prowessify Individual Development Report
                        </p>
                        <h3 className="text-xl font-bold text-slate-900">{student.fullName}</h3>
                        <p className="text-xs text-slate-500">
                          {student.curriculum} · {student.gradeLevel} · Audience: {latestReport.audience}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 no-print">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Report
                      </button>
                      <button
                        type="button"
                        onClick={handleRunAiAnalysis}
                        disabled={runningAi}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {runningAi ? 'Refreshing...' : 'Re-Run Analysis'}
                      </button>
                    </div>
                  </div>

                  {/* AI Dimension Indices */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[11px] text-slate-500">Potential Index</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-blue-700">
                        {latestReport.overallPotentialIndex}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[11px] text-slate-500">Academic</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {latestReport.academicIndex}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[11px] text-slate-500">Practical/Creative</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {latestReport.practicalCreativeIndex}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[11px] text-slate-500">Leadership</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {latestReport.leadershipSocialIndex}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[11px] text-slate-500">Consistency</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {latestReport.consistencyIndex}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-bold text-slate-900">Executive Synthesis</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{latestReport.executiveSummary}</p>
                    {latestReport.learningStyleInsight && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 mt-2">
                        <span className="font-semibold text-slate-800">Learning Style & Behaviour: </span>
                        {latestReport.learningStyleInsight}
                      </p>
                    )}
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-emerald-800">Hidden Strengths & Exceptional Abilities</h4>
                      <ul className="space-y-1.5 text-sm text-slate-700">
                        {latestReport.hiddenStrengths.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-slate-900">Observed Learning Patterns</h4>
                      <ul className="space-y-1.5 text-sm text-slate-700">
                        {latestReport.learningPatterns.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-amber-800">Recurring Weaknesses & Anomalies</h4>
                      <ul className="space-y-1.5 text-sm text-slate-700">
                        {[...latestReport.recurringWeaknesses, ...latestReport.anomaliesDetected].map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-red-700">Predicted Areas of Difficulty</h4>
                      <ul className="space-y-1.5 text-sm text-slate-700">
                        {latestReport.predictedDifficulties.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                    <div className="space-y-2">
                      <h4 className="text-sm font-bold text-blue-800">Personalized Learning Strategies</h4>
                      <ul className="space-y-1.5 text-sm text-slate-700">
                        {latestReport.personalizedStrategies.map((item, i) => (
                          <li key={i}>· {item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">Parent & Educator Guidance</h4>
                        <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                          {latestReport.parentTeacherGuidance}
                        </p>
                      </div>
                      {latestReport.recommendedCareers && latestReport.recommendedCareers.length > 0 && (
                        <div>
                          <h4 className="text-xs font-bold text-slate-700">Aligned Career Directions</h4>
                          <p className="text-xs text-slate-600 mt-1">
                            {latestReport.recommendedCareers.join(' · ')}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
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
              {/* Parent-Teacher-Student Messaging */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Student · Parent · Teacher Communication Log
                </h3>
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      No messages yet. Start a discussion between learner, guardian, and educators.
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="font-semibold text-slate-800">
                            {m.senderName} · {m.senderRole}
                          </span>
                          <span>{m.topic}</span>
                        </div>
                        <p className="text-sm text-slate-700">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="space-y-3 pt-3 border-t border-slate-100">
                  <input
                    type="text"
                    required
                    placeholder="Topic"
                    value={msgTopic}
                    onChange={(e) => setMsgTopic(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Write a note to parent, teacher, or student..."
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </form>
              </div>

              {/* Intervention Effectiveness Feedback */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Intervention & Strategy Feedback
                </h3>
                <form onSubmit={handleAddFeedback} className="space-y-3 pb-4 border-b border-slate-100">
                  <input
                    type="text"
                    required
                    placeholder="Strategy or intervention evaluated"
                    value={fbTitle}
                    onChange={(e) => setFbTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Effectiveness Rating: <span className="font-mono font-bold">{fbRating}/5</span>
                    </label>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={fbRating}
                      onChange={(e) => setFbRating(Number(e.target.value))}
                      className="w-full accent-blue-700 cursor-pointer"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder="Outcome observed..."
                    value={fbSummary}
                    onChange={(e) => setFbSummary(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    Record Evaluation
                  </button>
                </form>

                <div className="space-y-2.5 max-h-64 overflow-y-auto">
                  {feedback.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">No evaluations recorded yet.</p>
                  ) : (
                    feedback.map((f) => (
                      <div key={f.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-900">{f.interventionTitle}</span>
                          <span className="font-mono font-bold text-blue-700">{f.effectivenessRating}/5</span>
                        </div>
                        <p className="text-xs text-slate-600">{f.outcomeSummary}</p>
                        <p className="text-[11px] text-slate-400">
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
