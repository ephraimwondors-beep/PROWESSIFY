import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Compass, GraduationCap, Lock, ShieldCheck, Users } from 'lucide-react';
import { auth } from '../lib/firebase';
import { listInstitutions } from '../lib/firestoreService';
import type {
  AccessibilityMode,
  CurriculumSystem,
  Institution,
  LearningStyleType,
  SupportedLanguage,
  TeacherLevel,
} from '../types/prowessify';
import { HolisticRadarChart } from './AnalyticsCharts';
import heroHolisticImg from '../assets/images/hero_holistic_potential_1795499190852.jpg';

export type PublicAccountCategory = 'student' | 'parent' | 'teacher' | 'school_admin';

export interface PublicRegistrationPayload {
  category: PublicAccountCategory;
  displayName: string;
  email: string;
  password?: string;
  authMethod: 'google' | 'email';
  language: SupportedLanguage;
  accessibilityMode: AccessibilityMode;
  country: string;
  phone?: string;
  dateOfBirth?: string;
  institutionId?: string;
  institutionName?: string;
  educationalLevel?: string;
  classGrade?: string;
  studentIdNumber?: string;
  curriculum?: CurriculumSystem;
  learningStyle?: LearningStyleType;
  linkedStudentHint?: string;
  linkCode?: string;
  teachingSubjects?: string;
  qualifications?: string;
  teacherLevel?: TeacherLevel;
  adminPosition?: string;
  schoolRegistrationCode?: string;
}

interface PublicAuthViewProps {
  onLoginWithGoogle: () => Promise<void>;
  onLoginWithEmail: (email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onRegister: (payload: PublicRegistrationPayload) => Promise<void>;
  authError: string | null;
  busy: boolean;
  onNavigateDeveloper: () => void;
}

export const PublicAuthView: React.FC<PublicAuthViewProps> = ({
  onLoginWithGoogle,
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
    if (!auth.currentUser?.emailVerified) return;
    listInstitutions()
      .then((list) => setInstitutions(list))
      .catch(() => setInstitutions([]));
  }, []);

  const handleRegisterSubmit = async (authMethod: 'google' | 'email') => {
    if (!category) return;
    await onRegister({
      category,
      displayName,
      email,
      password: password || undefined,
      authMethod,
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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Public Top Bar */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setMode('welcome');
              setCategory(null);
            }}
            className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            Prowessify
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#philosophy" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Philosophy
            </a>
            <a href="#comparison" className="hover:text-slate-900 whitespace-nowrap shrink-0">
              Beyond Grades
            </a>
            <button
              type="button"
              onClick={() => setMode('register')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Log In
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setMode('login')}
              className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Log In
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">
        {authError && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {authError}
          </div>
        )}

        {/* WELCOME / TWO PRIMARY ENTRY OPTIONS */}
        {mode === 'welcome' && (
          <div className="space-y-14">
            <section id="philosophy" className="grid lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
                <p className="text-xs font-medium text-blue-700">
                  Prowessify Public Educational Ecosystem
                </p>
                <h1 className="text-4xl lg:text-5xl font-bold text-slate-900 leading-[1.12] tracking-tight max-w-2xl">
                  Understand the individual behind the grades.
                </h1>
                <p className="text-base lg:text-lg text-slate-600 leading-relaxed max-w-2xl">
                  A unified human-development platform for Students, Parents, Teachers, and School Administrators—combining CBC & 8-4-4 academic tracking, extracurricular portfolios, and adaptive Gemini AI guidance.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setCategory(null);
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Create an Account
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="px-6 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Log In
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={heroHolisticImg}
                    alt="Geometric glass prisms and drafting compass representing multidimensional student growth"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>

            {/* Student A vs B Comparison */}
            <section id="comparison" className="bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-100">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    Beyond Single Exam Ranks
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Compare two learners without collapsing their distinct talents into one number.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => setCompareFocus('both')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      compareFocus === 'both' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Overlay Both
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareFocus('studentA')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      compareFocus === 'studentA' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Student A (85%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareFocus('studentB')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      compareFocus === 'studentB' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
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
                <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
                  <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <p className="text-xs font-medium text-blue-700">Student A · Exam Specialist</p>
                    <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">85% Exam Average</p>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Excels in structured exams; Prowessify guides them toward open-ended creative application and practical design projects.
                    </p>
                  </div>
                  <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <p className="text-xs font-medium text-amber-700">Student B · Systems Leader</p>
                    <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">66% Exam · 92% Practical</p>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Leads robotics teams and solves hardware challenges; Prowessify surfaces timed-exam pacing strategies alongside STEM scholarships.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* LOG IN VIEW (NO ROLE SELECTION ON LOGIN!) */}
        {mode === 'login' && (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Log In to Prowessify</h2>
              <p className="text-sm text-slate-600 mt-1">
                Your saved account role and permissions are loaded automatically upon authentication.
              </p>
            </div>

            <button
              type="button"
              onClick={onLoginWithGoogle}
              disabled={busy}
              className="w-full py-2.5 px-4 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Authenticating...' : 'Continue with Google'}
            </button>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs text-slate-400">or email & password</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onLoginWithEmail(loginEmail, loginPassword);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    disabled={resetBusy || !loginEmail.trim()}
                    onClick={async () => {
                      setResetNotice(null);
                      setResetBusy(true);
                      try {
                        await onResetPassword(loginEmail);
                        setResetNotice(`Password reset link sent to ${loginEmail.trim()}. Check your inbox.`);
                      } catch {
                        // Error surfaced by authError
                      } finally {
                        setResetBusy(false);
                      }
                    }}
                    className="text-xs text-blue-700 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {resetBusy ? 'Sending...' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {resetNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {resetNotice}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Log In'}
              </button>
            </form>

            <p className="text-xs text-center text-slate-500">
              New to Prowessify?{' '}
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-blue-700 font-medium hover:underline cursor-pointer"
              >
                Create an account
              </button>
            </p>
          </div>
        )}

        {/* CREATE ACCOUNT: STEP 1 "WHO ARE YOU?" -> STEP 2 ROLE FORM */}
        {mode === 'register' && (
          <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-8 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {category ? 'Complete Your Registration' : 'Who are you?'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {category
                    ? 'Your selected category is permanently linked to your Prowessify account.'
                    : 'Select your role to configure permissions, required verification, and your personal dashboard.'}
                </p>
              </div>
              {category && (
                <button
                  type="button"
                  onClick={() => setCategory(null)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Change Category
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
                    desc: 'Subject Teacher through Principal hierarchy. Requires institutional verification.',
                    icon: GraduationCap,
                  },
                  {
                    id: 'school_admin' as const,
                    title: 'School Administrator',
                    desc: 'Manage institutional registrations, classes, and departments. Requires verification.',
                    icon: Compass,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategory(opt.id)}
                      className="text-left p-5 rounded-xl border border-slate-200 hover:border-blue-600 hover:bg-blue-50/30 transition-colors space-y-2 cursor-pointer"
                    >
                      <Icon className="w-5 h-5 text-blue-700" />
                      <h3 className="text-base font-bold text-slate-900">{opt.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Full legal name"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@school.edu"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                    <input
                      type="text"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Language</label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="en">English</option>
                        <option value="sw">Kiswahili</option>
                        <option value="fr">Français</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Accessibility</label>
                      <select
                        value={accessibilityMode}
                        onChange={(e) => setAccessibilityMode(e.target.value as AccessibilityMode)}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="standard">Standard</option>
                        <option value="dyslexia-friendly">Dyslexia Spacing</option>
                        <option value="high-contrast">High Contrast</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* STUDENT REGISTRATION FIELDS */}
                {category === 'student' && (
                  <div className="pt-4 border-t border-slate-100 grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                      <input
                        type="date"
                        required
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Educational Institution</label>
                      {institutions.length > 0 ? (
                        <select
                          value={selectedInstitutionId}
                          onChange={(e) => {
                            const inst = institutions.find((i) => i.id === e.target.value);
                            setSelectedInstitutionId(e.target.value);
                            if (inst) setInstitutionName(inst.name);
                          }}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Current Educational Level</label>
                      <select
                        value={educationalLevel}
                        onChange={(e) => setEducationalLevel(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Primary">Primary</option>
                        <option value="Junior Secondary">Junior Secondary</option>
                        <option value="Secondary">Senior Secondary / High School</option>
                        <option value="University">University / College</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Class or Grade</label>
                      <input
                        type="text"
                        required
                        value={classGrade}
                        onChange={(e) => setClassGrade(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Student ID Number (Optional)</label>
                      <input
                        type="text"
                        value={studentIdNumber}
                        onChange={(e) => setStudentIdNumber(e.target.value)}
                        placeholder="e.g., ADM-2026-041"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Curriculum</label>
                        <select
                          value={curriculum}
                          onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
                          className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="CBC">CBC</option>
                          <option value="8-4-4">8-4-4</option>
                          <option value="IGCSE">IGCSE</option>
                          <option value="IB">IB</option>
                          <option value="National Standard">National</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Learning Style</label>
                        <select
                          value={learningStyle}
                          onChange={(e) => setLearningStyle(e.target.value as LearningStyleType)}
                          className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  <div className="pt-4 border-t border-slate-100 grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+254 700 000 000"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Student Name / ID Details</label>
                      <input
                        type="text"
                        required
                        value={linkedStudentHint}
                        onChange={(e) => setLinkedStudentHint(e.target.value)}
                        placeholder="Child's full name or school ID"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Student Link Code (Optional — enter now or verify in Parent Portal)
                      </label>
                      <input
                        type="text"
                        value={linkCode}
                        onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                        placeholder="PRW-XXXXXX"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {/* TEACHER REGISTRATION FIELDS */}
                {category === 'teacher' && (
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      Institutional Verification Policy: Teacher accounts start in Pending Verification until approved by your School Principal, School Administrator, or Platform Owner.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Educational Institution</label>
                        <input
                          type="text"
                          required
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Teaching Subjects</label>
                        <input
                          type="text"
                          required
                          value={teachingSubjects}
                          onChange={(e) => setTeachingSubjects(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Teaching Qualifications</label>
                        <input
                          type="text"
                          required
                          value={qualifications}
                          onChange={(e) => setQualifications(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Institutional Position / Designation</label>
                        <select
                          value={teacherLevel}
                          onChange={(e) => setTeacherLevel(Number(e.target.value) as TeacherLevel)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      Institutional Verification Policy: School Administrator accounts require institutional verification before accessing school-wide records.
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
                        <input
                          type="text"
                          required
                          value={institutionName}
                          onChange={(e) => setInstitutionName(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">School Identification / Registration Code</label>
                        <input
                          type="text"
                          required
                          value={schoolRegistrationCode}
                          onChange={(e) => setSchoolRegistrationCode(e.target.value)}
                          placeholder="e.g., MOE-SCH-9482"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Administrative Position</label>
                        <input
                          type="text"
                          required
                          value={adminPosition}
                          onChange={(e) => setAdminPosition(e.target.value)}
                          placeholder="e.g., School Registrar / Academic Director"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Auth Completion */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Password (if creating email credentials)
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy || !displayName.trim() || !email.trim() || password.length < 6}
                      onClick={() => handleRegisterSubmit('email')}
                      className="py-2.5 px-4 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      Create Account with Email
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-slate-500">
                      Recommended: Instant verified authentication via Google
                    </span>
                    <button
                      type="button"
                      disabled={busy || !displayName.trim()}
                      onClick={() => handleRegisterSubmit('google')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {busy ? 'Creating Account...' : 'Complete Registration with Google'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Prowessify Public Application · Role-Based Educational Ecosystem</span>
          <button
            type="button"
            onClick={onNavigateDeveloper}
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            Private Developer Console
          </button>
        </div>
      </footer>
    </div>
  );
};
