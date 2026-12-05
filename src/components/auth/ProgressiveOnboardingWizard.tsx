import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  GraduationCap,
  HeartHandshake,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  listInstitutions,
  recordAuthFunnelStage,
  saveOnboardingProgress,
} from '../../lib/apiClient';
import { syncUserIdentityMirror } from '../../lib/firebase';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  CurriculumSystem,
  Institution,
  LearningStyleType,
  UserAccount,
  UserRole,
} from '../../types/prowessify';

type PublicCategory = 'student' | 'parent' | 'teacher' | 'school_admin' | 'stakeholder';

interface ProgressiveOnboardingWizardProps {
  userAccount: UserAccount;
  onCompleted: (updatedUser: UserAccount) => void;
  onSkipped: (updatedUser: UserAccount | null) => void;
}

const SUBJECT_OPTIONS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English & Literature',
  'Kiswahili',
  'History & Civics',
  'Geography',
  'Business Studies',
  'Fine Arts & Music',
];

const CAREER_INTEREST_OPTIONS = [
  'Software & AI Systems',
  'Renewable Energy & Climate',
  'Biomedical & Health',
  'Mechanical & Robotics',
  'Architecture & Design',
  'Public Policy & Law',
  'Finance & Entrepreneurship',
  'Education & Research',
];

function resolveInitialCategory(role: UserRole): PublicCategory {
  if (
    role === 'student' ||
    role === 'parent' ||
    role === 'teacher' ||
    role === 'school_admin' ||
    role === 'stakeholder'
  ) {
    return role;
  }
  return 'student';
}

export const ProgressiveOnboardingWizard: React.FC<ProgressiveOnboardingWizardProps> = ({
  userAccount,
  onCompleted,
  onSkipped,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<PublicCategory>(() =>
    resolveInitialCategory(userAccount.role)
  );
  const [country, setCountry] = useState(userAccount.country || 'Kenya');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState(userAccount.institutionId || '');
  const [institutionName, setInstitutionName] = useState(userAccount.institutionName || '');

  // Role fields
  const [classGrade, setClassGrade] = useState(userAccount.classGrade || 'Grade 10');
  const [curriculum, setCurriculum] = useState<CurriculumSystem>('CBC');
  const [learningStyle, setLearningStyle] = useState<LearningStyleType>('Visual-Spatial');

  const [relationshipToStudent, setRelationshipToStudent] = useState(
    userAccount.onboardingData?.relationshipToStudent || 'Parent / Legal Guardian'
  );
  const [linkCode, setLinkCode] = useState('');

  const [teachingSubjects, setTeachingSubjects] = useState(
    userAccount.teachingSubjects || 'Mathematics, Integrated Science'
  );
  const [departmentFocus, setDepartmentFocus] = useState(
    userAccount.onboardingData?.departmentFocus || 'STEM & Applied Sciences'
  );

  const [adminPosition, setAdminPosition] = useState(
    userAccount.adminPosition || 'Academic Registrar'
  );
  const [stakeholderAffiliation, setStakeholderAffiliation] = useState(
    userAccount.onboardingData?.stakeholderAffiliation || ''
  );

  // Step 3 interests & goals
  const [goalsFocus, setGoalsFocus] = useState(userAccount.onboardingData?.goalsFocus || '');
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>(
    userAccount.onboardingData?.preferredSubjects?.length
      ? userAccount.onboardingData.preferredSubjects
      : ['Mathematics', 'Computer Science']
  );
  const [careerInterests, setCareerInterests] = useState<string[]>(
    userAccount.onboardingData?.careerInterests?.length
      ? userAccount.onboardingData.careerInterests
      : ['Software & AI Systems']
  );

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    listInstitutions()
      .then((list) => setInstitutions(list))
      .catch(() => setInstitutions([]));
  }, []);

  const toggleTag = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    hapticSelection();
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else if (list.length < 6) {
      setter([...list, value]);
    }
  };

  const handleSkip = async () => {
    hapticSelection();
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await saveOnboardingProgress({
        skip: true,
        completed: false,
        completedSteps: [],
      });
      onSkipped(updated);
    } catch {
      onSkipped(null);
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await saveOnboardingProgress({
        completed: true,
        completedSteps: ['identity_role', 'workspace_context', 'goals_interests'],
        category,
        country: country.trim() || 'Kenya',
        institutionId: institutionId || undefined,
        institutionName: institutionName.trim() || undefined,
        classGrade: category === 'student' ? classGrade.trim() : undefined,
        curriculum: category === 'student' ? curriculum : undefined,
        learningStyle: category === 'student' ? learningStyle : undefined,
        relationshipToStudent: category === 'parent' ? relationshipToStudent.trim() : undefined,
        linkCode: category === 'parent' && linkCode.trim() ? linkCode.trim().toUpperCase() : undefined,
        teachingSubjects: category === 'teacher' ? teachingSubjects.trim() : undefined,
        departmentFocus: category === 'teacher' ? departmentFocus.trim() : undefined,
        adminPosition: category === 'school_admin' ? adminPosition.trim() : undefined,
        stakeholderAffiliation:
          category === 'stakeholder' ? stakeholderAffiliation.trim() : undefined,
        goalsFocus: goalsFocus.trim() || 'Strengthen practical mastery and consistent study habits',
        preferredSubjects,
        careerInterests,
      });

      void recordAuthFunnelStage(
        'onboarding_completed',
        updated.linkedProviders?.[0] || 'password'
      );
      await syncUserIdentityMirror({
        themeMode: updated.themeMode || 'light',
        preferredLanguage: updated.preferredLanguage || 'en',
        onboardingCompleted: true,
      }).catch(() => undefined);

      hapticSuccess();
      onCompleted(updated);
    } catch (err: unknown) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save onboarding details.');
    } finally {
      setBusy(false);
    }
  };

  const roleCards: {
    id: PublicCategory;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'student',
      title: 'Student / Learner',
      subtitle: 'Adaptive learning paths, study studio, and portfolios',
      icon: BookOpen,
    },
    {
      id: 'parent',
      title: 'Parent / Guardian',
      subtitle: 'Follow learner growth, consent ledger, and messages',
      icon: Users,
    },
    {
      id: 'teacher',
      title: 'Teacher / Educator',
      subtitle: 'Class assessment verification (school approval gated)',
      icon: GraduationCap,
    },
    {
      id: 'school_admin',
      title: 'School Administrator',
      subtitle: 'Institutional structure & faculty governance',
      icon: Building2,
    },
    {
      id: 'stakeholder',
      title: 'Educational Stakeholder',
      subtitle: 'Verified scholarship, NGO, or ministry partner oversight',
      icon: HeartHandshake,
    },
  ];

  const pct = step === 1 ? 34 : step === 2 ? 68 : 100;

  const fieldClass =
    'w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prowessify-onboarding-title"
    >
      <div className="max-w-2xl w-full bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 my-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--pf-accent)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Welcome to PROWESSIFY · Step {step} of 3
            </p>
            <h2
              id="prowessify-onboarding-title"
              className="text-xl sm:text-2xl font-bold text-[var(--pf-ink)]"
            >
              {step === 1 && `Personalize your space, ${userAccount.firstName || userAccount.displayName}`}
              {step === 2 && 'Connect your learning environment'}
              {step === 3 && 'Set your focus subjects and goals'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--pf-muted)]">
              Tailor your experience now or skip and adjust anytime from Account Settings.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSkip}
            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] rounded-xl hover:bg-[var(--pf-surface-subtle)] cursor-pointer shrink-0"
          >
            Skip for now
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 w-full rounded-full bg-[var(--pf-surface-subtle)] overflow-hidden"
        >
          <div
            className="h-full bg-[var(--pf-accent)] transition-all duration-300 rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs text-[var(--pf-danger)]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleFinish} className="space-y-5">
          {/* STEP 1: Confirm Role & Country */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                {roleCards.map((card) => {
                  const Icon = card.icon;
                  const active = category === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setCategory(card.id);
                      }}
                      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                        active
                          ? 'border-[var(--pf-accent)] bg-[var(--pf-accent-soft)]'
                          : 'border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] hover:border-[var(--pf-accent)]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="w-8 h-8 rounded-xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] flex items-center justify-center">
                          <Icon className="w-4 h-4" />
                        </div>
                        {active && (
                          <CheckCircle2 className="w-4 h-4 text-[var(--pf-accent)]" />
                        )}
                      </div>
                      <p className="text-sm font-bold text-[var(--pf-ink)]">
                        {card.title}
                      </p>
                      <p className="text-xs text-[var(--pf-muted)]">
                        {card.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                  Country / Region
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className={fieldClass}
                />
              </div>

              {(category === 'teacher' ||
                category === 'school_admin' ||
                category === 'stakeholder') && (
                <p className="text-xs text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl p-3">
                  Note: Privileged educator, administrator, and stakeholder roles require institutional verification before cohort records unlock.
                </p>
              )}
            </div>
          )}

          {/* STEP 2: Role Context */}
          {step === 2 && (
            <div className="space-y-4">
              {category === 'student' && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Class / Grade Level
                    </label>
                    <input
                      type="text"
                      value={classGrade}
                      onChange={(e) => setClassGrade(e.target.value)}
                      placeholder="e.g. Grade 10 or Year 2"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Curriculum System
                    </label>
                    <select
                      value={curriculum}
                      onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
                      className={fieldClass}
                    >
                      <option value="CBC">CBC</option>
                      <option value="8-4-4">8-4-4</option>
                      <option value="IGCSE">IGCSE</option>
                      <option value="IB">IB</option>
                      <option value="National Standard">National Standard</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Primary Learning Style
                    </label>
                    <select
                      value={learningStyle}
                      onChange={(e) => setLearningStyle(e.target.value as LearningStyleType)}
                      className={fieldClass}
                    >
                      <option value="Visual-Spatial">Visual-Spatial</option>
                      <option value="Kinesthetic-Practical">Kinesthetic-Practical</option>
                      <option value="Analytical-Sequential">Analytical-Sequential</option>
                      <option value="Collaborative-Verbal">Collaborative-Verbal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      School / Institution (Optional)
                    </label>
                    <select
                      value={institutionId}
                      onChange={(e) => {
                        const inst = institutions.find((i) => i.id === e.target.value);
                        setInstitutionId(e.target.value);
                        setInstitutionName(inst?.name || '');
                      }}
                      className={fieldClass}
                    >
                      <option value="">Independent Learner</option>
                      {institutions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.region})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {category === 'parent' && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Relationship to Student
                    </label>
                    <select
                      value={relationshipToStudent}
                      onChange={(e) => setRelationshipToStudent(e.target.value)}
                      className={fieldClass}
                    >
                      <option value="Mother">Mother</option>
                      <option value="Father">Father</option>
                      <option value="Parent / Legal Guardian">Parent / Legal Guardian</option>
                      <option value="Sponsor / Mentor">Sponsor / Mentor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Student Link Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={linkCode}
                      onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                      placeholder="PRW-XXXXXX"
                      className={`${fieldClass} font-mono`}
                    />
                  </div>
                </div>
              )}

              {category === 'teacher' && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Institution
                    </label>
                    <select
                      value={institutionId}
                      onChange={(e) => {
                        const inst = institutions.find((i) => i.id === e.target.value);
                        setInstitutionId(e.target.value);
                        setInstitutionName(inst?.name || '');
                      }}
                      className={fieldClass}
                    >
                      <option value="">Select school or leave independent</option>
                      {institutions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.region})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Department Focus
                    </label>
                    <input
                      type="text"
                      value={departmentFocus}
                      onChange={(e) => setDepartmentFocus(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Subjects Taught
                    </label>
                    <input
                      type="text"
                      value={teachingSubjects}
                      onChange={(e) => setTeachingSubjects(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}

              {(category === 'school_admin' || category === 'stakeholder') && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      Institution / Partner School
                    </label>
                    {institutions.length > 0 ? (
                      <select
                        value={institutionId}
                        onChange={(e) => {
                          const inst = institutions.find((i) => i.id === e.target.value);
                          setInstitutionId(e.target.value);
                          setInstitutionName(inst?.name || '');
                        }}
                        className={fieldClass}
                      >
                        <option value="">Custom Institution Name</option>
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
                        className={fieldClass}
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                      {category === 'school_admin'
                        ? 'Administrative Position'
                        : 'Organisation / Stakeholder Affiliation'}
                    </label>
                    <input
                      type="text"
                      value={category === 'school_admin' ? adminPosition : stakeholderAffiliation}
                      onChange={(e) =>
                        category === 'school_admin'
                          ? setAdminPosition(e.target.value)
                          : setStakeholderAffiliation(e.target.value)
                      }
                      placeholder={
                        category === 'school_admin'
                          ? 'e.g., Principal / Registrar'
                          : 'e.g., County Education Board / STEM Trust'
                      }
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Interests, Career Tracks & Goal Statement */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5">
                  Primary 90-Day Focus Goal
                </label>
                <input
                  type="text"
                  value={goalsFocus}
                  onChange={(e) => setGoalsFocus(e.target.value)}
                  placeholder="e.g., Build a verified engineering prototype and raise Calculus fluency"
                  className={fieldClass}
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--pf-ink)]">
                  Priority Subjects (up to 6)
                </p>
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_OPTIONS.map((subj) => {
                    const selected = preferredSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleTag(subj, preferredSubjects, setPreferredSubjects)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                            : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-muted)] border-[var(--pf-border)] hover:text-[var(--pf-ink)]'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--pf-ink)]">
                  Future Career &amp; Discovery Pathways (up to 6)
                </p>
                <div className="flex flex-wrap gap-2">
                  {CAREER_INTEREST_OPTIONS.map((track) => {
                    const selected = careerInterests.includes(track);
                    return (
                      <button
                        key={track}
                        type="button"
                        onClick={() => toggleTag(track, careerInterests, setCareerInterests)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--pf-success)] text-white border-[var(--pf-success)]'
                            : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-muted)] border-[var(--pf-border)] hover:text-[var(--pf-ink)]'
                        }`}
                      >
                        {track}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-[var(--pf-border)] flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  hapticSelection();
                  setStep((prev) => (prev === 3 ? 2 : 1));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            ) : (
              <span className="text-xs text-[var(--pf-muted)] inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                You can update any detail later
              </span>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => {
                  hapticSelection();
                  setStep((prev) => (prev === 1 ? 2 : 3));
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
              >
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {busy ? 'Saving Setup...' : 'Finish & Enter PROWESSIFY'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
