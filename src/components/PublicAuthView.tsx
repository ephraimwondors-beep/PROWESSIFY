import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  GraduationCap,
  Home,
  Lock,
  LogIn,
  Monitor,
  ShieldCheck,
  Smartphone,
  ThumbsUp,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  fetchPublicImpact,
  fetchRoadmapVotes,
  listInstitutions,
  toggleRoadmapVote,
  type PublicImpactMetrics,
  type RegisterAccountInput,
} from '../lib/apiClient';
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
import { DownloadAppsPanel } from './PWAComponents';
import heroAtelierImg from '../assets/images/hero_academic_atelier_1795900599757.jpg';
import bentoStemImg from '../assets/images/bento_stem_prototype_1795900599638.jpg';

export type PublicAccountCategory = 'student' | 'parent' | 'teacher' | 'school_admin';

interface PublicAuthViewProps {
  onLoginWithEmail: (email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<string>;
  onRegister: (payload: RegisterAccountInput) => Promise<void>;
  authError: string | null;
  busy: boolean;
  maintenanceMode?: boolean;
  onNavigateDeveloper: () => void;
}

export const PublicAuthView: React.FC<PublicAuthViewProps> = ({
  onLoginWithEmail,
  onResetPassword,
  onRegister,
  authError,
  busy,
  maintenanceMode = false,
  onNavigateDeveloper,
}) => {
  const [mode, setMode] = useState<'welcome' | 'login' | 'register'>('welcome');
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
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const rawLink = (params.get('link') || '').trim().toUpperCase();
      if (/^PRW-[A-Z0-9]{4,12}$/.test(rawLink)) {
        setMode('register');
        setCategory('parent');
        setLinkCode(rawLink);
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

  const scrollToSection = (sectionId: string) => {
    hapticNav();
    setMode('welcome');
    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 w-full apple-glass border-b border-black/[0.07]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setMode('welcome');
              setCategory(null);
            }}
            className="text-lg font-bold tracking-tight text-[#1D1D1F] font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            Prowessify
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52525B]">
            <a
              href="#capabilities"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('capabilities');
              }}
              className="hover:text-[#1D1D1F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#comparison"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('comparison');
              }}
              className="hover:text-[#1D1D1F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Beyond Grades
            </a>
            <a
              href="#roles"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('roles');
              }}
              className="hover:text-[#1D1D1F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Roles
            </a>
            <a
              href="#downloads"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('downloads');
              }}
              className="hover:text-[#1D1D1F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Downloads
            </a>
            <a
              href="#roadmap"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('roadmap');
              }}
              className="hover:text-[#1D1D1F] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Roadmap
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setMode(mode === 'login' ? 'register' : 'login');
                setCategory(null);
              }}
              className="px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mode === 'login' ? 'Create Account' : 'Log In'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-24 md:pb-16">
        {maintenanceMode && (
          <div className="mb-8 p-4 rounded-2xl bg-[#B45309]/10 border border-[#B45309]/25 text-sm text-[#92400E] flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Scheduled platform maintenance is active. Native downloads remain available while account services sync.
            </span>
          </div>
        )}

        {authError && (
          <div className="mb-8 p-4 rounded-2xl bg-[#E90052]/8 border border-[#E90052]/25 text-sm text-[#A6003A]">
            {authError}
          </div>
        )}

        {mode === 'welcome' && (
          <div className="space-y-16 sm:space-y-20">
            {/* Editorial Asymmetric Hero */}
            <section className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch pt-2 sm:pt-4">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
                <div className="space-y-6">
                  <p className="text-sm font-medium text-[#37003C]">
                    Holistic Learner Records · Kenya &amp; Global Curricula
                  </p>

                  <h1
                    className="font-display font-bold text-[#1D1D1F] leading-[1.06] tracking-tight max-w-2xl"
                    style={{ fontSize: 'clamp(2.35rem, 4.3vw, 3.85rem)' }}
                  >
                    Understand the individual behind the grades.
                  </h1>

                  <p className="text-base sm:text-lg text-[#52525B] leading-relaxed max-w-xl">
                    Prowessify brings together verified academic records, practical engineering and arts portfolios, and Socratic study coaching across CBC, 8-4-4, IGCSE, and IB schools.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        hapticNav();
                        setMode('register');
                        setCategory(null);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-3.5 min-h-[48px] bg-[#37003C] text-white text-sm font-semibold rounded-xl hover:bg-[#240028] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Create Free Account
                      <ArrowRight className="w-4 h-4 text-[#00FF85]" />
                    </button>

                    <a
                      href="#downloads"
                      onClick={(e) => {
                        e.preventDefault();
                        scrollToSection('downloads');
                      }}
                      className="inline-flex items-center gap-2 px-5 py-3.5 min-h-[48px] text-sm font-semibold text-[#1D1D1F] bg-white border border-black/[0.1] rounded-xl hover:bg-black/[0.03] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-4 h-4 text-[#37003C]" />
                      Download Apps
                    </a>
                  </div>
                </div>

                {/* Quantitative Baseline Strip */}
                <div className="grid grid-cols-3 gap-6 pt-6 border-t border-black/[0.08] max-w-2xl">
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[#1D1D1F] tabular-nums">
                      4 Curricula
                    </p>
                    <p className="text-xs text-[#6E6E73] mt-0.5">CBC, 8-4-4, IGCSE &amp; IB</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[#1D1D1F] tabular-nums">
                      5 Educator Tiers
                    </p>
                    <p className="text-xs text-[#6E6E73] mt-0.5">Subject Teacher to Principal</p>
                  </div>
                  <div>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[#1D1D1F] tabular-nums">
                      3 Platforms
                    </p>
                    <p className="text-xs text-[#6E6E73] mt-0.5">Web, Android APK &amp; Windows</p>
                  </div>
                </div>
              </div>

              {/* Right Column: Editorial Studio Frame + Live Learner Record Overlay */}
              <div className="lg:col-span-5 flex">
                <div className="relative w-full min-h-[340px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-black/[0.08] bg-[#240028]">
                  {!heroImgFailed ? (
                    <img
                      src={heroAtelierImg}
                      alt="Sunlit STEM and humanities studio table with drafting compass and study notebook"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#37003C] to-[#19001C] text-white/80 p-8 text-center">
                      <div className="space-y-2">
                        <GraduationCap className="w-8 h-8 mx-auto text-[#00FF85]" />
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
                        <p className="font-mono text-lg font-bold text-[#00FF85] tabular-nums">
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
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
                <div>
                  <p className="text-xs font-semibold text-[#37003C]">
                    01. Holistic Assessment Architecture
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F] mt-1">
                    One permanent record across exams, labs, and leadership
                  </h2>
                </div>
                <p className="text-sm text-[#6E6E73] max-w-md">
                  Compare students across five human-potential axes without flattening practical makers or quiet analysts into a single class rank.
                </p>
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Tile 1 (7 Cols): Interactive Radar Comparison */}
                <div
                  id="comparison"
                  className="lg:col-span-7 bg-white border border-black/[0.07] rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#1D1D1F]">
                        Multidimensional Student Comparison
                      </h3>
                      <p className="text-xs text-[#6E6E73] mt-0.5">
                        Toggle between profiles to inspect academic vs. practical leadership balance.
                      </p>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl self-start overflow-x-auto max-w-full">
                      <button
                        type="button"
                        onClick={() => {
                          hapticSelection();
                          setCompareFocus('both');
                        }}
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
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
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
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
                        className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          compareFocus === 'studentB'
                            ? 'bg-white text-[#37003C] shadow-sm'
                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
                      <div className="pb-4 border-b border-black/[0.06] space-y-1">
                        <p className="text-xs font-semibold text-[#37003C]">
                          Student A · Exam Specialist
                        </p>
                        <p className="font-mono text-base font-bold text-[#1D1D1F] tabular-nums">
                          85% Exam · 61% Practical
                        </p>
                        <p className="text-xs text-[#6E6E73] leading-relaxed">
                          Strong written mastery; Prowessify assigns open-ended engineering builds and collaborative synthesis.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#047857]">
                          Student B · Systems Leader
                        </p>
                        <p className="font-mono text-base font-bold text-[#1D1D1F] tabular-nums">
                          66% Exam · 92% Practical
                        </p>
                        <p className="text-xs text-[#6E6E73] leading-relaxed">
                          Leads robotics builds and hardware teams; surfaces timed-exam pacing alongside STEM pathways.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tile 2 (5 Cols): Verified Practical Portfolios */}
                <div className="lg:col-span-5 bg-white border border-black/[0.07] rounded-2xl overflow-hidden flex flex-col justify-between">
                  <div className="aspect-[16/10] bg-[#E8E6E1] overflow-hidden">
                    {!stemImgFailed ? (
                      <img
                        src={bentoStemImg}
                        alt="Student solar microgrid hardware prototype beside digital multimeter and lab notebook"
                        referrerPolicy="no-referrer"
                        onError={() => setStemImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#F5F5F7] text-[#37003C]">
                        <Compass className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
                      <span className="font-semibold text-[#047857]">Teacher-Verified Artifact</span>
                      <span aria-hidden="true">·</span>
                      <span>CBC Exceeds Expectations</span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1D1D1F]">
                      Evidence-Backed Portfolios
                    </h3>
                    <p className="text-sm text-[#6E6E73] leading-relaxed">
                      Attach GitHub builds, lab notebooks, competition certificates, and fieldwork links—authenticated directly by Subject Teachers and Heads of Department.
                    </p>
                  </div>
                </div>

                {/* Tile 3 (5 Cols): Socratic AI Study Coach */}
                <div className="lg:col-span-5 rounded-2xl bg-[#240028] text-white p-6 sm:p-7 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <p className="text-xs font-medium text-[#00FF85]">
                      02. Socratic AI Study Coach
                    </p>
                    <h3 className="text-xl font-bold leading-snug">
                      Guided reasoning that builds independence
                    </h3>
                    <p className="text-sm text-white/75 leading-relaxed">
                      Trained on the learner’s actual strengths, weak strands, and learning style—prompting step-by-step discovery instead of handing out final answers.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-white/12 space-y-2.5 text-xs">
                    <p className="text-white/60">Sample Physics Coaching Prompt</p>
                    <p className="text-white/95 leading-relaxed font-medium">
                      “Before solving for total circuit efficiency, observe what happens to terminal voltage across the solar cell when shading doubles series resistance.”
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-[#00FF85] pt-1">
                      <span>CBC Grade 10 Physics</span>
                      <span aria-hidden="true">·</span>
                      <span>Career Match: Renewable Energy Engineering</span>
                    </div>
                  </div>
                </div>

                {/* Tile 4 (7 Cols): Unified Role Ecosystem */}
                <div
                  id="roles"
                  className="lg:col-span-7 bg-white border border-black/[0.07] rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#37003C]">03. Unified Role Ecosystem</p>
                      <h3 className="text-xl font-bold text-[#1D1D1F] mt-1">
                        Select your role to launch your workspace
                      </h3>
                    </div>
                    <span className="text-xs text-[#6E6E73]">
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
                          className="group text-left rounded-xl bg-[#F5F5F7] border border-black/[0.06] p-4 hover:border-[#37003C]/40 hover:bg-white transition-all space-y-2 cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-[#37003C] text-[#00FF85] flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </div>
                              <span className="font-mono text-xs text-[#6E6E73] tabular-nums">
                                {item.index}
                              </span>
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-[#6E6E73] group-hover:text-[#37003C] transition-colors" />
                          </div>
                          <h4 className="text-sm font-bold text-[#1D1D1F]">{item.title}</h4>
                          <p className="text-xs text-[#6E6E73] leading-relaxed">{item.summary}</p>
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
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-black/[0.08] pb-5">
                <div>
                  <p className="text-xs font-semibold text-[#37003C]">
                    02. Community Product Roadmap
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F] mt-1">
                    What ships today, and what comes next
                  </h2>
                  <p className="text-sm text-[#6E6E73] mt-1 max-w-2xl">
                    Clear release expectations for standalone Windows desktop installers, signed Android APK sync, and upcoming school administration tools.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter roadmap milestones"
                  className="flex items-center gap-1 p-1 bg-white border border-black/[0.07] rounded-xl self-start overflow-x-auto max-w-full"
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
                          ? 'bg-[#37003C] text-white'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Community User Impact Counter */}
              <div className="bg-[#240028] text-white rounded-2xl p-6 sm:p-7 grid sm:grid-cols-12 gap-6 items-center">
                <div className="sm:col-span-6 space-y-1.5">
                  <p className="text-xs font-medium text-[#00FF85]">User Impact</p>
                  <h3 className="text-xl font-bold leading-snug">
                    Active learner community on Prowessify
                  </h3>
                  <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                    Live enrollment count tracked across verified student workspaces and partner institutions.
                  </p>
                </div>

                <div className="sm:col-span-6 grid grid-cols-3 gap-4 sm:gap-6 sm:border-l sm:border-white/12 sm:pl-6">
                  <div>
                    <p
                      data-testid="user-impact-active-students"
                      className="font-mono text-2xl sm:text-3xl font-bold text-[#00FF85] tabular-nums"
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
              <div className="bg-white border border-black/[0.07] rounded-2xl p-6 grid md:grid-cols-2 gap-8 divide-y md:divide-y-0 md:divide-x divide-black/[0.06]">
                {[
                  {
                    name: 'Native Windows EXE',
                    stage: 'In Alpha',
                    percent: 65,
                    target: 'Q1 2027 · Offline Electron + SQLite Bundle',
                    detail: 'Desktop launcher v1.2.0 is live today; full offline Chromium + local database packaging is in alpha testing.',
                    icon: Monitor,
                    activeStep: 1,
                    fillClass: 'bg-[#37003C]',
                  },
                  {
                    name: 'Android APK',
                    stage: 'Beta',
                    percent: 85,
                    target: 'Q1 2027 · Play Store & Offline Sync',
                    detail: 'Signed Prowessify.apk v1.2.0 is live; background assessment queue and push alert channels are in beta.',
                    icon: Smartphone,
                    activeStep: 2,
                    fillClass: 'bg-[#047857]',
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
                          <div className="w-10 h-10 rounded-xl bg-[#F5F5F7] text-[#37003C] flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-[#1D1D1F]">{track.name}</h3>
                            <p className="text-xs text-[#6E6E73]">{track.target}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-semibold text-[#37003C]">{track.stage}</p>
                          <p className="font-mono text-sm font-bold text-[#1D1D1F] tabular-nums">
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
                          className="h-2.5 w-full rounded-full bg-[#F5F5F7] overflow-hidden"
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
                                  ? 'font-bold text-[#1D1D1F]'
                                  : sIdx < track.activeStep
                                    ? 'font-medium text-[#047857]'
                                    : 'text-[#6E6E73]'
                              }`}
                            >
                              {step}
                            </span>
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-[#6E6E73] leading-relaxed">{track.detail}</p>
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
                        className="bg-white border border-black/[0.07] rounded-2xl p-6 flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                                  item.status === 'shipped'
                                    ? 'text-[#047857]'
                                    : item.status === 'in_progress'
                                      ? 'text-[#37003C]'
                                      : 'text-[#6E6E73]'
                                }`}
                              >
                                {item.status === 'shipped' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {item.statusLabel}
                              </span>
                              <span className="text-[#6E6E73]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono text-[#6E6E73] tabular-nums truncate">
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
                                  ? 'bg-[#37003C] text-white border-[#37003C]'
                                  : 'bg-[#F5F5F7] text-[#1D1D1F] border-black/[0.08] hover:border-[#37003C]/40'
                              }`}
                            >
                              <ThumbsUp className="w-3 h-3" />
                              <span>{voteCount}</span>
                              <span>{hasVoted ? 'Voted' : 'Vote'}</span>
                            </button>
                          </div>

                          <h3 className="text-base font-bold text-[#1D1D1F] leading-snug">
                            {item.title}
                          </h3>

                          <p className="text-xs sm:text-sm text-[#6E6E73] leading-relaxed">
                            {item.summary}
                          </p>
                        </div>

                        <div className="space-y-3 pt-2">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-[#1D1D1F]">
                                Stage: {item.stage}
                              </span>
                              <span className="font-mono text-[#6E6E73] tabular-nums">
                                {item.progress}%
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${item.title} completion`}
                              aria-valuenow={item.progress}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-[#F5F5F7] overflow-hidden"
                            >
                              <div
                                className={`h-full rounded-full ${
                                  item.status === 'shipped'
                                    ? 'bg-[#047857]'
                                    : item.status === 'in_progress'
                                      ? 'bg-[#37003C]'
                                      : 'bg-[#6E6E73]/50'
                                }`}
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          </div>

                          <div className="pt-3 border-t border-black/[0.06] flex items-center justify-between gap-3 text-xs">
                            <span className="text-[#6E6E73] truncate">{item.platform}</span>
                            {item.actionTarget && (
                              <button
                                type="button"
                                onClick={() => scrollToSection(item.actionTarget)}
                                className="inline-flex items-center gap-1 font-semibold text-[#37003C] hover:underline shrink-0 cursor-pointer whitespace-nowrap"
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
          <div className="max-w-md mx-auto apple-card p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold text-[#37003C]">Account Sign-In</p>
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
                <p className="text-xs font-semibold text-[#37003C]">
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6E6E73]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-[#1D1D1F]">Prowessify</span>
            <span aria-hidden="true">·</span>
            <span>Holistic Academic &amp; Portfolio Platform</span>
          </div>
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
