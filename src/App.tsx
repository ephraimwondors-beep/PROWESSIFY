import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Download,
  LayoutDashboard,
  LogOut,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { DeveloperConsoleApp } from './components/DeveloperConsoleApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParentPortalView, TeacherPortalView } from './components/ParentTeacherPortals';
import { PublicAuthView } from './components/PublicAuthView';
import { DownloadAppsPanel, OfflineIndicator, PWAInstallButton } from './components/PWAComponents';
import { isDesktopApp } from './lib/apiClient';
import { Capacitor } from '@capacitor/core';
import { ResourceLibraryView } from './components/ResourceLibraryView';
import { SchoolAdminPortalView } from './components/SchoolAdminPortalView';
import { StudentWorkspace } from './components/StudentWorkspace';
import { t } from './i18n/translations';
import { hapticError, hapticNav, hapticSuccess } from './lib/haptics';
import {
  createStudentProfile,
  fetchCurrentSession,
  fetchSystemHealth,
  listAccessibleStudents,
  listLearningResources,
  loginWithEmail,
  logoutSession,
  registerWithEmail,
  requestPasswordReset,
  updateUserPreferences,
  type RegisterAccountInput,
} from './lib/apiClient';
import type {
  AccessibilityMode,
  LearningResource,
  StudentProfile,
  SupportedLanguage,
  UserAccount,
} from './types/prowessify';

type AppSurface = 'public' | 'developer';
type PublicView = 'portal' | 'student_studio' | 'library' | 'downloads';

function getInitialSurface(): AppSurface {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/developer')) {
    return 'developer';
  }
  return 'public';
}

function ProwessifyAppInner() {
  const [surface, setSurface] = useState<AppSurface>(getInitialSurface);
  const [authReady, setAuthReady] = useState(false);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [publicView, setPublicView] = useState<PublicView>('portal');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const navigateSurface = (target: AppSurface) => {
    hapticNav();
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

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('a11y-high-contrast', 'a11y-dyslexia');
    if (userAccount?.accessibilityMode === 'high-contrast') {
      root.classList.add('a11y-high-contrast');
    } else if (userAccount?.accessibilityMode === 'dyslexia-friendly') {
      root.classList.add('a11y-dyslexia');
    }
  }, [userAccount?.accessibilityMode]);

  const loadWorkspaceData = async () => {
    const [accessible, resList] = await Promise.all([
      listAccessibleStudents().catch(() => []),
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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [session, health] = await Promise.all([
          fetchCurrentSession(),
          fetchSystemHealth().catch(() => ({ status: 'ok', maintenanceMode: false })),
        ]);
        if (mounted) {
          setMaintenanceMode(Boolean(health?.maintenanceMode));
        }
        if (mounted && session?.user?.role) {
          setUserAccount(session.user);
          setMfaVerified(Boolean(session.mfaVerified));
          setPublicView(session.user.role === 'student' ? 'student_studio' : 'portal');
          await loadWorkspaceData();
        }
      } finally {
        if (mounted) setAuthReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handlePublicLoginEmail = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const account = await loginWithEmail(email, password);
      setUserAccount(account);
      setMfaVerified(false);
      setPublicView(account.role === 'student' ? 'student_studio' : 'portal');
      await loadWorkspaceData();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async (email: string): Promise<string> => {
    setAuthError(null);
    try {
      const msg = await requestPasswordReset(email);
      hapticSuccess();
      return msg;
    } catch (err: unknown) {
      hapticError();
      const msg = err instanceof Error ? err.message : 'Unable to process password reset.';
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handlePublicRegister = async (payload: RegisterAccountInput) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const account = await registerWithEmail(payload);
      setUserAccount(account);
      setMfaVerified(false);
      setPublicView(account.role === 'student' ? 'student_studio' : 'portal');
      await loadWorkspaceData();
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    hapticNav();
    await logoutSession();
    setUserAccount(null);
    setMfaVerified(false);
    setStudents([]);
    setSelectedStudentId('');
  };

  // --- PRIVATE DEVELOPER CONSOLE SURFACE (/developer) ---
  if (surface === 'developer') {
    return (
      <ErrorBoundary>
        <DeveloperConsoleApp
          sessionUser={userAccount}
          mfaVerified={mfaVerified}
          onAuthenticated={async (user, verified) => {
            setUserAccount(user);
            setMfaVerified(verified);
            await loadWorkspaceData();
          }}
          onSignOut={handleSignOut}
          onReturnToPublicApp={() => navigateSurface('public')}
        />
      </ErrorBoundary>
    );
  }

  // --- LOADING STATE ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex flex-col items-center justify-center gap-3 text-sm text-[#6E6E73]">
        <img src="/icon.svg" alt="Prowessify" className="w-10 h-10 rounded-2xl shadow-sm" />
        <span>Initializing Prowessify...</span>
      </div>
    );
  }

  // --- PUBLIC ENTRY / LOGIN / REGISTER ---
  if (!userAccount) {
    return (
      <ErrorBoundary>
        <PublicAuthView
          onLoginWithEmail={handlePublicLoginEmail}
          onResetPassword={handleResetPassword}
          onRegister={handlePublicRegister}
          authError={authError}
          busy={authBusy}
          maintenanceMode={maintenanceMode}
          onNavigateDeveloper={() => navigateSurface('developer')}
        />
      </ErrorBoundary>
    );
  }

  // --- SUSPENDED ACCOUNT LOCK ---
  if (userAccount.accountStatus === 'suspended') {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full apple-card p-8 space-y-4">
            <ShieldAlert className="w-8 h-8 text-[#E90052]" />
            <h1 className="text-xl font-bold text-[#1D1D1F]">Account Suspended</h1>
            <p className="text-sm text-[#6E6E73]">
              This Prowessify account ({userAccount.email}) has been suspended by platform governance. Contact your institution administrator or platform owner for review.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2.5 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl cursor-pointer"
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
      : (userAccount.role || 'member').replace('_', ' ');

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
        {/* 3-Zone Apple Frosted Header */}
        <header className="sticky top-0 z-30 w-full apple-glass border-b border-black/[0.06] no-print">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            {/* Left: Brand + Role */}
            <div className="flex items-center gap-2.5 shrink-0">
              <img src="/icon.svg" alt="Prowessify" className="w-8 h-8 rounded-xl shadow-sm" />
              <span className="text-lg font-bold tracking-tight text-[#1D1D1F] font-display whitespace-nowrap">
                Prowessify
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-black/20">
                ·
              </span>
              <span className="hidden sm:inline text-xs font-semibold text-[#37003C] capitalize whitespace-nowrap">
                {roleLabel}
              </span>
            </div>

            {/* Center: Desktop Workspace Nav */}
            <nav className="hidden md:flex items-center gap-1 p-1 bg-black/[0.05] rounded-xl">
              {userAccount.role !== 'student' && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setPublicView('portal');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'portal'
                      ? 'bg-white text-[#37003C] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  {t(language, 'navPortal')}
                </button>
              )}
              {(userAccount.role === 'student' || selectedStudent) && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setPublicView('student_studio');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'student_studio'
                      ? 'bg-white text-[#37003C] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t(language, 'navDashboard')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  setPublicView('library');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  publicView === 'library'
                    ? 'bg-white text-[#37003C] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {t(language, 'navLibrary')}
              </button>
              {!Capacitor.isNativePlatform() && !isDesktopApp() && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setPublicView('downloads');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'downloads'
                      ? 'bg-white text-[#37003C] shadow-sm'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  Get App
                </button>
              )}
            </nav>

            {/* Right: Install App & Sign Out */}
            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton onOpenDedicatedDownloads={() => setPublicView('downloads')} />
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[#1D1D1F] bg-black/[0.05] rounded-xl hover:bg-black/[0.1] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t(language, 'signOut')}</span>
              </button>
            </div>
          </div>
        </header>

        <OfflineIndicator isOffline={isOffline} message={t(language, 'offlineBanner')} />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12">
          {/* Compact Language & Accessibility Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 no-print">
            <span className="text-xs text-[#6E6E73]">
              Signed in as <span className="font-semibold text-[#1D1D1F]">{userAccount.displayName}</span>
            </span>
            <div className="flex items-center gap-2">
              <select
                aria-label="Language"
                value={language}
                onChange={async (e) => {
                  const nextLang = e.target.value as SupportedLanguage;
                  setUserAccount({ ...userAccount, preferredLanguage: nextLang });
                  await updateUserPreferences({ preferredLanguage: nextLang });
                }}
                className="px-2.5 py-1.5 min-h-[36px] text-xs bg-white border border-black/[0.08] rounded-xl text-[#1D1D1F]"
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
                  await updateUserPreferences({ accessibilityMode: nextMode });
                }}
                className="px-2.5 py-1.5 min-h-[36px] text-xs bg-white border border-black/[0.08] rounded-xl text-[#1D1D1F]"
              >
                <option value="standard">Standard View</option>
                <option value="dyslexia-friendly">Dyslexia Font</option>
                <option value="high-contrast">High Contrast</option>
              </select>
            </div>
          </div>

          {/* Dedicated Downloads View */}
          {publicView === 'downloads' && <DownloadAppsPanel layout="section" />}

          {/* Resource Library View */}
          {publicView === 'library' && (
            <ResourceLibraryView
              resources={resources}
              userRole={userAccount.role}
              isOffline={isOffline}
              onRefresh={async () => {
                const resList = await listLearningResources();
                setResources(resList);
              }}
            />
          )}

          {/* Student Studio View */}
          {publicView === 'student_studio' && (
            <div className="space-y-4">
              {userAccount.role !== 'student' && (
                <div className="flex items-center justify-between gap-4 no-print">
                  <button
                    type="button"
                    onClick={() => {
                      hapticNav();
                      setPublicView('portal');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#37003C] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to {roleLabel} Portal
                  </button>

                  {students.length > 1 && (
                    <select
                      value={selectedStudent?.id || ''}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="px-3.5 py-2 min-h-[40px] text-xs bg-white border border-black/[0.08] rounded-xl"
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
                  onRefreshStudents={loadWorkspaceData}
                />
              ) : (
                <div className="apple-card p-10 text-center space-y-4">
                  <AlertTriangle className="w-8 h-8 text-[#E90052] mx-auto" />
                  <h2 className="text-lg font-bold text-[#1D1D1F]">Initialize Your Student Profile</h2>
                  <p className="text-sm text-[#6E6E73] max-w-md mx-auto">
                    Your learner profile record has not been created yet. Initialize it now to start tracking academics, talents, goals, and AI insights.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await createStudentProfile({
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
                      await loadWorkspaceData();
                      hapticSuccess();
                    }}
                    className="px-5 py-3 min-h-[44px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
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
                  onRefreshStudents={loadWorkspaceData}
                  onSelectStudent={(id) => {
                    hapticNav();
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
                  onRefreshStudents={loadWorkspaceData}
                  onSelectStudent={(id) => {
                    hapticNav();
                    setSelectedStudentId(id);
                    setPublicView('student_studio');
                  }}
                />
              )}

              {userAccount.role === 'school_admin' && (
                <SchoolAdminPortalView
                  currentUser={userAccount}
                  students={students}
                  onRefreshStudents={loadWorkspaceData}
                  onSelectStudent={(id) => {
                    hapticNav();
                    setSelectedStudentId(id);
                    setPublicView('student_studio');
                  }}
                />
              )}

              {userAccount.role === 'platform_owner' && (
                <div className="pl-hero-surface p-8 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#00FF85]">
                    Platform Governance
                  </p>
                  <h1 className="text-2xl font-bold text-white">Platform Owner Session</h1>
                  <p className="text-sm text-white/75">
                    You are authenticated as Platform Owner. Open the isolated Private Developer Console to manage users, schools, AI telemetry, and audit logs.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateSurface('developer')}
                    className="px-5 py-3 min-h-[44px] bg-[#00FF85] text-[#240028] text-xs font-bold rounded-xl hover:bg-[#34ffa0] cursor-pointer"
                  >
                    Open Private Developer Console
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Thumb-Zone Navigation */}
        <nav
          aria-label="Workspace mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 apple-glass border-t border-black/[0.08] pb-safe no-print"
        >
          <div className="flex items-center justify-around gap-1 px-2 py-1.5">
            {userAccount.role !== 'student' && (
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  setPublicView('portal');
                }}
                className={`flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
                  publicView === 'portal' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 mb-0.5" />
                {t(language, 'navPortal')}
              </button>
            )}
            {(userAccount.role === 'student' || selectedStudent) && (
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  setPublicView('student_studio');
                }}
                className={`flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
                  publicView === 'student_studio'
                    ? 'text-[#37003C] bg-[#37003C]/8'
                    : 'text-[#6E6E73]'
                }`}
              >
                <Sparkles className="w-4 h-4 mb-0.5" />
                {t(language, 'navDashboard')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setPublicView('library');
              }}
              className={`flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
                publicView === 'library' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
              }`}
            >
              <BookOpen className="w-4 h-4 mb-0.5" />
              {t(language, 'navLibrary')}
            </button>
            {!Capacitor.isNativePlatform() && !isDesktopApp() && (
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  setPublicView('downloads');
                }}
                className={`flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
                  publicView === 'downloads' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
                }`}
              >
                <Download className="w-4 h-4 mb-0.5" />
                Get App
              </button>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold text-[#6E6E73] cursor-pointer"
            >
              <LogOut className="w-4 h-4 mb-0.5" />
              {t(language, 'signOut')}
            </button>
          </div>
        </nav>
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return <ProwessifyAppInner />;
}
