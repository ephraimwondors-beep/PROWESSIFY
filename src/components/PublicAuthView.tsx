import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  GraduationCap,
  Home,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { listInstitutions, type RegisterAccountInput } from '../lib/apiClient';
import { hapticNav, hapticSelection } from '../lib/haptics';
import type {
  AccessibilityMode,
  CurriculumSystem,
  Institution,
  LearningStyleType,
  SupportedLanguage,
  TeacherLevel,
} from '../types/prowessify';
import { HolisticRadarChart } from './AnalyticsCharts';
import { DownloadAppsPanel, PWAInstallButton } from './PWAComponents';
import heroHolisticImg from '../assets/images/hero_holistic_potential_1795499190852.jpg';

export type PublicAccountCategory = 'student' | 'parent' | 'teacher' | 'school_admin';

interface PublicAuthViewProps {
  onLoginWithEmail: (email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<string>;
  onRegister: (payload: RegisterAccountInput) => Promise<void>;
  authError: string | null;
  busy: boolean;
  onNavigateDeveloper: () => void;
}

export const PublicAuthView: React.FC<PublicAuthViewProps> = ({
  onLoginWithEmail,
  onResetPassword,
  onRegister,
  authError,
  busy,
  onNavigateDeveloper,
}) => {
  const [mode, setMode] = useState<'welcome' | 'login' | 'register'>('welcome');
  const [category, setCategory] = useState<PublicAccountCategory | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [compareFocus, setCompareFocus] = useState<'both' | 'studentA' | 'studentB'>('both');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  // Registration shared fields
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  // School Admin fields
  const [adminPosition, setAdminPosition] = useState('Dean of Studies');
  const [schoolRegistrationCode, setSchoolRegistrationCode] = useState('');

  useEffect(() => {
    listInstitutions()
      .then((list) => setInstitutions(list))
      .catch(() => setInstitutions([]));
  }, []);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    await onRegister({
      category,
      displayName,
      email,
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
      adminPosition,
      schoolRegistrationCode,
    });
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

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* 3-Zone Apple Frosted Header */}
      <header className="sticky top-0 z-30 w-full apple-glass border-b border-black/[0.06]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('welcome');
              setCategory(null);
            }}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#1D1D1F] font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt="Prowessify emblem"
              className="w-8 h-8 rounded-xl shadow-sm"
            />
            <span>Prowessify</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6E6E73]">
            <a
              href="#comparison"
              onClick={() => {
                hapticNav();
                setMode('welcome');
              }}
              className="hover:text-[#37003C] transition-colors whitespace-nowrap shrink-0"
            >
              Beyond Grades
            </a>
            <a
              href="#downloads"
              onClick={() => {
                hapticNav();
                setMode('welcome');
              }}
              className="hover:text-[#37003C] transition-colors whitespace-nowrap shrink-0"
            >
              Download Apps
            </a>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode('register');
                setCategory(null);
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'register' ? 'text-[#37003C] font-semibold' : 'hover:text-[#37003C]'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode('login');
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login' ? 'text-[#37003C] font-semibold' : 'hover:text-[#37003C]'
              }`}
            >
              Log In
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode('login');
              }}
              className="px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Log In
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-24 md:pb-12">
        {authError && (
          <div className="mb-6 p-4 rounded-2xl bg-[#E90052]/8 border border-[#E90052]/25 text-sm text-[#A6003A]">
            {authError}
          </div>
        )}

        {/* WELCOME / PREMIER LEAGUE PLUM HERO + APPLE COMPARISON CARD */}
        {mode === 'welcome' && (
          <div className="space-y-10">
            <section id="philosophy" className="pl-hero-surface p-6 sm:p-10 lg:p-12 shadow-xl">
              <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <p className="text-xs font-semibold tracking-wider uppercase text-[#00FF85]">
                    Prowessify Holistic Learning Ecosystem
                  </p>
                  <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.1] tracking-tight max-w-2xl">
                    Understand the individual behind the grades.
                  </h1>
                  <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-2xl">
                    Built for Students, Parents, Teachers, and School Administrators across CBC, 8-4-4, IGCSE, and IB tracks—uniting verified academic mastery, extracurricular portfolios, and Gemini AI guidance inside an installable Android &amp; web app.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        hapticNav();
                        setMode('register');
                        setCategory(null);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-3 min-h-[48px] bg-[#00FF85] text-[#240028] text-sm font-bold rounded-xl hover:bg-[#34ffa0] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Create an Account
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        hapticNav();
                        setMode('login');
                      }}
                      className="inline-flex items-center justify-center px-6 py-3 min-h-[48px] text-sm font-semibold text-white bg-white/10 border border-white/20 rounded-xl hover:bg-white/18 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Log In
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/12 max-w-lg text-xs">
                    <div>
                      <p className="text-white/60">Curricula</p>
                      <p className="font-mono font-bold text-white mt-0.5 tabular-nums">CBC · 8-4-4 · IB</p>
                    </div>
                    <div>
                      <p className="text-white/60">Educator Tiers</p>
                      <p className="font-mono font-bold text-[#00FF85] mt-0.5 tabular-nums">Level 1–5</p>
                    </div>
                    <div>
                      <p className="text-white/60">Mobile App</p>
                      <p className="font-mono font-bold text-white mt-0.5">Offline-Ready PWA</p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="h-full min-h-[260px] sm:min-h-[320px] rounded-2xl overflow-hidden border border-white/15 bg-[#240028] shadow-2xl">
                    <img
                      src={heroHolisticImg}
                      alt="Geometric glass prisms and drafting compass representing multidimensional student growth"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Student A vs B Comparison */}
            <section id="comparison" className="apple-card p-6 sm:p-8">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-black/[0.06]">
                <div>
                  <h2 className="text-2xl font-bold text-[#1D1D1F]">
                    Beyond Single Exam Ranks
                  </h2>
                  <p className="text-sm text-[#6E6E73] mt-1">
                    Compare two learners without collapsing their distinct talents into one score.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl self-start overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setCompareFocus('both');
                    }}
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      compareFocus === 'both'
                        ? 'bg-white text-[#37003C] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      compareFocus === 'studentA'
                        ? 'bg-white text-[#37003C] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
                    className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      compareFocus === 'studentB'
                        ? 'bg-white text-[#37003C] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    Student B (66%)
                  </button>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-8 pt-6 items-center">
                <div className="lg:col-span-5">
                  <HolisticRadarChart
                    axes={radarAxes}
                    primaryLabel={compareFocus === 'studentB' ? 'Student B (Marcus)' : 'Student A (Amara)'}
                    compareLabel={compareFocus === 'both' ? 'Student B (Marcus)' : undefined}
                  />
                </div>
                <div className="lg:col-span-7 grid sm:grid-cols-2 gap-5">
                  <div className="p-5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-2">
                    <p className="text-xs font-semibold text-[#37003C]">Student A · Exam Specialist</p>
                    <p className="text-xl font-bold text-[#1D1D1F] font-mono tabular-nums">
                      85% Exam Average
                    </p>
                    <p className="text-sm text-[#6E6E73] leading-relaxed">
                      Excels in structured written exams; Prowessify guides her toward open-ended practical engineering and creative synthesis.
                    </p>
                  </div>
                  <div className="p-5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-2">
                    <p className="text-xs font-semibold text-[#047857]">Student B · Systems Leader</p>
                    <p className="text-xl font-bold text-[#1D1D1F] font-mono tabular-nums">
                      66% Exam · 92% Practical
                    </p>
                    <p className="text-sm text-[#6E6E73] leading-relaxed">
                      Captains robotics builds and hardware teams; Prowessify surfaces timed-exam pacing strategies alongside STEM scholarships.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Dedicated Native App Download Section */}
            <section id="downloads">
              <DownloadAppsPanel layout="section" />
            </section>
          </div>
        )}

        {/* LOG IN VIEW */}
        {mode === 'login' && (
          <div className="max-w-md mx-auto apple-card p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#37003C]">
                Account Sign-In
              </p>
              <h2 className="text-2xl font-bold text-[#1D1D1F] mt-1">Log In to Prowessify</h2>
              <p className="text-sm text-[#6E6E73] mt-1">
                Sign in with your email and password. Your role, hierarchy level, and workspace load automatically.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onLoginWithEmail(loginEmail, loginPassword);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@school.edu"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#37003C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#1D1D1F]">Password</label>
                  <button
                    type="button"
                    disabled={resetBusy || !loginEmail.trim()}
                    onClick={async () => {
                      setResetNotice(null);
                      setResetBusy(true);
                      try {
                        const msg = await onResetPassword(loginEmail);
                        setResetNotice(msg);
                      } catch {
                        // Surfaced in authError
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                    className="text-xs font-medium text-[#37003C] hover:underline disabled:opacity-45 cursor-pointer"
                  >
                    {resetBusy ? 'Sending...' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#37003C]"
                />
              </div>

              {resetNotice && (
                <div className="p-3.5 rounded-xl bg-[#047857]/10 border border-[#047857]/25 text-xs text-[#047857] leading-relaxed">
                  {resetNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 min-h-[48px] px-4 bg-[#37003C] text-white text-sm font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Log In'}
              </button>
            </form>

            <p className="text-xs text-center text-[#6E6E73]">
              New to Prowessify?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setCategory(null);
                }}
                className="text-[#37003C] font-semibold hover:underline cursor-pointer"
              >
                Create an account
              </button>
            </p>
          </div>
        )}

        {/* CREATE ACCOUNT: STEP 1 "WHO ARE YOU?" -> STEP 2 ROLE FORM */}
        {mode === 'register' && (
          <div className="max-w-3xl mx-auto apple-card p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-black/[0.06]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#37003C]">
                  {category ? 'Step 2 · Account Details' : 'Step 1 · Select Role'}
                </p>
                <h2 className="text-2xl font-bold text-[#1D1D1F] mt-1">
                  {category ? 'Complete Your Registration' : 'Who are you?'}
                </h2>
                <p className="text-sm text-[#6E6E73] mt-1">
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
                  className="px-3 py-2 min-h-[40px] text-xs font-semibold text-[#37003C] bg-[#37003C]/8 rounded-xl hover:bg-[#37003C]/14 cursor-pointer shrink-0"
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
                      className="text-left p-5 min-h-[120px] rounded-2xl bg-[#F5F5F7] border border-black/[0.06] hover:border-[#37003C] hover:bg-[#37003C]/[0.04] transition-all space-y-2 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#37003C] text-[#00FF85] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h3 className="text-base font-bold text-[#1D1D1F]">{opt.title}</h3>
                      <p className="text-xs text-[#6E6E73] leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Full legal name"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@school.edu"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Password (min 6 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Country
                    </label>
                    <input
                      type="text"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Preferred Language
                    </label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    >
                      <option value="en">English</option>
                      <option value="sw">Kiswahili</option>
                      <option value="fr">Français</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                      Accessibility Mode
                    </label>
                    <select
                      value={accessibilityMode}
                      onChange={(e) => setAccessibilityMode(e.target.value as AccessibilityMode)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                    >
                      <option value="standard">Standard</option>
                      <option value="dyslexia-friendly">Dyslexia Spacing</option>
                      <option value="high-contrast">High Contrast</option>
                    </select>
                  </div>
                </div>

                {/* STUDENT REGISTRATION FIELDS */}
                {category === 'student' && (
                  <div className="pt-4 border-t border-black/[0.06] grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        required
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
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
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Current Educational Level
                      </label>
                      <select
                        value={educationalLevel}
                        onChange={(e) => setEducationalLevel(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      >
                        <option value="Primary">Primary</option>
                        <option value="Junior Secondary">Junior Secondary</option>
                        <option value="Secondary">Senior Secondary / High School</option>
                        <option value="University">University / College</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Class or Grade
                      </label>
                      <input
                        type="text"
                        required
                        value={classGrade}
                        onChange={(e) => setClassGrade(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Student ID Number (Optional)
                      </label>
                      <input
                        type="text"
                        value={studentIdNumber}
                        onChange={(e) => setStudentIdNumber(e.target.value)}
                        placeholder="e.g., ADM-2026-041"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Curriculum
                        </label>
                        <select
                          value={curriculum}
                          onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
                          className="w-full px-2.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        >
                          <option value="CBC">CBC</option>
                          <option value="8-4-4">8-4-4</option>
                          <option value="IGCSE">IGCSE</option>
                          <option value="IB">IB</option>
                          <option value="National Standard">National</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Learning Style
                        </label>
                        <select
                          value={learningStyle}
                          onChange={(e) => setLearningStyle(e.target.value as LearningStyleType)}
                          className="w-full px-2.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                  <div className="pt-4 border-t border-black/[0.06] grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+254 700 000 000"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Student Name / ID Details
                      </label>
                      <input
                        type="text"
                        required
                        value={linkedStudentHint}
                        onChange={(e) => setLinkedStudentHint(e.target.value)}
                        placeholder="Child's full name or school ID"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                        Student Link Code (Optional — enter now or verify in Parent Portal)
                      </label>
                      <input
                        type="text"
                        value={linkCode}
                        onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                        placeholder="PRW-XXXXXX"
                        className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                      />
                    </div>
                  </div>
                )}

                {/* TEACHER REGISTRATION FIELDS */}
                {category === 'teacher' && (
                  <div className="pt-4 border-t border-black/[0.06] space-y-4">
                    <div className="p-3.5 bg-[#37003C]/[0.06] border border-[#37003C]/15 rounded-2xl text-xs text-[#37003C] leading-relaxed">
                      Institutional Verification Policy: Teacher accounts start in Pending Verification until approved by your School Principal, School Administrator, or Platform Owner.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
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
                            className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                            className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Teaching Subjects
                        </label>
                        <input
                          type="text"
                          required
                          value={teachingSubjects}
                          onChange={(e) => setTeachingSubjects(e.target.value)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Teaching Qualifications
                        </label>
                        <input
                          type="text"
                          required
                          value={qualifications}
                          onChange={(e) => setQualifications(e.target.value)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Institutional Position / Designation
                        </label>
                        <select
                          value={teacherLevel}
                          onChange={(e) => setTeacherLevel(Number(e.target.value) as TeacherLevel)}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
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
                  <div className="pt-4 border-t border-black/[0.06] space-y-4">
                    <div className="p-3.5 bg-[#37003C]/[0.06] border border-[#37003C]/15 rounded-2xl text-xs text-[#37003C] leading-relaxed">
                      Institutional Verification Policy: School Administrator accounts require verification in the Platform Owner Console before accessing institution-wide records.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          School Name
                        </label>
                        <input
                          type="text"
                          required
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          School Registration Code
                        </label>
                        <input
                          type="text"
                          required
                          value={schoolRegistrationCode}
                          onChange={(e) => setSchoolRegistrationCode(e.target.value)}
                          placeholder="e.g., MOE-SCH-9482"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                          Administrative Position
                        </label>
                        <input
                          type="text"
                          required
                          value={adminPosition}
                          onChange={(e) => setAdminPosition(e.target.value)}
                          placeholder="e.g., School Registrar / Academic Director"
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span className="text-xs text-[#6E6E73] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#047857]" />
                    Credentials encrypted on our dedicated SQLite server
                  </span>
                  <button
                    type="submit"
                    disabled={busy || !displayName.trim() || !email.trim() || password.length < 6}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] bg-[#37003C] text-white text-sm font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#00FF85]" />
                    {busy ? 'Creating Account...' : 'Create Account'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-black/[0.06] bg-white pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6E6E73]">
          <span>Prowessify Educational Ecosystem · Dedicated Server &amp; Mobile PWA</span>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              onNavigateDeveloper();
            }}
            className="inline-flex items-center gap-1.5 text-[#6E6E73] hover:text-[#37003C] font-medium cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Private Developer Console
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile quick actions"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 apple-glass border-t border-black/[0.08] pb-safe"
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
              mode === 'welcome' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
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
              mode === 'register' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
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
              mode === 'login' ? 'text-[#37003C] bg-[#37003C]/8' : 'text-[#6E6E73]'
            }`}
          >
            <LogIn className="w-4 h-4 mb-0.5" />
            Log In
          </button>
        </div>
      </nav>
    </div>
  );
};
