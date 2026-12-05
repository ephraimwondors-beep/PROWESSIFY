import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Brain,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  EyeOff,
  Flame,
  FlaskConical,
  GitBranch,
  HeartHandshake,
  Lightbulb,
  Puzzle,
  Rocket,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { HolisticMetrics } from '../../lib/analytics';
import {
  addDecisionHindsight,
  addDecisionJournalEntry,
  checkinPersonalChallenge,
  concludeLearningExperiment,
  createIndependentProject,
  createLearningExperiment,
  createPersonalChallenge,
  fetchGrowthMasteryBundle,
  saveCuriosityBriefToLibrary,
  submitCitizenshipScenario,
  submitCognitivePuzzle,
  submitRecommendationFeedback,
  submitTransferAssessment,
  submitValuesReflection,
  toggleCelebrationPrivacy,
  toggleIndependentProjectMilestone,
  type GrowthMasteryResponse,
} from '../../lib/expansionApiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../../lib/haptics';
import { downloadCustomStudentReportPdf } from '../../lib/pdfReport';
import type {
  AcademicRecord,
  AiDevelopmentReport,
  CareerMilestone,
  DevelopmentGoal,
  ExtracurricularActivity,
  FocusSession,
  GrowthNewsletter,
  PortfolioItem,
  StudentProfile,
  StudentSkill,
} from '../../types/prowessify';

type GrowthSubTab = 'timeline_readiness' | 'cognitive_transfer' | 'agency_citizenship';

interface GrowthMasteryPanelProps {
  student: StudentProfile;
  metrics: HolisticMetrics;
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  goals: DevelopmentGoal[];
  careerMilestones: CareerMilestone[];
  skills: StudentSkill[];
  focusSessions: FocusSession[];
  portfolioItems: PortfolioItem[];
  latestReport: AiDevelopmentReport | null;
  latestNewsletter: GrowthNewsletter | null;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const GrowthMasteryPanel: React.FC<GrowthMasteryPanelProps> = ({
  student,
  metrics,
  academics,
  extracurriculars,
  goals,
  careerMilestones,
  skills,
  focusSessions,
  portfolioItems,
  latestReport,
  latestNewsletter,
  onSuccess,
  onError,
}) => {
  const [subTab, setSubTab] = useState<GrowthSubTab>('timeline_readiness');
  const [bundle, setBundle] = useState<GrowthMasteryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [puzzleBanner, setPuzzleBanner] = useState<string | null>(null);

  // F16 Cognitive Puzzle
  const [selectedPuzzleKey, setSelectedPuzzleKey] = useState('');
  const [puzzleAnswer, setPuzzleAnswer] = useState('');
  const [puzzleStrategy, setPuzzleStrategy] = useState('');

  // F15 Transfer evaluation
  const [transferConcept, setTransferConcept] = useState('Proportional Ratio & Rate Scaling');
  const [transferContext, setTransferContext] = useState(
    'Design a solar-powered water pumping schedule for a 400-litre school garden tank.'
  );
  const [transferResponse, setTransferResponse] = useState('');

  // F20 Learning Experiment
  const [expTitle, setExpTitle] = useState('');
  const [expMethodA, setExpMethodA] = useState('Active Recall Flashcards (25 mins)');
  const [expMethodB, setExpMethodB] = useState('Structured Summary Mind-Maps (25 mins)');
  const [expMetric, setExpMetric] = useState('Next-day recall %');
  const [expConclusions, setExpConclusions] = useState<Record<string, string>>({});

  // F79 Rec feedback
  const [fbComment, setFbComment] = useState('');

  // F81 Challenge
  const [chalTitle, setChalTitle] = useState('');
  const [chalDays, setChalDays] = useState('7');
  const [chalPrompt, setChalPrompt] = useState('What concept clicked most clearly today?');
  const [checkinNotes, setCheckinNotes] = useState<Record<string, string>>({});

  // F83 Decision Journal
  const [decTitle, setDecTitle] = useState('');
  const [decOptions, setDecOptions] = useState('');
  const [decExpected, setDecExpected] = useState('');
  const [hindsightDrafts, setHindsightDrafts] = useState<Record<string, string>>({});

  // F86 Values Reflection
  const [valuesCsv, setValuesCsv] = useState('Curiosity, Integrity, Community Stewardship');
  const [motivationText, setMotivationText] = useState('');
  const [impactGoal, setImpactGoal] = useState('');

  // F87-F88 Citizenship & Media Literacy
  const [selectedCitizenKey, setSelectedCitizenKey] = useState('');
  const [citizenAnalysis, setCitizenAnalysis] = useState('');

  // F89 Independent Project
  const [indTitle, setIndTitle] = useState('');
  const [indTopic, setIndTopic] = useState('');
  const [indMilestonesCsv, setIndMilestonesCsv] = useState(
    'Define research scope, Gather baseline evidence, Build prototype, Reflect & present'
  );
  const [indNotes, setIndNotes] = useState('');

  // F80 Custom Report Builder
  const [repVerifiedOnly, setRepVerifiedOnly] = useState(false);
  const [repAcademics, setRepAcademics] = useState(true);
  const [repSkills, setRepSkills] = useState(true);
  const [repGoals, setRepGoals] = useState(true);
  const [repTimeline, setRepTimeline] = useState(true);
  const [repCustomTitle, setRepCustomTitle] = useState('');

  const onErrorRef = useRef(onError);
  const selectedPuzzleKeyRef = useRef(selectedPuzzleKey);
  const selectedCitizenKeyRef = useRef(selectedCitizenKey);
  useEffect(() => {
    onErrorRef.current = onError;
    selectedPuzzleKeyRef.current = selectedPuzzleKey;
    selectedCitizenKeyRef.current = selectedCitizenKey;
  }, [onError, selectedPuzzleKey, selectedCitizenKey]);

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchGrowthMasteryBundle(student.id);
      setBundle(data);
      if (data.cognitivePuzzleBank.length > 0 && !selectedPuzzleKeyRef.current) {
        setSelectedPuzzleKey(data.cognitivePuzzleBank[0].key);
      }
      if (data.citizenshipScenarioBank.length > 0 && !selectedCitizenKeyRef.current) {
        setSelectedCitizenKey(data.citizenshipScenarioBank[0].scenarioKey);
      }
    } catch (err) {
      onErrorRef.current(err, 'Unable to load longitudinal growth and mastery bundle.');
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const runAction = async (key: string, fn: () => Promise<GrowthMasteryResponse>, msg: string) => {
    if (busyKey === key) return;
    setBusyKey(key);
    try {
      const updated = await fn();
      setBundle(updated);
      if (updated.lastExplanation) setPuzzleBanner(updated.lastExplanation);
      hapticSuccess();
      onSuccess(msg);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save growth action.');
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !bundle) {
    return (
      <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
        Synthesizing unified timeline, exam readiness, and personal agency workspace...
      </div>
    );
  }

  const subtleFieldClass =
    'px-3 py-2 text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';
  const surfaceFieldClass =
    'px-3 py-2 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';

  const activePuzzle = bundle?.cognitivePuzzleBank.find((p) => p.key === selectedPuzzleKey) || null;
  const activeCitizen =
    bundle?.citizenshipScenarioBank.find((s) => s.scenarioKey === selectedCitizenKey) || null;

  return (
    <div className="space-y-6">
      <div className="pf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--pf-accent)]">
            Measurement &amp; Personal Mastery
          </p>
          <p className="text-xs text-[var(--pf-muted)]">
            Unified development evidence, calibrated readiness, cognitive thinking labs, and student agency.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-1 rounded-xl">
          {(
            [
              { id: 'timeline_readiness', label: 'Timeline, Readiness & PDF Builder' },
              { id: 'cognitive_transfer', label: 'Cognitive, Transfer & Study Lab' },
              { id: 'agency_citizenship', label: 'Challenges, Curiosity & Values' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                hapticNav();
                setSubTab(item.id);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                subTab === item.id
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: TIMELINE, EXAM READINESS, RELIABILITY, EVIDENCE GRAPH, CUSTOM PDF */}
      {subTab === 'timeline_readiness' && bundle && (
        <div className="space-y-6">
          {/* F18 Exam & Topic Readiness Matrix */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--pf-success)]" />
                Exam &amp; Topic Readiness Estimates (Evidence-Backed)
              </h3>
              <span className="text-[11px] text-[var(--pf-muted)]">
                Missing data indicates limited tested evidence — never low innate ability.
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {bundle.examReadiness.map((topic) => (
                <div
                  key={topic.topicKey}
                  className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--pf-accent)]">{topic.subject}</span>
                    <span className="font-mono font-bold text-[var(--pf-ink)]">{topic.readinessPct}%</span>
                  </div>
                  <p className="text-sm font-bold text-[var(--pf-ink)]">{topic.topicTitle}</p>
                  <p className="text-[11px] font-semibold text-[var(--pf-success)]">{topic.uncertaintyLabel}</p>
                  <p className="text-xs text-[var(--pf-muted)]">{topic.recommendedAction}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* F71 Unified Longitudinal Timeline */}
            <div className="lg:col-span-7 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[var(--pf-accent)]" />
                Longitudinal Development Timeline ({bundle.timeline.length})
              </h3>
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {bundle.timeline.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
                    Log assessments, extracurriculars, diagnostics, or projects to populate your timeline.
                  </p>
                ) : (
                  bundle.timeline.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-start justify-between gap-3"
                    >
                      <div className="text-xs">
                        <span className="uppercase font-bold text-[var(--pf-accent)]">
                          {ev.kind.replace('_', ' ')}
                        </span>
                        <p className="font-bold text-[var(--pf-ink)] mt-0.5">{ev.title}</p>
                        <p className="text-[var(--pf-muted)]">{ev.subtitle}</p>
                      </div>
                      <div className="text-right text-[11px] shrink-0">
                        <span className="font-mono text-[var(--pf-muted)] block">{ev.occurredAt.slice(0, 10)}</span>
                        <span className={ev.verified ? 'text-[var(--pf-success)] font-semibold' : 'text-[var(--pf-muted)]'}>
                          {ev.verified ? 'Verified' : 'Logged'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* F80 Custom Report Builder & F79 Recommendation Transparency */}
            <div className="lg:col-span-5 space-y-6">
              <div className="pf-card p-6 space-y-3.5">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Download className="w-4 h-4 text-[var(--pf-success)]" />
                  Custom Personal Development Report Builder
                </h3>
                <input
                  type="text"
                  placeholder="Optional custom title (e.g., Term 2 STEM Application Pack)"
                  value={repCustomTitle}
                  onChange={(e) => setRepCustomTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <div className="grid grid-cols-2 gap-2 text-xs text-[var(--pf-ink)]">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                    <input
                      type="checkbox"
                      checked={repVerifiedOnly}
                      onChange={(e) => setRepVerifiedOnly(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Verified Only
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                    <input
                      type="checkbox"
                      checked={repAcademics}
                      onChange={(e) => setRepAcademics(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Academics
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                    <input
                      type="checkbox"
                      checked={repSkills}
                      onChange={(e) => setRepSkills(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Skills &amp; Portfolio
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                    <input
                      type="checkbox"
                      checked={repGoals}
                      onChange={(e) => setRepGoals(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Goals &amp; Roadmap
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] col-span-2">
                    <input
                      type="checkbox"
                      checked={repTimeline}
                      onChange={(e) => setRepTimeline(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Include Unified Growth Timeline
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const file = downloadCustomStudentReportPdf(
                        {
                          student,
                          metrics,
                          academics,
                          extracurriculars,
                          goals,
                          careerMilestones,
                          skills,
                          focusSessions,
                          portfolioItems,
                          latestReport,
                          latestNewsletter,
                        },
                        {
                          verifiedOnly: repVerifiedOnly,
                          includeAcademics: repAcademics,
                          includeSkillsPortfolio: repSkills,
                          includeGoalsMilestones: repGoals,
                          includeTimeline: repTimeline,
                          reportTitle: repCustomTitle,
                        },
                        bundle.timeline
                      );
                      hapticSuccess();
                      onSuccess(`Generated custom PDF report (${file}).`);
                    } catch (err) {
                      hapticError();
                      onError(err, 'Unable to build custom report.');
                    }
                  }}
                  className="w-full py-2.5 min-h-[42px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-bold rounded-xl cursor-pointer"
                >
                  Generate Custom Evidence PDF
                </button>
              </div>

              {/* F79 Recommendation Transparency & Feedback */}
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--pf-ink)]">Recommendation Transparency Feedback</h3>
                <p className="text-xs text-[var(--pf-muted)]">
                  Top Evidence Driver: {bundle.examReadiness[0]?.subject || 'General Study'} readiness (
                  {bundle.examReadiness[0]?.readinessPct ?? 0}%) based on recorded diagnostics and academic logs.
                </p>
                <input
                  type="text"
                  placeholder="Optional comment on why this recommendation helped or missed..."
                  value={fbComment}
                  onChange={(e) => setFbComment(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'rec-useful',
                        () =>
                          submitRecommendationFeedback(student.id, {
                            recommendationId: bundle.examReadiness[0]?.topicKey || 'readiness-top',
                            recommendationTitle: bundle.examReadiness[0]?.topicTitle || 'Top Study Focus',
                            evidenceSummary: bundle.examReadiness[0]?.recommendedAction || 'Baseline signals',
                            rating: 'useful',
                            comment: fbComment,
                          }),
                        'Thank you — logged helpful feedback.'
                      ).then(() => setFbComment(''))
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[var(--pf-success-soft)] text-[var(--pf-success)] text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    Useful
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'rec-not',
                        () =>
                          submitRecommendationFeedback(student.id, {
                            recommendationId: bundle.examReadiness[0]?.topicKey || 'readiness-top',
                            recommendationTitle: bundle.examReadiness[0]?.topicTitle || 'Top Study Focus',
                            evidenceSummary: bundle.examReadiness[0]?.recommendedAction || 'Baseline signals',
                            rating: 'not_useful',
                            comment: fbComment,
                          }),
                        'Logged recommendation improvement note.'
                      ).then(() => setFbComment(''))
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[var(--pf-danger-soft)] text-[var(--pf-danger)] text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                    Not Useful
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* F73 / F76 / F77 Skill Reliability & Competency Evidence Graph */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="pf-card p-6 space-y-3">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--pf-accent)]" />
                Skill Reliability Index ({bundle.skillReliability.length})
              </h3>
              {bundle.skillReliability.length === 0 ? (
                <p className="text-xs text-[var(--pf-muted)]">
                  Document skills in your Portfolio tab to calculate multi-source reliability.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {bundle.skillReliability.map((sr) => (
                    <div
                      key={sr.skillName}
                      className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                        <span>{sr.skillName} ({sr.proficiency})</span>
                        <span className="font-mono text-[var(--pf-success)]">{sr.reliabilityIndexPct}% reliable</span>
                      </div>
                      <p className="text-[var(--pf-muted)]">
                        Supporting sources: {sr.evidenceSources.join(', ') || 'Self-documented'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pf-card p-6 space-y-3">
              <h3 className="text-base font-semibold text-[var(--pf-ink)]">
                Verified Evidence &amp; Competency Graph ({bundle.evidenceGraph.length} nodes)
              </h3>
              <div className="grid sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
                {bundle.evidenceGraph.slice(0, 12).map((node) => (
                  <div
                    key={node.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs"
                  >
                    <div className="flex justify-between">
                      <span className="uppercase font-bold text-[10px] text-[var(--pf-accent)]">{node.nodeType}</span>
                      <span className={node.verified ? 'text-[var(--pf-success)] font-semibold' : 'text-[var(--pf-muted)]'}>
                        {node.verified ? 'Verified' : 'Draft'}
                      </span>
                    </div>
                    <p className="font-semibold text-[var(--pf-ink)] mt-0.5 truncate">{node.label}</p>
                    <p className="text-[11px] text-[var(--pf-muted)]">{node.linkedIds.length} evidence link(s)</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: COGNITIVE PUZZLES, TRANSFER ASSESSMENT, STUDY A/B LAB, STRATEGY LIBRARY */}
      {subTab === 'cognitive_transfer' && bundle && (
        <div className="space-y-6">
          {puzzleBanner && (
            <div className="p-4 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/25 text-xs text-[var(--pf-ink)]">
              <strong className="text-[var(--pf-accent)]">Reasoning Feedback: </strong>
              {puzzleBanner}
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F16 Cognitive Reasoning Puzzles */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Puzzle className="w-4 h-4 text-[var(--pf-accent)]" />
                Cognitive Reasoning Exercises ({bundle.cognitiveRuns.length} completed)
              </h3>
              <select
                value={selectedPuzzleKey}
                onChange={(e) => {
                  hapticSelection();
                  setSelectedPuzzleKey(e.target.value);
                }}
                className={`w-full px-3.5 ${subtleFieldClass}`}
              >
                {bundle.cognitivePuzzleBank.map((p) => (
                  <option key={p.key} value={p.key}>
                    [{p.puzzleType}] ({p.difficulty}) {p.prompt.slice(0, 68)}...
                  </option>
                ))}
              </select>
              {activePuzzle && (
                <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-sm text-[var(--pf-ink)]">
                  {activePuzzle.prompt}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'puzzle',
                    () =>
                      submitCognitivePuzzle(student.id, {
                        puzzleKey: selectedPuzzleKey,
                        answer: puzzleAnswer,
                        strategyNote: puzzleStrategy,
                      }),
                    'Evaluated cognitive reasoning exercise.'
                  ).then(() => {
                    setPuzzleAnswer('');
                    setPuzzleStrategy('');
                  });
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  required
                  placeholder="Your final answer"
                  value={puzzleAnswer}
                  onChange={(e) => setPuzzleAnswer(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  placeholder="Briefly describe the reasoning pattern you noticed..."
                  value={puzzleStrategy}
                  onChange={(e) => setPuzzleStrategy(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Check Reasoning
                </button>
              </form>
            </div>

            {/* F15 Knowledge Transfer Evaluation */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Brain className="w-4 h-4 text-[var(--pf-success)]" />
                Cross-Context Knowledge Transfer ({bundle.transferAssessments.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'transfer',
                    () =>
                      submitTransferAssessment(student.id, {
                        sourceConcept: transferConcept,
                        newContextScenario: transferContext,
                        studentResponse: transferResponse,
                      }),
                    'Scored knowledge transfer application.'
                  ).then(() => setTransferResponse(''));
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  required
                  value={transferConcept}
                  onChange={(e) => setTransferConcept(e.target.value)}
                  placeholder="Source academic concept"
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  value={transferContext}
                  onChange={(e) => setTransferContext(e.target.value)}
                  placeholder="Unfamiliar applied scenario"
                  className={`w-full ${subtleFieldClass}`}
                />
                <textarea
                  rows={3}
                  required
                  placeholder="Explain how the principle transfers step-by-step..."
                  value={transferResponse}
                  onChange={(e) => setTransferResponse(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Evaluate Transfer Strength
                </button>
              </form>
              <div className="space-y-2 max-h-36 overflow-y-auto">
                {bundle.transferAssessments.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{t.sourceConcept}</span>
                      <span className="text-[var(--pf-success)]">{t.transferScorePct}%</span>
                    </div>
                    <p className="text-[var(--pf-muted)]">{t.feedback}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F20 Personal Study Strategy A/B Lab */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[var(--pf-accent)]" />
                Personal Study Strategy A/B Lab ({bundle.learningExperiments.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'ab-study',
                    () =>
                      createLearningExperiment(student.id, {
                        title: expTitle,
                        methodA: expMethodA,
                        methodB: expMethodB,
                        metricTracked: expMetric,
                      }),
                    'Started personal learning experiment.'
                  ).then(() => setExpTitle(''));
                }}
                className="space-y-2 pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Experiment question (e.g., Biology terminology recall)"
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={expMethodA}
                    onChange={(e) => setExpMethodA(e.target.value)}
                    className={subtleFieldClass}
                  />
                  <input
                    type="text"
                    required
                    value={expMethodB}
                    onChange={(e) => setExpMethodB(e.target.value)}
                    className={subtleFieldClass}
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={expMetric}
                    onChange={(e) => setExpMetric(e.target.value)}
                    className={`flex-1 ${subtleFieldClass}`}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    Start Trial
                  </button>
                </div>
              </form>

              <div className="space-y-2.5 max-h-48 overflow-y-auto">
                {bundle.learningExperiments.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{exp.title}</span>
                      <span className="uppercase text-[var(--pf-accent)]">{exp.status}</span>
                    </div>
                    <p className="text-[var(--pf-muted)]">
                      A: {exp.methodA} vs B: {exp.methodB} · Metric: {exp.metricTracked}
                    </p>
                    {exp.status === 'active' ? (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Record finding & winning method..."
                          value={expConclusions[exp.id] || ''}
                          onChange={(e) =>
                            setExpConclusions((prev) => ({ ...prev, [exp.id]: e.target.value }))
                          }
                          className={`flex-1 px-2.5 py-1.5 rounded-lg ${surfaceFieldClass}`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `conc-${exp.id}`,
                              () =>
                                concludeLearningExperiment(
                                  student.id,
                                  exp.id,
                                  expConclusions[exp.id] || 'Completed study trial.'
                                ),
                              'Concluded personal learning experiment.'
                            )
                          }
                          className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                        >
                          Conclude
                        </button>
                      </div>
                    ) : (
                      <p className="text-[var(--pf-success)] font-medium">Outcome: {exp.resultSummary}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F90 Evidence-Based Study Strategy Library */}
            <div className="pf-card p-6 space-y-3">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-[var(--pf-success)]" />
                Evidence-Based Study Strategy Library
              </h3>
              <div className="space-y-2.5">
                {bundle.strategyLibrary.map((guide) => (
                  <div
                    key={guide.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{guide.name}</span>
                      <span className="text-[var(--pf-success)]">{guide.evidenceRating}</span>
                    </div>
                    <p className="text-[var(--pf-accent)] font-medium">Best for: {guide.bestFor}</p>
                    <p className="text-[var(--pf-muted)]">{guide.howToApply}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: CHALLENGES, CURIOSITY EXPLORER, DECISIONS, CELEBRATIONS, VALUES, CITIZENSHIP, PASSION PROJECTS */}
      {subTab === 'agency_citizenship' && bundle && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* F81 Personal Challenges */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Flame className="w-4 h-4 text-[var(--pf-danger)]" />
                Personal Mastery Challenges ({bundle.personalChallenges.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-chal',
                    () =>
                      createPersonalChallenge(student.id, {
                        title: chalTitle,
                        targetDays: Number(chalDays) || 7,
                        reflectionPrompt: chalPrompt,
                      }),
                    'Created personal challenge.'
                  ).then(() => setChalTitle(''));
                }}
                className="grid grid-cols-3 gap-2 pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Challenge title"
                  value={chalTitle}
                  onChange={(e) => setChalTitle(e.target.value)}
                  className={`col-span-2 ${subtleFieldClass}`}
                />
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={chalDays}
                  onChange={(e) => setChalDays(e.target.value)}
                  className={subtleFieldClass}
                />
                <input
                  type="text"
                  placeholder="Daily reflection prompt"
                  value={chalPrompt}
                  onChange={(e) => setChalPrompt(e.target.value)}
                  className={`col-span-2 ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Start
                </button>
              </form>

              <div className="space-y-2.5 max-h-56 overflow-y-auto">
                {bundle.personalChallenges.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-2"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{ch.title}</span>
                      <span className="font-mono text-[var(--pf-success)]">
                        {ch.completedDays}/{ch.targetDays} days · {ch.status}
                      </span>
                    </div>
                    {ch.status !== 'completed' && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder={ch.reflectionPrompt}
                          value={checkinNotes[ch.id] || ''}
                          onChange={(e) =>
                            setCheckinNotes((prev) => ({ ...prev, [ch.id]: e.target.value }))
                          }
                          className={`flex-1 px-2.5 py-1.5 rounded-lg ${surfaceFieldClass}`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `chk-${ch.id}`,
                              () =>
                                checkinPersonalChallenge(
                                  student.id,
                                  ch.id,
                                  checkinNotes[ch.id] || 'Completed today’s focused practice.'
                                ),
                              'Logged daily challenge check-in!'
                            ).then(() => setCheckinNotes((prev) => ({ ...prev, [ch.id]: '' })))
                          }
                          className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                        >
                          Check In
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F82 Curiosity Explorer + F84 Celebration Privacy */}
            <div className="space-y-6">
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[var(--pf-accent)]" />
                  Cross-Disciplinary Curiosity Explorer
                </h3>
                <div className="space-y-2.5">
                  {bundle.curiosityBriefs.map((brief) => (
                    <div
                      key={brief.id}
                      className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-bold text-[var(--pf-accent)]">
                            {brief.fieldsConnected.join(' × ')}
                          </span>
                          <p className="font-bold text-[var(--pf-ink)]">{brief.title}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `save-${brief.id}`,
                              () => saveCuriosityBriefToLibrary(student.id, brief.id),
                              'Saved curiosity brief directly to your Personal Knowledge Library!'
                            )
                          }
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-semibold cursor-pointer shrink-0 transition-colors ${
                            brief.savedToLibrary
                              ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                              : 'bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)]'
                          }`}
                        >
                          <Bookmark className="w-3 h-3" />
                          {brief.savedToLibrary ? 'Saved to Library' : 'Save Note'}
                        </button>
                      </div>
                      <p className="font-medium text-[var(--pf-ink)]">{brief.hookQuestion}</p>
                      <p className="text-[var(--pf-muted)]">{brief.explorationSummary}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pf-card p-5 flex items-center justify-between gap-4">
                <div className="text-xs">
                  <p className="font-bold text-[var(--pf-ink)] flex items-center gap-1.5">
                    {bundle.celebrationPrivacyPublic ? (
                      <Eye className="w-4 h-4 text-[var(--pf-success)]" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-[var(--pf-muted)]" />
                    )}
                    Milestone Celebration Visibility
                  </p>
                  <p className="text-[var(--pf-muted)]">
                    {bundle.celebrationPrivacyPublic
                      ? 'Opted in: Verified portfolio celebrations may appear in school spotlight feeds.'
                      : 'Private (Default): Your milestone celebrations are visible only to you, your guardians, and teachers.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      'priv-tog',
                      () => toggleCelebrationPrivacy(student.id, !bundle.celebrationPrivacyPublic),
                      'Updated celebration visibility preference.'
                    )
                  }
                  className="px-3.5 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer shrink-0 transition-colors"
                >
                  {bundle.celebrationPrivacyPublic ? 'Make Private' : 'Opt In'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F83 Decision Journal & F86 Core Values Reflection */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)]">Private Decision &amp; Hindsight Journal</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-dec',
                    () =>
                      addDecisionJournalEntry(student.id, {
                        decisionTitle: decTitle,
                        optionsConsidered: decOptions,
                        expectedOutcome: decExpected,
                      }),
                    'Recorded decision entry.'
                  ).then(() => {
                    setDecTitle('');
                    setDecOptions('');
                    setDecExpected('');
                  });
                }}
                className="space-y-2 pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Major academic or activity choice"
                  value={decTitle}
                  onChange={(e) => setDecTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Options & trade-offs weighed"
                  value={decOptions}
                  onChange={(e) => setDecOptions(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Expected outcome"
                    value={decExpected}
                    onChange={(e) => setDecExpected(e.target.value)}
                    className={`flex-1 ${subtleFieldClass}`}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    Log Choice
                  </button>
                </div>
              </form>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {bundle.decisionJournal.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                  >
                    <p className="font-bold text-[var(--pf-ink)]">{d.decisionTitle}</p>
                    <p className="text-[var(--pf-muted)]">Expected: {d.expectedOutcome}</p>
                    {d.hindsightReflection ? (
                      <p className="text-[var(--pf-success)] font-medium">Hindsight: {d.hindsightReflection}</p>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Add hindsight reflection later..."
                          value={hindsightDrafts[d.id] || ''}
                          onChange={(e) =>
                            setHindsightDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          className={`flex-1 px-2.5 py-1 rounded-lg ${surfaceFieldClass}`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `hind-${d.id}`,
                              () =>
                                addDecisionHindsight(
                                  student.id,
                                  d.id,
                                  hindsightDrafts[d.id] || 'Reviewed decision outcome.'
                                ),
                              'Saved hindsight reflection.'
                            )
                          }
                          className="px-3 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F86 Values & F89 Independent Passion Projects */}
            <div className="space-y-6">
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-[var(--pf-success)]" />
                  Core Values &amp; Purpose Reflection ({bundle.valuesReflections.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      'values',
                      () =>
                        submitValuesReflection(student.id, {
                          coreValues: valuesCsv
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                          motivationReflection: motivationText,
                          communityImpactGoal: impactGoal,
                        }),
                      'Saved values reflection.'
                    ).then(() => {
                      setMotivationText('');
                      setImpactGoal('');
                    });
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={valuesCsv}
                    onChange={(e) => setValuesCsv(e.target.value)}
                    placeholder="Core values (comma separated)"
                    className={`w-full ${subtleFieldClass}`}
                  />
                  <input
                    type="text"
                    required
                    value={motivationText}
                    onChange={(e) => setMotivationText(e.target.value)}
                    placeholder="What inspires your deepest curiosity?"
                    className={`w-full ${subtleFieldClass}`}
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={impactGoal}
                      onChange={(e) => setImpactGoal(e.target.value)}
                      placeholder="Community impact aspiration"
                      className={`flex-1 ${subtleFieldClass}`}
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Save Values
                    </button>
                  </div>
                </form>
              </div>

              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Rocket className="w-4 h-4 text-[var(--pf-accent)]" />
                  Independent Passion Projects ({bundle.independentProjects.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      'ind-proj',
                      () =>
                        createIndependentProject(student.id, {
                          title: indTitle,
                          passionTopic: indTopic,
                          milestones: indMilestonesCsv
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                          reflectionNotes: indNotes,
                        }),
                      'Created self-directed passion project.'
                    ).then(() => {
                      setIndTitle('');
                      setIndTopic('');
                      setIndNotes('');
                    });
                  }}
                  className="space-y-2 pb-2 border-b border-[var(--pf-border)]"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Project title"
                      value={indTitle}
                      onChange={(e) => setIndTitle(e.target.value)}
                      className={subtleFieldClass}
                    />
                    <input
                      type="text"
                      required
                      placeholder="Passion theme"
                      value={indTopic}
                      onChange={(e) => setIndTopic(e.target.value)}
                      className={subtleFieldClass}
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={indMilestonesCsv}
                      onChange={(e) => setIndMilestonesCsv(e.target.value)}
                      className={`flex-1 ${subtleFieldClass}`}
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                    >
                      Launch
                    </button>
                  </div>
                </form>

                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {bundle.independentProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                    >
                      <p className="font-bold text-[var(--pf-ink)]">
                        {proj.title} ({proj.passionTopic})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {proj.milestones.map((m, idx) => (
                          <button
                            key={`${proj.id}-${idx}`}
                            type="button"
                            onClick={() =>
                              void runAction(
                                `ms-${proj.id}-${idx}`,
                                () => toggleIndependentProjectMilestone(student.id, proj.id, idx),
                                'Updated milestone progress.'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              m.done
                                ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30 text-[var(--pf-success)]'
                                : 'bg-[var(--pf-surface)] border-[var(--pf-border)] text-[var(--pf-ink)]'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* F87-F88 Digital Citizenship & Media Literacy Scenarios */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--pf-accent)]" />
              Digital Citizenship &amp; Media Literacy Lab ({bundle.citizenshipMediaRuns.length} completed)
            </h3>
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="space-y-3">
                <select
                  value={selectedCitizenKey}
                  onChange={(e) => setSelectedCitizenKey(e.target.value)}
                  className={`w-full px-3.5 ${subtleFieldClass}`}
                >
                  {bundle.citizenshipScenarioBank.map((sc) => (
                    <option key={sc.scenarioKey} value={sc.scenarioKey}>
                      [{sc.labKind.replace('_', ' ')}] {sc.title}
                    </option>
                  ))}
                </select>
                {activeCitizen && (
                  <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs text-[var(--pf-ink)]">
                    {activeCitizen.prompt}
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      'citizen',
                      () =>
                        submitCitizenshipScenario(student.id, {
                          scenarioKey: selectedCitizenKey,
                          learnerAnalysis: citizenAnalysis,
                        }),
                      'Evaluated digital citizenship & media literacy scenario.'
                    ).then(() => setCitizenAnalysis(''));
                  }}
                  className="space-y-2"
                >
                  <textarea
                    rows={3}
                    required
                    placeholder="Analyze verification checks, privacy risks, and ethical action..."
                    value={citizenAnalysis}
                    onChange={(e) => setCitizenAnalysis(e.target.value)}
                    className={`w-full ${subtleFieldClass}`}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    Evaluate Reasoning
                  </button>
                </form>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {bundle.citizenshipMediaRuns.map((run) => (
                  <div
                    key={run.id}
                    className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{run.scenarioTitle}</span>
                      <span className="text-[var(--pf-success)]">{run.scorePct}%</span>
                    </div>
                    <p className="text-[var(--pf-muted)]">{run.keyTakeaway}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
