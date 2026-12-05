import React, { useEffect, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  HeartHandshake,
  Home,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  ThumbsUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  fetchGuestExploreShowcase,
  fetchPublicImpact,
  fetchRoadmapVotes,
  listInstitutions,
  recordAuthFunnelStage,
  toggleRoadmapVote,
  type GuestExploreShowcase,
  type PublicImpactMetrics,
  type RegisterAccountInput,
} from '../lib/apiClient';
import {
  firebaseApplyEmailVerificationCode,
  firebaseConfirmPhoneOtp,
  firebaseConfirmResetCode,
  firebaseSendResetEmail,
  firebaseStartPhoneSignIn,
  firebaseVerifyResetCode,
  isFirebaseConfigured,
} from '../lib/firebase';
import { hapticNav, hapticSelection } from '../lib/haptics';
import type {
  AccessibilityMode,
  CurriculumSystem,
  Institution,
  LearningStyleType,
  SupportedLanguage,
  TeacherLevel,
  ThemePreference,
} from '../types/prowessify';
import { HolisticRadarChart } from './AnalyticsCharts';
import { DownloadAppsPanel } from './PWAComponents';
import heroAtelierImg from '../assets/images/hero_academic_atelier_1795900599757.jpg';
import bentoStemImg from '../assets/images/bento_stem_prototype_1795900599638.jpg';

export type PublicAccountCategory =
  | 'student'
  | 'parent'
  | 'teacher'
  | 'school_admin'
  | 'stakeholder';

interface PublicAuthViewProps {
  onLoginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  onLoginWithGoogle: (
    rememberMe: boolean,
    category?: PublicAccountCategory
  ) => Promise<void>;
  onLoginWithFirebaseToken: (
    idToken: string,
    rememberMe: boolean,
    category?: PublicAccountCategory
  ) => Promise<void>;
  onResetPassword: (email: string) => Promise<string>;
  onRegister: (payload: RegisterAccountInput & { rememberMe?: boolean }) => Promise<void>;
  authError: string | null;
  busy: boolean;
  maintenanceMode?: boolean;
  themeMode: ThemePreference;
  onToggleTheme: () => void;
  onNavigateDeveloper: () => void;
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]';

function evaluatePasswordStrength(pw: string) {
  const checks = {
    minLength: pw.length >= 8,
    hasLower: /[a-z]/.test(pw),
    hasUpper: /[A-Z]/.test(pw),
    hasNumber: /\d/.test(pw),
    hasSymbol: /[^A-Za-z0-9]/.test(pw),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const label =
    score <= 2 ? 'Weak' : score === 3 ? 'Fair' : score === 4 ? 'Good' : 'Strong';
  return { checks, score, label };
}

export const PublicAuthView: React.FC<PublicAuthViewProps> = ({
  onLoginWithEmail,
  onLoginWithGoogle,
  onLoginWithFirebaseToken,
  onResetPassword,
  onRegister,
  authError,
  busy,
  maintenanceMode = false,
  themeMode,
  onToggleTheme,
  onNavigateDeveloper,
}) => {
  const [mode, setMode] = useState<'welcome' | 'login' | 'register' | 'action_link'>('welcome');
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [category, setCategory] = useState<PublicAccountCategory | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [publicImpact, setPublicImpact] = useState<PublicImpactMetrics | null>(null);
  const [voterId] = useState<string>(() => {
    if (typeof window === 'undefined') return 'anon-ssr-voter';
    const existing = window.localStorage.getItem('prowessify_voter_id');
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `voter_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem('prowessify_voter_id', generated);
    return generated;
  });
  const [roadmapVoteCounts, setRoadmapVoteCounts] = useState<Record<string, number>>({});
  const [userVotedKeys, setUserVotedKeys] = useState<string[]>([]);
  const [votingKey, setVotingKey] = useState<string | null>(null);
  const [compareFocus, setCompareFocus] = useState<'both' | 'studentA' | 'studentB'>('both');
  const [roadmapFilter, setRoadmapFilter] = useState<'all' | 'shipped' | 'in_progress' | 'planned'>('all');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [stemImgFailed, setStemImgFailed] = useState(false);

  // Guest Explore & Legal Modals
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestShowcase, setGuestShowcase] = useState<GuestExploreShowcase | null>(null);
  const [guestLoading, setGuestLoading] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);

  // Login form & Phone OTP & Password Reset modal
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [phoneNumberInput, setPhoneNumberInput] = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState<ConfirmationResult | null>(null);
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [phoneResendCooldown, setPhoneResendCooldown] = useState(0);
  const [phoneAuthBusy, setPhoneAuthBusy] = useState(false);
  const [phoneAuthError, setPhoneAuthError] = useState<string | null>(null);

  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetModalError, setResetModalError] = useState<string | null>(null);
  const [resetModalSuccess, setResetModalSuccess] = useState<string | null>(null);

  // Firebase email/password action link state (?mode=resetPassword|verifyEmail&oobCode=...)
  const [actionMode, setActionMode] = useState<'resetPassword' | 'verifyEmail' | null>(null);
  const [actionOobCode, setActionOobCode] = useState('');
  const [actionEmail, setActionEmail] = useState('');
  const [actionNewPassword, setActionNewPassword] = useState('');
  const [actionConfirmPassword, setActionConfirmPassword] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const openResetModal = () => {
    hapticSelection();
    setResetEmail(loginEmail.trim());
    setResetModalError(null);
    setResetModalSuccess(null);
    setShowResetModal(true);
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = resetEmail.trim();
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      setResetModalError('Please enter a valid email address.');
      return;
    }
    setResetModalError(null);
    setResetBusy(true);
    try {
      if (isFirebaseConfigured) {
        await firebaseSendResetEmail(cleanedEmail).catch(() => undefined);
      }
      const msg = await onResetPassword(cleanedEmail);
      setResetModalSuccess(msg);
      setResetNotice(msg);
    } catch (err: unknown) {
      setResetModalError(
        err instanceof Error && err.message ? err.message : 'Unable to send password recovery request.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  const handleActionLinkResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (actionNewPassword.length < 8) {
      setActionError('New password must be at least 8 characters long.');
      return;
    }
    if (actionNewPassword !== actionConfirmPassword) {
      setActionError('New password and confirmation do not match.');
      return;
    }
    setActionBusy(true);
    try {
      await firebaseConfirmResetCode(actionOobCode, actionNewPassword);
      setActionSuccess('Password updated cleanly. You can now sign in with your new password.');
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to complete password reset.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenGuestExplore = async () => {
    hapticSelection();
    setShowGuestModal(true);
    if (!guestShowcase) {
      setGuestLoading(true);
      try {
        const data = await fetchGuestExploreShowcase();
        setGuestShowcase(data);
      } catch {
        setGuestShowcase(null);
      } finally {
        setGuestLoading(false);
      }
    }
  };

  // Registration shared fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [registerValidationError, setRegisterValidationError] = useState<string | null>(null);
  const [country, setCountry] = useState('Kenya');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [accessibilityMode, setAccessibilityMode] = useState<AccessibilityMode>('standard');

  // Student fields
  const [dateOfBirth, setDateOfBirth] = useState('2009-05-14');
  const [institutionName, setInstitutionName] = useState('Rift Valley STEM Academy');
  const [selectedInstitutionId, setSelectedInstitutionId] = useState('');
  const [educationalLevel, setEducationalLevel] = useState('Secondary');
  const [classGrade, setClassGrade] = useState('Grade 10');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [curriculum, setCurriculum] = useState<CurriculumSystem>('CBC');
  const [learningStyle, setLearningStyle] = useState<LearningStyleType>('Visual-Spatial');

  // Parent fields
  const [linkedStudentHint, setLinkedStudentHint] = useState('');
  const [linkCode, setLinkCode] = useState('');

  // Teacher fields
  const [teachingSubjects, setTeachingSubjects] = useState('Mathematics, Physics');
  const [qualifications, setQualifications] = useState('B.Ed Science');
  const [teacherLevel, setTeacherLevel] = useState<TeacherLevel>(1);

  // School Admin & Stakeholder fields
  const [adminPosition, setAdminPosition] = useState('Dean of Studies');
  const [schoolRegistrationCode, setSchoolRegistrationCode] = useState('');
  const [stakeholderAffiliation, setStakeholderAffiliation] = useState('');

  useEffect(() => {
    if (phoneResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setPhoneResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phoneResendCooldown]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const rawLink = (params.get('link') || '').trim().toUpperCase();
      if (/^PRW-[A-Z0-9]{4,12}$/.test(rawLink)) {
        setMode('register');
        setCategory('parent');
        setLinkCode(rawLink);
      }
      const fbMode = params.get('mode');
      const oobCode = (params.get('oobCode') || '').trim();
      if (oobCode && (fbMode === 'resetPassword' || fbMode === 'verifyEmail')) {
        setMode('action_link');
        setActionMode(fbMode);
        setActionOobCode(oobCode);
        setActionBusy(true);
        if (fbMode === 'resetPassword') {
          firebaseVerifyResetCode(oobCode)
            .then((resolvedEmail) => {
              setActionEmail(resolvedEmail);
              setActionError(null);
            })
            .catch((err: unknown) => {
              setActionError(
                err instanceof Error ? err.message : 'This password reset link is invalid or expired.'
              );
            })
            .finally(() => setActionBusy(false));
        } else {
          firebaseApplyEmailVerificationCode(oobCode)
            .then(() => {
              setActionSuccess(
                'Your email address has been verified. Sign in or refresh your PROWESSIFY session.'
              );
              setActionError(null);
            })
            .catch((err: unknown) => {
              setActionError(
                err instanceof Error ? err.message : 'Unable to apply email verification link.'
              );
            })
            .finally(() => setActionBusy(false));
        }
      }
    }
    listInstitutions()
      .then((list) => setInstitutions(list))
      .catch(() => setInstitutions([]));
    fetchPublicImpact()
      .then((metrics) => setPublicImpact(metrics))
      .catch(() => setPublicImpact(null));
    fetchRoadmapVotes(voterId)
      .then((res) => {
        setRoadmapVoteCounts(res.counts || {});
        setUserVotedKeys(res.userVotes || []);
      })
      .catch(() => undefined);
  }, [voterId]);

  const handleToggleRoadmapVote = async (milestoneKey: string) => {
    hapticSelection();
    setVotingKey(milestoneKey);
    try {
      const res = await toggleRoadmapVote(milestoneKey, voterId);
      setRoadmapVoteCounts((prev) => ({ ...prev, [milestoneKey]: res.count }));
      setUserVotedKeys((prev) =>
        res.voted
          ? Array.from(new Set([...prev, milestoneKey]))
          : prev.filter((k) => k !== milestoneKey)
      );
    } catch {
      // Keep UI responsive on transient network errors
    } finally {
      setVotingKey(null);
    }
  };

  const passwordMetrics = evaluatePasswordStrength(password);
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    setRegisterValidationError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setRegisterValidationError('Please enter both your first name and last name.');
      return;
    }
    if (!isEmailValid) {
      setRegisterValidationError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setRegisterValidationError('Password must be at least 8 characters long.');
      return;
    }
    if (!passwordsMatch) {
      setRegisterValidationError('Password and Confirm Password must match.');
      return;
    }
    if (!termsAccepted || !privacyAccepted) {
      setRegisterValidationError(
        'Please accept both the Terms of Service and Privacy Policy to continue.'
      );
      return;
    }

    void recordAuthFunnelStage('submitted', 'password');
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    await onRegister({
      category,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      displayName: fullName,
      email: email.trim(),
      password,
      language,
      accessibilityMode,
      country,
      phone,
      dateOfBirth,
      institutionId: selectedInstitutionId || undefined,
      institutionName,
      educationalLevel,
      classGrade,
      studentIdNumber,
      curriculum,
      learningStyle,
      linkedStudentHint,
      linkCode,
      teachingSubjects,
      qualifications,
      teacherLevel,
      adminPosition:
        category === 'stakeholder'
          ? stakeholderAffiliation.trim() || adminPosition
          : adminPosition,
      schoolRegistrationCode,
      termsAccepted,
      privacyAccepted,
      rememberMe: true,
    });
  };

  const handleStartPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneAuthError(null);
    if (!phoneNumberInput.trim().startsWith('+')) {
      setPhoneAuthError('Use international +E.164 format, e.g. +254712345678.');
      return;
    }
    setPhoneAuthBusy(true);
    try {
      const conf = await firebaseStartPhoneSignIn(
        phoneNumberInput.trim(),
        'prowessify-phone-recaptcha'
      );
      setPhoneConfirmation(conf);
      setPhoneResendCooldown(30);
    } catch (err: unknown) {
      setPhoneAuthError(err instanceof Error ? err.message : 'Unable to send verification SMS.');
    } finally {
      setPhoneAuthBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneConfirmation) return;
    setPhoneAuthError(null);
    setPhoneAuthBusy(true);
    try {
      const { idToken } = await firebaseConfirmPhoneOtp(phoneConfirmation, phoneOtpCode.trim());
      await onLoginWithFirebaseToken(idToken, rememberMe, category || 'student');
    } catch (err: unknown) {
      setPhoneAuthError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setPhoneAuthBusy(false);
    }
  };

  const radarAxes = [
    {
      label: 'Exam Mastery',
      value: compareFocus === 'studentB' ? 66 : 86,
      compareValue: compareFocus === 'both' ? 66 : undefined,
    },
    {
      label: 'Practical Problem-Solving',
      value: compareFocus === 'studentB' ? 92 : 61,
      compareValue: compareFocus === 'both' ? 92 : undefined,
    },
    {
      label: 'Leadership & Initiative',
      value: compareFocus === 'studentB' ? 89 : 54,
      compareValue: compareFocus === 'both' ? 89 : undefined,
    },
    {
      label: 'Consistency',
      value: compareFocus === 'studentB' ? 91 : 78,
      compareValue: compareFocus === 'both' ? 91 : undefined,
    },
    {
      label: 'Creative Synthesis',
      value: compareFocus === 'studentB' ? 88 : 58,
      compareValue: compareFocus === 'both' ? 88 : undefined,
    },
  ];

  const scrollToSection = (sectionId: string) => {
    hapticNav();
    setMode('welcome');
    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const isDark = themeMode === 'dark';

  return (
    <div className="min-h-screen bg-[var(--pf-canvas)] text-[var(--pf-ink)] flex flex-col">
      {/* Strict 3-Zone Editorial Frosted Top Bar */}
      <header className="sticky top-0 z-30 w-full pf-glass border-b border-[var(--pf-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('welcome');
              setCategory(null);
            }}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[var(--pf-ink)] font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img src="/icon.svg" alt="PROWESSIFY" className="w-7 h-7 rounded-xl shadow-sm" />
            <span>Prowessify</span>
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[var(--pf-muted)]">
            <a
              href="#capabilities"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('capabilities');
              }}
              className="hover:text-[var(--pf-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#comparison"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('comparison');
              }}
              className="hover:text-[var(--pf-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Beyond Grades
            </a>
            <a
              href="#roles"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('roles');
              }}
              className="hover:text-[var(--pf-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Roles
            </a>
            <a
              href="#downloads"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('downloads');
              }}
              className="hover:text-[var(--pf-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Downloads
            </a>
            <a
              href="#roadmap"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('roadmap');
              }}
              className="hover:text-[var(--pf-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Roadmap
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-[var(--pf-warning)]" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void handleOpenGuestExplore()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
              Guest Explore
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode('login');
              }}
              className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-accent)] border border-[var(--pf-border-strong)] rounded-xl hover:bg-[var(--pf-accent-soft)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode('register');
                setCategory(null);
                void recordAuthFunnelStage('started', 'password');
              }}
              className="px-4 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-24 md:pb-16">
        {maintenanceMode && (
          <div className="mb-8 p-4 rounded-2xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-sm text-[var(--pf-warning)] flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Scheduled platform maintenance is active. Native downloads remain available while account services sync.
            </span>
          </div>
        )}

        {authError && (
          <div className="mb-8 p-4 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-sm text-[var(--pf-danger)]">
            {authError}
          </div>
        )}

        {mode === 'welcome' && (
          <div className="space-y-16 sm:space-y-20">
            {/* Editorial Asymmetric Split Hero */}
            <section className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch pt-2 sm:pt-4">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
                <div className="space-y-5">
                  <p className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                    PROWESSIFY · Discover Potential · Learn Intelligently
                  </p>

                  <h1
                    className="font-display font-bold text-[var(--pf-ink)] leading-[1.06] tracking-tight max-w-2xl"
                    style={{ fontSize: 'clamp(2.35rem, 4.3vw, 3.85rem)' }}
                  >
                    Understand the individual behind the grades.
                  </h1>

                  <p className="text-base sm:text-lg text-[var(--pf-muted)] leading-relaxed max-w-xl">
                    Discover your strengths, master concepts with adaptive AI coaching, verify real-world portfolios, and navigate career pathways across CBC, 8-4-4, IGCSE, and IB.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        hapticNav();
                        setMode('register');
                        setCategory(null);
                        void recordAuthFunnelStage('started', 'password');
                      }}
                      className="inline-flex items-center gap-2 px-6 py-3.5 min-h-[48px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Create Account
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        hapticNav();
                        setMode('login');
                      }}
                      className="inline-flex items-center gap-2 px-5 py-3.5 min-h-[48px] text-sm font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-xl hover:border-[var(--pf-accent)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <LogIn className="w-4 h-4 text-[var(--pf-accent)]" />
                      Sign In
                    </button>

                    <button
                      type="button"
                      disabled={busy || !isFirebaseConfigured}
                      onClick={() => {
                        hapticSelection();
                        void onLoginWithGoogle(true, 'student');
                      }}
                      className="inline-flex items-center gap-2 px-5 py-3.5 min-h-[48px] text-sm font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-xl hover:border-[var(--pf-accent)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span className="w-4 h-4 rounded-full bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-[10px] font-bold flex items-center justify-center">
                        G
                      </span>
                      Continue with Google
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--pf-muted)]">
                    <button
                      type="button"
                      onClick={() => void handleOpenGuestExplore()}
                      className="inline-flex items-center gap-1.5 font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      Explore PROWESSIFY as Guest
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setLegalDoc('privacy')}
                      className="hover:text-[var(--pf-ink)] hover:underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setLegalDoc('terms')}
                      className="hover:text-[var(--pf-ink)] hover:underline cursor-pointer"
                    >
                      Terms of Service
                    </button>
                  </div>
                </div>

                {/* Quantitative Baseline Strip */}
                <div className="grid grid-cols-3 gap-6 pt-6 border-t border-[var(--pf-border)] max-w-2xl">
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[var(--pf-ink)] tabular-nums">
                      4 Curricula
                    </p>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      CBC, 8-4-4, IGCSE &amp; IB
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[var(--pf-ink)] tabular-nums">
                      5 Account Roles
                    </p>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      Learner to Stakeholder
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[var(--pf-ink)] tabular-nums">
                      3 Platforms
                    </p>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      Web, Android APK &amp; Windows
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Editorial Studio Frame + Live Learner Record Overlay */}
              <div className="lg:col-span-5 flex">
                <div className="relative w-full min-h-[340px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-[var(--pf-border)] bg-[#1E1B4B]">
                  {!heroImgFailed ? (
                    <img
                      src={heroAtelierImg}
                      alt="Sunlit STEM and humanities studio table with drafting compass and study notebook"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1E1B4B] to-[#312E81] text-white/90 p-8 text-center">
                      <div className="space-y-2">
                        <GraduationCap className="w-8 h-8 mx-auto text-indigo-200" />
                        <p className="text-sm font-semibold">Prowessify Learner Studio</p>
                      </div>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                  <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 text-white space-y-2">
                    <p className="text-xs text-white/75 font-medium">
                      Sample Holistic Record · Rift Valley STEM Academy
                    </p>
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <p className="text-base font-bold leading-snug">Amara Ochieng</p>
                        <p className="text-xs text-white/80">
                          Grade 10 CBC · Visual-Spatial · 4 Verified Artifacts
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                          85.4%
                        </p>
                        <p className="text-[11px] text-white/70">Term Mastery</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Asymmetric Bento Grid: Capabilities & Beyond Grades */}
            <section id="capabilities" className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--pf-border)] pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                    01. Holistic Assessment Architecture
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[var(--pf-ink)] mt-1">
                    One permanent record across exams, labs, and leadership
                  </h2>
                </div>
                <p className="text-sm text-[var(--pf-muted)] max-w-md">
                  Compare students across five human-potential axes without flattening practical makers or quiet analysts into a single class rank.
                </p>
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Tile 1 (7 Cols): Interactive Radar Comparison */}
                <div
                  id="comparison"
                  className="lg:col-span-7 pf-card p-6 sm:p-7 flex flex-col justify-between gap-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-bold text-[var(--pf-ink)]">
                        Multidimensional Student Comparison
                      </h3>
                      <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                        Toggle between profiles to inspect academic vs. practical leadership balance.
                      </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl self-start overflow-x-auto max-w-full">
                      <button
                        type="button"
                        onClick={() => {
                          hapticSelection();
                          setCompareFocus('both');
                        }}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          compareFocus === 'both'
                            ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                            : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                        }`}
                      >
                        Overlay Both
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hapticSelection();
                          setCompareFocus('studentA');
                        }}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          compareFocus === 'studentA'
                            ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                            : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                        }`}
                      >
                        Student A (85%)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hapticSelection();
                          setCompareFocus('studentB');
                        }}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          compareFocus === 'studentB'
                            ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                            : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                        }`}
                      >
                        Student B (66%)
                      </button>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-12 gap-6 items-center">
                    <div className="sm:col-span-6">
                      <HolisticRadarChart
                        axes={radarAxes}
                        primaryLabel={compareFocus === 'studentB' ? 'Student B (Marcus)' : 'Student A (Amara)'}
                        compareLabel={compareFocus === 'both' ? 'Student B (Marcus)' : undefined}
                      />
                    </div>
                    <div className="sm:col-span-6 space-y-5">
                      <div className="pb-4 border-b border-[var(--pf-border)] space-y-1">
                        <p className="text-xs font-semibold text-[var(--pf-accent)]">
                          Student A · Exam Specialist
                        </p>
                        <p className="font-mono text-base font-bold text-[var(--pf-ink)] tabular-nums">
                          85% Exam · 61% Practical
                        </p>
                        <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
                          Strong written mastery; Prowessify assigns open-ended engineering builds and collaborative synthesis.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--pf-success)]">
                          Student B · Systems Leader
                        </p>
                        <p className="font-mono text-base font-bold text-[var(--pf-ink)] tabular-nums">
                          66% Exam · 92% Practical
                        </p>
                        <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
                          Leads robotics builds and hardware teams; surfaces timed-exam pacing alongside STEM pathways.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tile 2 (5 Cols): Verified Practical Portfolios */}
                <div className="lg:col-span-5 pf-card overflow-hidden flex flex-col justify-between">
                  <div className="aspect-[16/10] bg-[var(--pf-surface-subtle)] overflow-hidden">
                    {!stemImgFailed ? (
                      <img
                        src={bentoStemImg}
                        alt="Student solar microgrid hardware prototype beside digital multimeter and lab notebook"
                        referrerPolicy="no-referrer"
                        onError={() => setStemImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[var(--pf-surface-subtle)] text-[var(--pf-accent)]">
                        <Compass className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[var(--pf-muted)]">
                      <span className="font-semibold text-[var(--pf-success)]">Teacher-Verified Artifact</span>
                      <span aria-hidden="true">·</span>
                      <span>CBC Exceeds Expectations</span>
                    </div>
                    <h3 className="text-lg font-bold text-[var(--pf-ink)]">
                      Evidence-Backed Portfolios
                    </h3>
                    <p className="text-sm text-[var(--pf-muted)] leading-relaxed">
                      Attach GitHub builds, lab notebooks, competition certificates, and fieldwork links—authenticated directly by Subject Teachers and Heads of Department.
                    </p>
                  </div>
                </div>

                {/* Tile 3 (5 Cols): Socratic AI Study Coach */}
                <div className="lg:col-span-5 pf-hero-surface p-6 sm:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200 inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      02. Socratic AI Study Coach
                    </p>
                    <h3 className="text-xl font-bold leading-snug text-white">
                      Guided reasoning that builds independence
                    </h3>
                    <p className="text-sm text-white/80 leading-relaxed">
                      Trained on the learner’s actual strengths, weak strands, and learning style—prompting step-by-step discovery instead of handing out final answers.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-white/15 space-y-2.5 text-xs">
                    <p className="text-indigo-200/80">Sample Physics Coaching Prompt</p>
                    <p className="text-white leading-relaxed font-medium">
                      “Before solving for total circuit efficiency, observe what happens to terminal voltage across the solar cell when shading doubles series resistance.”
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-emerald-300 pt-1">
                      <span>CBC Grade 10 Physics</span>
                      <span aria-hidden="true">·</span>
                      <span>Career Match: Renewable Energy Engineering</span>
                    </div>
                  </div>
                </div>

                {/* Tile 4 (7 Cols): Unified Role Ecosystem */}
                <div
                  id="roles"
                  className="lg:col-span-7 pf-card p-6 sm:p-7 flex flex-col justify-between gap-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                        03. Unified Role Ecosystem
                      </p>
                      <h3 className="text-xl font-bold text-[var(--pf-ink)] mt-1">
                        Select your role to launch your workspace
                      </h3>
                    </div>
                    <span className="text-xs text-[var(--pf-muted)]">
                      Click any role to register immediately
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3.5">
                    {[
                      {
                        role: 'student' as const,
                        index: '01',
                        title: 'Students',
                        summary: 'Log assessments, verify portfolios, chat with the AI Tutor, and track goals.',
                        icon: BookOpen,
                      },
                      {
                        role: 'parent' as const,
                        index: '02',
                        title: 'Parents & Guardians',
                        summary: 'Link via PRW-XXXXXX codes, approve consent, and message faculty.',
                        icon: Users,
                      },
                      {
                        role: 'teacher' as const,
                        index: '03',
                        title: 'Teachers (Level 1–5)',
                        summary: 'Grade CBC bands, verify student artifacts, and endorse leadership.',
                        icon: GraduationCap,
                      },
                      {
                        role: 'school_admin' as const,
                        index: '04',
                        title: 'School Administrators',
                        summary: 'Verify teaching staff, configure departments & classes, and oversee cohorts.',
                        icon: Compass,
                      },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.role}
                          type="button"
                          onClick={() => {
                            hapticSelection();
                            setMode('register');
                            setCategory(item.role);
                          }}
                          className="group text-left rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-4 hover:border-[var(--pf-accent)] hover:bg-[var(--pf-surface)] transition-all space-y-2 cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </div>
                              <span className="font-mono text-xs text-[var(--pf-muted)] tabular-nums">
                                {item.index}
                              </span>
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-[var(--pf-muted)] group-hover:text-[var(--pf-accent)] transition-colors" />
                          </div>
                          <h4 className="text-sm font-bold text-[var(--pf-ink)]">{item.title}</h4>
                          <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{item.summary}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Dedicated Native App Download & Windows System Specs Section */}
            <section id="downloads">
              <DownloadAppsPanel layout="section" />
            </section>

            {/* Community Product Roadmap */}
            <section id="roadmap" className="space-y-8">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--pf-border)] pb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                    02. Community Product Roadmap
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[var(--pf-ink)] mt-1">
                    What ships today, and what comes next
                  </h2>
                  <p className="text-sm text-[var(--pf-muted)] mt-1 max-w-2xl">
                    Clear release expectations for standalone Windows desktop installers, signed Android APK sync, and upcoming school administration tools.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter roadmap milestones"
                  className="flex items-center gap-1 p-1 bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl self-start overflow-x-auto max-w-full"
                >
                  {[
                    { id: 'all' as const, label: 'All Milestones' },
                    { id: 'shipped' as const, label: 'Shipped' },
                    { id: 'in_progress' as const, label: 'In Progress' },
                    { id: 'planned' as const, label: 'Planned' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={roadmapFilter === tab.id}
                      onClick={() => {
                        hapticSelection();
                        setRoadmapFilter(tab.id);
                      }}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        roadmapFilter === tab.id
                          ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                          : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Community User Impact Counter */}
              <div className="pf-hero-surface p-6 sm:p-7 grid sm:grid-cols-12 gap-6 items-center">
                <div className="sm:col-span-6 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                    User Impact
                  </p>
                  <h3 className="text-xl font-bold leading-snug text-white">
                    Active learner community on Prowessify
                  </h3>
                  <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                    Live enrollment count tracked across verified student workspaces and partner institutions.
                  </p>
                </div>

                <div className="sm:col-span-6 grid grid-cols-3 gap-4 sm:gap-6 sm:border-l sm:border-white/15 sm:pl-6">
                  <div>
                    <p
                      data-testid="user-impact-active-students"
                      className="font-mono text-2xl sm:text-3xl font-bold text-emerald-300 tabular-nums"
                    >
                      {publicImpact ? publicImpact.activeStudents.toLocaleString() : '—'}
                    </p>
                    <p className="text-xs text-white/75 mt-1">Active Students</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                      {publicImpact
                        ? publicImpact.partnerInstitutions.toLocaleString()
                        : institutions.length.toLocaleString()}
                    </p>
                    <p className="text-xs text-white/75 mt-1">Partner Schools</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                      {publicImpact ? publicImpact.verifiedArtifacts.toLocaleString() : '—'}
                    </p>
                    <p className="text-xs text-white/75 mt-1">Portfolio Artifacts</p>
                  </div>
                </div>
              </div>

              {/* Native Client Build Progress Tracks */}
              <div className="pf-card p-6 grid md:grid-cols-2 gap-8 divide-y md:divide-y-0 md:divide-x divide-[var(--pf-border)]">
                {[
                  {
                    name: 'Native Windows EXE',
                    stage: 'In Alpha',
                    percent: 65,
                    target: 'Q1 2027 · Offline Electron + SQLite Bundle',
                    detail: 'Desktop launcher v1.2.0 is live today; full offline Chromium + local database packaging is in alpha testing.',
                    icon: Monitor,
                    activeStep: 1,
                    fillClass: 'bg-[var(--pf-accent)]',
                  },
                  {
                    name: 'Android APK',
                    stage: 'Beta',
                    percent: 85,
                    target: 'Q1 2027 · Play Store & Offline Sync',
                    detail: 'Signed Prowessify.apk v1.2.0 is live; background assessment queue and push alert channels are in beta.',
                    icon: Smartphone,
                    activeStep: 2,
                    fillClass: 'bg-[var(--pf-success)]',
                  },
                ].map((track, idx) => {
                  const Icon = track.icon;
                  const steps = ['Designing', 'In Alpha', 'Beta', 'Release'];
                  return (
                    <div
                      key={track.name}
                      className={`space-y-4 ${idx === 1 ? 'pt-6 md:pt-0 md:pl-8' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-accent)] border border-[var(--pf-border)] flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-[var(--pf-ink)]">{track.name}</h3>
                            <p className="text-xs text-[var(--pf-muted)]">{track.target}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-semibold text-[var(--pf-accent)]">{track.stage}</p>
                          <p className="font-mono text-sm font-bold text-[var(--pf-ink)] tabular-nums">
                            {track.percent}%
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div
                          role="progressbar"
                          aria-label={`${track.name} development progress`}
                          aria-valuenow={track.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="h-2.5 w-full rounded-full bg-[var(--pf-surface-subtle)] overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${track.fillClass}`}
                            style={{ width: `${track.percent}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-4 text-[11px]">
                          {steps.map((step, sIdx) => (
                            <span
                              key={step}
                              className={`${
                                sIdx === 0
                                  ? 'text-left'
                                  : sIdx === steps.length - 1
                                    ? 'text-right'
                                    : 'text-center'
                              } ${
                                sIdx === track.activeStep
                                  ? 'font-bold text-[var(--pf-ink)]'
                                  : sIdx < track.activeStep
                                    ? 'font-medium text-[var(--pf-success)]'
                                    : 'text-[var(--pf-muted)]'
                              }`}
                            >
                              {step}
                            </span>
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{track.detail}</p>
                    </div>
                  );
                })}
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    key: 'v12-core',
                    status: 'shipped' as const,
                    statusLabel: 'Shipped',
                    stage: 'Released',
                    progress: 100,
                    window: 'v1.2.0 · Live Now',
                    platform: 'Web · Android APK · Windows Launcher',
                    title: 'Core Platform, Signed APK & Windows App',
                    summary:
                      'Live CBC, 8-4-4, IGCSE, and IB learner records, Socratic AI coaching, signed Prowessify.apk, and Prowessify-Windows.exe desktop launcher with SHA-256 verification.',
                    actionLabel: 'Go to Downloads',
                    actionTarget: 'downloads',
                  },
                  {
                    key: 'win-exe-offline',
                    status: 'in_progress' as const,
                    statusLabel: 'In Progress',
                    stage: 'In Alpha',
                    progress: 65,
                    window: 'Q1 2027',
                    platform: 'Windows 10 / 11 (x64 & ARM64)',
                    title: 'Standalone Offline Windows EXE Installer',
                    summary:
                      'Full self-contained desktop installer bundling the Electron runtime and local SQLite cache so computer labs operate offline without browser dependencies.',
                  },
                  {
                    key: 'android-apk-sync',
                    status: 'in_progress' as const,
                    statusLabel: 'In Progress',
                    stage: 'Beta',
                    progress: 85,
                    window: 'Q1 2027',
                    platform: 'Android 8.0+ · Capacitor Native',
                    title: 'Offline-First Native Android APK & Push Alerts',
                    summary:
                      'Background assessment queuing for low-connectivity regions, biometric sign-in, and real-time parent-teacher message notifications.',
                  },
                  {
                    key: 'bulk-knec-importer',
                    status: 'planned' as const,
                    statusLabel: 'Planned',
                    stage: 'Designing',
                    progress: 30,
                    window: 'Q2 2027',
                    platform: 'School Administrators · All Curricula',
                    title: 'Bulk KNEC / CSV Cohort Importer',
                    summary:
                      'Upload term exam sheets and national candidate rosters in one validated pass to populate whole grade levels accurately.',
                  },
                  {
                    key: 'cross-platform-desktop',
                    status: 'planned' as const,
                    statusLabel: 'Planned',
                    stage: 'Designing',
                    progress: 20,
                    window: 'Q2 2027',
                    platform: 'macOS Universal · Linux AppImage',
                    title: 'Cross-Platform Desktop Parity Builds',
                    summary:
                      'Signed .dmg and AppImage desktop releases sharing the same local persistence and auto-update channel as the Windows EXE.',
                  },
                  {
                    key: 'scholarship-dossiers',
                    status: 'planned' as const,
                    statusLabel: 'Planned',
                    stage: 'Designing',
                    progress: 15,
                    window: 'Q3 2027',
                    platform: 'Students & Guardians',
                    title: 'Verifiable University & Scholarship Dossiers',
                    summary:
                      'Tamper-evident PDF and JSON transcripts uniting term mastery, CBC competency bands, and teacher-endorsed portfolio artifacts.',
                  },
                ]
                  .filter((item) => roadmapFilter === 'all' || item.status === roadmapFilter)
                  .map((item) => {
                    const voteCount = roadmapVoteCounts[item.key] ?? 0;
                    const hasVoted = userVotedKeys.includes(item.key);
                    return (
                      <div
                        key={item.key}
                        className="pf-card p-6 flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                                  item.status === 'shipped'
                                    ? 'text-[var(--pf-success)]'
                                    : item.status === 'in_progress'
                                      ? 'text-[var(--pf-accent)]'
                                      : 'text-[var(--pf-muted)]'
                                }`}
                              >
                                {item.status === 'shipped' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {item.statusLabel}
                              </span>
                              <span className="text-[var(--pf-muted)]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono text-[var(--pf-muted)] tabular-nums truncate">
                                {item.window}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={votingKey === item.key}
                              onClick={() => void handleToggleRoadmapVote(item.key)}
                              aria-pressed={hasVoted}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 tabular-nums ${
                                hasVoted
                                  ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                                  : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:border-[var(--pf-accent)]'
                              }`}
                            >
                              <ThumbsUp className="w-3 h-3" />
                              <span>{voteCount}</span>
                              <span>{hasVoted ? 'Voted' : 'Vote'}</span>
                            </button>
                          </div>

                          <h3 className="text-base font-bold text-[var(--pf-ink)] leading-snug">
                            {item.title}
                          </h3>

                          <p className="text-xs sm:text-sm text-[var(--pf-muted)] leading-relaxed">
                            {item.summary}
                          </p>
                        </div>

                        <div className="space-y-3 pt-2">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-[var(--pf-ink)]">
                                Stage: {item.stage}
                              </span>
                              <span className="font-mono text-[var(--pf-muted)] tabular-nums">
                                {item.progress}%
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${item.title} completion`}
                              aria-valuenow={item.progress}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-[var(--pf-surface-subtle)] overflow-hidden"
                            >
                              <div
                                className={`h-full rounded-full ${
                                  item.status === 'shipped'
                                    ? 'bg-[var(--pf-success)]'
                                    : item.status === 'in_progress'
                                      ? 'bg-[var(--pf-accent)]'
                                      : 'bg-[var(--pf-muted)]/50'
                                }`}
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          </div>

                          <div className="pt-3 border-t border-[var(--pf-border)] flex items-center justify-between gap-3 text-xs">
                            <span className="text-[var(--pf-muted)] truncate">{item.platform}</span>
                            {item.actionTarget && (
                              <button
                                type="button"
                                onClick={() => scrollToSection(item.actionTarget!)}
                                className="inline-flex items-center gap-1 font-semibold text-[var(--pf-accent)] hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                              >
                                {item.actionLabel}
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          </div>
        )}

        {/* LOG IN VIEW */}
        {mode === 'login' && (
          <div className="max-w-md mx-auto pf-card p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                Account Sign-In
              </p>
              <h2 className="text-2xl font-bold text-[var(--pf-ink)] mt-1">Log In to Prowessify</h2>
              <p className="text-sm text-[var(--pf-muted)] mt-1">
                Sign in securely. Your role, hierarchy level, and workspace load automatically.
              </p>
            </div>

            {isFirebaseConfigured && (
              <div
                role="tablist"
                aria-label="Sign-in method"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMethod === 'email'}
                  onClick={() => setLoginMethod('email')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    loginMethod === 'email'
                      ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  Email &amp; Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMethod === 'phone'}
                  onClick={() => setLoginMethod('phone')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    loginMethod === 'phone'
                      ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-xs'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  Phone SMS OTP
                </button>
              </div>
            )}

            {loginMethod === 'email' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void onLoginWithEmail(loginEmail, loginPassword, rememberMe);
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@school.edu"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-[var(--pf-ink)]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={openResetModal}
                      className="text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={`${INPUT_CLASS} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 p-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--pf-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-[var(--pf-border-strong)]"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                {resetNotice && (
                  <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs text-[var(--pf-success)] leading-relaxed">
                    {resetNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 min-h-[48px] px-4 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {busy ? 'Signing in...' : 'Log In'}
                </button>

                {isFirebaseConfigured && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onLoginWithGoogle(rememberMe, category || 'student')}
                    className="w-full py-2.5 min-h-[44px] px-4 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl hover:border-[var(--pf-border-strong)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    Continue with Google
                  </button>
                )}
              </form>
            ) : (
              <div className="space-y-4">
                <div id="prowessify-phone-recaptcha" />
                {!phoneConfirmation ? (
                  <form onSubmit={handleStartPhoneOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Mobile Number (+E.164 format)
                      </label>
                      <input
                        type="tel"
                        required
                        value={phoneNumberInput}
                        onChange={(e) => setPhoneNumberInput(e.target.value)}
                        placeholder="+254712345678"
                        className={INPUT_CLASS}
                      />
                    </div>
                    {phoneAuthError && (
                      <div className="p-3 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
                        {phoneAuthError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={phoneAuthBusy}
                      className="w-full py-3 min-h-[48px] px-4 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                    >
                      {phoneAuthBusy ? 'Sending SMS...' : 'Send Verification Code'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Enter 6-Digit SMS Code sent to {phoneNumberInput}
                      </label>
                      <input
                        type="text"
                        required
                        value={phoneOtpCode}
                        onChange={(e) => setPhoneOtpCode(e.target.value)}
                        placeholder="123456"
                        className={`${INPUT_CLASS} font-mono tracking-widest`}
                      />
                    </div>
                    {phoneAuthError && (
                      <div className="p-3 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
                        {phoneAuthError}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        disabled={phoneResendCooldown > 0 || phoneAuthBusy}
                        onClick={() => setPhoneConfirmation(null)}
                        className="text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer disabled:opacity-50"
                      >
                        {phoneResendCooldown > 0
                          ? `Resend available in ${phoneResendCooldown}s`
                          : 'Change phone number'}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={phoneAuthBusy}
                      className="w-full py-3 min-h-[48px] px-4 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                    >
                      {phoneAuthBusy ? 'Verifying...' : 'Verify & Sign In'}
                    </button>
                  </form>
                )}
              </div>
            )}

            <p className="text-xs text-center text-[var(--pf-muted)]">
              New to Prowessify?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setCategory(null);
                }}
                className="text-[var(--pf-accent)] font-semibold hover:underline cursor-pointer"
              >
                Create an account
              </button>
            </p>
          </div>
        )}

        {/* FIREBASE EMAIL / PASSWORD ACTION LINK HANDLER */}
        {mode === 'action_link' && (
          <div className="max-w-md mx-auto pf-card p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                Account Verification &amp; Recovery
              </p>
              <h2 className="text-2xl font-bold text-[var(--pf-ink)] mt-1">
                {actionMode === 'resetPassword' ? 'Choose a New Password' : 'Email Verification'}
              </h2>
              {actionEmail && (
                <p className="text-xs text-[var(--pf-muted)] mt-1">Account: {actionEmail}</p>
              )}
            </div>

            {actionError && (
              <div className="p-3.5 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
                {actionError}
              </div>
            )}

            {actionSuccess && (
              <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs text-[var(--pf-success)] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{actionSuccess}</span>
              </div>
            )}

            {actionMode === 'resetPassword' && !actionSuccess && !actionError && (
              <form onSubmit={handleActionLinkResetSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                    New Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={actionNewPassword}
                    onChange={(e) => setActionNewPassword(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={actionConfirmPassword}
                    onChange={(e) => setActionConfirmPassword(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="w-full py-3 min-h-[46px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {actionBusy ? 'Updating Password...' : 'Save New Password'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                setMode('login');
                if (typeof window !== 'undefined') {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
              className="w-full py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl cursor-pointer"
            >
              Return to Sign In
            </button>
          </div>
        )}

        {/* CREATE ACCOUNT: STEP 1 "WHO ARE YOU?" -> STEP 2 ROLE FORM */}
        {mode === 'register' && (
          <div className="max-w-3xl mx-auto pf-card p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-[var(--pf-border)]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
                  {category ? 'Step 2 · Account Details' : 'Step 1 · Select Role'}
                </p>
                <h2 className="text-2xl font-bold text-[var(--pf-ink)] mt-1">
                  {category ? 'Complete Your Registration' : 'Who are you?'}
                </h2>
                <p className="text-sm text-[var(--pf-muted)] mt-1">
                  {category
                    ? 'Your selected role configures your Prowessify permissions and dashboard.'
                    : 'Choose your role to customize your workspace, verification flow, and tools.'}
                </p>
              </div>
              {category && (
                <button
                  type="button"
                  onClick={() => {
                    hapticSelection();
                    setCategory(null);
                  }}
                  className="px-3 py-2 min-h-[40px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-xl hover:opacity-90 cursor-pointer shrink-0"
                >
                  Change Role
                </button>
              )}
            </div>

            {!category ? (
              <div className="grid sm:grid-cols-2 gap-4">
                {[
                  {
                    id: 'student' as const,
                    title: 'Student',
                    desc: 'Track academics, extracurriculars, portfolios, AI Tutor, and career pathways.',
                    icon: BookOpen,
                  },
                  {
                    id: 'parent' as const,
                    title: 'Parent / Guardian',
                    desc: 'Link securely to your children, verify consent, and monitor holistic progress.',
                    icon: Users,
                  },
                  {
                    id: 'teacher' as const,
                    title: 'Teacher',
                    desc: 'Subject Teacher through Principal hierarchy. Verified by school leadership.',
                    icon: GraduationCap,
                  },
                  {
                    id: 'school_admin' as const,
                    title: 'School Administrator',
                    desc: 'Manage institutional registrations, classes, departments, and staff approvals.',
                    icon: Compass,
                  },
                  {
                    id: 'stakeholder' as const,
                    title: 'Educational Stakeholder',
                    desc: 'Sponsor, ministry, or partner oversight with verified institutional cohort access.',
                    icon: HeartHandshake,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setCategory(opt.id);
                      }}
                      className="text-left p-5 min-h-[120px] rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] hover:border-[var(--pf-accent)] hover:bg-[var(--pf-surface)] transition-all space-y-2 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h3 className="text-base font-bold text-[var(--pf-ink)]">{opt.title}</h3>
                      <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-5">
                {registerValidationError && (
                  <div className="p-3.5 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
                    {registerValidationError}
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      First Name
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="First name"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Last Name
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Last name"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@school.edu"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Password (min 8 characters · {passwordMetrics.label})
                    </label>
                    <div className="relative">
                      <input
                        type={showRegisterPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a secure password (min 8 characters)"
                        className={`${INPUT_CLASS} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegisterPassword((prev) => !prev)}
                        aria-label={showRegisterPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-2.5 p-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
                      >
                        {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {password.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] text-[var(--pf-muted)]">
                        <span className={`inline-flex items-center gap-1 ${passwordMetrics.checks.minLength ? 'text-[var(--pf-success)]' : ''}`}>
                          <Check className="w-3 h-3" /> 8+ chars
                        </span>
                        <span className={`inline-flex items-center gap-1 ${passwordMetrics.checks.hasUpper && passwordMetrics.checks.hasLower ? 'text-[var(--pf-success)]' : ''}`}>
                          <Check className="w-3 h-3" /> Mixed case
                        </span>
                        <span className={`inline-flex items-center gap-1 ${passwordMetrics.checks.hasNumber ? 'text-[var(--pf-success)]' : ''}`}>
                          <Check className="w-3 h-3" /> Number
                        </span>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      type={showRegisterPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Country
                    </label>
                    <input
                      type="text"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Preferred Language
                    </label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                      className={INPUT_CLASS}
                    >
                      <option value="en">English</option>
                      <option value="sw">Kiswahili</option>
                      <option value="fr">Français</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Accessibility Mode
                    </label>
                    <select
                      value={accessibilityMode}
                      onChange={(e) => setAccessibilityMode(e.target.value as AccessibilityMode)}
                      className={INPUT_CLASS}
                    >
                      <option value="standard">Standard</option>
                      <option value="dyslexia-friendly">Dyslexia Spacing</option>
                      <option value="high-contrast">High Contrast</option>
                    </select>
                  </div>
                </div>

                {/* STUDENT REGISTRATION FIELDS */}
                {category === 'student' && (
                  <div className="pt-4 border-t border-[var(--pf-border)] grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        required
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Educational Institution
                      </label>
                      {institutions.length > 0 ? (
                        <select
                          value={selectedInstitutionId}
                          onChange={(e) => {
                            const inst = institutions.find((i) => i.id === e.target.value);
                            setSelectedInstitutionId(e.target.value);
                            if (inst) setInstitutionName(inst.name);
                          }}
                          className={INPUT_CLASS}
                        >
                          <option value="">Independent / Custom School</option>
                          {institutions.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({i.region})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Current Educational Level
                      </label>
                      <select
                        value={educationalLevel}
                        onChange={(e) => setEducationalLevel(e.target.value)}
                        className={INPUT_CLASS}
                      >
                        <option value="Primary">Primary</option>
                        <option value="Junior Secondary">Junior Secondary</option>
                        <option value="Secondary">Senior Secondary / High School</option>
                        <option value="University">University / College</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Class or Grade
                      </label>
                      <input
                        type="text"
                        required
                        value={classGrade}
                        onChange={(e) => setClassGrade(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Student ID Number (Optional)
                      </label>
                      <input
                        type="text"
                        value={studentIdNumber}
                        onChange={(e) => setStudentIdNumber(e.target.value)}
                        placeholder="e.g., ADM-2026-041"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Curriculum
                        </label>
                        <select
                          value={curriculum}
                          onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
                          className={INPUT_CLASS}
                        >
                          <option value="CBC">CBC</option>
                          <option value="8-4-4">8-4-4</option>
                          <option value="IGCSE">IGCSE</option>
                          <option value="IB">IB</option>
                          <option value="National Standard">National</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Learning Style
                        </label>
                        <select
                          value={learningStyle}
                          onChange={(e) => setLearningStyle(e.target.value as LearningStyleType)}
                          className={INPUT_CLASS}
                        >
                          <option value="Visual-Spatial">Visual-Spatial</option>
                          <option value="Kinesthetic-Practical">Kinesthetic</option>
                          <option value="Analytical-Sequential">Analytical</option>
                          <option value="Collaborative-Verbal">Collaborative</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* PARENT REGISTRATION FIELDS */}
                {category === 'parent' && (
                  <div className="pt-4 border-t border-[var(--pf-border)] grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+254 700 000 000"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Student Name / ID Details
                      </label>
                      <input
                        type="text"
                        required
                        value={linkedStudentHint}
                        onChange={(e) => setLinkedStudentHint(e.target.value)}
                        placeholder="Child's full name or school ID"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                        Student Link Code (Optional — enter now or verify in Parent Portal)
                      </label>
                      <input
                        type="text"
                        value={linkCode}
                        onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                        placeholder="PRW-XXXXXX"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </div>
                  </div>
                )}

                {/* TEACHER REGISTRATION FIELDS */}
                {category === 'teacher' && (
                  <div className="pt-4 border-t border-[var(--pf-border)] space-y-4">
                    <div className="p-3.5 bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 rounded-2xl text-xs text-[var(--pf-accent)] leading-relaxed">
                      Institutional Verification Policy: Teacher accounts start in Pending Verification until approved by your School Principal, School Administrator, or Platform Owner.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Educational Institution
                        </label>
                        {institutions.length > 0 ? (
                          <select
                            value={selectedInstitutionId}
                            onChange={(e) => {
                              const inst = institutions.find((i) => i.id === e.target.value);
                              setSelectedInstitutionId(e.target.value);
                              if (inst) setInstitutionName(inst.name);
                            }}
                            className={INPUT_CLASS}
                          >
                            <option value="">Custom / Other Institution</option>
                            {institutions.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.region})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            required
                            value={institutionName}
                            onChange={(e) => setInstitutionName(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Teaching Subjects
                        </label>
                        <input
                          type="text"
                          required
                          value={teachingSubjects}
                          onChange={(e) => setTeachingSubjects(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Teaching Qualifications
                        </label>
                        <input
                          type="text"
                          required
                          value={qualifications}
                          onChange={(e) => setQualifications(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Institutional Position / Designation
                        </label>
                        <select
                          value={teacherLevel}
                          onChange={(e) => setTeacherLevel(Number(e.target.value) as TeacherLevel)}
                          className={INPUT_CLASS}
                        >
                          <option value={1}>Level 1 · Subject Teacher</option>
                          <option value={2}>Level 2 · Class Teacher</option>
                          <option value={3}>Level 3 · Head of Department (HOD)</option>
                          <option value={4}>Level 4 · Deputy Principal</option>
                          <option value={5}>Level 5 · Principal</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* SCHOOL ADMINISTRATOR REGISTRATION FIELDS */}
                {category === 'school_admin' && (
                  <div className="pt-4 border-t border-[var(--pf-border)] space-y-4">
                    <div className="p-3.5 bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 rounded-2xl text-xs text-[var(--pf-accent)] leading-relaxed">
                      Institutional Verification Policy: School Administrator accounts require verification in the Platform Owner Console before accessing institution-wide records.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          School Name
                        </label>
                        <input
                          type="text"
                          required
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          School Registration Code
                        </label>
                        <input
                          type="text"
                          required
                          value={schoolRegistrationCode}
                          onChange={(e) => setSchoolRegistrationCode(e.target.value)}
                          placeholder="e.g., MOE-SCH-9482"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Administrative Position
                        </label>
                        <input
                          type="text"
                          required
                          value={adminPosition}
                          onChange={(e) => setAdminPosition(e.target.value)}
                          placeholder="e.g., School Registrar / Academic Director"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* EDUCATIONAL STAKEHOLDER REGISTRATION FIELDS */}
                {category === 'stakeholder' && (
                  <div className="pt-4 border-t border-[var(--pf-border)] space-y-4">
                    <div className="p-3.5 bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 rounded-2xl text-xs text-[var(--pf-accent)] leading-relaxed">
                      Oversight Policy: Stakeholder accounts receive read-only cohort analytics once approved by platform governance.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Organization / Affiliation
                        </label>
                        <input
                          type="text"
                          required
                          value={stakeholderAffiliation}
                          onChange={(e) => setStakeholderAffiliation(e.target.value)}
                          placeholder="e.g., Ministry STEM Initiative / Scholarship Board"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                          Partner Institution (Optional)
                        </label>
                        <input
                          type="text"
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-2 text-xs text-[var(--pf-muted)]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="rounded border-[var(--pf-border-strong)]"
                    />
                    <span>
                      I accept the{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('terms')}
                        className="text-[var(--pf-accent)] font-semibold hover:underline cursor-pointer"
                      >
                        Prowessify Terms of Service
                      </button>
                      .
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="rounded border-[var(--pf-border-strong)]"
                    />
                    <span>
                      I acknowledge the{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('privacy')}
                        className="text-[var(--pf-accent)] font-semibold hover:underline cursor-pointer"
                      >
                        Privacy &amp; Safeguarding Policy
                      </button>
                      .
                    </span>
                  </label>
                </div>

                <div className="pt-4 border-t border-[var(--pf-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span className="text-xs text-[var(--pf-muted)] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--pf-success)]" />
                    Credentials encrypted on our dedicated SQLite server
                  </span>
                  <button
                    type="submit"
                    disabled={
                      busy ||
                      !firstName.trim() ||
                      !lastName.trim() ||
                      !email.trim() ||
                      password.length < 8
                    }
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {busy ? 'Creating Account...' : 'Create Account'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[var(--pf-border)] bg-[var(--pf-surface)] pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--pf-muted)]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-[var(--pf-ink)]">Prowessify</span>
            <span aria-hidden="true">·</span>
            <span>Holistic Academic &amp; Portfolio Platform</span>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              onNavigateDeveloper();
            }}
            className="inline-flex items-center gap-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-accent)] font-medium cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Private Developer Console
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile quick actions"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 pf-glass border-t border-[var(--pf-border)] pb-safe"
      >
        <div className="grid grid-cols-3 gap-1 px-2 py-1.5">
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('welcome');
              setCategory(null);
            }}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
              mode === 'welcome'
                ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                : 'text-[var(--pf-muted)]'
            }`}
          >
            <Home className="w-4 h-4 mb-0.5" />
            Home
          </button>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('register');
              setCategory(null);
            }}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
              mode === 'register'
                ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                : 'text-[var(--pf-muted)]'
            }`}
          >
            <UserPlus className="w-4 h-4 mb-0.5" />
            Create
          </button>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('login');
            }}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl text-[11px] font-semibold cursor-pointer ${
              mode === 'login'
                ? 'text-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                : 'text-[var(--pf-muted)]'
            }`}
          >
            <LogIn className="w-4 h-4 mb-0.5" />
            Log In
          </button>
        </div>
      </nav>

      {/* GUEST EXPLORE SHOWCASE MODAL */}
      {showGuestModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-explore-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuestModal(false);
          }}
        >
          <div className="w-full max-w-2xl pf-card p-6 sm:p-7 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] flex items-center justify-center shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="guest-explore-title" className="text-lg font-bold text-[var(--pf-ink)]">
                    Guest Workspace Preview
                  </h3>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Read-only sample holistic learner record and platform metrics
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close guest explore dialog"
                onClick={() => setShowGuestModal(false)}
                className="p-2 rounded-xl text-[var(--pf-muted)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guestLoading ? (
              <div className="py-10 text-center text-sm text-[var(--pf-muted)]">
                Loading live sample learner showcase...
              </div>
            ) : guestShowcase ? (
              <div className="space-y-4">
                <p className="text-xs text-[var(--pf-muted)] leading-relaxed">
                  {guestShowcase.notice}
                </p>
                <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--pf-ink)]">
                      {guestShowcase.sampleLearner.alias}
                    </p>
                    <p className="text-xs text-[var(--pf-muted)]">
                      {guestShowcase.sampleLearner.gradeLevel} · {guestShowcase.sampleLearner.learningStyle}
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-lg font-bold text-[var(--pf-success)] tabular-nums">
                      {guestShowcase.stats.verifiedInstitutions} Schools
                    </p>
                    <p className="text-[11px] text-[var(--pf-muted)]">
                      {guestShowcase.stats.supportedCurricula.join(', ')}
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {guestShowcase.sampleLearner.holisticIndices.map((idxItem) => (
                    <div
                      key={idxItem.dimension}
                      className="p-3.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] flex items-center justify-between"
                    >
                      <span className="text-xs font-medium text-[var(--pf-ink)]">
                        {idxItem.dimension}
                      </span>
                      <span className="text-xs font-mono font-bold text-[var(--pf-accent)] tabular-nums">
                        {idxItem.score}%
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--pf-ink)]">Platform Highlights</p>
                  <ul className="space-y-1 text-xs text-[var(--pf-muted)]">
                    {guestShowcase.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--pf-success)] shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--pf-muted)]">
                Explore CBC, 8-4-4, IGCSE, and IB tracking, Socratic AI coaching, and verified teacher portfolios by creating a free learner or guardian account.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--pf-border)]">
              <button
                type="button"
                onClick={() => setShowGuestModal(false)}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowGuestModal(false);
                  setMode('register');
                  setCategory(null);
                }}
                className="px-5 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
              >
                Create Your Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEGAL POLICY MODAL */}
      {legalDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLegalDoc(null);
          }}
        >
          <div className="w-full max-w-lg pf-card p-6 sm:p-7 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="legal-modal-title" className="text-lg font-bold text-[var(--pf-ink)]">
                    {legalDoc === 'privacy'
                      ? 'Privacy & Safeguarding Policy'
                      : 'PROWESSIFY Terms of Service'}
                  </h3>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Non-clinical educational data protection standard
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close policy dialog"
                onClick={() => setLegalDoc(null)}
                className="p-2 rounded-xl text-[var(--pf-muted)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {legalDoc === 'privacy' ? (
              <div className="space-y-2.5 text-xs sm:text-sm text-[var(--pf-muted)] leading-relaxed">
                <p>
                  PROWESSIFY stores learner academic records, portfolio artifacts, and AI coaching outputs strictly for educational development. Records are scoped by role and verified guardian/institution links.
                </p>
                <p>
                  Minor accounts require verified parental or guardian consent before institutional AI telemetry or external linking features activate. No learner data is sold or used for third-party advertising.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs sm:text-sm text-[var(--pf-muted)] leading-relaxed">
                <p>
                  PROWESSIFY is a non-clinical educational assessment and study coaching platform. AI recommendations provide pedagogical support and must be reviewed alongside qualified educators and parents.
                </p>
                <p>
                  Institutional teachers, school administrators, and stakeholders are bound by safeguarding and confidentiality rules for any learner record accessed through their verified portal.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                className="px-5 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PASSWORD RESET MODAL */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="password-reset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resetBusy) {
              setShowResetModal(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !resetBusy) {
              setShowResetModal(false);
            }
          }}
        >
          <div className="w-full max-w-md pf-card p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="password-reset-modal-title"
                    className="text-lg font-bold text-[var(--pf-ink)]"
                  >
                    Reset Password
                  </h3>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Secure email-based account recovery
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close password reset dialog"
                disabled={resetBusy}
                onClick={() => setShowResetModal(false)}
                className="p-2 rounded-xl text-[var(--pf-muted)] hover:text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetModalSuccess ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 flex items-start gap-2.5 text-xs text-[var(--pf-success)] leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{resetModalSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    hapticNav();
                    setShowResetModal(false);
                  }}
                  className="w-full py-2.5 min-h-[44px] px-4 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer"
                >
                  Back to Log In
                </button>
              </div>
            ) : (
              <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
                <p className="text-xs sm:text-sm text-[var(--pf-muted)] leading-relaxed">
                  Enter the email address linked to your Prowessify account. We will submit a secure recovery request so your password can be reset safely.
                </p>

                <div>
                  <label
                    htmlFor="reset-account-email"
                    className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5"
                  >
                    Account Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--pf-muted)] absolute left-3.5 top-3.5" />
                    <input
                      id="reset-account-email"
                      type="email"
                      required
                      autoFocus
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="name@school.edu"
                      className={`${INPUT_CLASS} pl-10`}
                    />
                  </div>
                </div>

                {resetModalError && (
                  <div className="p-3 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
                    {resetModalError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setShowResetModal(false)}
                    className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {resetBusy ? 'Sending Request...' : 'Send Recovery Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
