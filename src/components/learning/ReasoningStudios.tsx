import React, { useState } from 'react';
import { CheckCircle2, Compass, Scale, ShieldCheck, Wrench } from 'lucide-react';
import {
  reviewCriticalThinkingSubmission,
  reviewProblemSolvingSubmission,
  submitCriticalThinking,
  submitProblemSolving,
} from '../../lib/apiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  CriticalThinkingScenario,
  CriticalThinkingSubmission,
  ProblemSolvingScenario,
  ProblemSolvingSubmission,
  StudentProfile,
} from '../../types/prowessify';

interface CriticalThinkingStudioProps {
  student: StudentProfile;
  scenarios: CriticalThinkingScenario[];
  submissions: CriticalThinkingSubmission[];
  canEdit: boolean;
  isVerifiedEducator: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const CriticalThinkingStudio: React.FC<CriticalThinkingStudioProps> = ({
  student,
  scenarios,
  submissions,
  canEdit,
  isVerifiedEducator,
  onRefresh,
  onSuccess,
  onError,
}) => {
  const [selectedKey, setSelectedKey] = useState(scenarios[0]?.scenarioKey || '');
  const [assumption, setAssumption] = useState('');
  const [evidenceEval, setEvidenceEval] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [obsDrafts, setObsDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const activeScenario =
    scenarios.find((s) => s.scenarioKey === selectedKey) || scenarios[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScenario || !assumption.trim() || !evidenceEval.trim() || !conclusion.trim()) return;
    setBusy(true);
    try {
      const res = await submitCriticalThinking(student.id, {
        scenarioKey: activeScenario.scenarioKey,
        identifiedAssumption: assumption.trim(),
        evidenceEvaluation: evidenceEval.trim(),
        justifiedConclusion: conclusion.trim(),
      });
      setAssumption('');
      setEvidenceEval('');
      setConclusion('');
      await onRefresh();
      hapticSuccess();
      onSuccess(
        `Evaluated critical thinking response (${res.submission.rubricScorePct}% rubric alignment).`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to evaluate critical thinking response.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveObservation = async (subId: string) => {
    const text = (obsDrafts[subId] || '').trim();
    if (!text) return;
    setBusy(true);
    try {
      await reviewCriticalThinkingSubmission(student.id, subId, text);
      await onRefresh();
      hapticSuccess();
      onSuccess('Saved educator critical thinking observation.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save educator observation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 pf-card p-6 space-y-4 h-fit">
        <div>
          <h3 className="text-base font-semibold text-[var(--pf-ink)]">
            Critical Thinking Assessment Lab
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-1">
            Practice evaluating everyday claims using evidence quality, hidden assumptions, and balanced conclusions — focused on reasoning habits, never general IQ claims.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
            Select Scenario
          </label>
          <select
            value={activeScenario?.scenarioKey || ''}
            onChange={(e) => {
              hapticSelection();
              setSelectedKey(e.target.value);
            }}
            className="w-full px-3.5 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
          >
            {scenarios.map((s) => (
              <option key={s.scenarioKey} value={s.scenarioKey}>
                {s.title} · {s.category} ({s.difficulty})
              </option>
            ))}
          </select>
        </div>

        {activeScenario && (
          <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] space-y-2 text-xs">
            <p className="text-[var(--pf-muted)]">
              {activeScenario.category} · {activeScenario.difficulty}
            </p>
            <p className="text-sm text-[var(--pf-ink)] leading-relaxed">{activeScenario.scenarioText}</p>
            <p className="pt-1 font-semibold text-[var(--pf-accent)]">
              Claim to Evaluate: {activeScenario.claimToEvaluate}
            </p>
          </div>
        )}

        {canEdit && activeScenario && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                1. Hidden Assumption Taken for Granted
              </label>
              <textarea
                rows={2}
                required
                value={assumption}
                onChange={(e) => setAssumption(e.target.value)}
                placeholder="What must be true behind the scenes for this claim to hold?"
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                2. Evidence Quality &amp; Missing Controls Critique
              </label>
              <textarea
                rows={3}
                required
                value={evidenceEval}
                onChange={(e) => setEvidenceEval(e.target.value)}
                placeholder="Examine sample size, confounding factors, bias, or comparison groups..."
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                3. Justified Conclusion &amp; Next Check
              </label>
              <textarea
                rows={2}
                required
                value={conclusion}
                onChange={(e) => setConclusion(e.target.value)}
                placeholder="State what conclusion is genuinely warranted and what check would verify it."
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              <Scale className="w-4 h-4" />
              {busy ? 'Evaluating Reasoning...' : 'Submit Critical Analysis'}
            </button>
          </form>
        )}
      </div>

      <div className="lg:col-span-6 space-y-4">
        <div className="pf-card p-6 space-y-3">
          <h4 className="text-sm font-semibold text-[var(--pf-ink)]">
            Evaluated Reasoning Submissions ({submissions.length})
          </h4>

          {submissions.length === 0 ? (
            <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
              No critical thinking evaluations submitted yet. Select a scenario to practice assumption spotting and evidence critique.
            </p>
          ) : (
            <div className="space-y-4 max-h-[640px] overflow-y-auto pr-1">
              {submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--pf-ink)] text-sm">{sub.scenarioTitle}</p>
                      <p className="text-[var(--pf-muted)] mt-0.5">
                        {sub.difficulty} · {new Date(sub.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[var(--pf-accent)]">
                      {sub.rubricScorePct}% Rubric
                    </span>
                  </div>

                  {sub.reasoningStrengths.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-[var(--pf-success)]">Strengths Observed</p>
                      <ul className="list-disc pl-4 text-[var(--pf-ink)] space-y-0.5">
                        {sub.reasoningStrengths.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {sub.improvementAreas.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-[var(--pf-danger)]">Next Reasoning Refinement</p>
                      <ul className="list-disc pl-4 text-[var(--pf-muted)] space-y-0.5">
                        {sub.improvementAreas.map((im, idx) => (
                          <li key={idx}>{im}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {sub.educatorObservation && (
                    <div className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)]">
                      <p className="font-semibold text-[var(--pf-accent)]">Verified Educator Observation</p>
                      <p className="text-[var(--pf-ink)] mt-0.5">{sub.educatorObservation}</p>
                    </div>
                  )}

                  {isVerifiedEducator && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={obsDrafts[sub.id] ?? sub.educatorObservation ?? ''}
                        onChange={(e) =>
                          setObsDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        placeholder="Add educator feedback on reasoning quality..."
                        className="flex-1 px-3 py-1.5 min-h-[38px] bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveObservation(sub.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold rounded-xl cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ProblemSolvingStudioProps {
  student: StudentProfile;
  scenarios: ProblemSolvingScenario[];
  submissions: ProblemSolvingSubmission[];
  canEdit: boolean;
  isVerifiedEducator: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const ProblemSolvingStudio: React.FC<ProblemSolvingStudioProps> = ({
  student,
  scenarios,
  submissions,
  canEdit,
  isVerifiedEducator,
  onRefresh,
  onSuccess,
  onError,
}) => {
  const [selectedKey, setSelectedKey] = useState(scenarios[0]?.problemKey || '');
  const [problemFraming, setProblemFraming] = useState('');
  const [knownInfo, setKnownInfo] = useState('');
  const [strategy, setStrategy] = useState(scenarios[0]?.allowedStrategies[0] || '');
  const [workingSteps, setWorkingSteps] = useState('');
  const [finalOutcome, setFinalOutcome] = useState('');
  const [obsDrafts, setObsDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const activeProblem =
    scenarios.find((s) => s.problemKey === selectedKey) || scenarios[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeProblem ||
      !problemFraming.trim() ||
      !knownInfo.trim() ||
      !strategy.trim() ||
      !workingSteps.trim() ||
      !finalOutcome.trim()
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await submitProblemSolving(student.id, {
        problemKey: activeProblem.problemKey,
        problemStatementNotes: problemFraming.trim(),
        availableInfo: knownInfo.trim(),
        strategySelected: strategy.trim(),
        workingSteps: workingSteps.trim(),
        finalOutcome: finalOutcome.trim(),
      });
      setProblemFraming('');
      setKnownInfo('');
      setWorkingSteps('');
      setFinalOutcome('');
      await onRefresh();
      hapticSuccess();
      onSuccess(
        `Evaluated solution process (Strategy ${res.submission.strategyScorePct}%, Execution ${res.submission.executionScorePct}%).`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to evaluate problem-solving steps.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveObservation = async (subId: string) => {
    const text = (obsDrafts[subId] || '').trim();
    if (!text) return;
    setBusy(true);
    try {
      await reviewProblemSolvingSubmission(student.id, subId, text);
      await onRefresh();
      hapticSuccess();
      onSuccess('Saved educator problem-solving review.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save educator review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 pf-card p-6 space-y-4 h-fit">
        <div>
          <h3 className="text-base font-semibold text-[var(--pf-ink)]">
            Problem-Solving Ability Evaluator
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-1">
            Evaluates how you structure a problem independently from final arithmetic: Framing, Knowns, Strategy + Working Steps, and Outcome Verification.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
            Select Structured Problem
          </label>
          <select
            value={activeProblem?.problemKey || ''}
            onChange={(e) => {
              const key = e.target.value;
              setSelectedKey(key);
              const found = scenarios.find((s) => s.problemKey === key);
              if (found) setStrategy(found.allowedStrategies[0] || '');
            }}
            className="w-full px-3.5 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
          >
            {scenarios.map((s) => (
              <option key={s.problemKey} value={s.problemKey}>
                {s.subject}: {s.title} ({s.difficulty})
              </option>
            ))}
          </select>
        </div>

        {activeProblem && (
          <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] space-y-2 text-xs">
            <p className="text-[var(--pf-muted)]">
              {activeProblem.subject} · {activeProblem.difficulty}
            </p>
            <p className="text-sm text-[var(--pf-ink)] leading-relaxed">{activeProblem.problemPrompt}</p>
          </div>
        )}

        {canEdit && activeProblem && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Step 1 · Problem Framing (What are we asked to find?)
              </label>
              <textarea
                rows={2}
                required
                value={problemFraming}
                onChange={(e) => setProblemFraming(e.target.value)}
                placeholder="Restate the target goal and constraints in your own words..."
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Step 2 · Extracted Knowns &amp; Units
              </label>
              <textarea
                rows={2}
                required
                value={knownInfo}
                onChange={(e) => setKnownInfo(e.target.value)}
                placeholder="List given numbers, rates, costs, or constraints..."
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Step 3 · Strategy Selection
              </label>
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                className="w-full px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              >
                {activeProblem.allowedStrategies.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Step 3b · Transparent Working Steps
              </label>
              <textarea
                rows={3}
                required
                value={workingSteps}
                onChange={(e) => setWorkingSteps(e.target.value)}
                placeholder="Show each intermediate equation or logical deduction step..."
                className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Step 4 · Final Outcome &amp; Sanity Check
              </label>
              <input
                type="text"
                required
                value={finalOutcome}
                onChange={(e) => setFinalOutcome(e.target.value)}
                placeholder="State final numeric answer with units..."
                className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              {busy ? 'Evaluating Strategy & Execution...' : 'Evaluate Solution Process'}
            </button>
          </form>
        )}
      </div>

      <div className="lg:col-span-6 space-y-4">
        <div className="pf-card p-6 space-y-3">
          <h4 className="text-sm font-semibold text-[var(--pf-ink)]">
            Process Evaluations ({submissions.length})
          </h4>

          {submissions.length === 0 ? (
            <div className="py-8 text-center space-y-1">
              <Compass className="w-7 h-7 mx-auto text-[var(--pf-accent)]" />
              <p className="text-xs text-[var(--pf-muted)]">
                No problem-solving submissions yet. Sound strategies earn credit separately from minor calculation slips.
              </p>
            </div>
          ) : (
            <div className="space-y-4 max-h-[640px] overflow-y-auto pr-1">
              {submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--pf-ink)] text-sm">{sub.problemTitle}</p>
                      <p className="text-[var(--pf-muted)]">
                        {sub.subject} · {sub.strategySelected}
                      </p>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-[var(--pf-success)] shrink-0" />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold text-[var(--pf-ink)]">Strategy Score</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--pf-accent)]">
                          {sub.strategyScorePct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--pf-border)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--pf-accent)] rounded-full"
                          style={{ width: `${sub.strategyScorePct}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold text-[var(--pf-ink)]">Execution Score</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--pf-success)]">
                          {sub.executionScorePct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--pf-border)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--pf-success)] rounded-full"
                          style={{ width: `${sub.executionScorePct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-[var(--pf-ink)] leading-relaxed">{sub.processFeedback}</p>

                  {sub.educatorObservation && (
                    <div className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)]">
                      <p className="font-semibold text-[var(--pf-accent)]">Verified Educator Review</p>
                      <p className="text-[var(--pf-ink)] mt-0.5">{sub.educatorObservation}</p>
                    </div>
                  )}

                  {isVerifiedEducator && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={obsDrafts[sub.id] ?? sub.educatorObservation ?? ''}
                        onChange={(e) =>
                          setObsDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        placeholder="Add educator process observation..."
                        className="flex-1 px-3 py-1.5 min-h-[38px] bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveObservation(sub.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold rounded-xl cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
