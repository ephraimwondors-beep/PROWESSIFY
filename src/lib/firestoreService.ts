import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  TEACHER_LEVEL_LABELS,
  TEACHER_LEVEL_PERMISSIONS,
  type AcademicRecord,
  type AccessibilityMode,
  type AccountStatus,
  type AiDevelopmentReport,
  type AuditLog,
  type CommunicationMessage,
  type CurriculumSystem,
  type DevelopmentGoal,
  type ExtracurricularActivity,
  type Institution,
  type InterventionFeedback,
  type LearningResource,
  type LearningStyleType,
  type PortfolioItem,
  type StudentProfile,
  type SupportedLanguage,
  type SystemConfig,
  type TeacherLevel,
  type UserAccount,
  type UserRole,
  type VerificationStatus,
} from '../types/prowessify';
import { BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function generateLinkCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `PRW-${suffix}`;
}

export function buildAuthorizedUids(student: StudentProfile): string[] {
  const set = new Set<string>([
    student.ownerUid,
    ...(student.linkedParentUids || []),
    ...(student.linkedTeacherUids || []),
  ]);
  return Array.from(set).slice(0, 20);
}

// --- Audit Logging ---
export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: params.actorUid,
      actorEmail: clip(params.actorEmail, 160),
      action: clip(params.action, 120),
      targetType: clip(params.targetType, 60),
      targetId: clip(params.targetId, 128),
      details: clip(params.details, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'auditLogs');
  }
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc')));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

// --- System Config (Private Developer Console) ---
export async function fetchDeveloperConfig(): Promise<SystemConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'developerSecurity'));
    if (!snap.exists()) return null;
    return snap.data() as SystemConfig;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'systemConfig/developerSecurity');
  }
}

export async function saveDeveloperConfig(patch: Partial<SystemConfig>): Promise<void> {
  try {
    await setDoc(
      doc(db, 'systemConfig', 'developerSecurity'),
      {
        ...patch,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'systemConfig/developerSecurity');
  }
}

export async function ensurePlatformOwnerAdminRecord(uid: string, email: string): Promise<void> {
  if (email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL) return;
  try {
    const ref = doc(db, 'admins', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email: clip(email, 160),
        grantedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
  }
}

// --- User Accounts & Registration ---
export async function fetchUserAccount(uid: string): Promise<UserAccount | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserAccount;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createPublicUserAccount(params: {
  uid: string;
  email: string;
  displayName: string;
  role: 'student' | 'parent' | 'teacher' | 'school_admin';
  institutionId?: string;
  institutionName?: string;
  teacherLevel?: TeacherLevel;
  phone?: string;
  country?: string;
  dateOfBirth?: string;
  educationalLevel?: string;
  classGrade?: string;
  studentIdNumber?: string;
  linkedStudentHint?: string;
  teachingSubjects?: string;
  qualifications?: string;
  adminPosition?: string;
  schoolRegistrationCode?: string;
  preferredLanguage?: SupportedLanguage;
  accessibilityMode?: AccessibilityMode;
}): Promise<UserAccount> {
  const path = `users/${params.uid}`;
  // Never allow platform_owner via public registration
  const safeRole = params.role;
  const verificationStatus: VerificationStatus =
    safeRole === 'student' || safeRole === 'parent' ? 'verified' : 'pending';

  const level: TeacherLevel | undefined =
    safeRole === 'teacher' ? params.teacherLevel || 1 : undefined;

  const permissions =
    safeRole === 'teacher' && level
      ? TEACHER_LEVEL_PERMISSIONS[level]
      : safeRole === 'school_admin'
        ? ['manage_student_registrations', 'manage_teacher_registrations', 'manage_institution_records', 'manage_classes_departments']
        : [];

  const payload = {
    uid: params.uid,
    email: clip(params.email, 160),
    displayName: clip(params.displayName || 'Prowessify User', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    role: safeRole,
    accountStatus: 'active' as AccountStatus,
    verificationStatus,
    institutionId: clip(params.institutionId || '', 128),
    institutionName: clip(params.institutionName || '', 140),
    ...(level ? { teacherLevel: level, teacherDesignation: TEACHER_LEVEL_LABELS[level] } : {}),
    permissions,
    phone: clip(params.phone || '', 40),
    country: clip(params.country || '', 80),
    dateOfBirth: clip(params.dateOfBirth || '', 20),
    educationalLevel: clip(params.educationalLevel || '', 60),
    classGrade: clip(params.classGrade || '', 60),
    studentIdNumber: clip(params.studentIdNumber || '', 60),
    linkedStudentHint: clip(params.linkedStudentHint || '', 120),
    teachingSubjects: clip(params.teachingSubjects || '', 200),
    qualifications: clip(params.qualifications || '', 200),
    adminPosition: clip(params.adminPosition || '', 80),
    schoolRegistrationCode: clip(params.schoolRegistrationCode || '', 80),
    preferredLanguage: params.preferredLanguage || 'en',
    accessibilityMode: params.accessibilityMode || 'standard',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: {
    displayName?: string;
    preferredLanguage?: SupportedLanguage;
    accessibilityMode?: AccessibilityMode;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    sanitized.displayName = clip(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  }
  if (updates.preferredLanguage !== undefined) {
    sanitized.preferredLanguage = updates.preferredLanguage;
  }
  if (updates.accessibilityMode !== undefined) {
    sanitized.accessibilityMode = updates.accessibilityMode;
  }
  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listAllUsersForDeveloper(): Promise<UserAccount[]> {
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => d.data() as UserAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listInstitutionUsers(institutionId: string): Promise<UserAccount[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('institutionId', '==', institutionId))
    );
    return snap.docs.map((d) => d.data() as UserAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users?institutionId=${institutionId}`);
  }
}

export async function updateInstitutionStaffMember(params: {
  actor: UserAccount;
  targetUid: string;
  updates: {
    verificationStatus?: VerificationStatus;
    teacherLevel?: TeacherLevel;
    department?: string;
    assignedClass?: string;
    permissions?: string[];
  };
}): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (params.updates.verificationStatus !== undefined) {
    clean.verificationStatus = params.updates.verificationStatus;
  }
  if (params.updates.teacherLevel !== undefined) {
    clean.teacherLevel = params.updates.teacherLevel;
    clean.teacherDesignation = TEACHER_LEVEL_LABELS[params.updates.teacherLevel];
    clean.permissions = TEACHER_LEVEL_PERMISSIONS[params.updates.teacherLevel];
  }
  if (params.updates.department !== undefined) {
    clean.department = clip(params.updates.department, 80);
  }
  if (params.updates.assignedClass !== undefined) {
    clean.assignedClass = clip(params.updates.assignedClass, 60);
  }
  if (params.updates.permissions !== undefined) {
    clean.permissions = params.updates.permissions.slice(0, 25);
  }

  try {
    await updateDoc(doc(db, 'users', params.targetUid), clean);
    await recordAuditLog({
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      action: 'INSTITUTION_STAFF_UPDATE',
      targetType: 'user',
      targetId: params.targetUid,
      details: JSON.stringify(params.updates),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

export async function developerUpdateUserAccount(params: {
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  updates: {
    role?: UserRole;
    accountStatus?: AccountStatus;
    verificationStatus?: VerificationStatus;
    teacherLevel?: TeacherLevel;
    institutionId?: string;
    institutionName?: string;
    permissions?: string[];
  };
}): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (params.updates.role !== undefined) clean.role = params.updates.role;
  if (params.updates.accountStatus !== undefined) clean.accountStatus = params.updates.accountStatus;
  if (params.updates.verificationStatus !== undefined)
    clean.verificationStatus = params.updates.verificationStatus;
  if (params.updates.teacherLevel !== undefined) {
    clean.teacherLevel = params.updates.teacherLevel;
    clean.teacherDesignation = TEACHER_LEVEL_LABELS[params.updates.teacherLevel];
    clean.permissions = params.updates.permissions ?? TEACHER_LEVEL_PERMISSIONS[params.updates.teacherLevel];
  } else if (params.updates.permissions !== undefined) {
    clean.permissions = params.updates.permissions.slice(0, 25);
  }
  if (params.updates.institutionId !== undefined)
    clean.institutionId = clip(params.updates.institutionId, 128);
  if (params.updates.institutionName !== undefined)
    clean.institutionName = clip(params.updates.institutionName, 140);

  try {
    await updateDoc(doc(db, 'users', params.targetUid), clean);
    await recordAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DEVELOPER_USER_UPDATE',
      targetType: 'user',
      targetId: params.targetUid,
      details: JSON.stringify(params.updates),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

// --- Institutions ---
export async function listInstitutions(): Promise<Institution[]> {
  try {
    const snap = await getDocs(collection(db, 'institutions'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Institution, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'institutions');
  }
}

export async function createInstitution(params: {
  name: string;
  type: Institution['type'];
  region: string;
  country?: string;
  schoolCode?: string;
  status?: Institution['status'];
  createdBy: string;
}): Promise<string> {
  try {
    const ref = await addDoc(collection(db, 'institutions'), {
      name: clip(params.name, 140),
      type: params.type,
      region: clip(params.region, 80),
      country: clip(params.country || 'Kenya', 80),
      schoolCode: clip(params.schoolCode || `SCH-${Math.floor(1000 + Math.random() * 9000)}`, 60),
      status: params.status || 'pending',
      departments: ['Mathematics & Sciences', 'Humanities & Languages', 'Technical & Innovation'],
      classes: ['Grade 10A', 'Grade 10B', 'Grade 11A'],
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'institutions');
  }
}

export async function updateInstitutionStructure(
  institutionId: string,
  updates: { departments?: string[]; classes?: string[]; name?: string; region?: string }
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.departments !== undefined) clean.departments = updates.departments.slice(0, 30);
  if (updates.classes !== undefined) clean.classes = updates.classes.slice(0, 40);
  if (updates.name !== undefined) clean.name = clip(updates.name, 140);
  if (updates.region !== undefined) clean.region = clip(updates.region, 80);
  try {
    await updateDoc(doc(db, 'institutions', institutionId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `institutions/${institutionId}`);
  }
}

export async function developerUpdateInstitutionStatus(params: {
  actorUid: string;
  actorEmail: string;
  institutionId: string;
  status: Institution['status'];
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'institutions', params.institutionId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `INSTITUTION_${params.status.toUpperCase()}`,
      targetType: 'institution',
      targetId: params.institutionId,
      details: `Set institution status to ${params.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `institutions/${params.institutionId}`);
  }
}

export async function deleteInstitution(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'institutions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `institutions/${id}`);
  }
}

// --- Student Profiles & Link Codes ---
export async function listAccessibleStudents(
  user: UserAccount,
  isPlatformOwner: boolean
): Promise<StudentProfile[]> {
  try {
    if (isPlatformOwner) {
      const snap = await getDocs(collection(db, 'students'));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentProfile, 'id'>) }));
    }

    const queries = [
      getDocs(query(collection(db, 'students'), where('ownerUid', '==', user.uid))),
      getDocs(query(collection(db, 'students'), where('linkedParentUids', 'array-contains', user.uid))),
      getDocs(query(collection(db, 'students'), where('linkedTeacherUids', 'array-contains', user.uid))),
    ];

    const isSchoolAuth =
      user.verificationStatus === 'verified' &&
      Boolean(user.institutionId) &&
      (user.role === 'school_admin' || (user.role === 'teacher' && (user.teacherLevel || 1) >= 4));

    if (isSchoolAuth && user.institutionId) {
      queries.push(
        getDocs(query(collection(db, 'students'), where('institutionId', '==', user.institutionId)))
      );
    }

    const snaps = await Promise.all(queries);
    const map = new Map<string, StudentProfile>();
    for (const snap of snaps) {
      for (const d of snap.docs) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<StudentProfile, 'id'>) });
      }
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }
}

export async function createStudentProfile(params: {
  ownerUid: string;
  fullName: string;
  gradeLevel: string;
  curriculum: CurriculumSystem;
  learningStyle: LearningStyleType;
  institutionId?: string;
  institutionName?: string;
  bio?: string;
  interests: string[];
  talents: string[];
  accessibilityNeeds?: string[];
  parentalConsentVerified?: boolean;
  linkedTeacherUids?: string[];
  linkedParentUids?: string[];
  cohortTag?: string;
}): Promise<string> {
  const linkCode = generateLinkCode();
  const payload = {
    ownerUid: params.ownerUid,
    fullName: clip(params.fullName, 100),
    gradeLevel: clip(params.gradeLevel, 40),
    curriculum: params.curriculum,
    learningStyle: params.learningStyle,
    institutionId: clip(params.institutionId || '', 128),
    institutionName: clip(params.institutionName || 'Independent Learner', 140),
    bio: clip(params.bio || '', BLUEPRINT_LIMITS.BIO_MAX),
    interests: params.interests.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX).map((s) => clip(s, 50)),
    talents: params.talents.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX).map((s) => clip(s, 50)),
    accessibilityNeeds: (params.accessibilityNeeds || []).slice(0, 8).map((s) => clip(s, 60)),
    parentalConsentVerified: Boolean(params.parentalConsentVerified),
    xpPoints: 100,
    streakDays: 1,
    earnedMilestones: ['profile-created'],
    linkCode,
    lastLinkCodeUsed: '',
    linkedParentUids: (params.linkedParentUids || []).slice(0, 6),
    linkedTeacherUids: (params.linkedTeacherUids || []).slice(0, 10),
    cohortTag: clip(params.cohortTag || 'Active Cohort', 40),
    attendanceRate: 96,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const studentRef = await addDoc(collection(db, 'students'), payload);
    await setDoc(doc(db, 'linkCodes', linkCode), {
      studentId: studentRef.id,
      ownerUid: params.ownerUid,
      studentName: payload.fullName,
      gradeLevel: payload.gradeLevel,
      createdAt: serverTimestamp(),
    });
    return studentRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'students');
  }
}

export async function updateStudentProfile(
  studentId: string,
  updates: Partial<
    Pick<
      StudentProfile,
      | 'fullName'
      | 'gradeLevel'
      | 'curriculum'
      | 'learningStyle'
      | 'institutionName'
      | 'bio'
      | 'interests'
      | 'talents'
      | 'accessibilityNeeds'
      | 'parentalConsentVerified'
      | 'xpPoints'
      | 'streakDays'
      | 'attendanceRate'
    >
  >
): Promise<void> {
  const path = `students/${studentId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.fullName !== undefined) clean.fullName = clip(updates.fullName, 100);
  if (updates.gradeLevel !== undefined) clean.gradeLevel = clip(updates.gradeLevel, 40);
  if (updates.curriculum !== undefined) clean.curriculum = updates.curriculum;
  if (updates.learningStyle !== undefined) clean.learningStyle = updates.learningStyle;
  if (updates.institutionName !== undefined) clean.institutionName = clip(updates.institutionName, 140);
  if (updates.bio !== undefined) clean.bio = clip(updates.bio, BLUEPRINT_LIMITS.BIO_MAX);
  if (updates.interests !== undefined)
    clean.interests = updates.interests.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX);
  if (updates.talents !== undefined)
    clean.talents = updates.talents.slice(0, BLUEPRINT_LIMITS.ARRAY_TAGS_MAX);
  if (updates.accessibilityNeeds !== undefined)
    clean.accessibilityNeeds = updates.accessibilityNeeds.slice(0, 8);
  if (updates.parentalConsentVerified !== undefined)
    clean.parentalConsentVerified = updates.parentalConsentVerified;
  if (updates.xpPoints !== undefined) clean.xpPoints = Math.min(100000, Math.max(0, updates.xpPoints));
  if (updates.streakDays !== undefined) clean.streakDays = Math.min(3650, Math.max(0, updates.streakDays));
  if (updates.attendanceRate !== undefined)
    clean.attendanceRate = Math.min(100, Math.max(0, updates.attendanceRate));

  try {
    await updateDoc(doc(db, 'students', studentId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function linkAccountToStudentByCode(params: {
  code: string;
  uid: string;
  linkAs: 'parent' | 'teacher';
}): Promise<string> {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!normalizedCode) throw new Error('Please enter a valid Student Link Code.');
  try {
    const codeSnap = await getDoc(doc(db, 'linkCodes', normalizedCode));
    if (!codeSnap.exists()) {
      throw new Error('Link Code not found. Double-check the code provided by the student.');
    }
    const { studentId } = codeSnap.data() as { studentId: string };
    const studentSnap = await getDoc(doc(db, 'students', studentId));
    if (!studentSnap.exists()) {
      throw new Error('Linked student profile no longer exists.');
    }
    const studentData = studentSnap.data() as StudentProfile;
    const field = params.linkAs === 'parent' ? 'linkedParentUids' : 'linkedTeacherUids';
    const currentList = studentData[field] || [];
    if (!currentList.includes(params.uid)) {
      const updatedList = [...currentList, params.uid];
      await updateDoc(doc(db, 'students', studentId), {
        [field]: updatedList,
        lastLinkCodeUsed: normalizedCode,
        updatedAt: serverTimestamp(),
      });

      const newAuthUids = Array.from(
        new Set([
          studentData.ownerUid,
          ...(params.linkAs === 'parent' ? updatedList : studentData.linkedParentUids || []),
          ...(params.linkAs === 'teacher' ? updatedList : studentData.linkedTeacherUids || []),
        ])
      ).slice(0, 20);

      try {
        const subcollections = [
          'academics',
          'extracurriculars',
          'goals',
          'portfolioItems',
          'messages',
          'feedback',
          'aiReports',
        ];
        const batch = writeBatch(db);
        let pendingUpdates = 0;
        for (const sub of subcollections) {
          const subSnap = await getDocs(
            query(collection(db, 'students', studentId, sub), where('studentOwnerUid', '==', studentData.ownerUid))
          );
          for (const docSnap of subSnap.docs) {
            const patch: Record<string, unknown> = { authorizedUids: newAuthUids };
            if (sub === 'academics' || sub === 'extracurriculars' || sub === 'goals') {
              patch.updatedAt = serverTimestamp();
            }
            batch.update(docSnap.ref, patch);
            pendingUpdates += 1;
          }
        }
        if (pendingUpdates > 0) await batch.commit();
      } catch {
        // Pre-existing subcollection records are synced automatically when the student owner or existing authorized collaborator opens the workspace.
      }
    }
    return studentData.fullName;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Link Code')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `linkCodes/${normalizedCode}`);
  }
}

export async function syncStudentSubcollectionAccess(
  student: StudentProfile,
  viewerUid: string
): Promise<void> {
  const expectedUids = buildAuthorizedUids(student);
  const subcollections = [
    'academics',
    'extracurriculars',
    'goals',
    'portfolioItems',
    'messages',
    'feedback',
    'aiReports',
  ];
  try {
    const batch = writeBatch(db);
    let dirty = 0;
    for (const sub of subcollections) {
      const q =
        student.ownerUid === viewerUid
          ? query(collection(db, 'students', student.id, sub), where('studentOwnerUid', '==', viewerUid))
          : query(collection(db, 'students', student.id, sub), where('authorizedUids', 'array-contains', viewerUid));
      const snap = await getDocs(q);
      for (const docSnap of snap.docs) {
        const existingAuth: string[] = (docSnap.data().authorizedUids as string[]) || [];
        const missing = expectedUids.some((u) => !existingAuth.includes(u));
        if (missing) {
          const patch: Record<string, unknown> = { authorizedUids: expectedUids };
          if (sub === 'academics' || sub === 'extracurriculars' || sub === 'goals') {
            patch.updatedAt = serverTimestamp();
          }
          batch.update(docSnap.ref, patch);
          dirty += 1;
        }
      }
    }
    if (dirty > 0) {
      await batch.commit();
    }
  } catch {
    // non-fatal background sync
  }
}

export async function toggleParentalConsent(studentId: string, verified: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', studentId), {
      parentalConsentVerified: verified,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
  }
}

function toTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

// --- Subcollection Loaders ---
export async function fetchStudentBundle(
  studentId: string,
  viewerUid: string,
  isPlatformOwner = false
): Promise<{
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  portfolioItems: PortfolioItem[];
  messages: CommunicationMessage[];
  feedback: InterventionFeedback[];
  aiReports: AiDevelopmentReport[];
}> {
  const buildSubQuery = (sub: string) =>
    isPlatformOwner
      ? collection(db, 'students', studentId, sub)
      : query(
          collection(db, 'students', studentId, sub),
          where('authorizedUids', 'array-contains', viewerUid)
        );

  const [acadSnap, extraSnap, goalsSnap, portSnap, msgSnap, fbSnap, aiSnap] = await Promise.all([
    getDocs(buildSubQuery('academics')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/academics`)
    ),
    getDocs(buildSubQuery('extracurriculars')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/extracurriculars`)
    ),
    getDocs(buildSubQuery('goals')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/goals`)
    ),
    getDocs(buildSubQuery('portfolioItems')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/portfolioItems`)
    ),
    getDocs(buildSubQuery('messages')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/messages`)
    ),
    getDocs(buildSubQuery('feedback')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/feedback`)
    ),
    getDocs(buildSubQuery('aiReports')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, `students/${studentId}/aiReports`)
    ),
  ]);

  const messages = msgSnap.docs
    .map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CommunicationMessage, 'id'>),
    }))
    .sort((a, b) => toTimestampMillis(a.createdAt) - toTimestampMillis(b.createdAt));

  return {
    academics: acadSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicRecord, 'id'>) })),
    extracurriculars: extraSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ExtracurricularActivity, 'id'>),
    })),
    goals: goalsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DevelopmentGoal, 'id'>) })),
    portfolioItems: portSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PortfolioItem, 'id'>),
    })),
    messages,
    feedback: fbSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InterventionFeedback, 'id'>),
    })),
    aiReports: aiSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AiDevelopmentReport, 'id'>),
    })),
  };
}

// --- Academic Records ---
export async function addAcademicRecord(
  student: StudentProfile,
  record: {
    subject: string;
    title: string;
    assessmentType: AcademicRecord['assessmentType'];
    curriculumSystem: CurriculumSystem;
    competencyBand: AcademicRecord['competencyBand'];
    score: number;
    maxScore: number;
    term: string;
    recordedAt: string;
    enteredByUid: string;
    enteredByRole: 'student' | 'teacher' | 'admin';
    verifiedByTeacher: boolean;
    teacherNotes: string;
  }
): Promise<string> {
  const path = `students/${student.id}/academics`;
  const maxScore = Math.max(1, Number(record.maxScore) || 100);
  const score = Math.max(0, Math.min(maxScore, Number(record.score) || 0));
  const percentage = Math.round((score / maxScore) * 1000) / 10;

  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'academics'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      subject: clip(record.subject, BLUEPRINT_LIMITS.SUBJECT_MAX),
      title: clip(record.title, BLUEPRINT_LIMITS.TITLE_MAX),
      assessmentType: record.assessmentType,
      curriculumSystem: record.curriculumSystem,
      competencyBand: record.competencyBand || 'Graded',
      score,
      maxScore,
      percentage,
      term: clip(record.term, BLUEPRINT_LIMITS.TERM_MAX),
      recordedAt: record.recordedAt,
      enteredByUid: record.enteredByUid,
      enteredByRole: record.enteredByRole,
      verifiedByTeacher: record.verifiedByTeacher,
      teacherNotes: clip(record.teacherNotes, BLUEPRINT_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function verifyAcademicRecord(
  studentId: string,
  recordId: string,
  teacherNotes: string,
  verified: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', studentId, 'academics', recordId), {
      verifiedByTeacher: verified,
      teacherNotes: clip(teacherNotes, BLUEPRINT_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}/academics/${recordId}`);
  }
}

export async function deleteAcademicRecord(studentId: string, recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', studentId, 'academics', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${studentId}/academics/${recordId}`);
  }
}

// --- Extracurriculars ---
export async function addExtracurricularActivity(
  student: StudentProfile,
  activity: {
    title: string;
    category: ExtracurricularActivity['category'];
    role: string;
    achievementLevel: ExtracurricularActivity['achievementLevel'];
    hoursPerWeek: number;
    consistencyScore: number;
    evidenceNote: string;
    evidenceUrl: string;
    dateAchieved: string;
    endorsedByTeacher: boolean;
    enteredByUid: string;
  }
): Promise<string> {
  const path = `students/${student.id}/extracurriculars`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'extracurriculars'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      title: clip(activity.title, BLUEPRINT_LIMITS.TITLE_MAX),
      category: activity.category,
      role: clip(activity.role, 80),
      achievementLevel: activity.achievementLevel,
      hoursPerWeek: Math.min(60, Math.max(0, Number(activity.hoursPerWeek) || 0)),
      consistencyScore: Math.min(10, Math.max(1, Number(activity.consistencyScore) || 5)),
      evidenceNote: clip(activity.evidenceNote, BLUEPRINT_LIMITS.EVIDENCE_NOTE_MAX),
      evidenceUrl: clip(activity.evidenceUrl, BLUEPRINT_LIMITS.URL_MAX),
      dateAchieved: activity.dateAchieved,
      endorsedByTeacher: activity.endorsedByTeacher,
      enteredByUid: activity.enteredByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function endorseExtracurricular(
  studentId: string,
  activityId: string,
  endorsed: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', studentId, 'extracurriculars', activityId), {
      endorsedByTeacher: endorsed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `students/${studentId}/extracurriculars/${activityId}`
    );
  }
}

export async function deleteExtracurricular(studentId: string, activityId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', studentId, 'extracurriculars', activityId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `students/${studentId}/extracurriculars/${activityId}`
    );
  }
}

// --- Development Goals ---
export async function addDevelopmentGoal(
  student: StudentProfile,
  goal: {
    title: string;
    dimension: DevelopmentGoal['dimension'];
    targetMetric: string;
    dueDate: string;
    ownerUid: string;
  }
): Promise<string> {
  const path = `students/${student.id}/goals`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'goals'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      title: clip(goal.title, BLUEPRINT_LIMITS.GOAL_TITLE_MAX),
      dimension: goal.dimension,
      targetMetric: clip(goal.targetMetric, 120),
      progress: 0,
      status: 'Active',
      dueDate: goal.dueDate,
      ownerUid: goal.ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGoalProgress(
  studentId: string,
  goalId: string,
  progress: number
): Promise<void> {
  const bounded = Math.min(100, Math.max(0, Math.round(progress)));
  try {
    await updateDoc(doc(db, 'students', studentId, 'goals', goalId), {
      progress: bounded,
      status: bounded >= 100 ? 'Completed' : 'Active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}/goals/${goalId}`);
  }
}

// --- Portfolio Items ---
export async function addPortfolioItem(
  student: StudentProfile,
  item: {
    title: string;
    itemType: PortfolioItem['itemType'];
    summary: string;
    skillsDemonstrated: string[];
    artifactUrl: string;
    issuedBy: string;
    dateCompleted: string;
    verifiedByInstitution: boolean;
    createdByUid: string;
  }
): Promise<string> {
  const path = `students/${student.id}/portfolioItems`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'portfolioItems'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      title: clip(item.title, BLUEPRINT_LIMITS.TITLE_MAX),
      itemType: item.itemType,
      summary: clip(item.summary, 800),
      skillsDemonstrated: item.skillsDemonstrated.slice(0, 8).map((s) => clip(s, 40)),
      artifactUrl: clip(item.artifactUrl, BLUEPRINT_LIMITS.URL_MAX),
      issuedBy: clip(item.issuedBy, 120),
      dateCompleted: item.dateCompleted,
      verifiedByInstitution: item.verifiedByInstitution,
      createdByUid: item.createdByUid,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Communication Messages & Intervention Feedback ---
export async function sendCommunicationMessage(
  student: StudentProfile,
  msg: {
    senderUid: string;
    senderName: string;
    senderRole: UserRole;
    topic: string;
    body: string;
  }
): Promise<string> {
  const path = `students/${student.id}/messages`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'messages'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      senderUid: msg.senderUid,
      senderName: clip(msg.senderName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      senderRole: msg.senderRole,
      topic: clip(msg.topic, BLUEPRINT_LIMITS.TITLE_MAX),
      body: clip(msg.body, BLUEPRINT_LIMITS.MESSAGE_BODY_MAX),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function addInterventionFeedback(
  student: StudentProfile,
  fb: {
    authorUid: string;
    authorName: string;
    authorRole: UserRole;
    interventionTitle: string;
    effectivenessRating: number;
    outcomeSummary: string;
  }
): Promise<string> {
  const path = `students/${student.id}/feedback`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'feedback'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      authorUid: fb.authorUid,
      authorName: clip(fb.authorName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      authorRole: fb.authorRole,
      interventionTitle: clip(fb.interventionTitle, 140),
      effectivenessRating: Math.min(5, Math.max(1, Math.round(fb.effectivenessRating))),
      outcomeSummary: clip(fb.outcomeSummary, BLUEPRINT_LIMITS.FEEDBACK_SUMMARY_MAX),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Save AI Development Report ---
export async function saveAiReport(
  student: StudentProfile,
  report: Omit<AiDevelopmentReport, 'id' | 'studentId' | 'studentOwnerUid' | 'authorizedUids' | 'createdAt'>
): Promise<string> {
  const path = `students/${student.id}/aiReports`;
  try {
    const ref = await addDoc(collection(db, 'students', student.id, 'aiReports'), {
      studentId: student.id,
      studentOwnerUid: student.ownerUid,
      authorizedUids: buildAuthorizedUids(student),
      generatedByUid: report.generatedByUid,
      audience: report.audience,
      overallPotentialIndex: Math.min(100, Math.max(0, Math.round(report.overallPotentialIndex))),
      academicIndex: Math.min(100, Math.max(0, Math.round(report.academicIndex))),
      practicalCreativeIndex: Math.min(100, Math.max(0, Math.round(report.practicalCreativeIndex))),
      leadershipSocialIndex: Math.min(100, Math.max(0, Math.round(report.leadershipSocialIndex))),
      consistencyIndex: Math.min(100, Math.max(0, Math.round(report.consistencyIndex))),
      learningStyleInsight: clip(report.learningStyleInsight, 600),
      executiveSummary: clip(report.executiveSummary, 2000),
      learningPatterns: (report.learningPatterns || []).slice(0, 8).map((s) => clip(s, 280)),
      recurringWeaknesses: (report.recurringWeaknesses || []).slice(0, 8).map((s) => clip(s, 280)),
      anomaliesDetected: (report.anomaliesDetected || []).slice(0, 6).map((s) => clip(s, 280)),
      predictedDifficulties: (report.predictedDifficulties || []).slice(0, 6).map((s) => clip(s, 280)),
      hiddenStrengths: (report.hiddenStrengths || []).slice(0, 8).map((s) => clip(s, 280)),
      personalizedStrategies: (report.personalizedStrategies || []).slice(0, 8).map((s) => clip(s, 300)),
      recommendedCareers: (report.recommendedCareers || []).slice(0, 6).map((s) => clip(s, 200)),
      parentTeacherGuidance: clip(report.parentTeacherGuidance, 1500),
      advisoryDisclaimer: clip(
        report.advisoryDisclaimer ||
          'AI analyses are advisory recommendations designed to support human mentors and should not be treated as definitive judgments.',
        400
      ),
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Educational Resource Library ---
export async function listLearningResources(): Promise<LearningResource[]> {
  try {
    const snap = await getDocs(collection(db, 'resources'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LearningResource, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'resources');
  }
}

export async function addLearningResource(resItem: {
  title: string;
  subject: string;
  curriculum: LearningResource['curriculum'];
  resourceType: LearningResource['resourceType'];
  gradeBand: string;
  summary: string;
  contentMarkdown: string;
  offlineReady: boolean;
  createdByUid: string;
}): Promise<string> {
  try {
    const ref = await addDoc(collection(db, 'resources'), {
      title: clip(resItem.title, 140),
      subject: clip(resItem.subject, 60),
      curriculum: resItem.curriculum,
      resourceType: resItem.resourceType,
      gradeBand: clip(resItem.gradeBand, 40),
      summary: clip(resItem.summary, BLUEPRINT_LIMITS.RESOURCE_SUMMARY_MAX),
      contentMarkdown: clip(resItem.contentMarkdown, BLUEPRINT_LIMITS.RESOURCE_CONTENT_MAX),
      offlineReady: resItem.offlineReady,
      createdByUid: resItem.createdByUid,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'resources');
  }
}

// --- Sample Cohort & Resource Seeder ---
export async function seedSampleCohort(
  uid: string,
  displayName: string,
  institutionId?: string,
  institutionName?: string
): Promise<void> {
  const instName = institutionName || 'Rift Valley STEM Academy';
  const studentAId = await createStudentProfile({
    ownerUid: uid,
    fullName: 'Amara Kamau (Profile A)',
    gradeLevel: 'Grade 10 / Form 2',
    curriculum: 'CBC',
    learningStyle: 'Analytical-Sequential',
    institutionId: institutionId || '',
    institutionName: instName,
    bio: 'Strong theoretical test-taker excelling in structured written examinations; building hands-on prototyping and creative leadership confidence.',
    interests: ['Pure Mathematics', 'Biochemistry', 'Chess'],
    talents: ['Exam Precision', 'Structured Note Synthesis'],
    accessibilityNeeds: [],
    parentalConsentVerified: true,
    linkedTeacherUids: [uid],
    cohortTag: 'Blueprint Comparison A',
  });

  const studentBId = await createStudentProfile({
    ownerUid: uid,
    fullName: 'Marcus Osei (Profile B)',
    gradeLevel: 'Grade 10 / Form 2',
    curriculum: '8-4-4',
    learningStyle: 'Kinesthetic-Practical',
    institutionId: institutionId || '',
    institutionName: instName,
    bio: 'Hands-on systems builder and Robotics Captain who leads community solar repair workshops and thrives in lab practicals despite timed written test anxiety.',
    interests: ['Mechatronics', 'Renewable Energy', 'Debate & Leadership'],
    talents: ['Systems Problem-Solving', 'Team Leadership', 'Hardware Prototyping'],
    accessibilityNeeds: ['Extended Exam Reading Time'],
    parentalConsentVerified: true,
    linkedTeacherUids: [uid],
    cohortTag: 'Blueprint Comparison B',
  });

  const snapA = await getDoc(doc(db, 'students', studentAId));
  const profileA = { id: studentAId, ...(snapA.data() as Omit<StudentProfile, 'id'>) };
  const snapB = await getDoc(doc(db, 'students', studentBId));
  const profileB = { id: studentBId, ...(snapB.data() as Omit<StudentProfile, 'id'>) };

  const acadA = [
    { subject: 'Mathematics', title: 'Term 1 Algebra & Calculus Exam', type: 'Exam' as const, score: 88, term: '2026 Term 1', date: '2026-03-15', band: 'Exceeding Expectations' as const },
    { subject: 'Chemistry', title: 'Stoichiometry Written Paper', type: 'Exam' as const, score: 86, term: '2026 Term 1', date: '2026-03-22', band: 'Exceeding Expectations' as const },
    { subject: 'English Literature', title: 'Analytical Essay Assessment', type: 'Assignment' as const, score: 84, term: '2026 Term 2', date: '2026-06-10', band: 'Exceeding Expectations' as const },
    { subject: 'Design & Technology', title: 'Open-Ended Prototype Studio', type: 'Project' as const, score: 62, term: '2026 Term 2', date: '2026-07-04', band: 'Approaching Expectations' as const },
  ];
  for (const r of acadA) {
    await addAcademicRecord(profileA, {
      subject: r.subject,
      title: r.title,
      assessmentType: r.type,
      curriculumSystem: 'CBC',
      competencyBand: r.band,
      score: r.score,
      maxScore: 100,
      term: r.term,
      recordedAt: r.date,
      enteredByUid: uid,
      enteredByRole: 'teacher',
      verifiedByTeacher: true,
      teacherNotes: 'Verified assessment record.',
    });
  }

  await addExtracurricularActivity(profileA, {
    title: 'Academic Chess Society',
    category: 'Clubs & Societies',
    role: 'Member',
    achievementLevel: 'Participation',
    hoursPerWeek: 2,
    consistencyScore: 6,
    evidenceNote: 'Attends weekly tactical study sessions.',
    evidenceUrl: '',
    dateAchieved: '2026-05-12',
    endorsedByTeacher: true,
    enteredByUid: uid,
  });

  const acadB = [
    { subject: 'Mathematics', title: 'Timed Mid-Term Written Exam', type: 'Exam' as const, score: 64, term: '2026 Term 1', date: '2026-03-14', band: 'Meeting Expectations' as const },
    { subject: 'Physics', title: 'Kinematics Theory Paper', type: 'Exam' as const, score: 67, term: '2026 Term 1', date: '2026-03-21', band: 'Meeting Expectations' as const },
    { subject: 'Physics', title: 'Term 2 Circuit Troubleshooting Lab', type: 'Lab Practical' as const, score: 94, term: '2026 Term 2', date: '2026-06-15', band: 'Exceeding Expectations' as const },
    { subject: 'History & Civics', title: 'Term 2 Written Paper (Timed)', type: 'Exam' as const, score: 54, term: '2026 Term 2', date: '2026-07-02', band: 'Approaching Expectations' as const },
  ];
  for (const r of acadB) {
    await addAcademicRecord(profileB, {
      subject: r.subject,
      title: r.title,
      assessmentType: r.type,
      curriculumSystem: '8-4-4',
      competencyBand: r.band,
      score: r.score,
      maxScore: 100,
      term: r.term,
      recordedAt: r.date,
      enteredByUid: uid,
      enteredByRole: 'teacher',
      verifiedByTeacher: true,
      teacherNotes:
        r.type === 'Lab Practical'
          ? 'Exceptional hands-on diagnostic speed and circuit mastery.'
          : 'Strong conceptual grasp; loses marks on timed written pacing.',
    });
  }

  await addExtracurricularActivity(profileB, {
    title: 'Regional Robotics & Autonomous Rover Challenge',
    category: 'STEM & Competitions',
    role: 'Lead Engineer & Team Captain',
    achievementLevel: 'Regional Finalist',
    hoursPerWeek: 8,
    consistencyScore: 10,
    evidenceNote: 'Designed solar-assisted sensor array and led a 6-student team to 2nd place regionally.',
    evidenceUrl: '',
    dateAchieved: '2026-06-20',
    endorsedByTeacher: true,
    enteredByUid: uid,
  });

  await addExtracurricularActivity(profileB, {
    title: 'Community Solar Lantern Repair Clinic',
    category: 'Leadership',
    role: 'Founder & Peer Mentor',
    achievementLevel: 'School Recognition',
    hoursPerWeek: 4,
    consistencyScore: 9,
    evidenceNote: 'Trained 14 younger students in soldering and battery safety.',
    evidenceUrl: '',
    dateAchieved: '2026-08-11',
    endorsedByTeacher: true,
    enteredByUid: uid,
  });

  await addPortfolioItem(profileB, {
    title: 'Low-Cost Solar Micro-Grid Controller Prototype',
    itemType: 'Project',
    summary: 'Arduino-based load balancer reducing battery degradation in rural classroom lighting kits.',
    skillsDemonstrated: ['Embedded Systems', 'Circuit Design', 'Technical Leadership'],
    artifactUrl: '',
    issuedBy: instName,
    dateCompleted: '2026-07-18',
    verifiedByInstitution: true,
    createdByUid: uid,
  });

  await addDevelopmentGoal(profileB, {
    title: 'Improve timed written exam pacing in History & Physics theory',
    dimension: 'Academic Mastery',
    targetMetric: 'Reach 75%+ on timed Term 3 theory papers',
    dueDate: '2026-12-10',
    ownerUid: uid,
  });

  await addInterventionFeedback(profileB, {
    authorUid: uid,
    authorName: displayName || 'Educator',
    authorRole: 'teacher',
    interventionTitle: '20-minute structured outline drill before timed essays',
    effectivenessRating: 4,
    outcomeSummary: 'Helped structure arguments faster during mock sessions; continue practice weekly.',
  });

  const existingResources = await listLearningResources();
  if (existingResources.length === 0) {
    const sampleResources: Omit<LearningResource, 'id' | 'createdAt'>[] = [
      {
        title: 'CBC Grade 10 Integrated Science: Competency Rubric & Lab Guide',
        subject: 'Physics & Applied Science',
        curriculum: 'CBC',
        resourceType: 'Study Notes',
        gradeBand: 'Grade 10',
        summary: 'Structured guide connecting inquiry-based practicals with CBC competency bands.',
        contentMarkdown:
          '### Key Competency Objectives\n1. Formulate testable hypotheses from real community observations.\n2. Document experimental variables, error margins, and safety checks.\n3. Translate findings into a practical prototype or community presentation.',
        offlineReady: true,
        createdByUid: uid,
      },
      {
        title: '8-4-4 Physics & Mathematics Timed Paper Pacing Past Paper Set',
        subject: 'Mathematics',
        curriculum: '8-4-4',
        resourceType: 'Past Paper',
        gradeBand: 'Form 2 - Form 4',
        summary: 'Annotated Section A & B revision problems with time-budget checkpoints for kinesthetic learners.',
        contentMarkdown:
          '### Pacing Strategy\n- Spend max 40 minutes on Section A short-response items.\n- Sketch physical diagrams before writing algebraic equations in Section B.\n- Reserve 10 minutes for unit verification.',
        offlineReady: true,
        createdByUid: uid,
      },
      {
        title: 'Creative Problem-Solving & Design Thinking Studio Workbook',
        subject: 'Design & Innovation',
        curriculum: 'General',
        resourceType: 'Practice Set',
        gradeBand: 'Secondary',
        summary: 'Open-ended challenges for strong exam-takers seeking practical creative fluency.',
        contentMarkdown:
          '### Studio Exercise\nTake a textbook formula you scored 90%+ on and build a 3-step physical or community use-case where constraints force an imperfect trade-off.',
        offlineReady: true,
        createdByUid: uid,
      },
    ];
    for (const resItem of sampleResources) {
      await addLearningResource(resItem);
    }
  }
}
