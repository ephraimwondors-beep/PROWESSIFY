import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  Link2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  createStudentProfile,
  getParentalConsentHistory,
  linkAccountToStudentByCode,
  listInstitutionUsers,
  seedSampleCohort,
  updateInstitutionStaffMember,
  updateParentalConsent,
  updateStudentProfile,
} from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import { ClassroomInstitutionalPanel } from './expansion/ClassroomInstitutionalPanel';
import {
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type CurriculumSystem,
  type LearningStyleType,
  type ParentalConsentRecord,
  type StudentProfile,
  type SupportedLanguage,
  type TeacherLevel,
  type UserAccount,
} from '../types/prowessify';

interface ParentPortalProps {
  currentUser: UserAccount;
  students: StudentProfile[];
  language: SupportedLanguage;
  onRefreshStudents: () => Promise<void>;
  onSelectStudent: (studentId: string) => void;
}

export const ParentPortalView: React.FC<ParentPortalProps> = ({
  currentUser,
  students,
  onRefreshStudents,
  onSelectStudent,
}) => {
  const [linkCode, setLinkCode] = useState('');
  const [linking, setLinking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [consentHistories, setConsentHistories] = useState<Record<string, ParentalConsentRecord[]>>({});
  const [expandedConsentId, setExpandedConsentId] = useState<string | null>(null);
  const [consentBusyId, setConsentBusyId] = useState<string | null>(null);

  const linkedChildren = students.filter(
    (s) => s.linkedParentUids.includes(currentUser.uid) || s.ownerUid === currentUser.uid
  );

  const loadConsentHistoryForChild = async (studentId: string) => {
    try {
      const res = await getParentalConsentHistory(studentId);
      setConsentHistories((prev) => ({ ...prev, [studentId]: res.history || [] }));
    } catch {
      // Keep existing history if network temporarily fails
    }
  };

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCode.trim()) return;
    setLinking(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const studentName = await linkAccountToStudentByCode({
        code: linkCode,
        linkAs: 'parent',
      });
      setStatusMsg(`Successfully linked to ${studentName}.`);
      setLinkCode('');
      await onRefreshStudents();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link student profile.');
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pl-hero-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-lg">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#00FF85]">
            Parent &amp; Guardian Portal
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
            Family Holistic Development Monitor
          </h1>
          <p className="text-sm text-white/78 mt-1 max-w-2xl">
            Connect securely to your children using their Student Link Code, verify parental data consent, and collaborate directly with teachers.
          </p>
        </div>

        <form onSubmit={handleLinkChild} className="flex flex-col sm:flex-row gap-2.5 shrink-0">
          <input
            type="text"
            value={linkCode}
            onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
            placeholder="PRW-XXXXXX"
            className="px-4 py-2.5 min-h-[44px] text-sm font-mono bg-white/10 border border-white/20 rounded-xl text-white placeholder:text-white/50 min-w-[210px] focus:outline-none focus:ring-2 focus:ring-[#00FF85]"
          />
          <button
            type="submit"
            disabled={linking || !linkCode.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[#00FF85] text-[#240028] text-xs font-bold rounded-xl hover:bg-[#34ffa0] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4" />
            {linking ? 'Linking...' : 'Link Child'}
          </button>
        </form>
      </div>

      {statusMsg && (
        <div className="p-4 bg-[#047857]/10 border border-[#047857]/25 rounded-2xl text-sm text-[#047857]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-4 bg-[#E90052]/10 border border-[#E90052]/25 rounded-2xl text-sm text-[#A6003A]">
          {errorMsg}
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="apple-card p-5">
          <p className="text-xs font-medium text-[#6E6E73]">Linked Children</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#37003C] mt-1">
            {linkedChildren.length}
          </p>
        </div>
        <div className="apple-card p-5">
          <p className="text-xs font-medium text-[#6E6E73]">Parental Consent Verified</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#047857] mt-1">
            {linkedChildren.filter((c) => c.parentalConsentVerified).length}/{linkedChildren.length}
          </p>
        </div>
        <div className="apple-card p-5">
          <p className="text-xs font-medium text-[#6E6E73]">Registered Household Hint</p>
          <p className="text-sm font-semibold text-[#1D1D1F] mt-2 truncate">
            {currentUser.linkedStudentHint || 'Verified Guardian Account'}
          </p>
        </div>
      </div>

      {linkedChildren.length === 0 ? (
        <div className="apple-card p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-[#37003C]/50 mx-auto" />
          <h2 className="text-base font-bold text-[#1D1D1F]">No Children Linked Yet</h2>
          <p className="text-sm text-[#6E6E73] max-w-md mx-auto">
            Ask your child or their school teacher for their{' '}
            <span className="font-mono font-semibold text-[#37003C]">PRW-XXXXXX</span> Link Code and enter it above to view academic trends, AI insights, and teacher messages.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {linkedChildren.map((child) => (
            <div key={child.id} className="apple-card p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#37003C]">
                    {child.curriculum} · {child.gradeLevel}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      child.parentalConsentVerified ? 'text-[#047857]' : 'text-[#B45309]'
                    }`}
                  >
                    {child.parentalConsentVerified ? 'Consent Verified' : 'Consent Pending'}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#1D1D1F]">{child.fullName}</h3>
                <p className="text-xs text-[#6E6E73]">
                  {child.institutionName || 'Independent Learner'} · Learning Style: {child.learningStyle}
                </p>
                <p className="text-sm text-[#6E6E73] line-clamp-2 pt-1">
                  {child.bio || 'Holistic student development portfolio and progress record.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 py-3 border-y border-black/[0.06] text-xs">
                <div>
                  <span className="text-[#6E6E73] block">Attendance</span>
                  <span className="font-mono font-bold tabular-nums text-[#1D1D1F]">
                    {child.attendanceRate ?? 96}%
                  </span>
                </div>
                <div>
                  <span className="text-[#6E6E73] block">Engagement XP</span>
                  <span className="font-mono font-bold tabular-nums text-[#1D1D1F]">
                    {child.xpPoints} XP
                  </span>
                </div>
                <div>
                  <span className="text-[#6E6E73] block">Talents</span>
                  <span className="font-mono font-bold tabular-nums text-[#1D1D1F]">
                    {child.talents.length}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-[#F5F5F7] border border-black/[0.06] text-[11px] text-[#6E6E73] leading-relaxed">
                  <span className="font-semibold text-[#1D1D1F]">Data Processing Notice (Policy v2026.1):</span>{' '}
                  {child.parentalConsentVerified
                    ? 'Guardian consent is active. Server-side Gemini AI educational insights and newsletters are enabled for this learner.'
                    : 'Guardian consent is required before external Gemini AI profiling can run. Granting consent records a timestamped guardian approval entry.'}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={consentBusyId === child.id}
                      onClick={async () => {
                        setErrorMsg(null);
                        setStatusMsg(null);
                        setConsentBusyId(child.id);
                        try {
                          const nextStatus = child.parentalConsentVerified ? 'withdrawn' : 'granted';
                          await updateParentalConsent(child.id, {
                            status: nextStatus,
                            consentVersion: 'v2026.1',
                            note:
                              nextStatus === 'granted'
                                ? 'Granted via Parent & Guardian Portal'
                                : 'Withdrawn via Parent & Guardian Portal',
                          });
                          await Promise.all([
                            onRefreshStudents(),
                            loadConsentHistoryForChild(child.id),
                          ]);
                          hapticSuccess();
                          setStatusMsg(
                            nextStatus === 'granted'
                              ? `Granted parental data consent (v2026.1) for ${child.fullName}.`
                              : `Withdrew parental data consent for ${child.fullName}. External AI features are now locked.`
                          );
                        } catch (err: unknown) {
                          hapticError();
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Unable to update parental consent.'
                          );
                        } finally {
                          setConsentBusyId(null);
                        }
                      }}
                      className={`px-3.5 py-2 min-h-[44px] text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        child.parentalConsentVerified
                          ? 'text-[#A6003A] bg-[#E90052]/10 border border-[#E90052]/25 hover:bg-[#E90052]/15'
                          : 'text-white bg-[#047857] hover:bg-[#065f46]'
                      }`}
                    >
                      {consentBusyId === child.id
                        ? 'Updating...'
                        : child.parentalConsentVerified
                          ? 'Withdraw Consent'
                          : 'Grant Parental Consent'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        hapticSelection();
                        if (expandedConsentId === child.id) {
                          setExpandedConsentId(null);
                          return;
                        }
                        setExpandedConsentId(child.id);
                        await loadConsentHistoryForChild(child.id);
                      }}
                      className="px-3 py-2 min-h-[44px] text-xs font-semibold text-[#1D1D1F] bg-[#F5F5F7] border border-black/[0.08] rounded-xl hover:bg-black/[0.06] cursor-pointer whitespace-nowrap"
                    >
                      {expandedConsentId === child.id ? 'Hide Ledger' : 'Consent History'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hapticNav();
                      onSelectStudent(child.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#00FF85]" />
                    Open Child Workspace
                  </button>
                </div>

                {expandedConsentId === child.id && (
                  <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-black/[0.06] space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E6E73]">
                      Guardian Consent Ledger
                    </p>
                    {(consentHistories[child.id] || []).length === 0 ? (
                      <p className="text-xs text-[#6E6E73]">
                        No consent actions recorded yet. Status: {child.consentStatus || 'pending'}.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {(consentHistories[child.id] || []).map((rec) => (
                          <div
                            key={rec.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] p-2 rounded-lg bg-white border border-black/[0.05]"
                          >
                            <div>
                              <span
                                className={`font-bold uppercase ${
                                  rec.status === 'granted' ? 'text-[#047857]' : 'text-[#A6003A]'
                                }`}
                              >
                                {rec.status}
                              </span>{' '}
                              <span className="text-[#1D1D1F]">({rec.consentVersion})</span>
                              {rec.parentEmail && (
                                <span className="text-[#6E6E73]"> · {rec.parentEmail}</span>
                              )}
                            </div>
                            <span className="font-mono text-[#6E6E73]">
                              {new Date(rec.updatedAt || rec.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface TeacherPortalProps {
  currentUser: UserAccount;
  students: StudentProfile[];
  language: SupportedLanguage;
  onRefreshStudents: () => Promise<void>;
  onSelectStudent: (studentId: string) => void;
}

export const TeacherPortalView: React.FC<TeacherPortalProps> = ({
  currentUser,
  students,
  onRefreshStudents,
  onSelectStudent,
}) => {
  const teacherLevel = (currentUser.teacherLevel || 1) as TeacherLevel;
  const isVerifiedTeacher = currentUser.verificationStatus === 'verified';
  const permissions = currentUser.permissions?.length
    ? currentUser.permissions
    : TEACHER_LEVEL_PERMISSIONS[teacherLevel];

  const [linkCode, setLinkCode] = useState('');
  const [linking, setLinking] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create student drawer
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newGrade, setNewGrade] = useState('Grade 10');
  const [newCurriculum, setNewCurriculum] = useState<CurriculumSystem>('CBC');
  const [newLearningStyle, setNewLearningStyle] = useState<LearningStyleType>('Visual-Spatial');
  const [newInterests, setNewInterests] = useState('Applied Sciences, Coding');
  const [newTalents, setNewTalents] = useState('Analytical Reasoning');
  const [creatingStudent, setCreatingStudent] = useState(false);

  // Level 5 Principal staff governance
  const [institutionStaff, setInstitutionStaff] = useState<UserAccount[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  // Cohort roster search & curriculum filter
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterCurriculum, setRosterCurriculum] = useState('ALL');

  const loadInstitutionStaff = async () => {
    if (teacherLevel < 5 || !isVerifiedTeacher || !currentUser.institutionId) return;
    setLoadingStaff(true);
    try {
      const users = await listInstitutionUsers(currentUser.institutionId);
      setInstitutionStaff(users.filter((u) => u.uid !== currentUser.uid && u.role === 'teacher'));
    } catch {
      setInstitutionStaff([]);
    } finally {
      setLoadingStaff(false);
    }
  };

  useEffect(() => {
    loadInstitutionStaff();
  }, [currentUser.uid, currentUser.institutionId, currentUser.verificationStatus, teacherLevel]);

  const handleLinkStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCode.trim()) return;
    setLinking(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const name = await linkAccountToStudentByCode({
        code: linkCode,
        linkAs: 'teacher',
      });
      setStatusMsg(`Linked to learner ${name}.`);
      setLinkCode('');
      await onRefreshStudents();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link student.');
    } finally {
      setLinking(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingStudent(true);
    setErrorMsg(null);
    try {
      await createStudentProfile({
        fullName: newFullName,
        gradeLevel: newGrade,
        curriculum: newCurriculum,
        learningStyle: newLearningStyle,
        institutionId: currentUser.institutionId || '',
        institutionName: currentUser.institutionName || 'School Cohort',
        interests: newInterests.split(',').map((s) => s.trim()).filter(Boolean),
        talents: newTalents.split(',').map((s) => s.trim()).filter(Boolean),
        linkedTeacherUids: [currentUser.uid],
        parentalConsentVerified: false,
        cohortTag: currentUser.assignedClass || 'Assigned Cohort',
      });
      setNewFullName('');
      setShowCreateStudent(false);
      setStatusMsg(
        'Student profile created (Parental Consent Pending Guardian). Share the Link Code with a Parent/Guardian to verify consent.'
      );
      await onRefreshStudents();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create student profile.');
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleSeedCohort = async () => {
    setSeeding(true);
    setErrorMsg(null);
    try {
      await seedSampleCohort();
      setStatusMsg('Loaded comparison cohort profiles (Amara & Marcus) and curriculum resources.');
      await onRefreshStudents();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample cohort.');
    } finally {
      setSeeding(false);
    }
  };

  const handleAttendanceUpdate = async (studentId: string, nextRate: number) => {
    setErrorMsg(null);
    try {
      await updateStudentProfile(studentId, { attendanceRate: nextRate });
      await onRefreshStudents();
      hapticSelection();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update attendance rate.');
    }
  };

  const normalizedQuery = rosterSearch.trim().toLowerCase();
  const filteredRoster = students.filter((st) => {
    const matchesCurr = rosterCurriculum === 'ALL' || st.curriculum === rosterCurriculum;
    const matchesSearch =
      !normalizedQuery ||
      st.fullName.toLowerCase().includes(normalizedQuery) ||
      st.gradeLevel.toLowerCase().includes(normalizedQuery) ||
      st.linkCode.toLowerCase().includes(normalizedQuery) ||
      (st.institutionName || '').toLowerCase().includes(normalizedQuery);
    return matchesCurr && matchesSearch;
  });

  const avgAttendance =
    students.length > 0
      ? Math.round(
          students.reduce((sum, s) => sum + (s.attendanceRate ?? 96), 0) / students.length
        )
      : 0;

  return (
    <div className="space-y-6">
      {!isVerifiedTeacher && (
        <div className="p-4 bg-[#E90052]/8 border border-[#E90052]/25 rounded-2xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#E90052] shrink-0 mt-0.5" />
          <div className="text-sm text-[#1D1D1F] space-y-1">
            <p className="font-semibold text-[#A6003A]">
              Institutional Verification Pending ({TEACHER_LEVEL_LABELS[teacherLevel]})
            </p>
            <p className="text-xs text-[#6E6E73] leading-relaxed">
              Your teacher account for {currentUser.institutionName || 'your institution'} is awaiting approval from your School Principal, School Administrator, or Platform Owner. You can still link learners via Link Code or explore the sample cohort.
            </p>
          </div>
        </div>
      )}

      {/* Premier League Plum Teacher Hero */}
      <div className="pl-hero-surface p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-lg">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
            <span className="font-semibold text-[#00FF85]">
              {TEACHER_LEVEL_LABELS[teacherLevel]}
            </span>
            <span aria-hidden="true">·</span>
            <span>{currentUser.institutionName || 'Unassigned Institution'}</span>
            <span aria-hidden="true">·</span>
            <span className={isVerifiedTeacher ? 'text-[#00FF85] font-semibold' : 'text-amber-300 font-semibold'}>
              {isVerifiedTeacher ? 'Verified Educator' : 'Pending Verification'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">
            Educator Cohort &amp; Hierarchy Workspace
          </h1>
          <p className="text-sm text-white/75 max-w-2xl">
            Subjects: {currentUser.teachingSubjects || 'General'} · Qualifications: {currentUser.qualifications || 'Educator'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              hapticSelection();
              setShowCreateStudent((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-white/10 border border-white/20 rounded-xl hover:bg-white/18 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Cohort Student
          </button>
          <button
            type="button"
            onClick={handleSeedCohort}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#00FF85] text-[#240028] text-xs font-bold rounded-xl hover:bg-[#34ffa0] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {seeding ? 'Seeding...' : 'Load Sample Cohort (A & B)'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-4 bg-[#047857]/10 border border-[#047857]/25 rounded-2xl text-sm text-[#047857]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-4 bg-[#E90052]/10 border border-[#E90052]/25 rounded-2xl text-sm text-[#A6003A]">
          {errorMsg}
        </div>
      )}

      {/* 5-Level Teacher Hierarchy Matrix */}
      <div className="apple-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1D1D1F]">
              5-Level Institutional Teacher Hierarchy
            </h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Each tier inherits classroom workflows and unlocks scoped leadership privileges.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-[#37003C]">
            Active Tier: Level {teacherLevel} / 5
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {([1, 2, 3, 4, 5] as TeacherLevel[]).map((lvl) => {
            const active = lvl === teacherLevel;
            const unlocked = lvl <= teacherLevel && isVerifiedTeacher;
            return (
              <div
                key={lvl}
                className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                  active
                    ? 'border-[#37003C] bg-[#37003C]/[0.06]'
                    : unlocked
                      ? 'border-[#047857]/30 bg-[#047857]/[0.04]'
                      : 'border-black/[0.06] bg-[#F5F5F7] text-[#6E6E73]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#1D1D1F]">Level {lvl}</span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      active ? 'text-[#37003C]' : unlocked ? 'text-[#047857]' : 'text-[#6E6E73]'
                    }`}
                  >
                    {active ? 'Current' : unlocked ? 'Inherited' : 'Locked'}
                  </span>
                </div>
                <p className="font-semibold text-[#1D1D1F]">
                  {TEACHER_LEVEL_LABELS[lvl].split(' · ')[1]}
                </p>
                <p className="text-[11px] text-[#6E6E73]">
                  {lvl === 1 && 'Subject marks, rubrics, feedback & learning resources.'}
                  {lvl === 2 && 'Class oversight, attendance & parent-teacher outreach.'}
                  {lvl === 3 && 'Departmental trends, teacher coordination & reviews.'}
                  {lvl === 4 && 'School-wide academics, teacher supervision & stats.'}
                  {lvl === 5 && 'Principal governance: approve teachers & classes.'}
                </p>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-black/[0.06] text-xs text-[#6E6E73]">
          <span className="font-semibold text-[#1D1D1F]">Active Permission Keys: </span>
          {permissions.join(' · ')}
        </div>
      </div>

      {/* Create Student Drawer */}
      {showCreateStudent && (
        <form onSubmit={handleCreateStudent} className="apple-card p-6 space-y-4">
          <h3 className="text-sm font-bold text-[#1D1D1F]">Create Learner Development Profile</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Student Full Name
              </label>
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g., Zainab Hassan"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Grade / Class
              </label>
              <input
                type="text"
                required
                value={newGrade}
                onChange={(e) => setNewGrade(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Curriculum</label>
              <select
                value={newCurriculum}
                onChange={(e) => setNewCurriculum(e.target.value as CurriculumSystem)}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                value={newLearningStyle}
                onChange={(e) => setNewLearningStyle(e.target.value as LearningStyleType)}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">Interests</label>
              <input
                type="text"
                value={newInterests}
                onChange={(e) => setNewInterests(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                Demonstrated Talents
              </label>
              <input
                type="text"
                value={newTalents}
                onChange={(e) => setNewTalents(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateStudent(false)}
              className="px-4 py-2 min-h-[44px] text-xs font-semibold text-[#6E6E73] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingStudent}
              className="px-5 py-2 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
            >
              {creatingStudent ? 'Saving...' : 'Create Student Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Link Existing Student by Code + Cohort KPIs */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 apple-card p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F]">Link Existing Student via Code</h3>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Connect to a student account to assess academics and endorse extracurriculars.
            </p>
          </div>
          <form onSubmit={handleLinkStudent} className="flex gap-2">
            <input
              type="text"
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
              placeholder="PRW-XXXXXX"
              className="flex-1 px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            />
            <button
              type="submit"
              disabled={linking || !linkCode.trim()}
              className="px-4 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {linking ? 'Linking...' : 'Link Student'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 grid sm:grid-cols-3 gap-4">
          <div className="apple-card p-5">
            <p className="text-xs font-medium text-[#6E6E73]">Accessible Students</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
              {students.length}
            </p>
          </div>
          <div className="apple-card p-5">
            <p className="text-xs font-medium text-[#6E6E73]">Avg Cohort Attendance</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#37003C] mt-1">
              {avgAttendance}%
            </p>
          </div>
          <div className="apple-card p-5">
            <p className="text-xs font-medium text-[#6E6E73]">Assigned Scope</p>
            <p className="text-sm font-semibold text-[#1D1D1F] mt-2 truncate">
              {currentUser.assignedClass || currentUser.department || 'Subject Cohort'}
            </p>
          </div>
        </div>
      </div>

      {/* Level 3+ Department & Level 4+ Academic Supervision Summaries */}
      {isVerifiedTeacher && teacherLevel >= 3 && (
        <div className="apple-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1D1D1F]">
              {teacherLevel >= 4
                ? 'School-Wide Academic & Departmental Overview'
                : 'Departmental Performance Overview'}
            </h2>
            <span className="text-xs text-[#6E6E73] font-mono">
              {currentUser.department || 'All Departments'}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[#6E6E73]">CBC Learners in Cohort</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                {students.filter((s) => s.curriculum === 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[#6E6E73]">8-4-4 / International Tracks</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                {students.filter((s) => s.curriculum !== 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[#6E6E73]">Verified Parental Consent</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#047857] mt-1">
                {students.filter((s) => s.parentalConsentVerified).length} / {students.length}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Level 5 Principal: Institutional Teacher Verification & Hierarchy Governance */}
      {isVerifiedTeacher && teacherLevel === 5 && (
        <div className="apple-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#1D1D1F] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#37003C]" />
                Principal Staff Verification &amp; Level Assignment
              </h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                Approve pending teachers in {currentUser.institutionName} and assign Levels 1–4.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                loadInstitutionStaff();
              }}
              className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#1D1D1F] bg-[#F5F5F7] border border-black/[0.08] rounded-xl hover:bg-black/[0.06] cursor-pointer"
            >
              Refresh Staff
            </button>
          </div>

          {loadingStaff ? (
            <p className="text-sm text-[#6E6E73]">Loading institution teachers...</p>
          ) : institutionStaff.length === 0 ? (
            <p className="text-sm text-[#6E6E73] py-4">
              No other teacher accounts linked to your institution ID yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] text-xs text-[#6E6E73]">
                    <th className="py-2 pr-4 font-semibold">Teacher</th>
                    <th className="py-2 pr-4 font-semibold">Subjects</th>
                    <th className="py-2 pr-4 font-semibold">Level</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {institutionStaff.map((staff) => (
                    <tr key={staff.uid}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#1D1D1F]">{staff.displayName}</p>
                        <p className="text-xs text-[#6E6E73]">{staff.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#6E6E73]">
                        {staff.teachingSubjects || 'General'}
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          value={staff.teacherLevel || 1}
                          onChange={async (e) => {
                            await updateInstitutionStaffMember({
                              targetUid: staff.uid,
                              updates: { teacherLevel: Number(e.target.value) as TeacherLevel },
                            });
                            await loadInstitutionStaff();
                            hapticSuccess();
                          }}
                          className="px-2.5 py-1.5 min-h-[38px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        >
                          <option value={1}>Level 1 · Subject</option>
                          <option value={2}>Level 2 · Class</option>
                          <option value={3}>Level 3 · HOD</option>
                          <option value={4}>Level 4 · Deputy</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <span
                          className={
                            staff.verificationStatus === 'verified'
                              ? 'text-[#047857] font-semibold'
                              : 'text-[#B45309] font-semibold'
                          }
                        >
                          {staff.verificationStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {staff.verificationStatus !== 'verified' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateInstitutionStaffMember({
                                targetUid: staff.uid,
                                updates: { verificationStatus: 'verified' },
                              });
                              await loadInstitutionStaff();
                              hapticSuccess();
                            }}
                            className="px-3.5 py-2 min-h-[38px] bg-[#047857] text-white text-xs font-semibold rounded-xl hover:bg-[#065f46] cursor-pointer"
                          >
                            Approve
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateInstitutionStaffMember({
                                targetUid: staff.uid,
                                updates: { verificationStatus: 'pending' },
                              });
                              await loadInstitutionStaff();
                              hapticSelection();
                            }}
                            className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[#6E6E73] bg-[#F5F5F7] border border-black/[0.08] rounded-xl hover:bg-black/[0.06] cursor-pointer"
                          >
                            Set Pending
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
      )}

      {/* Cohort Student Roster */}
      <div className="apple-card p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#1D1D1F] flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#37003C]" />
            Student Cohort Roster ({filteredRoster.length})
          </h2>
          {students.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search name, grade, link code..."
                  className="pl-8 pr-3 py-2 min-h-[40px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl w-56"
                />
              </div>
              <select
                value={rosterCurriculum}
                onChange={(e) => {
                  hapticSelection();
                  setRosterCurriculum(e.target.value);
                }}
                aria-label="Filter cohort by curriculum"
                className="px-3.5 py-2 min-h-[40px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
              >
                <option value="ALL">All Curricula</option>
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>
          )}
        </div>

        {filteredRoster.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm text-[#6E6E73]">
              {students.length === 0
                ? 'No students in your cohort yet. Link a learner using their Link Code or load the sample cohort above.'
                : 'No cohort students match your current search or curriculum filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-black/[0.06] text-xs text-[#6E6E73]">
                  <th className="py-2 pr-4 font-semibold">Student</th>
                  <th className="py-2 pr-4 font-semibold">Curriculum · Style</th>
                  <th className="py-2 pr-4 font-semibold">Attendance (Level 2+)</th>
                  <th className="py-2 pr-4 font-semibold">Link Code</th>
                  <th className="py-2 text-right font-semibold">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {filteredRoster.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F5F5F7]/70 transition-colors">
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-[#1D1D1F]">{st.fullName}</p>
                      <p className="text-xs text-[#6E6E73]">
                        {st.gradeLevel} · {st.institutionName || 'Independent'}
                      </p>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#6E6E73]">
                      <span className="font-semibold text-[#37003C]">{st.curriculum}</span>
                      <div>{st.learningStyle}</div>
                    </td>
                    <td className="py-3.5 pr-4">
                      {teacherLevel >= 2 ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-xs font-semibold text-[#1D1D1F]">
                            {st.attendanceRate ?? 96}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(st.id, Math.max(50, (st.attendanceRate ?? 96) - 2))
                            }
                            className="px-2 py-1 min-h-[32px] text-[11px] bg-[#F5F5F7] border border-black/[0.08] rounded-lg hover:bg-black/[0.06] cursor-pointer"
                          >
                            -2%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(st.id, Math.min(100, (st.attendanceRate ?? 96) + 2))
                            }
                            className="px-2 py-1 min-h-[32px] text-[11px] bg-[#F5F5F7] border border-black/[0.08] rounded-lg hover:bg-black/[0.06] cursor-pointer"
                          >
                            +2%
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono tabular-nums text-xs text-[#6E6E73]">
                          {st.attendanceRate ?? 96}%
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-xs text-[#6E6E73]">
                      {st.linkCode}
                    </td>
                    <td className="py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          onSelectStudent(st.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-[#00FF85]" />
                        Assess &amp; Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isVerifiedTeacher && (
        <ClassroomInstitutionalPanel currentUser={currentUser} mode="teacher" />
      )}
    </div>
  );
};
