import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Laptop,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  challengeReasoningEvaluationApi,
  evaluateStudentReasoningApi,
  fetchIntelligenceStatus,
  fetchOfflineIntelligencePackApi,
  fetchReasoningEvaluationsApi,
  fetchStudentKnowledgeStateApi,
  overrideReasoningEvaluationApi,
  queryCurriculumKnowledgeApi,
  setStudentTrainingOptInApi,
} from '../../lib/apiClient';
import {
  cacheOfflineIntelligencePack,
  loadOfflineIntelligencePack,
  probeDesktopLocalInference,
  searchOfflineCurriculumSnippets,
} from '../../lib/localIntelligence';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  CognitiveDomain,
  CurriculumFactSnippet,
  DesktopLocalInferenceProbe,
  IntelligenceStatusSummary,
  OfflineCurriculumPack,
  OfflineEdgeManifest,
  ReasoningClassification,
  ReasoningEvaluationRecord,
  StudentKnowledgeSnapshot,
  StudentProfile,
} from '../../types/prowessify';

const COGNITIVE_DOMAIN_OPTIONS: Array<{ id: CognitiveDomain; label: string }> = [
  { id: 'mathematical_reasoning', label: 'Mathematical Reasoning' },
  { id: 'critical_thinking', label: 'Critical Thinking' },
  { id: 'problem_solving', label: 'Problem Solving' },
  { id: 'scientific_reasoning', label: 'Scientific Reasoning' },
  { id: 'reading_comprehension', label: 'Reading Comprehension' },
  { id: 'writing', label: 'Academic Writing' },
  { id: 'argument_construction', label: 'Argument Construction' },
  { id: 'evidence_evaluation', label: 'Evidence Evaluation' },
  { id: 'conceptual_understanding', label: 'Conceptual Understanding' },
  { id: 'application', label: 'Real-World Application' },
];

const CLASSIFICATION_META: Record<
  ReasoningClassification,
  { label: string; toneClass: string }
> = {
  correct_valid_reasoning: {
    label: 'Correct · Valid Reasoning',
    toneClass: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  },
  valid_alternative_method: {
    label: 'Valid Alternative Method',
    toneClass: 'bg-indigo-500/15 text-indigo-700 border-indigo-500/30',
  },
  correct_flawed_or_lucky: {
    label: 'Right Answer · Flawed / Lucky Chain',
    toneClass: 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  },
  arithmetic_or_execution_slip: {
    label: 'Sound Strategy · Arithmetic / Execution Slip',
    toneClass: 'bg-sky-500/15 text-sky-800 border-sky-500/30',
  },
  incorrect_partial_valid: {
    label: 'Partially Valid Reasoning',
    toneClass: 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  },
  conceptual_misconception: {
    label: 'Conceptual Misconception Detected',
    toneClass: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
  },
};

interface IntelligenceWorkspacePanelProps {
  student: StudentProfile;
  canEdit: boolean;
  isVerifiedEducator: boolean;
  isGuest?: boolean;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback?: string) => void;
}

type IntelSubTab = 'mastery' | 'evaluator' | 'rag' | 'offline';

export const IntelligenceWorkspacePanel: React.FC<IntelligenceWorkspacePanelProps> = ({
  student,
  canEdit,
  isVerifiedEducator,
  isGuest = false,
  onSuccess,
  onError,
}) => {
  const [subTab, setSubTab] = useState<IntelSubTab>('mastery');
  const [loading, setLoading] = useState(true);
  const [engineStatus, setEngineStatus] = useState<IntelligenceStatusSummary | null>(null);
  const [edgeManifest, setEdgeManifest] = useState<OfflineEdgeManifest | null>(null);
  const [knowledge, setKnowledge] = useState<StudentKnowledgeSnapshot | null>(null);
  const [evaluations, setEvaluations] = useState<ReasoningEvaluationRecord[]>([]);

  // Reasoning Evaluator Form
  const [evalDomain, setEvalDomain] = useState<CognitiveDomain>('mathematical_reasoning');
  const [evalSubject, setEvalSubject] = useState('Mathematics');
  const [evalPrompt, setEvalPrompt] = useState('');
  const [evalWork, setEvalWork] = useState('');
  const [evalRefAnswer, setEvalRefAnswer] = useState('');
  const [evalBusy, setEvalBusy] = useState(false);

  // Challenge & Override state
  const [challengingId, setChallengingId] = useState<string | null>(null);
  const [challengeText, setChallengeText] = useState('');
  const [overridingId, setOverridingId] = useState<string | null>(null);
  const [overrideCls, setOverrideCls] = useState<ReasoningClassification>('valid_alternative_method');
  const [overrideScore, setOverrideScore] = useState<number>(85);
  const [overrideNotes, setOverrideNotes] = useState('');

  // Curriculum RAG state
  const [ragQuery, setRagQuery] = useState('');
  const [ragCurriculum, setRagCurriculum] = useState<string>(student.curriculum);
  const [ragSubject, setRagSubject] = useState('');
  const [ragBusy, setRagBusy] = useState(false);
  const [ragResult, setRagResult] = useState<{
    executionMode: string;
    modelUsed: string;
    retrievedFacts: CurriculumFactSnippet[];
    aiExplanation: string;
    promptInjectionFlagged: boolean;
  } | null>(null);

  // Offline Edge Pack & Electron probe
  const [offlinePack, setOfflinePack] = useState<OfflineCurriculumPack | null>(() =>
    loadOfflineIntelligencePack(student.id)
  );
  const [offlineQuery, setOfflineQuery] = useState('');
  const [syncingPack, setSyncingPack] = useState(false);
  const [desktopProbe, setDesktopProbe] = useState<DesktopLocalInferenceProbe | null>(null);
  const [trainingOptInBusy, setTrainingOptInBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statusResp, bktResp, evalResp] = await Promise.all([
        fetchIntelligenceStatus(),
        fetchStudentKnowledgeStateApi(student.id),
        fetchReasoningEvaluationsApi(student.id),
      ]);
      setEngineStatus(statusResp.status);
      setEdgeManifest(statusResp.edgeManifest);
      setKnowledge(bktResp);
      setEvaluations(evalResp.evaluations);
    } catch (err) {
      onError(err, 'Unable to load PROWESSIFY Intelligence workspace.');
    } finally {
      setLoading(false);
    }
  }, [student.id, onError]);

  useEffect(() => {
    void loadData();
    setOfflinePack(loadOfflineIntelligencePack(student.id));
  }, [loadData, student.id]);

  const handleEvaluateReasoning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalPrompt.trim() || !evalWork.trim()) return;
    setEvalBusy(true);
    try {
      const res = await evaluateStudentReasoningApi(student.id, {
        domain: evalDomain,
        subject: evalSubject.trim() || 'General Studies',
        promptOrTask: evalPrompt.trim(),
        studentWork: evalWork.trim(),
        referenceAnswer: evalRefAnswer.trim() || undefined,
      });
      setEvaluations((prev) => [res.evaluation, ...prev]);
      setKnowledge(res.knowledgeSnapshot);
      hapticSuccess();
      onSuccess(
        isGuest
          ? 'Live reasoning evaluation completed (sandbox preview — not saved to database).'
          : 'Reasoning evaluation saved and BKT mastery state updated.'
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to run reasoning evaluation.');
    } finally {
      setEvalBusy(false);
    }
  };

  const handleChallengeSubmit = async (evalId: string) => {
    if (!challengeText.trim()) return;
    try {
      const res = await challengeReasoningEvaluationApi(student.id, evalId, challengeText.trim());
      setEvaluations((prev) => prev.map((ev) => (ev.id === evalId ? res.evaluation : ev)));
      setChallengingId(null);
      setChallengeText('');
      hapticSuccess();
      onSuccess('Dispute recorded for verified educator review.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to submit dispute.');
    }
  };

  const handleEducatorOverride = async (evalId: string, action: 'overridden' | 'upheld') => {
    try {
      const res = await overrideReasoningEvaluationApi(student.id, evalId, {
        action,
        ...(action === 'overridden'
          ? {
              overrideClassification: overrideCls,
              overrideMasteryScore: overrideScore,
            }
          : {}),
        reviewerNotes: overrideNotes.trim() || undefined,
      });
      setEvaluations((prev) => prev.map((ev) => (ev.id === evalId ? res.evaluation : ev)));
      setOverridingId(null);
      setOverrideNotes('');
      hapticSuccess();
      onSuccess(`Evaluation ${action} by verified educator.`);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save educator decision.');
    }
  };

  const handleRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagBusy(true);
    try {
      const res = await queryCurriculumKnowledgeApi({
        query: ragQuery.trim(),
        curriculum: ragCurriculum === 'ALL' ? undefined : ragCurriculum,
        subject: ragSubject.trim() || undefined,
        studentId: student.id,
      });
      setRagResult(res);
      hapticSuccess();
    } catch (err) {
      hapticError();
      onError(err, 'Curriculum retrieval query failed.');
    } finally {
      setRagBusy(false);
    }
  };

  const handleSyncOfflinePack = async () => {
    setSyncingPack(true);
    try {
      const pack = await fetchOfflineIntelligencePackApi(student.id, student.curriculum);
      cacheOfflineIntelligencePack(student.id, pack);
      setOfflinePack(pack);
      const probe = await probeDesktopLocalInference();
      if (probe) setDesktopProbe(probe);
      hapticSuccess();
      onSuccess(
        `Offline pack cached (${pack.kbSnippets.length} verified curriculum snippets, ${pack.knowledgeStates.length} mastery states).`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to download offline curriculum pack.');
    } finally {
      setSyncingPack(false);
    }
  };

  const handleTrainingOptIn = async (optIn: boolean) => {
    setTrainingOptInBusy(true);
    try {
      const res = await setStudentTrainingOptInApi(student.id, {
        studentOptIn: optIn,
        revoke: !optIn,
      });
      hapticSuccess();
      if (res.eligibleForAnonymizedExport) {
        onSuccess('De-identified training opt-in recorded (with verified guardian consent).');
      } else if (!optIn) {
        onSuccess('Training opt-in revoked. Student records excluded from future dataset exports.');
      } else {
        onSuccess(
          'Student preference saved. Guardian parental consent must also be granted before any anonymized export.'
        );
      }
    } catch (err) {
      hapticError();
      onError(err, 'Unable to update de-identified training preference.');
    } finally {
      setTrainingOptInBusy(false);
    }
  };

  const offlineMatches = offlinePack ? searchOfflineCurriculumSnippets(offlinePack, offlineQuery) : [];

  return (
    <div className="space-y-6">
      {/* Engine Status & Integrity Banner */}
      <div className="pf-card p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-accent)]">
              <Brain className="w-4 h-4" />
              PROWESSIFY Intelligence Ecosystem
            </div>
            <h2 className="text-xl font-bold text-[var(--pf-ink)]">
              Cognitive Mastery, Reasoning Diagnostics &amp; Verified Curriculum RAG
            </h2>
            <p className="text-xs text-[var(--pf-muted)] max-w-3xl">
              Non-clinical educational diagnostics combining Bayesian Knowledge Tracing (BKT + HLR memory decay),
              6-state step-by-step reasoning analysis, and verified curriculum retrieval.
            </p>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-1.5 text-xs shrink-0">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] font-mono">
              <Cpu className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
              <span className="font-semibold text-[var(--pf-ink)]">
                {engineStatus?.executionMode === 'open_weight_http'
                  ? `Open-Weight Server (${engineStatus.provider})`
                  : 'Local Hybrid Engine (BKT + RAG + Rubrics)'}
              </span>
            </div>
            <span className="text-[11px] font-mono text-[var(--pf-muted)]">
              Active Model: {engineStatus?.activeModelId || 'prowessify-local-hybrid-v1'}
            </span>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl">
          {(
            [
              { id: 'mastery', label: 'Knowledge Mastery & Gaps' },
              { id: 'evaluator', label: '6-State Reasoning Evaluator' },
              { id: 'rag', label: 'Verified Curriculum RAG' },
              { id: 'offline', label: 'Offline Edge Pack' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                hapticSelection();
                setSubTab(tab.id);
              }}
              className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
          Loading PROWESSIFY Intelligence state...
        </div>
      ) : (
        <>
          {/* SUBTAB 1: BKT KNOWLEDGE MASTERY & PREREQUISITE GAPS */}
          {subTab === 'mastery' && knowledge && (
            <div className="space-y-6">
              <div className="pf-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--pf-surface-subtle)]/70">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--pf-ink)] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--pf-accent)]" />
                    Epistemic Calibration &amp; Evidence Status
                  </p>
                  <p className="text-xs text-[var(--pf-muted)]">{knowledge.dataSufficiencyNote}</p>
                </div>
                {canEdit && !isGuest && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={trainingOptInBusy}
                      onClick={() => handleTrainingOptIn(true)}
                      className="px-3 py-2 min-h-[36px] text-xs font-semibold rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] cursor-pointer whitespace-nowrap"
                    >
                      Opt-In Anonymized Research
                    </button>
                    <button
                      type="button"
                      disabled={trainingOptInBusy}
                      onClick={() => handleTrainingOptIn(false)}
                      className="px-3 py-2 min-h-[36px] text-xs font-medium rounded-xl border border-[var(--pf-border)] text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer whitespace-nowrap"
                    >
                      Revoke
                    </button>
                  </div>
                )}
              </div>

              {knowledge.prerequisiteGaps.length > 0 && (
                <div className="pf-card p-6 space-y-3 border-[var(--pf-warning)]/35">
                  <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[var(--pf-warning)]" />
                    Detected Prerequisite Knowledge Gaps ({knowledge.prerequisiteGaps.length})
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {knowledge.prerequisiteGaps.map((gap, i) => (
                      <div
                        key={`${gap.targetTopic}-${gap.missingOrWeakPrereq}-${i}`}
                        className="p-4 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 space-y-1 text-xs"
                      >
                        <p className="font-semibold text-[var(--pf-ink)]">
                          Missing Foundation: {gap.prereqLabel}
                        </p>
                        <p className="text-[var(--pf-muted)]">{gap.reason}</p>
                        <p className="font-mono text-[11px] text-[var(--pf-ink)]">
                          Foundation Mastery:{' '}
                          {gap.prereqMastery !== null ? `${gap.prereqMastery}%` : 'Insufficient Evidence'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pf-card p-6 space-y-4">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">
                  Topic-Level Bayesian Mastery &amp; HLR Retention ({knowledge.states.length})
                </h3>
                {knowledge.states.length === 0 ? (
                  <p className="text-sm text-[var(--pf-muted)] py-6 text-center">
                    Insufficient Evidence: Run a 6-State Reasoning Evaluation or log assessments to build a Bayesian topic graph.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--pf-border)] text-[var(--pf-muted)]">
                          <th className="py-2 pr-4 font-semibold">Topic &amp; Subject</th>
                          <th className="py-2 pr-4 font-semibold">Mastery State</th>
                          <th className="py-2 pr-4 font-semibold text-right">P(Know)</th>
                          <th className="py-2 pr-4 font-semibold text-right">Retention</th>
                          <th className="py-2 pr-4 font-semibold text-right">Half-Life</th>
                          <th className="py-2 text-right font-semibold">Attempts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pf-border)]">
                        {knowledge.states.map((st) => (
                          <tr key={st.topicKey}>
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-[var(--pf-ink)]">{st.topicKey}</p>
                              <p className="text-[11px] text-[var(--pf-muted)]">
                                {st.subject} · {st.curriculum}
                              </p>
                            </td>
                            <td className="py-3 pr-4">
                              <span className="font-medium text-[var(--pf-ink)]">{st.masteryLabel}</span>
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums font-bold text-[var(--pf-accent)]">
                              {Math.round(st.pKnow * 100)}%
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--pf-ink)]">
                              {Math.round(st.retentionEstimate * 100)}%
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--pf-muted)]">
                              {st.halfLifeDays}d
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums text-[var(--pf-muted)]">
                              {st.attemptsCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {knowledge.recommendedNextFocus.length > 0 && (
                <div className="pf-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[var(--pf-ink)]">
                    Zone of Proximal Development: Recommended Next Focus
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {knowledge.recommendedNextFocus.map((rec) => (
                      <div
                        key={rec.topicKey}
                        className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--pf-ink)]">{rec.subject}</span>
                          <span className="font-mono text-[11px] text-[var(--pf-accent)] uppercase">
                            {rec.recommendedDifficulty}
                          </span>
                        </div>
                        <p className="text-[var(--pf-muted)]">{rec.rationale}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 2: 6-STATE REASONING EVALUATOR & EDUCATOR OVERRIDE */}
          {subTab === 'evaluator' && (
            <div className="space-y-6">
              {(canEdit || isGuest) && (
                <form onSubmit={handleEvaluateReasoning} className="pf-card p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[var(--pf-ink)]">
                        Submit Step-by-Step Reasoning for 6-State Diagnostic Evaluation
                      </h3>
                      <p className="text-xs text-[var(--pf-muted)]">
                        Distinguishes conceptual misconceptions, arithmetic slips, lucky answers, and valid alternative methods.
                      </p>
                    </div>
                  </div>

                  {isGuest ? (
                    <div className="p-3.5 rounded-xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/25 text-xs text-[var(--pf-ink)] flex items-center gap-2">
                      <Brain className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                      Guest Sandbox: evaluates your reasoning live against PROWESSIFY Intelligence without persisting records.
                    </div>
                  ) : !student.parentalConsentVerified ? (
                    <div className="p-3.5 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-ink)] flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[var(--pf-warning)] shrink-0" />
                      Parental Consent Required before persisted AI reasoning evaluations can run for this learner.
                    </div>
                  ) : null}

                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-[var(--pf-ink)] mb-1">Cognitive Domain</label>
                      <select
                        value={evalDomain}
                        onChange={(e) => setEvalDomain(e.target.value as CognitiveDomain)}
                        className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      >
                        {COGNITIVE_DOMAIN_OPTIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--pf-ink)] mb-1">Subject</label>
                      <input
                        type="text"
                        value={evalSubject}
                        onChange={(e) => setEvalSubject(e.target.value)}
                        placeholder="e.g., Mathematics"
                        className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--pf-ink)] mb-1">
                        Reference Answer (Optional)
                      </label>
                      <input
                        type="text"
                        value={evalRefAnswer}
                        onChange={(e) => setEvalRefAnswer(e.target.value)}
                        placeholder="e.g., x = 3"
                        className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold text-[var(--pf-ink)] mb-1">Task / Problem Prompt</label>
                      <input
                        type="text"
                        required
                        value={evalPrompt}
                        onChange={(e) => setEvalPrompt(e.target.value)}
                        placeholder="e.g., Solve 2x + 4 = 10 and explain each step"
                        className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--pf-ink)] mb-1">
                        Learner Reasoning Steps &amp; Final Conclusion
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={evalWork}
                        onChange={(e) => setEvalWork(e.target.value)}
                        placeholder="Show every intermediate step, assumption, or experiment observation..."
                        className="w-full px-3.5 py-2.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={evalBusy || (!isGuest && !student.parentalConsentVerified)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {evalBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      {evalBusy ? 'Evaluating Reasoning...' : 'Evaluate Reasoning Chain'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-4">
                {evaluations.length === 0 ? (
                  <div className="pf-card p-8 text-center text-sm text-[var(--pf-muted)]">
                    No reasoning evaluations recorded yet for {student.fullName}.
                  </div>
                ) : (
                  evaluations.map((ev) => {
                    const clsMeta =
                      CLASSIFICATION_META[ev.reasoningClassification] ||
                      CLASSIFICATION_META.incorrect_partial_valid;
                    return (
                      <div key={ev.id} className="pf-card p-5 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--pf-border)]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2.5 py-1 rounded-lg border font-semibold ${clsMeta.toneClass}`}>
                              {clsMeta.label}
                            </span>
                            <span className="font-mono text-[var(--pf-muted)]">
                              {ev.domain.replace(/_/g, ' ')}
                            </span>
                            {ev.challengeStatus !== 'none' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 font-semibold uppercase">
                                Dispute: {ev.challengeStatus}
                              </span>
                            )}
                          </div>
                          <div className="font-mono tabular-nums text-[var(--pf-ink)] font-bold">
                            Mastery: {ev.masteryScore}% · Conf: {Math.round(ev.confidence * 100)}%
                          </div>
                        </div>

                        <p className="font-semibold text-[var(--pf-ink)]">{ev.promptOrTask}</p>
                        <p className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]/85 whitespace-pre-wrap">
                          {ev.studentWork}
                        </p>

                        <div className="grid sm:grid-cols-2 gap-3">
                          <div>
                            <p className="font-semibold text-[var(--pf-success)] mb-1">Reasoning Strengths</p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[var(--pf-muted)]">
                              {ev.strengths.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-semibold text-[var(--pf-danger)] mb-1">Gaps &amp; Misconceptions</p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[var(--pf-muted)]">
                              {ev.gapsAndMisconceptions.length > 0 ? (
                                ev.gapsAndMisconceptions.map((g, idx) => <li key={idx}>{g}</li>)
                              ) : (
                                <li>No misconceptions flagged.</li>
                              )}
                            </ul>
                          </div>
                        </div>

                        <p className="text-[var(--pf-ink)]">
                          <span className="font-semibold">Next Step: </span>
                          {ev.nextLearningRecommendation}
                        </p>

                        {ev.educatorOverride?.reviewedAt && (
                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-900">
                            <p className="font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Educator Review ({ev.challengeStatus}) · {ev.educatorOverride.reviewerNotes || 'Reviewed'}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--pf-border)] text-[11px] text-[var(--pf-muted)]">
                          <span className="font-mono">
                            {ev.modelVersion} · {ev.executionMode}
                          </span>
                          <div className="flex items-center gap-2">
                            {ev.challengeStatus === 'none' && !isGuest && (
                              <button
                                type="button"
                                onClick={() => setChallengingId(challengingId === ev.id ? null : ev.id)}
                                className="px-2.5 py-1 rounded-lg border border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                              >
                                Dispute / Appeal
                              </button>
                            )}
                            {isVerifiedEducator && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOverridingId(overridingId === ev.id ? null : ev.id);
                                  setOverrideCls(ev.reasoningClassification);
                                  setOverrideScore(ev.masteryScore);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold cursor-pointer"
                              >
                                Educator Review / Override
                              </button>
                            )}
                          </div>
                        </div>

                        {challengingId === ev.id && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-2">
                            <input
                              type="text"
                              value={challengeText}
                              onChange={(e) => setChallengeText(e.target.value)}
                              placeholder="Explain why your reasoning method is valid..."
                              className="flex-1 px-3 py-2 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                            />
                            <button
                              type="button"
                              onClick={() => handleChallengeSubmit(ev.id)}
                              className="px-3.5 py-2 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                            >
                              Submit Dispute
                            </button>
                          </div>
                        )}

                        {overridingId === ev.id && isVerifiedEducator && (
                          <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2.5">
                            <p className="font-semibold text-[var(--pf-ink)]">Verified Educator Adjudication</p>
                            <div className="grid sm:grid-cols-3 gap-2">
                              <select
                                value={overrideCls}
                                onChange={(e) => setOverrideCls(e.target.value as ReasoningClassification)}
                                className="px-2.5 py-2 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[var(--pf-ink)]"
                              >
                                {Object.entries(CLASSIFICATION_META).map(([k, v]) => (
                                  <option key={k} value={k}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={overrideScore}
                                onChange={(e) => setOverrideScore(Number(e.target.value))}
                                className="px-2.5 py-2 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)] font-mono text-[var(--pf-ink)]"
                              />
                              <input
                                type="text"
                                value={overrideNotes}
                                onChange={(e) => setOverrideNotes(e.target.value)}
                                placeholder="Reviewer notes..."
                                className="px-2.5 py-2 rounded-lg bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[var(--pf-ink)]"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleEducatorOverride(ev.id, 'upheld')}
                                className="px-3 py-1.5 rounded-lg border border-[var(--pf-border)] text-[var(--pf-ink)] cursor-pointer"
                              >
                                Uphold AI Classification
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEducatorOverride(ev.id, 'overridden')}
                                className="px-3 py-1.5 rounded-lg bg-[var(--pf-success)] text-white font-semibold cursor-pointer"
                              >
                                Apply Educator Override
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 3: VERIFIED CURRICULUM HYBRID RAG */}
          {subTab === 'rag' && (
            <div className="space-y-6">
              <form onSubmit={handleRagSearch} className="pf-card p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-[var(--pf-ink)] flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[var(--pf-accent)]" />
                    Multi-Curriculum Verified Knowledge Finder
                  </h3>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Retrieves syllabus-grounded curriculum documents first ([Retrieved Curriculum Fact]), strictly separated from synthesis ([AI Explanation]).
                  </p>
                </div>

                <div className="grid sm:grid-cols-12 gap-3 text-xs">
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      required
                      value={ragQuery}
                      onChange={(e) => setRagQuery(e.target.value)}
                      placeholder="e.g., completing the square, conservation of energy, CBC business budget..."
                      className="w-full px-3.5 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      value={ragCurriculum}
                      onChange={(e) => setRagCurriculum(e.target.value)}
                      className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                    >
                      <option value="ALL">All Curricula</option>
                      <option value="CBC">CBC</option>
                      <option value="8-4-4">8-4-4</option>
                      <option value="IGCSE">IGCSE</option>
                      <option value="IB">IB</option>
                      <option value="National Standard">National Standard</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3 flex gap-2">
                    <input
                      type="text"
                      value={ragSubject}
                      onChange={(e) => setRagSubject(e.target.value)}
                      placeholder="Subject (optional)"
                      className="w-full px-3 py-2.5 min-h-[42px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                    />
                    <button
                      type="submit"
                      disabled={ragBusy}
                      className="px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      {ragBusy ? '...' : 'Search'}
                    </button>
                  </div>
                </div>
              </form>

              {ragResult && (
                <div className="space-y-4">
                  <div className="pf-card p-6 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[var(--pf-accent)]">
                        [Retrieved Curriculum Fact] ({ragResult.retrievedFacts.length})
                      </span>
                      <span className="font-mono text-[var(--pf-muted)]">{ragResult.modelUsed}</span>
                    </div>
                    {ragResult.retrievedFacts.length === 0 ? (
                      <p className="text-xs text-[var(--pf-muted)]">
                        No exact curriculum document matched this query yet.
                      </p>
                    ) : (
                      <div className="grid gap-3">
                        {ragResult.retrievedFacts.map((fact) => (
                          <div
                            key={fact.chunkId}
                            className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[var(--pf-ink)]">{fact.title}</span>
                              <span className="font-mono text-[11px] text-[var(--pf-muted)]">
                                {fact.curriculum} · {fact.subject} · {fact.license}
                              </span>
                            </div>
                            <p className="text-[var(--pf-ink)]/85 leading-relaxed">{fact.snippet}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pf-card p-6 space-y-2">
                    <p className="text-xs font-mono font-semibold text-indigo-700">[AI Explanation]</p>
                    <div className="text-sm text-[var(--pf-ink)] whitespace-pre-wrap leading-relaxed">
                      {ragResult.aiExplanation}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 4: OFFLINE EDGE PACK & DESKTOP/MOBILE RUNTIME */}
          {subTab === 'offline' && (
            <div className="space-y-6">
              <div className="pf-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-[var(--pf-ink)] flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-[var(--pf-accent)]" />
                      Offline Edge Curriculum &amp; Knowledge Sync Pack
                    </h3>
                    <p className="text-xs text-[var(--pf-muted)]">
                      Download verified curriculum summaries and your current BKT topic graph to device storage for offline revision.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncingPack}
                    onClick={handleSyncOfflinePack}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    {syncingPack ? 'Syncing Pack...' : 'Sync Offline Pack Now'}
                  </button>
                </div>

                {desktopProbe && (
                  <div className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-[var(--pf-accent)]" />
                    <span>
                      Desktop Local Runtime Probe: Ollama{' '}
                      {desktopProbe.ollamaAvailable ? 'Detected' : 'Not Running'} · llama.cpp{' '}
                      {desktopProbe.llamaCppAvailable ? 'Detected' : 'Not Running'}
                    </span>
                  </div>
                )}

                {offlinePack && (
                  <div className="space-y-3 pt-2 border-t border-[var(--pf-border)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--pf-muted)]">
                      <span>
                        Cached {offlinePack.kbSnippets.length} curriculum snippets ({offlinePack.curriculumFilter})
                      </span>
                      <span className="font-mono">
                        Synced: {new Date(offlinePack.generatedAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={offlineQuery}
                        onChange={(e) => setOfflineQuery(e.target.value)}
                        placeholder="Search cached offline curriculum snippets..."
                        className="w-full pl-9 pr-3 py-2.5 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
                      />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      {offlineMatches.map((m) => (
                        <div
                          key={`${m.documentId}-${m.topicKey}`}
                          className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                        >
                          <p className="font-semibold text-[var(--pf-ink)]">{m.title}</p>
                          <p className="text-[11px] font-mono text-[var(--pf-accent)]">
                            {m.curriculum} · {m.subject}
                          </p>
                          <p className="text-[var(--pf-muted)] line-clamp-3">{m.content}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {edgeManifest && (
                <div className="pf-card p-6 space-y-3">
                  <h4 className="text-sm font-bold text-[var(--pf-ink)]">
                    Cross-Platform Edge Adapter Targets (Android, Windows &amp; PWA)
                  </h4>
                  <div className="grid md:grid-cols-3 gap-3 text-xs">
                    {edgeManifest.edgeRuntimeTargets.map((target) => (
                      <div
                        key={target.platform}
                        className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5"
                      >
                        <p className="font-bold text-[var(--pf-ink)] uppercase">{target.platform.replace('_', ' ')}</p>
                        <p className="font-mono text-[11px] text-[var(--pf-accent)]">{target.recommendedModel}</p>
                        <p className="text-[var(--pf-muted)]">
                          {target.quantization} · ~{target.approxDownloadMb} MB · Min {target.minRamGb} GB RAM
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
