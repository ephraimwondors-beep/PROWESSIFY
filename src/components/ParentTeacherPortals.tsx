import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Link2,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  createStudentProfile,
  linkAccountToStudentByCode,
  listInstitutionUsers,
  seedSampleCohort,
  toggleParentalConsent,
  updateInstitutionStaffMember,
  updateStudentProfile,
} from '../lib/firestoreService';
import {
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type CurriculumSystem,
  type LearningStyleType,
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

  const linkedChildren = students.filter(
    (s) => s.linkedParentUids.includes(currentUser.uid) || s.ownerUid === currentUser.uid
  );

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCode.trim()) return;
    setLinking(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const studentName = await linkAccountToStudentByCode({
        code: linkCode,
        uid: currentUser.uid,
        linkAs: 'parent',
      });
      setStatusMsg(`Successfully linked to ${studentName}.`);
      setLinkCode('');
      await onRefreshStudents();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link student profile.');
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-blue-700">Parent & Guardian Portal</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Family Holistic Development Monitor
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Connect securely to your children using their Student Link Code, verify parental data consent, and collaborate directly with subject and class teachers.
          </p>
        </div>

        <form onSubmit={handleLinkChild} className="flex flex-col sm:flex-row gap-2.5 shrink-0">
          <input
            type="text"
            value={linkCode}
            onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
            placeholder="Enter Link Code (PRW-XXXXXX)"
            className="px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white min-w-[230px]"
          />
          <button
            type="submit"
            disabled={linking || !linkCode.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Link2 className="w-4 h-4" />
            {linking ? 'Linking...' : 'Link Child'}
          </button>
        </form>
      </div>

      {statusMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Linked Children</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {linkedChildren.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Parental Consent Verified</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {linkedChildren.filter((c) => c.parentalConsentVerified).length}/{linkedChildren.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Registered Household Hint</p>
          <p className="text-sm font-semibold text-slate-900 mt-2 truncate">
            {currentUser.linkedStudentHint || 'Verified Guardian Account'}
          </p>
        </div>
      </div>

      {linkedChildren.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">No Children Linked Yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Ask your child or their school teacher for their <span className="font-mono font-semibold">PRW-XXXXXX</span> Link Code and enter it above to view academic trends, AI insights, and teacher messages.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {linkedChildren.map((child) => (
            <div
              key={child.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-blue-700">
                    {child.curriculum} · {child.gradeLevel}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      child.parentalConsentVerified ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {child.parentalConsentVerified ? 'Consent Verified' : 'Consent Pending'}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{child.fullName}</h3>
                <p className="text-xs text-slate-600">
                  {child.institutionName || 'Independent Learner'} · Learning Style: {child.learningStyle}
                </p>
                <p className="text-sm text-slate-600 line-clamp-2 pt-1">
                  {child.bio || 'Holistic student development portfolio and progress record.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500 block">Attendance</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {child.attendanceRate ?? 96}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Engagement XP</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {child.xpPoints} XP
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Talents</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {child.talents.length}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await toggleParentalConsent(child.id, !child.parentalConsentVerified);
                    await onRefreshStudents();
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {child.parentalConsentVerified ? 'Revoke Consent' : 'Verify Parental Consent'}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectStudent(child.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Open Child Workspace
                </button>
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

  // Create student modal/drawer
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
        uid: currentUser.uid,
        linkAs: 'teacher',
      });
      setStatusMsg(`Linked to learner ${name}.`);
      setLinkCode('');
      await onRefreshStudents();
    } catch (err: unknown) {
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
        ownerUid: currentUser.uid,
        fullName: newFullName,
        gradeLevel: newGrade,
        curriculum: newCurriculum,
        learningStyle: newLearningStyle,
        institutionId: currentUser.institutionId || '',
        institutionName: currentUser.institutionName || 'School Cohort',
        interests: newInterests.split(',').map((s) => s.trim()).filter(Boolean),
        talents: newTalents.split(',').map((s) => s.trim()).filter(Boolean),
        linkedTeacherUids: [currentUser.uid],
        parentalConsentVerified: true,
        cohortTag: currentUser.assignedClass || 'Assigned Cohort',
      });
      setNewFullName('');
      setShowCreateStudent(false);
      setStatusMsg('Student profile created and added to your cohort.');
      await onRefreshStudents();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create student profile.');
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleSeedCohort = async () => {
    setSeeding(true);
    setErrorMsg(null);
    try {
      await seedSampleCohort(
        currentUser.uid,
        currentUser.displayName,
        currentUser.institutionId,
        currentUser.institutionName
      );
      setStatusMsg('Loaded blueprint comparison profiles (Amara & Marcus) and sample resources.');
      await onRefreshStudents();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample cohort.');
    } finally {
      setSeeding(false);
    }
  };

  const handleAttendanceUpdate = async (studentId: string, nextRate: number) => {
    await updateStudentProfile(studentId, { attendanceRate: nextRate });
    await onRefreshStudents();
  };

  const avgAttendance =
    students.length > 0
      ? Math.round(
          students.reduce((sum, s) => sum + (s.attendanceRate ?? 96), 0) / students.length
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Verification Status Guard Banner */}
      {!isVerifiedTeacher && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 space-y-1">
            <p className="font-semibold">
              Institutional Verification Pending ({TEACHER_LEVEL_LABELS[teacherLevel]})
            </p>
            <p className="text-xs text-amber-800 leading-relaxed">
              Your teacher account for {currentUser.institutionName || 'your institution'} is awaiting approval from your School Principal, School Administrator, or Platform Owner. Elevated school-wide permissions remain restricted until verified; you can still link individual learners using their Link Code or explore sample cohort workflows.
            </p>
          </div>
        </div>
      )}

      {/* Header & Teacher Hierarchy Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-blue-700">
              {TEACHER_LEVEL_LABELS[teacherLevel]}
            </span>
            <span aria-hidden="true">·</span>
            <span>{currentUser.institutionName || 'Unassigned Institution'}</span>
            <span aria-hidden="true">·</span>
            <span className={isVerifiedTeacher ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {isVerifiedTeacher ? 'Verified Educator' : 'Pending Verification'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Educator Cohort & Hierarchy Workspace
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Subjects: {currentUser.teachingSubjects || 'General'} · Qualifications: {currentUser.qualifications || 'Educator'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateStudent((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Cohort Student
          </button>
          <button
            type="button"
            onClick={handleSeedCohort}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {seeding ? 'Seeding...' : 'Load Sample Cohort (A & B)'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* 5-Level Teacher Hierarchy Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              5-Level Institutional Teacher Hierarchy
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each tier inherits classroom instructional workflows and unlocks scoped leadership privileges.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600">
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
                className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                  active
                    ? 'border-blue-600 bg-blue-50/40'
                    : unlocked
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Level {lvl}</span>
                  <span className="font-mono text-[11px]">
                    {active ? 'Current' : unlocked ? 'Inherited' : 'Locked'}
                  </span>
                </div>
                <p className="font-medium text-slate-800">
                  {TEACHER_LEVEL_LABELS[lvl].split(' · ')[1]}
                </p>
                <p className="text-[11px] text-slate-600">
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

        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span className="font-medium text-slate-800">Active Permission Keys: </span>
          {permissions.join(' · ')}
        </div>
      </div>

      {/* Create Student Drawer */}
      {showCreateStudent && (
        <form
          onSubmit={handleCreateStudent}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">Create Learner Development Profile</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name</label>
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g., Zainab Hassan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Grade / Class</label>
              <input
                type="text"
                required
                value={newGrade}
                onChange={(e) => setNewGrade(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Curriculum</label>
              <select
                value={newCurriculum}
                onChange={(e) => setNewCurriculum(e.target.value as CurriculumSystem)}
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
                value={newLearningStyle}
                onChange={(e) => setNewLearningStyle(e.target.value as LearningStyleType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Visual-Spatial">Visual-Spatial</option>
                <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                <option value="Analytical-Sequential">Analytical-Sequential</option>
                <option value="Collaborative-Verbal">Collaborative-Verbal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interests</label>
              <input
                type="text"
                value={newInterests}
                onChange={(e) => setNewInterests(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Demonstrated Talents</label>
              <input
                type="text"
                value={newTalents}
                onChange={(e) => setNewTalents(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateStudent(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingStudent}
              className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              {creatingStudent ? 'Saving...' : 'Create Student Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Link Existing Student by Code + Cohort KPIs */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Link Existing Student via Link Code</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect to a student account to assess academics and endorse extracurriculars.
            </p>
          </div>
          <form onSubmit={handleLinkStudent} className="flex gap-2">
            <input
              type="text"
              value={linkCode}
              onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
              placeholder="PRW-XXXXXX"
              className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={linking || !linkCode.trim()}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {linking ? 'Linking...' : 'Link Student'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 grid sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Accessible Students</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {students.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Avg Cohort Attendance</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
              {avgAttendance}%
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Assigned Scope</p>
            <p className="text-sm font-semibold text-slate-900 mt-2 truncate">
              {currentUser.assignedClass || currentUser.department || 'Subject Cohort'}
            </p>
          </div>
        </div>
      </div>

      {/* Level 3+ Department & Level 4+ Academic Supervision Summaries */}
      {isVerifiedTeacher && teacherLevel >= 3 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              {teacherLevel >= 4 ? 'School-Wide Academic & Departmental Overview' : 'Departmental Performance Overview'}
            </h2>
            <span className="text-xs text-slate-500 font-mono">
              {currentUser.department || 'All Departments'}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">CBC Learners in Cohort</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {students.filter((s) => s.curriculum === 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">8-4-4 / International Tracks</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {students.filter((s) => s.curriculum !== 'CBC').length}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Verified Parental Consent</p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {students.filter((s) => s.parentalConsentVerified).length} / {students.length}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Level 5 Principal: Institutional Teacher Verification & Hierarchy Governance */}
      {isVerifiedTeacher && teacherLevel === 5 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                Principal Staff Verification & Level Assignment
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Approve pending teachers in {currentUser.institutionName} and assign Levels 1–4, departments, and classes.
              </p>
            </div>
            <button
              type="button"
              onClick={loadInstitutionStaff}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Refresh Staff
            </button>
          </div>

          {loadingStaff ? (
            <p className="text-sm text-slate-500">Loading institution teachers...</p>
          ) : institutionStaff.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No other teacher accounts linked to your institution ID yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4 font-medium">Teacher</th>
                    <th className="py-2 pr-4 font-medium">Subjects</th>
                    <th className="py-2 pr-4 font-medium">Level</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {institutionStaff.map((staff) => (
                    <tr key={staff.uid}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">{staff.displayName}</p>
                        <p className="text-xs text-slate-500">{staff.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        {staff.teachingSubjects || 'General'}
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          value={staff.teacherLevel || 1}
                          onChange={async (e) => {
                            await updateInstitutionStaffMember({
                              actor: currentUser,
                              targetUid: staff.uid,
                              updates: { teacherLevel: Number(e.target.value) as TeacherLevel },
                            });
                            await loadInstitutionStaff();
                          }}
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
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
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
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
                                actor: currentUser,
                                targetUid: staff.uid,
                                updates: { verificationStatus: 'verified' },
                              });
                              await loadInstitutionStaff();
                            }}
                            className="px-3 py-1 bg-emerald-700 text-white text-xs font-medium rounded hover:bg-emerald-800 cursor-pointer"
                          >
                            Approve
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateInstitutionStaffMember({
                                actor: currentUser,
                                targetUid: staff.uid,
                                updates: { verificationStatus: 'pending' },
                              });
                              await loadInstitutionStaff();
                            }}
                            className="px-3 py-1 text-xs font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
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
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-700" />
            Student Cohort Roster ({students.length})
          </h2>
        </div>

        {students.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm text-slate-600">
              No students in your cohort yet. Link a learner using their Link Code or load the sample cohort above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Student</th>
                  <th className="py-2 pr-4 font-medium">Curriculum · Style</th>
                  <th className="py-2 pr-4 font-medium">Attendance (Level 2+)</th>
                  <th className="py-2 pr-4 font-medium">Link Code</th>
                  <th className="py-2 text-right font-medium">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900">{st.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {st.gradeLevel} · {st.institutionName || 'Independent'}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{st.curriculum}</span>
                      <div>{st.learningStyle}</div>
                    </td>
                    <td className="py-3 pr-4">
                      {teacherLevel >= 2 ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                            {st.attendanceRate ?? 96}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(st.id, Math.max(50, (st.attendanceRate ?? 96) - 2))
                            }
                            className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            -2%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAttendanceUpdate(st.id, Math.min(100, (st.attendanceRate ?? 96) + 2))
                            }
                            className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            +2%
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono tabular-nums text-xs text-slate-600">
                          {st.attendanceRate ?? 96}%
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                      {st.linkCode}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectStudent(st.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Assess & Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
