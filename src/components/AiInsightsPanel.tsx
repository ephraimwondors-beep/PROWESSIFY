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
    <section className="apple-card p-6 space-y-5" aria-label="AI Insights">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-black/[0.06]">
        <div>
          <p className="text-xs font-semibold text-[#37003C]">Personalized Academic Coach</p>
          <h3 className="text-lg font-bold text-[#1D1D1F] mt-0.5 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#37003C]" />
            AI Insights
          </h3>
          <p className="text-xs text-[#6E6E73] mt-0.5">
            Analyzes your academic trends, assessment formats, and study habits to recommend concrete improvements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="AI Insights analysis focus"
            className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl overflow-x-auto max-w-full"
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
                    ? 'bg-white text-[#37003C] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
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
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-55 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 text-[#00FF85] animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#00FF85]" />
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
            <p className="text-sm font-semibold text-[#1D1D1F]">
              No academic assessments recorded yet
            </p>
            <p className="text-xs text-[#6E6E73] max-w-xl">
              Log your first exam, assignment, or lab score so AI Insights can evaluate your subject trajectory and build tailored study recommendations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              onOpenAcademicsTab();
            }}
            className="px-4 py-2.5 min-h-[40px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Log First Assessment
          </button>
        </div>
      ) : loading ? (
        /* Loading Skeleton */
        <div className="space-y-4 animate-pulse" aria-busy="true">
          <div className="h-16 rounded-xl bg-[#F5F5F7]" />
          <div className="grid md:grid-cols-3 gap-3">
            <div className="h-24 rounded-xl bg-[#F5F5F7]" />
            <div className="h-24 rounded-xl bg-[#F5F5F7]" />
            <div className="h-24 rounded-xl bg-[#F5F5F7]" />
          </div>
          <div className="h-28 rounded-xl bg-[#F5F5F7]" />
        </div>
      ) : error ? (
        /* Error State */
        <div className="p-4 rounded-2xl bg-[#E90052]/8 border border-[#E90052]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#E90052] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-[#A6003A]">AI Insights Request Failed</p>
              <p className="text-xs text-[#1D1D1F] mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAnalyze(focusLens)}
            className="px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-white border border-black/[0.08] rounded-xl text-[#1D1D1F] hover:bg-[#F5F5F7] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry Analysis
          </button>
        </div>
      ) : !insights ? (
        /* Deterministic Baseline Snapshot before AI Synthesis */
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[11px] text-[#6E6E73]">
                {baselineSnapshot.latestTermLabel} Average
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#1D1D1F] mt-0.5">
                {baselineSnapshot.latestTermAvg}%
                {baselineSnapshot.termDelta !== 0 && (
                  <span
                    className={`ml-2 text-xs ${
                      baselineSnapshot.termDelta > 0 ? 'text-[#047857]' : 'text-[#E90052]'
                    }`}
                  >
                    {baselineSnapshot.termDelta > 0 ? '+' : ''}
                    {baselineSnapshot.termDelta} pts
                  </span>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[11px] text-[#6E6E73]">Strongest Subject</p>
              <p className="text-sm font-bold text-[#047857] mt-1 truncate">
                {baselineSnapshot.topSubject
                  ? `${baselineSnapshot.topSubject.subject} (${baselineSnapshot.topSubject.average}%)`
                  : 'Evaluating'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[11px] text-[#6E6E73]">Priority Growth Area</p>
              <p className="text-sm font-bold text-[#37003C] mt-1 truncate">
                {baselineSnapshot.prioritySubject
                  ? `${baselineSnapshot.prioritySubject.subject} (${baselineSnapshot.prioritySubject.average}%)`
                  : 'Balanced'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06]">
              <p className="text-[11px] text-[#6E6E73]">Study &amp; Habit Signals</p>
              <p className="text-sm font-bold font-mono tabular-nums text-[#1D1D1F] mt-1">
                {baselineSnapshot.deepWorkHours}h focus · {baselineSnapshot.activeHabitStreaks} streaks
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6E6E73]">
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
              className="inline-flex items-center gap-1.5 font-semibold text-[#37003C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Generate Personalized Action Plan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        /* Populated Gemini AI Insights View */
        <div className="space-y-5">
          {/* Executive Trend Banner */}
          <div className="p-4 rounded-2xl bg-[#37003C]/[0.04] border border-[#37003C]/15 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  insights.trendDirection === 'Improving'
                    ? 'text-[#047857]'
                    : insights.trendDirection === 'Needs Attention'
                      ? 'text-[#A6003A]'
                      : 'text-[#37003C]'
                }`}
              >
                {insights.trendDirection === 'Improving' ? (
                  <TrendingUp className="w-4 h-4" />
                ) : insights.trendDirection === 'Needs Attention' ? (
                  <AlertTriangle className="w-4 h-4 text-[#E90052]" />
                ) : (
                  <Compass className="w-4 h-4" />
                )}
                Trend Status: {insights.trendDirection}
              </span>
              <span className="text-[11px] font-mono text-[#6E6E73] tabular-nums">
                {academics.length} assessments · {metrics.academicAverage}% overall avg
              </span>
            </div>
            <h4 className="text-sm font-bold text-[#1D1D1F]">{insights.headlineInsight}</h4>
            <p className="text-xs text-[#1D1D1F]/85 leading-relaxed">
              {insights.momentumSummary}
            </p>
          </div>

          {/* Subject Trajectory Signals */}
          {insights.subjectSignals.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-[#1D1D1F]">Subject Trend Signals</h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {insights.subjectSignals.map((sig) => (
                  <div
                    key={sig.subject}
                    className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D1D1F] truncate">
                        {sig.subject}
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#37003C] shrink-0">
                        {Math.round(sig.averagePct)}%
                      </span>
                    </div>
                    <p
                      className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                        sig.trajectory === 'Rising'
                          ? 'text-[#047857]'
                          : sig.trajectory === 'Declining'
                            ? 'text-[#A6003A]'
                            : 'text-[#6E6E73]'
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
                    <p className="text-xs text-[#6E6E73] leading-relaxed">{sig.diagnosis}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actionable Recommendations */}
          <div className="space-y-3 pt-1">
            <h4 className="text-xs font-bold text-[#1D1D1F]">
              Actionable Recommendations for Improvement
            </h4>
            <div className="divide-y divide-black/[0.06] border border-black/[0.06] rounded-2xl bg-white">
              {insights.recommendations.map((rec, idx) => {
                const isAdded = addedGoalIndices.includes(idx);
                const isAdding = creatingGoalIdx === idx;
                return (
                  <div key={`${rec.title}-${idx}`} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-[11px] text-[#6E6E73]">
                          <span>{rec.subjectOrArea}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={`font-semibold ${
                              rec.priority === 'High'
                                ? 'text-[#A6003A]'
                                : rec.priority === 'Quick Win'
                                  ? 'text-[#047857]'
                                  : 'text-[#37003C]'
                            }`}
                          >
                            {rec.priority} Priority
                          </span>
                        </p>
                        <h5 className="text-sm font-bold text-[#1D1D1F]">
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
                                ? 'bg-[#047857]/12 text-[#047857]'
                                : 'bg-[#F5F5F7] border border-black/[0.08] text-[#1D1D1F] hover:bg-[#37003C] hover:text-white'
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
                          className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[#37003C] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Practice with Tutor
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[#1D1D1F] leading-relaxed">{rec.actionStep}</p>
                    <p className="text-xs text-[#047857] font-medium">
                      Expected Outcome: {rec.expectedOutcome}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weekly Study Focus Prescription */}
          <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-[#37003C]">Weekly Study Allocation: </span>
              <span className="text-[#1D1D1F]">{insights.weeklyStudyFocus}</span>
            </div>
            <span className="font-mono text-[11px] text-[#6E6E73] tabular-nums shrink-0">
              {student.learningStyle}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
