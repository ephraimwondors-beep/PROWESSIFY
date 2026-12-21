import React, { useCallback, useEffect, useState } from 'react';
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
import { EducatorIntelPanel } from './learning/EducatorIntelPanel';
import { InlineAlert, MetricTile, RolePageHeader } from './ui/DesignSystem';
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

const FIELD_CLASS =
  'w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]';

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
  const [consentHistories, setConsentHistories] = useState<
    Record<string, ParentalConsentRecord[]>
  >({});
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
      <RolePageHeader
        eyebrow="Parent & Guardian Portal"
        title="Family Holistic Progress & Consent"
        subtitle="Connect calmly to your child’s record using their Student Link Code, manage data consent preferences, and follow growth alongside teachers."
        actions={
          <form onSubmit={handleLinkChild} className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <input
              type="text"
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
              placeholder="PRW-XXXXXX"
              className="px-4 py-2.5 min-h-[44px] text-sm font-mono bg-[var(--pf-surface-subtle)] border border-[var(--pf-border-strong)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] min-w-[200px] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]"
            />
            <button
              type="submit"
              disabled={linking || !linkCode.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4" />
              {linking ? 'Linking...' : 'Link Child'}
            </button>
          </form>
        }
      />

      {statusMsg && <InlineAlert tone="success">{statusMsg}</InlineAlert>}
      {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}

      <div className="grid sm:grid-cols-3 gap-4">
        <MetricTile label="Linked Children" value={linkedChildren.length} accent="indigo" />
        <MetricTile
          label="Parental Consent Verified"
          value={`${linkedChildren.filter((c) => c.parentalConsentVerified).length}/${linkedChildren.length}`}
          accent="success"
        />
        <div className="pf-card p-5">
          <p className="text-xs font-medium text-[var(--pf-muted)]">Registered Household Hint</p>
          <p className="text-sm font-semibold text-[var(--pf-ink)] mt-2 truncate">
            {currentUser.linkedStudentHint || 'Verified Guardian Account'}
          </p>
        </div>
      </div>

      {linkedChildren.length === 0 ? (
        <div className="pf-card p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-[var(--pf-muted)] mx-auto" />
          <h2 className="text-base font-semibold text-[var(--pf-ink)]">No Children Linked Yet</h2>
          <p className="text-sm text-[var(--pf-muted)] max-w-md mx-auto">
            Ask your child or their school teacher for their{' '}
            <span className="font-mono font-semibold text-[var(--pf-accent)]">PRW-XXXXXX</span> Link Code and enter it above to view academic trends, insights, and teacher messages.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {linkedChildren.map((child) => (
            <div key={child.id} className="pf-card p-6 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-[var(--pf-accent)]">
                    {child.curriculum} · {child.gradeLevel}
                  </span>
                  <span
                    className={`font-medium ${
                      child.parentalConsentVerified
                        ? 'text-[var(--pf-success)]'
                        : 'text-[var(--pf-warning)]'
                    }`}
                  >
                    {child.parentalConsentVerified ? 'Consent Verified' : 'Consent Pending'}
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[var(--pf-ink)]">{child.fullName}</h3>
                <p className="text-xs text-[var(--pf-muted)]">
                  {child.institutionName || 'Independent Learner'} · Learning Style: {child.learningStyle}
                </p>
                <p className="text-sm text-[var(--pf-muted)] line-clamp-2 pt-1">
                  {child.bio || 'Holistic student development portfolio and progress record.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 py-3 border-y border-[var(--pf-border)] text-xs">
                <div>
                  <span className="text-[var(--pf-muted)] block">Attendance</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--pf-ink)]">
                    {child.attendanceRate ?? 96}%
                  </span>
                </div>
                <div>
                  <span className="text-[var(--pf-muted)] block">Engagement XP</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--pf-ink)]">
                    {child.xpPoints} XP
                  </span>
                </div>
                <div>
                  <span className="text-[var(--pf-muted)] block">Talents</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--pf-ink)]">
                    {child.talents.length}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs text-[var(--pf-muted)] leading-relaxed">
                  <span className="font-medium text-[var(--pf-ink)]">
                    Data Processing Notice (Policy v2026.1):
                  </span>{' '}
                  {child.parentalConsentVerified
                    ? 'Guardian consent is active. Personalized learning insights and progress digests are enabled for this learner.'
                    : 'Guardian consent is required before AI-assisted educational profiling runs. Granting consent records a timestamped approval entry.'}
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
                          const nextStatus = child.parentalConsentVerified
                            ? 'withdrawn'
                            : 'granted';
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
                              : `Withdrew parental data consent for ${child.fullName}. External AI features are now paused.`
                          );
                        } catch (err: unknown) {
                          hapticError();
                          setErrorMsg(
                            err instanceof Error
                              ? err.message
                              : 'Unable to update parental consent.'
                          );
                        } finally {
                          setConsentBusyId(null);
                        }
                      }}
                      className={`px-3.5 py-2 min-h-[42px] text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                        child.parentalConsentVerified
                          ? 'text-[var(--pf-danger)] bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25'
                          : 'text-white bg-[var(--pf-success)] hover:opacity-90'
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
                      className="px-3 py-2 min-h-[42px] text-xs font-medium text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer whitespace-nowrap"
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Open Child Workspace
                  </button>
                </div>

                {expandedConsentId === child.id && (
                  <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pf-muted)]">
                      Guardian Consent Ledger
                    </p>
                    {(consentHistories[child.id] || []).length === 0 ? (
                      <p className="text-xs text-[var(--pf-muted)]">
                        No consent actions recorded yet. Status: {child.consentStatus || 'pending'}.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {(consentHistories[child.id] || []).map((rec) => (
                          <div
                            key={rec.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)]"
                          >
                            <div>
                              <span
                                className={`font-semibold uppercase ${
                                  rec.status === 'granted'
                                    ? 'text-[var(--pf-success)]'
                                    : 'text-[var(--pf-danger)]'
                                }`}
                              >
                                {rec.status}
                              </span>{' '}
                              <span className="text-[var(--pf-ink)]">({rec.consentVersion})</span>
                              {rec.parentEmail && (
                                <span className="text-[var(--pf-muted)]"> · {rec.parentEmail}</span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-[var(--pf-muted)]">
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

  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newGrade, setNewGrade] = useState('Grade 10');
  const [newCurriculum, setNewCurriculum] = useState<CurriculumSystem>('CBC');
  const [newLearningStyle, setNewLearningStyle] = useState<LearningStyleType>('Visual-Spatial');
  const [newInterests, setNewInterests] = useState('Applied Sciences, Coding');
  const [newTalents, setNewTalents] = useState('Analytical Reasoning');
  const [creatingStudent, setCreatingStudent] = useState(false);

  const [institutionStaff, setInstitutionStaff] = useState<UserAccount[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterCurriculum, setRosterCurriculum] = useState('ALL');

  const loadInstitutionStaff = useCallback(async () => {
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
  }, [currentUser.institutionId, currentUser.uid, isVerifiedTeacher, teacherLevel]);

  useEffect(() => {
    void loadInstitutionStaff();
  }, [loadInstitutionStaff]);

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
        interests: newInterests
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        talents: newTalents
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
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
        <div className="p-4 bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 rounded-2xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[var(--pf-warning)] shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-semibold text-[var(--pf-ink)]">
              Institutional Verification Pending ({TEACHER_LEVEL_LABELS[teacherLevel]})
            </p>
            <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
              Your teacher account for {currentUser.institutionName || 'your institution'} is awaiting approval from your School Principal, School Administrator, or Platform Owner. You can still link learners via Link Code or explore the sample cohort.
            </p>
          </div>
        </div>
      )}

      <RolePageHeader
        eyebrow={`${TEACHER_LEVEL_LABELS[teacherLevel]} · ${
          isVerifiedTeacher ? 'Verified Educator' : 'Pending Verification'
        }`}
        title="Educator Cohort & Assessment Workspace"
        subtitle={`Institution: ${currentUser.institutionName || 'Unassigned'} · Subjects: ${
          currentUser.teachingSubjects || 'General'
        } · Qualifications: ${currentUser.qualifications || 'Educator'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setShowCreateStudent((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-medium text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border-strong)] rounded-xl hover:bg-[var(--pf-surface)] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Cohort Student
            </button>
            <button
              type="button"
              onClick={handleSeedCohort}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {seeding ? 'Seeding...' : 'Load Sample Cohort (A & B)'}
            </button>
          </div>
        }
      />

      {statusMsg && <InlineAlert tone="success">{statusMsg}</InlineAlert>}
      {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}

      {/* 5-Level Teacher Hierarchy Matrix */}
      <div className="pf-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--pf-ink)]">
              5-Level Institutional Teacher Hierarchy
            </h2>
            <p className="text-xs text-[var(--pf-muted)] mt-0.5">
              Each tier inherits classroom workflows and unlocks scoped leadership privileges.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-[var(--pf-accent)]">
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
                className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                  active
                    ? 'border-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                    : unlocked
                      ? 'border-[var(--pf-success)]/30 bg-[var(--pf-success-soft)]'
                      : 'border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] text-[var(--pf-muted)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--pf-ink)]">Level {lvl}</span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      active
                        ? 'text-[var(--pf-accent)]'
                        : unlocked
                          ? 'text-[var(--pf-success)]'
                          : 'text-[var(--pf-muted)]'
                    }`}
                  >
                    {active ? 'Current' : unlocked ? 'Inherited' : 'Locked'}
                  </span>
                </div>
                <p className="font-medium text-[var(--pf-ink)]">
                  {TEACHER_LEVEL_LABELS[lvl].split(' · ')[1]}
                </p>
                <p className="text-[11px] text-[var(--pf-muted)] leading-relaxed">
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

        <div className="pt-3 border-t border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
          <span className="font-medium text-[var(--pf-ink)]">Active Permission Keys: </span>
          {permissions.join(' · ')}
        </div>
      </div>

      {/* Create Student Drawer */}
      {showCreateStudent && (
        <form onSubmit={handleCreateStudent} className="pf-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--pf-ink)]">
            Create Learner Development Profile
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Student Full Name
              </label>
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g., Zainab Hassan"
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Grade / Class
              </label>
              <input
                type="text"
                required
                value={newGrade}
                onChange={(e) => setNewGrade(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Curriculum
              </label>
              <select
                value={newCurriculum}
                onChange={(e) => setNewCurriculum(e.target.value as CurriculumSystem)}
                className={FIELD_CLASS}
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Learning Style
              </label>
              <select
                value={newLearningStyle}
                onChange={(e) => setNewLearningStyle(e.target.value as LearningStyleType)}
                className={FIELD_CLASS}
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Interests
              </label>
              <input
                type="text"
                value={newInterests}
                onChange={(e) => setNewInterests(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--pf-ink)] mb-1.5">
                Demonstrated Talents
              </label>
              <input
                type="text"
                value={newTalents}
                onChange={(e) => setNewTalents(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateStudent(false)}
              className="px-4 py-2 min-h-[42px] text-xs font-medium text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingStudent}
              className="px-5 py-2 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
            >
              {creatingStudent ? 'Saving...' : 'Create Student Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Link Existing Student by Code + Cohort KPIs */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 pf-card p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--pf-ink)]">
              Link Existing Student via Code
            </h3>
            <p className="text-xs text-[var(--pf-muted)] mt-0.5">
              Connect to a learner record to verify marks and endorse practical achievements.
            </p>
          </div>
          <form onSubmit={handleLinkStudent} className="flex gap-2">
            <input
              type="text"
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
              placeholder="PRW-XXXXXX"
              className={`${FIELD_CLASS} font-mono flex-1`}
            />
            <button
              type="submit"
              disabled={linking || !linkCode.trim()}
              className="px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {linking ? 'Linking...' : 'Link Student'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 grid sm:grid-cols-3 gap-4">
          <MetricTile label="Accessible Students" value={students.length} />
          <MetricTile label="Avg Cohort Attendance" value={`${avgAttendance}%`} accent="indigo" />
          <div className="pf-card p-5">
            <p className="text-xs font-medium text-[var(--pf-muted)]">Assigned Scope</p>
            <p className="text-sm font-semibold text-[var(--pf-ink)] mt-2 truncate">
              {currentUser.assignedClass || currentUser.department || 'Subject Cohort'}
            </p>
          </div>
        </div>
      </div>

      {/* Level 3+ Department & Level 4+ Academic Supervision Summaries */}
      {isVerifiedTeacher && teacherLevel >= 3 && (
        <div className="pf-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--pf-ink)]">
              {teacherLevel >= 4
                ? 'School-Wide Academic & Departmental Overview'
                : 'Departmental Performance Overview'}
            </h2>
            <span className="text-xs text-[var(--pf-muted)] font-mono">
              {currentUser.department || 'All Departments'}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[var(--pf-muted)]">CBC Learners in Cohort</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                {students.filter((s) => s.curriculum === 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[var(--pf-muted)]">8-4-4 / International Tracks</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                {students.filter((s) => s.curriculum !== 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[var(--pf-muted)]">Verified Parental Consent</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-[var(--pf-success)] mt-1">
                {students.filter((s) => s.parentalConsentVerified).length} / {students.length}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Level 5 Principal: Institutional Teacher Verification & Hierarchy Governance */}
      {isVerifiedTeacher && teacherLevel === 5 && (
        <div className="pf-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--pf-accent)]" />
                Principal Staff Verification &amp; Level Assignment
              </h2>
              <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                Approve pending teachers in {currentUser.institutionName} and assign Levels 1–4.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                loadInstitutionStaff();
              }}
              className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer"
            >
              Refresh Staff
            </button>
          </div>

          {loadingStaff ? (
            <p className="text-sm text-[var(--pf-muted)]">Loading institution teachers...</p>
          ) : institutionStaff.length === 0 ? (
            <p className="text-sm text-[var(--pf-muted)] py-4">
              No other teacher accounts linked to your institution ID yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                    <th className="py-2 pr-4 font-medium">Teacher</th>
                    <th className="py-2 pr-4 font-medium">Subjects</th>
                    <th className="py-2 pr-4 font-medium">Level</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pf-border)]">
                  {institutionStaff.map((staff) => (
                    <tr key={staff.uid}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[var(--pf-ink)]">{staff.displayName}</p>
                        <p className="text-xs text-[var(--pf-muted)]">{staff.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[var(--pf-muted)]">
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
                          className="px-2.5 py-1.5 min-h-[38px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
                              ? 'text-[var(--pf-success)] font-semibold'
                              : 'text-[var(--pf-warning)] font-semibold'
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
                            className="px-3.5 py-2 min-h-[38px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 cursor-pointer"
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
                            className="px-3.5 py-2 min-h-[38px] text-xs font-medium text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:text-[var(--pf-ink)] cursor-pointer"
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
      <div className="pf-card p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[var(--pf-accent)]" />
            Student Cohort Roster ({filteredRoster.length})
          </h2>
          {students.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search name, grade, link code..."
                  className="pl-8 pr-3 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] w-56"
                />
              </div>
              <select
                value={rosterCurriculum}
                onChange={(e) => {
                  hapticSelection();
                  setRosterCurriculum(e.target.value);
                }}
                aria-label="Filter cohort by curriculum"
                className="px-3.5 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
            <p className="text-sm text-[var(--pf-muted)]">
              {students.length === 0
                ? 'No students in your cohort yet. Link a learner using their Link Code or load the sample cohort above.'
                : 'No cohort students match your current search or curriculum filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                  <th className="py-2 pr-4 font-medium">Student</th>
                  <th className="py-2 pr-4 font-medium">Curriculum · Style</th>
                  <th className="py-2 pr-4 font-medium">Attendance (Level 2+)</th>
                  <th className="py-2 pr-4 font-medium">Link Code</th>
                  <th className="py-2 text-right font-medium">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pf-border)]">
                {filteredRoster.map((st) => (
                  <tr
                    key={st.id}
                    className="hover:bg-[var(--pf-surface-subtle)]/70 transition-colors"
                  >
                    <td className="py-3.5 pr-4">
                      <p className="font-medium text-[var(--pf-ink)]">{st.fullName}</p>
                      <p className="text-xs text-[var(--pf-muted)]">
                        {st.gradeLevel} · {st.institutionName || 'Independent'}
                      </p>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[var(--pf-muted)]">
                      <span className="font-medium text-[var(--pf-accent)]">{st.curriculum}</span>
                      <div>{st.learningStyle}</div>
                    </td>
                    <td className="py-3.5 pr-4">
                      {teacherLevel >= 2 ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-xs font-semibold text-[var(--pf-ink)]">
                            {st.attendanceRate ?? 96}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(
                                st.id,
                                Math.max(50, (st.attendanceRate ?? 96) - 2)
                              )
                            }
                            className="px-2 py-1 min-h-[30px] text-[11px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)] cursor-pointer"
                          >
                            -2%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(
                                st.id,
                                Math.min(100, (st.attendanceRate ?? 96) + 2)
                              )
                            }
                            className="px-2 py-1 min-h-[30px] text-[11px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)] cursor-pointer"
                          >
                            +2%
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono tabular-nums text-xs text-[var(--pf-muted)]">
                          {st.attendanceRate ?? 96}%
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-xs text-[var(--pf-muted)]">
                      {st.linkCode}
                    </td>
                    <td className="py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          onSelectStudent(st.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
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

      {isVerifiedTeacher && <ClassroomInstitutionalPanel currentUser={currentUser} mode="teacher" />}
      {isVerifiedTeacher && <EducatorIntelPanel />}
    </div>
  );
};
