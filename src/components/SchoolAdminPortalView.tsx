import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  listInstitutions,
  listInstitutionUsers,
  updateInstitutionStaffMember,
  updateInstitutionStructure,
} from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import { ClassroomInstitutionalPanel } from './expansion/ClassroomInstitutionalPanel';
import { InlineAlert, MetricTile, RolePageHeader } from './ui/DesignSystem';
import {
  TEACHER_LEVEL_LABELS,
  type Institution,
  type StudentProfile,
  type TeacherLevel,
  type UserAccount,
} from '../types/prowessify';

const FIELD_CLASS =
  'flex-1 px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]';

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

  const [newDepartment, setNewDepartment] = useState('');
  const [newClass, setNewClass] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentCurriculum, setStudentCurriculum] = useState('ALL');

  const loadData = useCallback(async () => {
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
  }, [currentUser.institutionId, currentUser.institutionName, currentUser.uid, isVerifiedAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !newDepartment.trim()) return;
    setErrorMsg(null);
    try {
      const updated = Array.from(
        new Set([...(institution.departments || []), newDepartment.trim()])
      );
      await updateInstitutionStructure(institution.id, { departments: updated });
      setNewDepartment('');
      setStatusMsg('Department added to institution structure.');
      await loadData();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add department.');
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!institution || !newClass.trim()) return;
    setErrorMsg(null);
    try {
      const updated = Array.from(new Set([...(institution.classes || []), newClass.trim()]));
      await updateInstitutionStructure(institution.id, { classes: updated });
      setNewClass('');
      setStatusMsg('Class cohort added to institution structure.');
      await loadData();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add class cohort.');
    }
  };

  const teachers = staffAndStudents.filter((u) => u.role === 'teacher');
  const studentAccounts = staffAndStudents.filter((u) => u.role === 'student');
  const pendingCount = staffAndStudents.filter((u) => u.verificationStatus === 'pending').length;

  const normalizedStudentSearch = studentSearch.trim().toLowerCase();
  const filteredStudents = students.filter((st) => {
    const matchesCurr = studentCurriculum === 'ALL' || st.curriculum === studentCurriculum;
    const matchesQuery =
      !normalizedStudentSearch ||
      st.fullName.toLowerCase().includes(normalizedStudentSearch) ||
      st.gradeLevel.toLowerCase().includes(normalizedStudentSearch) ||
      st.linkCode.toLowerCase().includes(normalizedStudentSearch);
    return matchesCurr && matchesQuery;
  });

  return (
    <div className="space-y-6">
      {!isVerifiedAdmin && (
        <div className="p-4 bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 rounded-2xl flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[var(--pf-warning)] shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-semibold text-[var(--pf-ink)]">
              School Administrator Verification Pending
            </p>
            <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
              Your School Administrator credentials for {currentUser.institutionName || 'your school'} are pending verification in the Platform Console. Once verified, you can approve teacher registrations, configure classes and departments, and inspect institutional cohort analytics.
            </p>
          </div>
        </div>
      )}

      <RolePageHeader
        eyebrow={`School Administrator · ${currentUser.adminPosition || 'Governance'} · ${
          isVerifiedAdmin ? 'Verified' : 'Pending Verification'
        }`}
        title={institution?.name || currentUser.institutionName || 'Institutional Operations'}
        subtitle={`School Code: ${
          institution?.schoolCode || currentUser.schoolRegistrationCode || 'Pending'
        } · Directory Status: ${institution?.status || 'pending'}`}
        actions={
          <button
            type="button"
            onClick={() => {
              hapticNav();
              loadData();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Institutional Data
          </button>
        }
      />

      {statusMsg && <InlineAlert tone="success">{statusMsg}</InlineAlert>}
      {errorMsg && <InlineAlert tone="danger">{errorMsg}</InlineAlert>}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Institution Teachers" value={teachers.length} />
        <MetricTile label="Registered Student Users" value={studentAccounts.length} />
        <MetricTile
          label="Pending Staff Approvals"
          value={pendingCount}
          accent={pendingCount > 0 ? 'warning' : 'default'}
        />
        <MetricTile label="Holistic Student Profiles" value={students.length} accent="indigo" />
      </div>

      {loading ? (
        <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
          Loading institutional directory...
        </div>
      ) : (
        <>
          {/* Departments & Classes Configuration */}
          {isVerifiedAdmin && institution && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="pf-card p-6 space-y-4">
                <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[var(--pf-accent)]" />
                  Academic Departments ({(institution.departments || []).length})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {(institution.departments || []).map((dep) => (
                    <span
                      key={dep}
                      className="px-3 py-1.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] font-medium"
                    >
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
                    className={FIELD_CLASS}
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </form>
              </div>

              <div className="pf-card p-6 space-y-4">
                <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--pf-accent)]" />
                  Classes &amp; Streams ({(institution.classes || []).length})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {(institution.classes || []).map((cls) => (
                    <span
                      key={cls}
                      className="px-3 py-1.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] font-medium"
                    >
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
                    className={FIELD_CLASS}
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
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
            <div className="pf-card p-6 space-y-4">
              <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--pf-accent)]" />
                Institutional Staff &amp; Registrations ({staffAndStudents.length})
              </h2>

              {staffAndStudents.length === 0 ? (
                <p className="text-sm text-[var(--pf-muted)] py-4">
                  No staff or student accounts registered under this institution ID yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                        <th className="py-2 pr-4 font-medium">Name &amp; Email</th>
                        <th className="py-2 pr-4 font-medium">Role &amp; Level</th>
                        <th className="py-2 pr-4 font-medium">Department / Class</th>
                        <th className="py-2 pr-4 font-medium">Verification</th>
                        <th className="py-2 text-right font-medium">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--pf-border)]">
                      {staffAndStudents.map((member) => (
                        <tr key={member.uid}>
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-[var(--pf-ink)]">{member.displayName}</p>
                            <p className="text-xs text-[var(--pf-muted)]">{member.email}</p>
                          </td>
                          <td className="py-3.5 pr-4 text-xs">
                            <span className="font-medium text-[var(--pf-ink)] capitalize">
                              {member.role.replace('_', ' ')}
                            </span>
                            {member.role === 'teacher' && (
                              <div className="mt-1.5">
                                <select
                                  value={member.teacherLevel || 1}
                                  onChange={async (e) => {
                                    await updateInstitutionStaffMember({
                                      targetUid: member.uid,
                                      updates: {
                                        teacherLevel: Number(e.target.value) as TeacherLevel,
                                      },
                                    });
                                    await loadData();
                                    hapticSuccess();
                                  }}
                                  className="px-2.5 py-1.5 min-h-[38px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
                          <td className="py-3.5 pr-4 text-xs text-[var(--pf-muted)]">
                            {member.department ||
                              member.classGrade ||
                              member.assignedClass ||
                              'General'}
                          </td>
                          <td className="py-3.5 pr-4 text-xs">
                            <span
                              className={
                                member.verificationStatus === 'verified'
                                  ? 'text-[var(--pf-success)] font-semibold inline-flex items-center gap-1'
                                  : 'text-[var(--pf-warning)] font-semibold'
                              }
                            >
                              {member.verificationStatus === 'verified' && (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              {member.verificationStatus}
                            </span>
                          </td>
                          <td className="py-3.5 text-right">
                            {member.uid !== currentUser.uid && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus =
                                    member.verificationStatus === 'verified'
                                      ? 'pending'
                                      : 'verified';
                                  await updateInstitutionStaffMember({
                                    targetUid: member.uid,
                                    updates: {
                                      verificationStatus: nextStatus,
                                    },
                                  });
                                  await loadData();
                                  if (nextStatus === 'verified') {
                                    hapticSuccess();
                                  } else {
                                    hapticSelection();
                                  }
                                }}
                                className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl cursor-pointer ${
                                  member.verificationStatus === 'verified'
                                    ? 'text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]'
                                    : 'bg-[var(--pf-success)] text-white hover:opacity-90'
                                }`}
                              >
                                {member.verificationStatus === 'verified'
                                  ? 'Revoke Verify'
                                  : 'Verify Account'}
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
          <div className="pf-card p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[var(--pf-accent)]" />
                Institutional Student Records ({filteredStudents.length})
              </h2>
              {students.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Search learner or grade..."
                      className="pl-8 pr-3 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] w-52"
                    />
                  </div>
                  <select
                    value={studentCurriculum}
                    onChange={(e) => {
                      hapticSelection();
                      setStudentCurriculum(e.target.value);
                    }}
                    aria-label="Filter institution students by curriculum"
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
            {filteredStudents.length === 0 ? (
              <p className="text-sm text-[var(--pf-muted)] py-4">
                {students.length === 0
                  ? 'No student holistic profiles linked to this institution yet.'
                  : 'No institutional students match your filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                      <th className="py-2 pr-4 font-medium">Learner</th>
                      <th className="py-2 pr-4 font-medium">Grade &amp; Curriculum</th>
                      <th className="py-2 pr-4 font-medium">Attendance</th>
                      <th className="py-2 pr-4 font-medium">Consent</th>
                      <th className="py-2 text-right font-medium">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pf-border)]">
                    {filteredStudents.map((st) => (
                      <tr
                        key={st.id}
                        className="hover:bg-[var(--pf-surface-subtle)]/70 transition-colors"
                      >
                        <td className="py-3.5 pr-4">
                          <p className="font-medium text-[var(--pf-ink)]">{st.fullName}</p>
                          <p className="text-xs text-[var(--pf-muted)]">{st.learningStyle}</p>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[var(--pf-muted)]">
                          {st.gradeLevel} · {st.curriculum}
                        </td>
                        <td className="py-3.5 pr-4 font-mono tabular-nums text-xs text-[var(--pf-ink)]">
                          {st.attendanceRate ?? 96}%
                        </td>
                        <td className="py-3.5 pr-4 text-xs">
                          <span
                            className={
                              st.parentalConsentVerified
                                ? 'text-[var(--pf-success)] font-semibold'
                                : 'text-[var(--pf-warning)] font-semibold'
                            }
                          >
                            {st.parentalConsentVerified ? 'Verified' : 'Pending'}
                          </span>
                        </td>
                        <td className="py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              hapticNav();
                              onSelectStudent(st.id);
                            }}
                            className="px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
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

          {isVerifiedAdmin && (
            <ClassroomInstitutionalPanel currentUser={currentUser} mode="admin" />
          )}
        </>
      )}
    </div>
  );
};
