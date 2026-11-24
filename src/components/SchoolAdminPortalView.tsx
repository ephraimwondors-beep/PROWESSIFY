import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  GraduationCap,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  listInstitutions,
  listInstitutionUsers,
  updateInstitutionStaffMember,
  updateInstitutionStructure,
} from '../lib/firestoreService';
import {
  TEACHER_LEVEL_LABELS,
  type Institution,
  type StudentProfile,
  type TeacherLevel,
  type UserAccount,
} from '../types/prowessify';

interface SchoolAdminPortalViewProps {
  currentUser: UserAccount;
  students: StudentProfile[];
  onRefreshStudents: () => Promise<void>;
  onSelectStudent: (studentId: string) => void;
}

export const SchoolAdminPortalView: React.FC<SchoolAdminPortalViewProps> = ({
  currentUser,
  students,
  onSelectStudent,
}) => {
  const isVerifiedAdmin = currentUser.verificationStatus === 'verified';
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [staffAndStudents, setStaffAndStudents] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Departments & Classes management
  const [newDepartment, setNewDepartment] = useState('');
  const [newClass, setNewClass] = useState('');

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const allInsts = await listInstitutions();
      const matched = currentUser.institutionId
        ? allInsts.find((i) => i.id === currentUser.institutionId) || null
        : allInsts.find(
            (i) =>
              i.createdBy === currentUser.uid ||
              i.name.toLowerCase() === (currentUser.institutionName || '').toLowerCase()
          ) || null;
      setInstitution(matched);

      if (isVerifiedAdmin && (currentUser.institutionId || matched?.id)) {
        const instId = currentUser.institutionId || matched?.id || '';
        const users = await listInstitutionUsers(instId);
        setStaffAndStudents(users);
      } else {
        setStaffAndStudents([]);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load institutional workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser.uid, currentUser.institutionId, currentUser.verificationStatus]);

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !newDepartment.trim()) return;
    const updated = Array.from(new Set([...(institution.departments || []), newDepartment.trim()]));
    await updateInstitutionStructure(institution.id, { departments: updated });
    setNewDepartment('');
    setStatusMsg('Department added to institution structure.');
    await loadData();
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !newClass.trim()) return;
    const updated = Array.from(new Set([...(institution.classes || []), newClass.trim()]));
    await updateInstitutionStructure(institution.id, { classes: updated });
    setNewClass('');
    setStatusMsg('Class cohort added to institution structure.');
    await loadData();
  };

  const teachers = staffAndStudents.filter((u) => u.role === 'teacher');
  const studentAccounts = staffAndStudents.filter((u) => u.role === 'student');
  const pendingCount = staffAndStudents.filter((u) => u.verificationStatus === 'pending').length;

  return (
    <div className="space-y-6">
      {!isVerifiedAdmin && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 space-y-1">
            <p className="font-semibold">School Administrator Verification Pending</p>
            <p className="text-xs text-amber-800 leading-relaxed">
              Your School Administrator credentials for {currentUser.institutionName || 'your school'} are pending verification in the Platform Owner&apos;s Developer Console. Once verified, you can approve teacher registrations, configure classes and departments, and inspect institutional student analytics.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-blue-700">School Administrator Portal</span>
            <span aria-hidden="true">·</span>
            <span>{currentUser.adminPosition || 'Institutional Administrator'}</span>
            <span aria-hidden="true">·</span>
            <span className={isVerifiedAdmin ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {isVerifiedAdmin ? 'Verified Administrator' : 'Pending Verification'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {institution?.name || currentUser.institutionName || 'Institutional Operations'}
          </h1>
          <p className="text-sm text-slate-600">
            School Code: <span className="font-mono">{institution?.schoolCode || currentUser.schoolRegistrationCode || 'Pending'}</span> · Status: {institution?.status || 'pending'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer self-start shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Institutional Data
        </button>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Institution Teachers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {teachers.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Registered Student Users</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {studentAccounts.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Pending Staff Approvals</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {pendingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Holistic Student Profiles</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {students.length}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading institutional directory...
        </div>
      ) : (
        <>
          {/* Departments & Classes Configuration */}
          {isVerifiedAdmin && institution && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  Academic Departments ({(institution.departments || []).length})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {(institution.departments || []).map((dep) => (
                    <span key={dep} className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700">
                      {dep}
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddDepartment} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    placeholder="Add department (e.g., Applied Engineering)"
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-700" />
                  Classes & Streams ({(institution.classes || []).length})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {(institution.classes || []).map((cls) => (
                    <span key={cls} className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700">
                      {cls}
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddClass} className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={newClass}
                    onChange={(e) => setNewClass(e.target.value)}
                    placeholder="Add class (e.g., Grade 12 North)"
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Teacher & Student Registration Management */}
          {isVerifiedAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                Institutional Staff & Registrations ({staffAndStudents.length})
              </h2>

              {staffAndStudents.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No staff or student accounts registered under this institution ID yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 pr-4 font-medium">Name & Email</th>
                        <th className="py-2 pr-4 font-medium">Role & Level</th>
                        <th className="py-2 pr-4 font-medium">Department / Class</th>
                        <th className="py-2 pr-4 font-medium">Verification</th>
                        <th className="py-2 text-right font-medium">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {staffAndStudents.map((member) => (
                        <tr key={member.uid}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900">{member.displayName}</p>
                            <p className="text-xs text-slate-500">{member.email}</p>
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            <span className="font-medium text-slate-800 capitalize">
                              {member.role.replace('_', ' ')}
                            </span>
                            {member.role === 'teacher' && (
                              <div className="mt-1">
                                <select
                                  value={member.teacherLevel || 1}
                                  onChange={async (e) => {
                                    await updateInstitutionStaffMember({
                                      actor: currentUser,
                                      targetUid: member.uid,
                                      updates: {
                                        teacherLevel: Number(e.target.value) as TeacherLevel,
                                      },
                                    });
                                    await loadData();
                                  }}
                                  className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                >
                                  {([1, 2, 3, 4, 5] as TeacherLevel[]).map((lvl) => (
                                    <option key={lvl} value={lvl}>
                                      {TEACHER_LEVEL_LABELS[lvl]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-600">
                            {member.department || member.classGrade || member.assignedClass || 'General'}
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            <span
                              className={
                                member.verificationStatus === 'verified'
                                  ? 'text-emerald-700 font-medium inline-flex items-center gap-1'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {member.verificationStatus === 'verified' && (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              {member.verificationStatus}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            {member.uid !== currentUser.uid && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateInstitutionStaffMember({
                                    actor: currentUser,
                                    targetUid: member.uid,
                                    updates: {
                                      verificationStatus:
                                        member.verificationStatus === 'verified' ? 'pending' : 'verified',
                                    },
                                  });
                                  await loadData();
                                }}
                                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                                  member.verificationStatus === 'verified'
                                    ? 'text-slate-700 border border-slate-300 hover:bg-slate-50'
                                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                                }`}
                              >
                                {member.verificationStatus === 'verified' ? 'Revoke Verify' : 'Verify Account'}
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

          {/* Institutional Student Holistic Overview */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-blue-700" />
              Institutional Student Records ({students.length})
            </h2>
            {students.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No student holistic profiles linked to this institution yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-4 font-medium">Learner</th>
                      <th className="py-2 pr-4 font-medium">Grade & Curriculum</th>
                      <th className="py-2 pr-4 font-medium">Attendance</th>
                      <th className="py-2 pr-4 font-medium">Consent</th>
                      <th className="py-2 text-right font-medium">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50">
                        <td className="py-3 pr-4">
                          <p className="font-medium text-slate-900">{st.fullName}</p>
                          <p className="text-xs text-slate-500">{st.learningStyle}</p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          {st.gradeLevel} · {st.curriculum}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-800">
                          {st.attendanceRate ?? 96}%
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <span className={st.parentalConsentVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            {st.parentalConsentVerified ? 'Verified' : 'Pending'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectStudent(st.id)}
                            className="px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                          >
                            Open Profile
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
