import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  LayoutDashboard,
  LogOut,
  MailCheck,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { DeveloperConsoleApp } from './components/DeveloperConsoleApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParentPortalView, TeacherPortalView } from './components/ParentTeacherPortals';
import { PublicAuthView, type PublicRegistrationPayload } from './components/PublicAuthView';
import { ResourceLibraryView } from './components/ResourceLibraryView';
import { SchoolAdminPortalView } from './components/SchoolAdminPortalView';
import { StudentWorkspace } from './components/StudentWorkspace';
import { t } from './i18n/translations';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from './lib/firebase';
import {
  createInstitution,
  createPublicUserAccount,
  createStudentProfile,
  fetchUserAccount,
  linkAccountToStudentByCode,
  listAccessibleStudents,
  listInstitutions,
  listLearningResources,
  updateUserPreferences,
} from './lib/firestoreService';
import type {
  AccessibilityMode,
  LearningResource,
  StudentProfile,
  SupportedLanguage,
  UserAccount,
} from './types/prowessify';

const PENDING_REG_KEY = 'prowessify_pending_reg_v1';

type AppSurface = 'public' | 'developer';
type PublicView = 'portal' | 'student_studio' | 'library';

function getInitialSurface(): AppSurface {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/developer')) {
    return 'developer';
  }
  return 'public';
}

function getFriendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in must be enabled in the Firebase Console (Authentication → Sign-in method → Email/Password) for project essential-computing-pmn89, or continue with Google Sign-In.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please switch to Log In.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Authentication popup was closed before completing sign-in.';
  }
  return err instanceof Error ? err.message : 'Authentication failed.';
}

async function provisionPublicProfile(
  uid: string,
  resolvedEmail: string,
  payload: PublicRegistrationPayload
): Promise<UserAccount> {
  let resolvedInstitutionId = payload.institutionId || '';
  let resolvedInstitutionName = payload.institutionName || '';

  if (payload.category === 'school_admin') {
    resolvedInstitutionId = await createInstitution({
      name: payload.institutionName || 'Registered School',
      type: 'Secondary',
      region: payload.country || 'Kenya',
      country: payload.country || 'Kenya',
      schoolCode: payload.schoolRegistrationCode,
      status: 'pending',
      createdBy: uid,
    });
  } else if (!resolvedInstitutionId && resolvedInstitutionName.trim()) {
    try {
      const existingInsts = await listInstitutions();
      const match = existingInsts.find(
        (i) => i.name.toLowerCase() === resolvedInstitutionName.trim().toLowerCase()
      );
      if (match) {
        resolvedInstitutionId = match.id;
        resolvedInstitutionName = match.name;
      }
    } catch {
      // ignore lookup failure
    }
  }

  const account = await createPublicUserAccount({
    uid,
    email: resolvedEmail,
    displayName: payload.displayName,
    role: payload.category,
    institutionId: resolvedInstitutionId,
    institutionName: resolvedInstitutionName,
    teacherLevel: payload.teacherLevel,
    phone: payload.phone,
    country: payload.country,
    dateOfBirth: payload.dateOfBirth,
    educationalLevel: payload.educationalLevel,
    classGrade: payload.classGrade,
    studentIdNumber: payload.studentIdNumber,
    linkedStudentHint: payload.linkedStudentHint,
    teachingSubjects: payload.teachingSubjects,
    qualifications: payload.qualifications,
    adminPosition: payload.adminPosition,
    schoolRegistrationCode: payload.schoolRegistrationCode,
    preferredLanguage: payload.language,
    accessibilityMode: payload.accessibilityMode,
  });

  if (payload.category === 'student') {
    await createStudentProfile({
      ownerUid: uid,
      fullName: payload.displayName,
      gradeLevel: payload.classGrade || 'Grade 10',
      curriculum: payload.curriculum || 'CBC',
      learningStyle: payload.learningStyle || 'Visual-Spatial',
      institutionId: resolvedInstitutionId,
      institutionName: resolvedInstitutionName || 'Independent Learner',
      interests: ['Core Academics'],
      talents: ['Critical Thinking'],
      parentalConsentVerified: false,
    });
  } else if (payload.category === 'parent' && payload.linkCode?.trim()) {
    try {
      await linkAccountToStudentByCode({
        code: payload.linkCode,
        uid,
        linkAs: 'parent',
      });
    } catch {
      // Parent can retry linking in Parent Portal if code was mistyped
    }
  }

  return account;
}

function ProwessifyAppInner() {
  const [surface, setSurface] = useState<AppSurface>(getInitialSurface);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [publicView, setPublicView] = useState<PublicView>('portal');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  // URL navigation sync between / and /developer
  const navigateSurface = (target: AppSurface) => {
    setSurface(target);
    const targetPath = target === 'developer' ? '/developer' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  useEffect(() => {
    const onPopState = () => setSurface(getInitialSurface());
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Accessibility mode application on document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('a11y-high-contrast', 'a11y-dyslexia');
    if (userAccount?.accessibilityMode === 'high-contrast') {
      root.classList.add('a11y-high-contrast');
    } else if (userAccount?.accessibilityMode === 'dyslexia-friendly') {
      root.classList.add('a11y-dyslexia');
    }
  }, [userAccount?.accessibilityMode]);

  const loadWorkspaceData = async (account: UserAccount) => {
    const isOwner =
      account.role === 'platform_owner' ||
      account.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
    const [accessible, resList] = await Promise.all([
      listAccessibleStudents(account, isOwner),
      listLearningResources().catch(() => []),
    ]);
    setStudents(accessible);
    setResources(resList);
    if (accessible.length > 0) {
      setSelectedStudentId((prev) =>
        prev && accessible.some((s) => s.id === prev) ? prev : accessible[0].id
      );
    } else {
      setSelectedStudentId('');
    }
  };

  // Auth State Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUserAccount(null);
        setStudents([]);
        setSelectedStudentId('');
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setAuthReady(true);
        return;
      }

      try {
        let acct = await fetchUserAccount(fbUser.uid);

        // If pending registration was queued before email verification, provision now
        if (!acct) {
          const pendingRaw = localStorage.getItem(PENDING_REG_KEY);
          if (pendingRaw) {
            const parsed = JSON.parse(pendingRaw) as {
              uid: string;
              payload: PublicRegistrationPayload;
            };
            if (parsed.uid === fbUser.uid) {
              acct = await provisionPublicProfile(
                fbUser.uid,
                fbUser.email || parsed.payload.email,
                parsed.payload
              );
              localStorage.removeItem(PENDING_REG_KEY);
            }
          }
        }

        if (acct) {
          setUserAccount(acct);
          setPublicView(acct.role === 'student' ? 'student_studio' : 'portal');
          await loadWorkspaceData(acct);
        } else {
          setUserAccount(null);
        }
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load account profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const handlePublicLoginGoogle = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const acct = await fetchUserAccount(cred.user.uid);
      if (!acct) {
        if (cred.user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
          navigateSurface('developer');
          return;
        }
        await signOut(auth);
        setAuthError(
          'No registered Prowessify profile found for this Google account. Please click "Create an Account" first to select your role.'
        );
        return;
      }
      setUserAccount(acct);
      setPublicView(acct.role === 'student' ? 'student_studio' : 'portal');
      await loadWorkspaceData(acct);
    } catch (err: unknown) {
      setAuthError(getFriendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePublicLoginEmail = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        return;
      }
      let acct = await fetchUserAccount(cred.user.uid);
      if (!acct) {
        const pendingRaw = localStorage.getItem(PENDING_REG_KEY);
        if (pendingRaw) {
          const parsed = JSON.parse(pendingRaw) as {
            uid: string;
            payload: PublicRegistrationPayload;
          };
          if (parsed.uid === cred.user.uid) {
            acct = await provisionPublicProfile(
              cred.user.uid,
              cred.user.email || parsed.payload.email,
              parsed.payload
            );
            localStorage.removeItem(PENDING_REG_KEY);
          }
        }
      }
      if (!acct) {
        setAuthError('Account profile not initialized. Please complete registration.');
        return;
      }
      setUserAccount(acct);
      setPublicView(acct.role === 'student' ? 'student_studio' : 'portal');
      await loadWorkspaceData(acct);
    } catch (err: unknown) {
      setAuthError(getFriendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: unknown) {
      const msg = getFriendlyAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handlePublicRegister = async (payload: PublicRegistrationPayload) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      let fbUser: User;
      if (payload.authMethod === 'google') {
        const cred = await signInWithPopup(auth, googleProvider);
        fbUser = cred.user;
      } else {
        if (!payload.password || payload.password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email.trim(),
          payload.password
        );
        fbUser = cred.user;
        if (!fbUser.emailVerified) {
          const { password: _omitted, ...safePayload } = payload;
          localStorage.setItem(
            PENDING_REG_KEY,
            JSON.stringify({ uid: fbUser.uid, payload: safePayload })
          );
          await sendEmailVerification(fbUser);
          return;
        }
      }

      const existing = await fetchUserAccount(fbUser.uid);
      if (existing) {
        setUserAccount(existing);
        setPublicView(existing.role === 'student' ? 'student_studio' : 'portal');
        await loadWorkspaceData(existing);
        return;
      }

      const account = await provisionPublicProfile(
        fbUser.uid,
        fbUser.email || payload.email,
        payload
      );
      setUserAccount(account);
      setPublicView(account.role === 'student' ? 'student_studio' : 'portal');
      await loadWorkspaceData(account);
    } catch (err: unknown) {
      setAuthError(getFriendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    localStorage.removeItem(PENDING_REG_KEY);
    await signOut(auth);
    setUserAccount(null);
    setStudents([]);
    setSelectedStudentId('');
  };

  // --- PART 2: PRIVATE DEVELOPER CONSOLE APPLICATION (/developer) ---
  if (surface === 'developer') {
    return (
      <ErrorBoundary>
        <DeveloperConsoleApp
          firebaseUser={firebaseUser}
          onSignInDeveloperGoogle={async () => {
            await signInWithPopup(auth, googleProvider);
          }}
          onSignOut={handleSignOut}
          onReturnToPublicApp={() => navigateSurface('public')}
        />
      </ErrorBoundary>
    );
  }

  // --- PART 1: PUBLIC APPLICATION LOADING STATE ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Initializing Prowessify...
      </div>
    );
  }

  // --- Email Verification Gate (when email/password account not yet verified) ---
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
            <MailCheck className="w-8 h-8 text-blue-700" />
            <h1 className="text-xl font-bold text-slate-900">Verify Your Email Address</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              We sent a verification link to <span className="font-semibold">{firebaseUser.email}</span>. Open your inbox, click the verification link, and then refresh your verification status below.
            </p>
            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {authError}
              </div>
            )}
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  setAuthError(null);
                  await firebaseUser.reload();
                  if (!auth.currentUser?.emailVerified) {
                    setAuthError('Email is still marked unverified. Please click the link in your inbox first.');
                    return;
                  }
                  await auth.currentUser.getIdToken(true);
                  let acct = await fetchUserAccount(auth.currentUser.uid);
                  if (!acct) {
                    const pendingRaw = localStorage.getItem(PENDING_REG_KEY);
                    if (pendingRaw) {
                      const parsed = JSON.parse(pendingRaw) as {
                        uid: string;
                        payload: PublicRegistrationPayload;
                      };
                      acct = await provisionPublicProfile(
                        auth.currentUser.uid,
                        auth.currentUser.email || parsed.payload.email,
                        parsed.payload
                      );
                      localStorage.removeItem(PENDING_REG_KEY);
                    }
                  }
                  if (acct) {
                    setUserAccount(acct);
                    setPublicView(acct.role === 'student' ? 'student_studio' : 'portal');
                    await loadWorkspaceData(acct);
                  }
                }}
                className="w-full py-2.5 px-4 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                I Have Verified My Email
              </button>
              <button
                type="button"
                onClick={() => sendEmailVerification(firebaseUser)}
                className="w-full py-2 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Resend Verification Link
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  // --- Public Entry / Registration / Login ---
  if (!firebaseUser || !userAccount) {
    return (
      <ErrorBoundary>
        <PublicAuthView
          onLoginWithGoogle={handlePublicLoginGoogle}
          onLoginWithEmail={handlePublicLoginEmail}
          onResetPassword={handleResetPassword}
          onRegister={handlePublicRegister}
          authError={authError}
          busy={authBusy}
          onNavigateDeveloper={() => navigateSurface('developer')}
        />
      </ErrorBoundary>
    );
  }

  // --- Suspended Account Lock ---
  if (userAccount.accountStatus === 'suspended') {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-8 space-y-4">
            <ShieldAlert className="w-8 h-8 text-red-600" />
            <h1 className="text-xl font-bold text-slate-900">Account Suspended</h1>
            <p className="text-sm text-slate-600">
              This Prowessify account ({userAccount.email}) has been suspended by platform governance. Contact your institution administrator or platform owner for review.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  const language: SupportedLanguage = userAccount.preferredLanguage || 'en';
  const selectedStudent = students.find((s) => s.id === selectedStudentId) || students[0] || null;

  const roleLabel =
    userAccount.role === 'teacher' && userAccount.teacherLevel
      ? `Teacher · L${userAccount.teacherLevel}`
      : userAccount.role.replace('_', ' ');

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        {/* 3-Zone Public Workspace Top Bar */}
        <header className="w-full border-b border-slate-200 bg-white no-print">
          <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
            {/* Left: Brand + Role */}
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
                Prowessify
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs font-medium text-blue-700 capitalize whitespace-nowrap">
                {roleLabel}
              </span>
            </div>

            {/* Center: Workspace Nav */}
            <nav className="flex items-center gap-1 overflow-x-auto">
              {userAccount.role !== 'student' && (
                <button
                  type="button"
                  onClick={() => setPublicView('portal')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'portal'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  {t(language, 'navPortal')}
                </button>
              )}
              {(userAccount.role === 'student' || selectedStudent) && (
                <button
                  type="button"
                  onClick={() => setPublicView('student_studio')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'student_studio'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t(language, 'navDashboard')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPublicView('library')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  publicView === 'library'
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {t(language, 'navLibrary')}
              </button>
            </nav>

            {/* Right: Language, Accessibility & Sign Out */}
            <div className="flex items-center gap-2.5 shrink-0">
              <select
                aria-label="Language"
                value={language}
                onChange={async (e) => {
                  const nextLang = e.target.value as SupportedLanguage;
                  setUserAccount({ ...userAccount, preferredLanguage: nextLang });
                  await updateUserPreferences(userAccount.uid, { preferredLanguage: nextLang });
                }}
                className="hidden sm:block px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="en">EN</option>
                <option value="sw">SW</option>
                <option value="fr">FR</option>
              </select>

              <select
                aria-label="Accessibility Mode"
                value={userAccount.accessibilityMode || 'standard'}
                onChange={async (e) => {
                  const nextMode = e.target.value as AccessibilityMode;
                  setUserAccount({ ...userAccount, accessibilityMode: nextMode });
                  await updateUserPreferences(userAccount.uid, { accessibilityMode: nextMode });
                }}
                className="hidden md:block px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="standard">Standard View</option>
                <option value="dyslexia-friendly">Dyslexia Font</option>
                <option value="high-contrast">High Contrast</option>
              </select>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t(language, 'signOut')}
              </button>
            </div>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-center gap-2 no-print">
            <WifiOff className="w-3.5 h-3.5" />
            <span>{t(language, 'offlineBanner')}</span>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
          {/* Resource Library View */}
          {publicView === 'library' && (
            <ResourceLibraryView
              resources={resources}
              userUid={userAccount.uid}
              userRole={userAccount.role}
              isOffline={isOffline}
              onRefresh={async () => {
                const resList = await listLearningResources();
                setResources(resList);
              }}
            />
          )}

          {/* Student Studio View (Student owner or Parent/Teacher/Admin inspecting a student) */}
          {publicView === 'student_studio' && (
            <div className="space-y-4">
              {userAccount.role !== 'student' && (
                <div className="flex items-center justify-between gap-4 no-print">
                  <button
                    type="button"
                    onClick={() => setPublicView('portal')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to {roleLabel} Portal
                  </button>

                  {students.length > 1 && (
                    <select
                      value={selectedStudent?.id || ''}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} ({s.gradeLevel})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {selectedStudent ? (
                <StudentWorkspace
                  student={selectedStudent}
                  currentUser={userAccount}
                  language={language}
                  onRefreshStudents={() => loadWorkspaceData(userAccount)}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
                  <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
                  <h2 className="text-lg font-bold text-slate-900">Initialize Your Student Profile</h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Your learner profile record has not been created yet. Initialize it now to start tracking academics, talents, goals, and AI insights.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await createStudentProfile({
                        ownerUid: userAccount.uid,
                        fullName: userAccount.displayName,
                        gradeLevel: userAccount.classGrade || 'Grade 10',
                        curriculum: 'CBC',
                        learningStyle: 'Visual-Spatial',
                        institutionId: userAccount.institutionId || '',
                        institutionName: userAccount.institutionName || 'Independent Learner',
                        interests: ['Applied Sciences'],
                        talents: ['Problem Solving'],
                        parentalConsentVerified: false,
                      });
                      await loadWorkspaceData(userAccount);
                    }}
                    className="px-5 py-2.5 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 cursor-pointer"
                  >
                    Create Student Profile
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Role-Specific Persistent Portal View */}
          {publicView === 'portal' && (
            <>
              {userAccount.role === 'parent' && (
                <ParentPortalView
                  currentUser={userAccount}
                  students={students}
                  language={language}
                  onRefreshStudents={() => loadWorkspaceData(userAccount)}
                  onSelectStudent={(id) => {
                    setSelectedStudentId(id);
                    setPublicView('student_studio');
                  }}
                />
              )}

              {userAccount.role === 'teacher' && (
                <TeacherPortalView
                  currentUser={userAccount}
                  students={students}
                  language={language}
                  onRefreshStudents={() => loadWorkspaceData(userAccount)}
                  onSelectStudent={(id) => {
                    setSelectedStudentId(id);
                    setPublicView('student_studio');
                  }}
                />
              )}

              {userAccount.role === 'school_admin' && (
                <SchoolAdminPortalView
                  currentUser={userAccount}
                  students={students}
                  onRefreshStudents={() => loadWorkspaceData(userAccount)}
                  onSelectStudent={(id) => {
                    setSelectedStudentId(id);
                    setPublicView('student_studio');
                  }}
                />
              )}

              {userAccount.role === 'platform_owner' && (
                <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
                  <h1 className="text-xl font-bold text-slate-900">Platform Owner Session</h1>
                  <p className="text-sm text-slate-600">
                    You are authenticated as Platform Owner. Open the isolated Private Developer Console to manage users, schools, AI telemetry, and audit logs.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateSurface('developer')}
                    className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    Open Private Developer Console
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return <ProwessifyAppInner />;
}
