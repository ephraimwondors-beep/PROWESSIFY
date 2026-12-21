import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { AccountSecurityCenterModal, type SecurityCenterTab } from './components/auth/AccountSecurityCenterModal';
import { ProgressiveOnboardingWizard } from './components/auth/ProgressiveOnboardingWizard';
import { DeveloperConsoleApp } from './components/DeveloperConsoleApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParentPortalView, TeacherPortalView } from './components/ParentTeacherPortals';
import { PublicAuthView, type PublicAccountCategory } from './components/PublicAuthView';
import { DownloadAppsPanel, OfflineIndicator, PWAInstallButton } from './components/PWAComponents';
import { isDesktopApp } from './lib/apiClient';
import { Capacitor } from '@capacitor/core';
import { ResourceLibraryView } from './components/ResourceLibraryView';
import { SchoolAdminPortalView } from './components/SchoolAdminPortalView';
import { StudentWorkspace } from './components/StudentWorkspace';
import { t } from './i18n/translations';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from './lib/haptics';
import {
  cancelAccountDeletion,
  createStudentProfile,
  enterGuestExplorer,
  exchangeFirebaseToken,
  fetchCurrentSession,
  fetchSystemHealth,
  listAccessibleStudents,
  listLearningResources,
  loginWithEmail,
  logoutSession,
  registerWithEmail,
  requestPasswordReset,
  syncFirebaseVerification,
  updateUserPreferences,
  updateUserProfileSettings,
  type RegisterAccountInput,
} from './lib/apiClient';
import {
  firebaseRefreshCurrentUserToken,
  firebaseRegisterWithEmail,
  firebaseResendVerificationEmail,
  firebaseRollbackCreatedUser,
  firebaseSignInWithEmail,
  firebaseSignInWithGoogle,
  isFirebaseConfigured,
  syncUserIdentityMirror,
} from './lib/firebase';
import {
  fetchPublicSystemStatus,
  flushOfflineQueue,
  getOfflineQueue,
} from './lib/expansionApiClient';
import type {
  AccessibilityMode,
  AccessibilityPreferences,
  LearningResource,
  StudentProfile,
  SupportedLanguage,
  ThemePreference,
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

function resolveDarkPreference(pref: ThemePreference): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function ProwessifyAppInner() {
  const [surface, setSurface] = useState<AppSurface>(getInitialSurface);
  const [authReady, setAuthReady] = useState(false);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [guestTheme, setGuestTheme] = useState<ThemePreference>(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem('prowessify_theme') === 'dark') {
      return 'dark';
    }
    return 'light';
  });

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [publicView, setPublicView] = useState<PublicView>('portal');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => getOfflineQueue().length);
  const [syncBusy, setSyncBusy] = useState(false);
  const [activeIncidents, setActiveIncidents] = useState<
    { id: string; title: string; severity: string; status: string; publicSummary: string; openedAt: string }[]
  >([]);
  const [a11yPrefs, setA11yPrefs] = useState<AccessibilityPreferences | null>(null);

  // Identity lifecycle UI states
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [forceShowOnboarding, setForceShowOnboarding] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [securityTab, setSecurityTab] = useState<SecurityCenterTab>('profile');
  const [deletionBusy, setDeletionBusy] = useState(false);

  const activeThemePref: ThemePreference = userAccount?.themeMode || guestTheme;
  const isDarkTheme = resolveDarkPreference(activeThemePref);

  const navigateSurface = (target: AppSurface) => {
    hapticNav();
    setSurface(target);
    const targetPath = target === 'developer' ? '/developer' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  useEffect(() => {
    const syncQueueAndFlush = async () => {
      setPendingSyncCount(getOfflineQueue().length);
      if (typeof navigator !== 'undefined' && navigator.onLine && getOfflineQueue().length > 0) {
        await flushOfflineQueue().catch(() => undefined);
        setPendingSyncCount(getOfflineQueue().length);
      }
    };
    const onPopState = () => setSurface(getInitialSurface());
    const onOnline = () => {
      setIsOffline(false);
      void syncQueueAndFlush();
    };
    const onOffline = () => setIsOffline(true);
    const onQueueChange = () => setPendingSyncCount(getOfflineQueue().length);
    const onA11yPrefs = (evt: Event) => {
      const detail = (evt as CustomEvent<AccessibilityPreferences>).detail;
      if (detail) setA11yPrefs(detail);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('prowessify:offline-queue-change', onQueueChange);
    window.addEventListener('prowessify:a11y-prefs', onA11yPrefs);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void syncQueueAndFlush();
    }
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('prowessify:offline-queue-change', onQueueChange);
      window.removeEventListener('prowessify:a11y-prefs', onA11yPrefs);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('a11y-high-contrast', 'a11y-dyslexia');
    const highContrastOn = userAccount?.accessibilityMode === 'high-contrast' || Boolean(a11yPrefs?.highContrast);
    const dyslexiaOn = userAccount?.accessibilityMode === 'dyslexia-friendly' || Boolean(a11yPrefs?.dyslexiaFont);
    if (highContrastOn) {
      root.classList.add('a11y-high-contrast');
    }
    if (dyslexiaOn) {
      root.classList.add('a11y-dyslexia');
    }
    root.style.setProperty('--prowessify-font-scale', String(a11yPrefs?.fontScale ?? 1));
    root.setAttribute('data-reduced-motion', a11yPrefs?.reducedMotion ? 'true' : 'false');
    root.setAttribute('data-low-bandwidth', a11yPrefs?.lowBandwidthMode ? 'true' : 'false');
  }, [userAccount?.accessibilityMode, a11yPrefs]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkTheme);
    try {
      window.localStorage.setItem('prowessify_theme', isDarkTheme ? 'dark' : 'light');
    } catch {
      // ignore storage issues
    }
  }, [isDarkTheme]);

  const handleToggleTheme = async () => {
    hapticSelection();
    const nextTheme: ThemePreference = isDarkTheme ? 'light' : 'dark';
    setGuestTheme(nextTheme);
    if (userAccount) {
      const optimistic = { ...userAccount, themeMode: nextTheme };
      setUserAccount(optimistic);
      if (userAccount.isGuest) return;
      try {
        const saved = await updateUserProfileSettings({ themeMode: nextTheme });
        setUserAccount(saved);
        await syncUserIdentityMirror({
          themeMode: nextTheme,
          preferredLanguage: saved.preferredLanguage || 'en',
          onboardingCompleted: Boolean(saved.onboardingCompleted),
        }).catch(() => undefined);
      } catch {
        // Keep optimistic UI state on transient failure
      }
    }
  };

  const loadWorkspaceData = async () => {
    const [accessible, resList] = await Promise.all([
      listAccessibleStudents().catch((): StudentProfile[] => []),
      listLearningResources().catch((): LearningResource[] => []),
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
        const [session, health, publicStatus] = await Promise.all([
          fetchCurrentSession(),
          fetchSystemHealth().catch(() => ({ status: 'ok', maintenanceMode: false })),
          fetchPublicSystemStatus().catch(() => ({ overallStatus: 'operational', activeIncidents: [], checkedAt: '' })),
        ]);
        if (mounted) {
          setMaintenanceMode(Boolean(health?.maintenanceMode));
          setActiveIncidents(Array.isArray(publicStatus?.activeIncidents) ? publicStatus.activeIncidents : []);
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

  const applyAuthenticatedAccount = async (account: UserAccount) => {
    setUserAccount(account);
    setMfaVerified(false);
    setVerifyBannerDismissed(false);
    setOnboardingDismissed(false);
    setForceShowOnboarding(false);
    setPublicView(account.role === 'student' ? 'student_studio' : 'portal');
    await loadWorkspaceData();
  };

  const handlePublicLoginEmail = async (
    email: string,
    password: string,
    rememberMe: boolean
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      let account: UserAccount;
      if (isFirebaseConfigured) {
        try {
          const fb = await firebaseSignInWithEmail({ email, password, rememberMe });
          const exchanged = await exchangeFirebaseToken({ idToken: fb.idToken, rememberMe });
          account = exchanged.user;
        } catch (fbErr) {
          const msg = fbErr instanceof Error ? fbErr.message : '';
          const shouldFallbackLocal =
            /invalid sign-in credentials|user-not-found|invalid-credential/i.test(msg);
          if (!shouldFallbackLocal) {
            throw fbErr;
          }
          account = await loginWithEmail(email, password, rememberMe);
        }
      } else {
        account = await loginWithEmail(email, password, rememberMe);
      }
      await applyAuthenticatedAccount(account);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePublicLoginGoogle = async (
    rememberMe: boolean,
    category?: PublicAccountCategory
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const fb = await firebaseSignInWithGoogle(rememberMe);
      const exchanged = await exchangeFirebaseToken({
        idToken: fb.idToken,
        rememberMe,
        category: category || 'student',
      });
      await applyAuthenticatedAccount(exchanged.user);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google Sign-In.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePublicLoginFirebaseToken = async (
    idToken: string,
    rememberMe: boolean,
    category?: PublicAccountCategory
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const exchanged = await exchangeFirebaseToken({
        idToken,
        rememberMe,
        category: category || 'student',
      });
      await applyAuthenticatedAccount(exchanged.user);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to verify authentication session.');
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
      throw new Error(msg, { cause: err });
    }
  };

  const handlePublicRegister = async (
    payload: RegisterAccountInput & { rememberMe?: boolean }
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      let account: UserAccount;
      if (isFirebaseConfigured) {
        const fb = await firebaseRegisterWithEmail({
          email: payload.email,
          password: payload.password,
          displayName: payload.displayName,
        });
        try {
          const exchanged = await exchangeFirebaseToken({
            idToken: fb.idToken,
            rememberMe: payload.rememberMe ?? true,
            isRegistration: true,
            category: payload.category,
            firstName: payload.firstName,
            lastName: payload.lastName,
            displayName: payload.displayName,
            country: payload.country,
            phone: payload.phone,
            language: payload.language,
            accessibilityMode: payload.accessibilityMode,
            themeMode: isDarkTheme ? 'dark' : 'light',
            institutionId: payload.institutionId,
            institutionName: payload.institutionName,
            classGrade: payload.classGrade,
            curriculum: payload.curriculum,
            learningStyle: payload.learningStyle,
            linkCode: payload.linkCode,
            teachingSubjects: payload.teachingSubjects,
            adminPosition: payload.adminPosition,
            termsAccepted: payload.termsAccepted,
            privacyAccepted: payload.privacyAccepted,
          });
          account = exchanged.user;
        } catch (exchangeErr) {
          await firebaseRollbackCreatedUser(fb.user);
          throw exchangeErr;
        }
      } else {
        account = await registerWithEmail(payload);
      }
      await applyAuthenticatedAccount(account);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEnterGuestMode = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const guestAccount = await enterGuestExplorer();
      await applyAuthenticatedAccount(guestAccount);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setAuthError(err instanceof Error ? err.message : 'Unable to start Guest Explorer session.');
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
    setShowSecurityModal(false);
    setForceShowOnboarding(false);
    setOnboardingDismissed(false);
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
      <div className="min-h-screen bg-[var(--pf-canvas)] flex flex-col items-center justify-center gap-3 text-sm text-[var(--pf-muted)]">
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
          onLoginWithGoogle={handlePublicLoginGoogle}
          onLoginWithFirebaseToken={handlePublicLoginFirebaseToken}
          onEnterGuestMode={handleEnterGuestMode}
          onResetPassword={handleResetPassword}
          onRegister={handlePublicRegister}
          authError={authError}
          busy={authBusy}
          maintenanceMode={maintenanceMode}
          themeMode={isDarkTheme ? 'dark' : 'light'}
          onToggleTheme={() => void handleToggleTheme()}
          onNavigateDeveloper={() => navigateSurface('developer')}
        />
      </ErrorBoundary>
    );
  }

  // --- SUSPENDED / DISABLED ACCOUNT LOCK ---
  if (userAccount.accountStatus === 'suspended' || userAccount.accountStatus === 'disabled') {
    const isDisabled = userAccount.accountStatus === 'disabled';
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[var(--pf-canvas)] flex items-center justify-center p-6">
          <div className="max-w-md w-full pf-card p-8 space-y-4">
            <ShieldAlert className="w-8 h-8 text-[var(--pf-danger)]" />
            <h1 className="text-xl font-bold text-[var(--pf-ink)]">
              {isDisabled ? 'Account Disabled' : 'Account Suspended'}
            </h1>
            <p className="text-sm text-[var(--pf-muted)]">
              {isDisabled
                ? `This Prowessify account (${userAccount.email}) has been disabled by platform governance. Contact your school administrator or platform owner to restore access.`
                : `This Prowessify account (${userAccount.email}) has been suspended by platform governance. Contact your institution administrator or platform owner for review.`}
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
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

  const isGuestSession = Boolean(userAccount.isGuest);
  const roleLabel = isGuestSession
    ? 'Guest Explorer'
    : userAccount.role === 'teacher' && userAccount.teacherLevel
      ? `Teacher · L${userAccount.teacherLevel}`
      : (userAccount.role || 'member').replace('_', ' ');

  const showEmailVerificationBanner =
    !isGuestSession &&
    userAccount.role !== 'platform_owner' &&
    !userAccount.emailVerified &&
    !userAccount.phoneVerified &&
    !verifyBannerDismissed;

  const showOnboardingWizard =
    !isGuestSession &&
    (forceShowOnboarding ||
      (userAccount.role !== 'platform_owner' &&
        !userAccount.onboardingCompleted &&
        !userAccount.onboardingData?.skippedAt &&
        !onboardingDismissed));

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[var(--pf-canvas)] text-[var(--pf-ink)] flex flex-col">
        {/* 3-Zone Editorial Frosted Header */}
        <header className="sticky top-0 z-30 w-full pf-glass border-b border-[var(--pf-border)] no-print">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            {/* Left: Brand + Role */}
            <div className="flex items-center gap-2.5 shrink-0">
              <img src="/icon.svg" alt="Prowessify" className="w-8 h-8 rounded-xl shadow-sm" />
              <span className="text-lg font-bold tracking-tight text-[var(--pf-ink)] font-display whitespace-nowrap">
                Prowessify
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-[var(--pf-border-strong)]">
                ·
              </span>
              <span className="hidden sm:inline text-xs font-semibold text-[var(--pf-accent)] capitalize whitespace-nowrap">
                {roleLabel}
              </span>
            </div>

            {/* Center: Desktop Workspace Nav */}
            <nav className="hidden md:flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl">
              {userAccount.role !== 'student' && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setPublicView('portal');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    publicView === 'portal'
                      ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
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
                      ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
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
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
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
                      ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  Get App
                </button>
              )}
            </nav>

            {/* Right: Theme Toggle, Security Centre, Install App & Sign Out */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleToggleTheme()}
                aria-label={isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] cursor-pointer"
              >
                {isDarkTheme ? <Sun className="w-4 h-4 text-[var(--pf-warning)]" /> : <Moon className="w-4 h-4" />}
              </button>
              {!isGuestSession && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setSecurityTab('profile');
                    setShowSecurityModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                  <span className="hidden sm:inline">Security &amp; Account</span>
                </button>
              )}
              <PWAInstallButton onOpenDedicatedDownloads={() => setPublicView('downloads')} />
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {isGuestSession ? 'Exit Guest' : t(language, 'signOut')}
                </span>
              </button>
            </div>
          </div>
        </header>

        <OfflineIndicator isOffline={isOffline} message={t(language, 'offlineBanner')} />

        {isGuestSession && (
          <div className="no-print bg-[var(--pf-accent-soft)] border-b border-[var(--pf-accent)]/25 px-4 py-2.5 text-xs text-[var(--pf-ink)]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                <span>
                  <strong>Guest Explorer Mode (Read-Only Sandbox):</strong> You are exploring Amara Kamau&apos;s sample workspace, BKT mastery profile, Curriculum RAG, and Reasoning Evaluator. No real user data is exposed and edits are disabled.
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold hover:bg-[var(--pf-accent-hover)] cursor-pointer whitespace-nowrap"
              >
                Create Free Account / Sign In
              </button>
            </div>
          </div>
        )}

        {activeIncidents.length > 0 && (
          <div className="no-print bg-[var(--pf-accent-soft)] border-b border-[var(--pf-accent)]/20 px-4 py-2 text-xs text-[var(--pf-ink)]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--pf-danger)] shrink-0" />
                <span>
                  <strong>Platform Status Notice ({activeIncidents[0].severity}):</strong>{' '}
                  {activeIncidents[0].title} — {activeIncidents[0].publicSummary}
                </span>
              </div>
              <span className="text-[11px] font-medium capitalize text-[var(--pf-muted)]">
                {activeIncidents[0].status.replace('_', ' ')}
              </span>
            </div>
          </div>
        )}

        {/* Scheduled Deletion Warning Banner */}
        {userAccount.deletionRequestedAt && (
          <div className="no-print bg-[var(--pf-danger-soft)] border-b border-[var(--pf-danger)]/25 px-4 py-2.5 text-xs text-[var(--pf-danger)]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <span>
                Your account is scheduled for closure review (requested{' '}
                {new Date(userAccount.deletionRequestedAt).toLocaleDateString()}). You can cancel anytime to keep your account active.
              </span>
              <button
                type="button"
                disabled={deletionBusy}
                onClick={async () => {
                  setDeletionBusy(true);
                  try {
                    const updated = await cancelAccountDeletion();
                    setUserAccount(updated);
                    hapticSuccess();
                  } finally {
                    setDeletionBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--pf-success)] text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                {deletionBusy ? 'Cancelling...' : 'Cancel Deletion Request'}
              </button>
            </div>
          </div>
        )}

        {/* Email Verification Reminder Banner */}
        {showEmailVerificationBanner && (
          <div className="no-print bg-[var(--pf-warning-soft)] border-b border-[var(--pf-warning)]/25 px-4 py-2.5 text-xs text-[var(--pf-ink)]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--pf-warning)] shrink-0" />
                <span>
                  Verify <span className="font-semibold">{userAccount.email}</span> to unlock institution linking, guardian link codes, and recovery protection.
                  {verifyNotice ? ` (${verifyNotice})` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isFirebaseConfigured && (
                  <>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        setVerifyBusy(true);
                        setVerifyNotice(null);
                        try {
                          await firebaseResendVerificationEmail();
                          hapticSuccess();
                          setVerifyNotice('Verification email sent');
                        } catch (err: unknown) {
                          setVerifyNotice(
                            err instanceof Error ? err.message : 'Unable to send email'
                          );
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] text-[var(--pf-ink)] font-semibold cursor-pointer"
                    >
                      Resend Verification
                    </button>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        setVerifyBusy(true);
                        setVerifyNotice(null);
                        try {
                          const refreshed = await firebaseRefreshCurrentUserToken();
                          if (!refreshed) {
                            setVerifyNotice('Sign in via email/Google to sync status');
                          } else {
                            const updated = await syncFirebaseVerification(refreshed.idToken);
                            setUserAccount(updated);
                            if (updated.emailVerified) {
                              await syncUserIdentityMirror({
                                themeMode: updated.themeMode || 'light',
                                preferredLanguage: updated.preferredLanguage || 'en',
                                onboardingCompleted: Boolean(updated.onboardingCompleted),
                              }).catch(() => undefined);
                              hapticSuccess();
                            } else {
                              setVerifyNotice('Still pending — check inbox link first');
                            }
                          }
                        } catch (err: unknown) {
                          setVerifyNotice(
                            err instanceof Error ? err.message : 'Sync failed'
                          );
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      className="px-3 py-1 rounded-lg bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold cursor-pointer"
                    >
                      I&apos;ve Verified — Sync
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setVerifyBannerDismissed(true)}
                  aria-label="Dismiss verification notice"
                  className="p-1 rounded-lg hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {pendingSyncCount > 0 && (
          <div className="no-print bg-[var(--pf-warning-soft)] border-b border-[var(--pf-warning)]/25 px-4 py-2 text-xs text-[var(--pf-ink)]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <span>
                {pendingSyncCount} offline learning action{pendingSyncCount === 1 ? '' : 's'} queued for synchronisation.
              </span>
              {!isOffline && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true);
                    try {
                      await flushOfflineQueue();
                      setPendingSyncCount(getOfflineQueue().length);
                      hapticSuccess();
                    } finally {
                      setSyncBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${syncBusy ? 'animate-spin' : ''}`} />
                  {syncBusy ? 'Syncing...' : `Sync ${pendingSyncCount} Pending`}
                </button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12">
          {/* Personalized Identity Welcome & Quick Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 no-print">
            <div className="flex items-center gap-3">
              {userAccount.photoUrl ? (
                <img
                  src={userAccount.photoUrl}
                  alt={userAccount.displayName}
                  className="w-9 h-9 rounded-xl object-cover border border-[var(--pf-border)]"
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] flex items-center justify-center font-bold text-xs">
                  {(userAccount.firstName || userAccount.displayName || 'P').charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-xs sm:text-sm font-semibold text-[var(--pf-ink)]">
                  Welcome back, {userAccount.firstName || userAccount.displayName}. Ready to keep growing?
                </p>
                <p className="text-[11px] text-[var(--pf-muted)] flex items-center gap-2">
                  <span className="capitalize">{roleLabel}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    {userAccount.emailVerified || userAccount.phoneVerified ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-[var(--pf-success)]" />
                        Verified Identity
                      </>
                    ) : (
                      'Verification Pending'
                    )}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isGuestSession && userAccount.role !== 'platform_owner' && (
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setSecurityTab('switching');
                    setShowSecurityModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] hover:border-[var(--pf-accent)] cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                  Switch Role
                </button>
              )}
              <select
                aria-label="Language"
                value={language}
                onChange={async (e) => {
                  const nextLang = e.target.value as SupportedLanguage;
                  setUserAccount({ ...userAccount, preferredLanguage: nextLang });
                  if (!isGuestSession) {
                    await updateUserPreferences({ preferredLanguage: nextLang });
                  }
                }}
                className="px-2.5 py-1.5 min-h-[36px] text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
                  if (!isGuestSession) {
                    await updateUserPreferences({ accessibilityMode: nextMode });
                  }
                }}
                className="px-2.5 py-1.5 min-h-[36px] text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to {roleLabel} Portal
                  </button>

                  {students.length > 1 && (
                    <select
                      value={selectedStudent?.id || ''}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="px-3.5 py-2 min-h-[40px] text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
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
                <div className="pf-card p-10 text-center space-y-4">
                  <AlertTriangle className="w-8 h-8 text-[var(--pf-danger)] mx-auto" />
                  <h2 className="text-lg font-bold text-[var(--pf-ink)]">
                    Initialize Your Student Profile
                  </h2>
                  <p className="text-sm text-[var(--pf-muted)] max-w-md mx-auto">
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
                    className="px-5 py-3 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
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

              {userAccount.role === 'stakeholder' && (
                <div className="space-y-6">
                  {userAccount.verificationStatus !== 'verified' ? (
                    <div className="pf-card p-8 space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] flex items-center justify-center">
                          <HeartHandshake className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-[var(--pf-danger)] uppercase tracking-wider">
                            Pending Stakeholder Verification
                          </p>
                          <h1 className="text-xl font-bold text-[var(--pf-ink)]">
                            Institutional Oversight Access Locked
                          </h1>
                        </div>
                      </div>
                      <p className="text-sm text-[var(--pf-muted)] max-w-2xl leading-relaxed">
                        Your educational stakeholder account (
                        {userAccount.onboardingData?.stakeholderAffiliation ||
                          userAccount.adminPosition ||
                          userAccount.institutionName ||
                          'External Partner'}
                        ) has been registered cleanly, and learner/institution datasets remain protected until verified by platform governance.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => setPublicView('library')}
                          className="px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                        >
                          Open Resource Library
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSecurityTab('profile');
                            setShowSecurityModal(true);
                          }}
                          className="px-4 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer"
                        >
                          Account &amp; Security Settings
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="pf-hero-surface p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                            Verified Stakeholder Oversight
                          </p>
                          <h1 className="text-2xl font-bold text-white">
                            {userAccount.institutionName || 'Partner Institution Network'}
                          </h1>
                          <p className="text-sm text-white/80">
                            {userAccount.onboardingData?.stakeholderAffiliation ||
                              userAccount.adminPosition ||
                              'Authorized Educational Stakeholder'}{' '}
                            · Read-only institutional cohort summary
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPublicView('library')}
                          className="px-4 py-2.5 min-h-[42px] bg-white text-[#1E1B4B] text-xs font-semibold rounded-xl hover:bg-indigo-50 cursor-pointer"
                        >
                          Explore Learning Library
                        </button>
                      </div>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {students.length === 0 ? (
                          <div className="sm:col-span-2 lg:col-span-3 pf-card p-6 text-sm text-[var(--pf-muted)]">
                            No cohort learner records assigned to {userAccount.institutionName || 'this institution'} yet.
                          </div>
                        ) : (
                          students.map((st) => (
                            <div key={st.id} className="pf-card p-5 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-[var(--pf-ink)]">
                                  {st.fullName}
                                </span>
                                <Building2 className="w-4 h-4 text-[var(--pf-accent)]" />
                              </div>
                              <p className="text-xs text-[var(--pf-muted)]">
                                {st.gradeLevel} · {st.curriculum} · {st.learningStyle}
                              </p>
                              <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--pf-border)]">
                                <span>Attendance: {st.attendanceRate ?? 92}%</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedStudentId(st.id);
                                    setPublicView('student_studio');
                                  }}
                                  className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                                >
                                  Inspect Summary
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {userAccount.role === 'platform_owner' && (
                <div className="pf-hero-surface p-8 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                    Platform Governance
                  </p>
                  <h1 className="text-2xl font-bold text-white">Platform Owner Session</h1>
                  <p className="text-sm text-white/80">
                    You are authenticated as Platform Owner. Open the isolated Private Developer Console to manage users, schools, AI telemetry, and audit logs.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateSurface('developer')}
                    className="px-5 py-3 min-h-[44px] bg-white text-[#1E1B4B] text-xs font-semibold rounded-xl hover:bg-indigo-50 cursor-pointer"
                  >
                    Open Private Developer Console
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Thumb-Zone Navigation (hidden inside student studio where workspace taskbar owns the bottom bar) */}
        {publicView !== 'student_studio' && (
        <nav
          aria-label="Workspace mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 pf-glass border-t border-[var(--pf-border)] pb-safe no-print"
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
                  publicView === 'portal'
                    ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                    : 'text-[var(--pf-muted)]'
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
                className="flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer text-[var(--pf-muted)]"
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
                publicView === 'library'
                  ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                  : 'text-[var(--pf-muted)]'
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
                  publicView === 'downloads'
                    ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                    : 'text-[var(--pf-muted)]'
                }`}
              >
                <Download className="w-4 h-4 mb-0.5" />
                Get App
              </button>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="flex-1 flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold text-[var(--pf-muted)] cursor-pointer"
            >
              <LogOut className="w-4 h-4 mb-0.5" />
              {t(language, 'signOut')}
            </button>
          </div>
        </nav>
        )}

        {/* Progressive Role Onboarding Wizard */}
        {showOnboardingWizard && (
          <ProgressiveOnboardingWizard
            userAccount={userAccount}
            onCompleted={async (updatedUser) => {
              setUserAccount(updatedUser);
              setForceShowOnboarding(false);
              setOnboardingDismissed(true);
              setPublicView(updatedUser.role === 'student' ? 'student_studio' : 'portal');
              await loadWorkspaceData();
            }}
            onSkipped={(updatedUser) => {
              if (updatedUser) setUserAccount(updatedUser);
              setForceShowOnboarding(false);
              setOnboardingDismissed(true);
            }}
          />
        )}

        {/* Unified 5-Tab Account Settings & Security Centre */}
        {showSecurityModal && (
          <AccountSecurityCenterModal
            userAccount={userAccount}
            initialTab={securityTab}
            onClose={() => setShowSecurityModal(false)}
            onAccountUpdated={async (updatedUser, reloadWorkspace) => {
              setUserAccount(updatedUser);
              if (reloadWorkspace) {
                setPublicView(updatedUser.role === 'student' ? 'student_studio' : 'portal');
                await loadWorkspaceData();
              }
            }}
            onSignedOut={handleSignOut}
            onOpenOnboarding={() => {
              setOnboardingDismissed(false);
              setForceShowOnboarding(true);
            }}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return <ProwessifyAppInner />;
}
