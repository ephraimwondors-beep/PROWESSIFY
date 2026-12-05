import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { HolisticMetrics } from '../lib/analytics';
import { fetchAcademicAiInsights } from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  AcademicInsightRecommendation,
  AcademicInsightsFocusLens,
  AcademicInsightsResponse,
  AcademicRecord,
  DailyHabit,
  FocusSession,
  StudentProfile,
  SupportedLanguage,
} from '../types/prowessify';

interface AiInsightsPanelProps {
  student: StudentProfile;
  academics: AcademicRecord[];
  metrics: HolisticMetrics;
  focusSessions: FocusSession[];
  habits: DailyHabit[];
  language: SupportedLanguage;
  canEdit: boolean;
  onCreateGoalFromInsight: (rec: AcademicInsightRecommendation) => Promise<void>;
  onOpenAcademicsTab: () => void;
  onOpenTutorTab: () => void;
}

const LENS_OPTIONS: { id: AcademicInsightsFocusLens; label: string }[] = [
  { id: 'all', label: 'All Trends' },
  { id: 'recovery', label: 'Priority Gaps' },
  { id: 'assessments', label: 'Assessment Mix' },
  { id: 'habits', label: 'Study & Habits' },
];

export const AiInsightsPanel: React.FC<AiInsightsPanelProps> = ({
  student,
  academics,
  metrics,
  focusSessions,
  habits,
  language,
  canEdit,
  onCreateGoalFromInsight,
  onOpenAcademicsTab,
  onOpenTutorTab,
}) => {
  const [focusLens, setFocusLens] = useState<AcademicInsightsFocusLens>('all');
  const [insights, setInsights] = useState<AcademicInsightsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingGoalIdx, setCreatingGoalIdx] = useState<number | null>(null);
  const [addedGoalIndices, setAddedGoalIndices] = useState<number[]>([]);

  useEffect(() => {
    setInsights(null);
    setError(null);
    setAddedGoalIndices([]);
  }, [student.id]);

  const baselineSnapshot = useMemo(() => {
    const termSeries = metrics.termSeries;
    const latestTerm = termSeries[termSeries.length - 1];
    const prevTerm = termSeries.length > 1 ? termSeries[termSeries.length - 2] : undefined;
    const termDelta = latestTerm && prevTerm ? latestTerm.average - prevTerm.average : 0;
    const prioritySubject =
      metrics.struggleSubjects[0] ||
      metrics.subjectSummaries[metrics.subjectSummaries.length - 1];
    const deepWorkHours = (
      focusSessions.reduce((sum, s) => sum + s.durationMinutes, 0) / 60
    ).toFixed(1);
    const activeHabitStreaks = habits.filter((h) => h.currentStreak > 0).length;

    return {
      latestTermLabel: latestTerm?.term || 'Current Term',
      latestTermAvg: latestTerm?.average ?? metrics.academicAverage,
      termDelta,
      topSubject: metrics.subjectSummaries[0],
      prioritySubject,
      deepWorkHours,
      activeHabitStreaks,
    };
  }, [metrics, focusSessions, habits]);

  const handleAnalyze = async (nextLens: AcademicInsightsFocusLens = focusLens) => {
    if (academics.length === 0) return;
    setLoading(true);
    setError(null);
    setAddedGoalIndices([]);
    try {
      const result = await fetchAcademicAiInsights({
        studentId: student.id,
        focusLens: nextLens,
        language,
      });
      setInsights(result);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setError(err instanceof Error ? err.message : 'Unable to generate AI Insights right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddGoal = async (rec: AcademicInsightRecommendation, index: number) => {
    if (!canEdit || addedGoalIndices.includes(index)) return;
    setCreatingGoalIdx(index);
    try {
      await onCreateGoalFromInsight(rec);
      setAddedGoalIndices((prev) => (prev.includes(index) ? prev : [...prev, index]));
      hapticSuccess();
    } catch {
      hapticError();
    } finally {
      setCreatingGoalIdx(null);
    }
  };

  return (
    <section className="pf-card p-6 space-y-5" aria-label="AI Insights">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">Personalized Academic Coach</p>
          <h3 className="text-lg font-semibold text-[var(--pf-ink)] mt-0.5 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--pf-accent)]" />
            AI Insights
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Analyzes your academic trends, assessment formats, and study habits to recommend concrete improvements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="AI Insights analysis focus"
            className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl overflow-x-auto max-w-full"
          >
            {LENS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={focusLens === opt.id}
                onClick={() => {
                  hapticSelection();
                  setFocusLens(opt.id);
                  if (insights) {
                    void handleAnalyze(opt.id);
                  }
                }}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  focusLens === opt.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading || academics.length === 0}
            onClick={() => {
              hapticNav();
              void handleAnalyze(focusLens);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-55 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {loading
              ? 'Analyzing Trends...'
              : insights
                ? 'Refresh Insights'
                : 'Analyze Academic Trends'}
          </button>
        </div>
      </div>

      {/* Empty Academics State */}
      {academics.length === 0 ? (
        <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--pf-ink)]">
              No academic assessments recorded yet
            </p>
            <p className="text-xs text-[var(--pf-muted)] max-w-xl">
              Log your first exam, assignment, or lab score so AI Insights can evaluate your subject trajectory and build tailored study recommendations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              onOpenAcademicsTab();
            }}
            className="px-4 py-2.5 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Log First Assessment
          </button>
        </div>
      ) : loading ? (
        /* Loading Skeleton */
        <div className="space-y-4 animate-pulse" aria-busy="true">
          <div className="h-16 rounded-xl bg-[var(--pf-surface-subtle)]" />
          <div className="grid md:grid-cols-3 gap-3">
            <div className="h-24 rounded-xl bg-[var(--pf-surface-subtle)]" />
            <div className="h-24 rounded-xl bg-[var(--pf-surface-subtle)]" />
            <div className="h-24 rounded-xl bg-[var(--pf-surface-subtle)]" />
          </div>
          <div className="h-28 rounded-xl bg-[var(--pf-surface-subtle)]" />
        </div>
      ) : error ? (
        /* Error State */
        <div className="p-4 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[var(--pf-danger)] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[var(--pf-danger)]">AI Insights Request Failed</p>
              <p className="text-xs text-[var(--pf-ink)] mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAnalyze(focusLens)}
            className="px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry Analysis
          </button>
        </div>
      ) : !insights ? (
        /* Deterministic Baseline Snapshot before AI Synthesis */
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-xs text-[var(--pf-muted)]">
                {baselineSnapshot.latestTermLabel} Average
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
                {baselineSnapshot.latestTermAvg}%
                {baselineSnapshot.termDelta !== 0 && (
                  <span
                    className={`ml-2 text-xs ${
                      baselineSnapshot.termDelta > 0 ? 'text-[var(--pf-success)]' : 'text-[var(--pf-danger)]'
                    }`}
                  >
                    {baselineSnapshot.termDelta > 0 ? '+' : ''}
                    {baselineSnapshot.termDelta} pts
                  </span>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-xs text-[var(--pf-muted)]">Strongest Subject</p>
              <p className="text-sm font-semibold text-[var(--pf-success)] mt-1 truncate">
                {baselineSnapshot.topSubject
                  ? `${baselineSnapshot.topSubject.subject} (${baselineSnapshot.topSubject.average}%)`
                  : 'Evaluating'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-xs text-[var(--pf-muted)]">Priority Growth Area</p>
              <p className="text-sm font-semibold text-[var(--pf-accent)] mt-1 truncate">
                {baselineSnapshot.prioritySubject
                  ? `${baselineSnapshot.prioritySubject.subject} (${baselineSnapshot.prioritySubject.average}%)`
                  : 'Balanced'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-xs text-[var(--pf-muted)]">Study &amp; Habit Signals</p>
              <p className="text-sm font-semibold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                {baselineSnapshot.deepWorkHours}h focus · {baselineSnapshot.activeHabitStreaks} streaks
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--pf-muted)]">
            <span>
              Ready to synthesize {academics.length} assessments across{' '}
              {metrics.subjectSummaries.length} subjects tailored to your {student.learningStyle}{' '}
              learning style.
            </span>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                void handleAnalyze(focusLens);
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--pf-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Generate Personalized Action Plan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        /* Populated PROWESSIFY Intelligence Insights View */
        <div className="space-y-5">
          {/* Executive Trend Banner */}
          <div className="p-4 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  insights.trendDirection === 'Improving'
                    ? 'text-[var(--pf-success)]'
                    : insights.trendDirection === 'Needs Attention'
                      ? 'text-[var(--pf-danger)]'
                      : 'text-[var(--pf-accent)]'
                }`}
              >
                {insights.trendDirection === 'Improving' ? (
                  <TrendingUp className="w-4 h-4" />
                ) : insights.trendDirection === 'Needs Attention' ? (
                  <AlertTriangle className="w-4 h-4 text-[var(--pf-danger)]" />
                ) : (
                  <Compass className="w-4 h-4" />
                )}
                Trend Status: {insights.trendDirection}
              </span>
              <span className="text-xs font-mono text-[var(--pf-muted)] tabular-nums">
                {academics.length} assessments · {metrics.academicAverage}% overall avg
              </span>
            </div>
            <h4 className="text-sm font-semibold text-[var(--pf-ink)]">{insights.headlineInsight}</h4>
            <p className="text-xs text-[var(--pf-ink)]/85 leading-relaxed">
              {insights.momentumSummary}
            </p>
          </div>

          {/* Subject Trajectory Signals */}
          {insights.subjectSignals.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-[var(--pf-ink)]">Subject Trend Signals</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {insights.subjectSignals.map((sig) => (
                  <div
                    key={sig.subject}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--pf-ink)] truncate">
                        {sig.subject}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--pf-accent)] shrink-0">
                        {Math.round(sig.averagePct)}%
                      </span>
                    </div>
                    <p
                      className={`text-xs font-semibold inline-flex items-center gap-1 ${
                        sig.trajectory === 'Rising'
                          ? 'text-[var(--pf-success)]'
                          : sig.trajectory === 'Declining'
                            ? 'text-[var(--pf-danger)]'
                            : 'text-[var(--pf-muted)]'
                      }`}
                    >
                      {sig.trajectory === 'Rising' ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : sig.trajectory === 'Declining' ? (
                        <TrendingDown className="w-3 h-3" />
                      ) : (
                        <Minus className="w-3 h-3" />
                      )}
                      {sig.trajectory}
                    </p>
                    <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{sig.diagnosis}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actionable Recommendations */}
          <div className="space-y-3 pt-1">
            <h4 className="text-xs font-semibold text-[var(--pf-ink)]">
              Actionable Recommendations for Improvement
            </h4>
            <div className="divide-y divide-[var(--pf-border)] border border-[var(--pf-border)] rounded-2xl bg-[var(--pf-surface)]">
              {insights.recommendations.map((rec, idx) => {
                const isAdded = addedGoalIndices.includes(idx);
                const isAdding = creatingGoalIdx === idx;
                return (
                  <div key={`${rec.title}-${idx}`} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-xs text-[var(--pf-muted)]">
                          <span>{rec.subjectOrArea}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={`font-semibold ${
                              rec.priority === 'High'
                                ? 'text-[var(--pf-danger)]'
                                : rec.priority === 'Quick Win'
                                  ? 'text-[var(--pf-success)]'
                                  : 'text-[var(--pf-accent)]'
                            }`}
                          >
                            {rec.priority} Priority
                          </span>
                        </p>
                        <h5 className="text-sm font-semibold text-[var(--pf-ink)]">
                          0{idx + 1}. {rec.title}
                        </h5>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canEdit && (
                          <button
                            type="button"
                            disabled={isAdding || isAdded}
                            onClick={() => void handleAddGoal(rec, idx)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                              isAdded
                                ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                                : 'bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-accent)] hover:text-[var(--pf-accent-ink)]'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Goal Added
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                {isAdding ? 'Adding...' : 'Add as Goal'}
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            hapticNav();
                            onOpenTutorTab();
                          }}
                          className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[var(--pf-accent)] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Practice with Tutor
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--pf-ink)] leading-relaxed">{rec.actionStep}</p>
                    <p className="text-xs text-[var(--pf-success)] font-medium">
                      Expected Outcome: {rec.expectedOutcome}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weekly Study Focus Prescription */}
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-semibold text-[var(--pf-accent)]">Weekly Study Allocation: </span>
              <span className="text-[var(--pf-ink)]">{insights.weeklyStudyFocus}</span>
            </div>
            <span className="font-mono text-xs text-[var(--pf-muted)] tabular-nums shrink-0">
              {student.learningStyle}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
