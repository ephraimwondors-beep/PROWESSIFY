import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Mail,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { generateGrowthNewsletter } from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  GrowthNewsletter,
  StudentProfile,
  SupportedLanguage,
} from '../types/prowessify';

interface GrowthNewsletterPanelProps {
  student: StudentProfile;
  newsletters: GrowthNewsletter[];
  language: SupportedLanguage;
  canGenerate: boolean;
  onNewslettersChanged: (next: GrowthNewsletter[]) => void;
  onNavigateTab: (tab: 'portfolio' | 'careers' | 'tutor') => void;
  onError: (err: unknown, fallback: string) => void;
}

function formatIssueDate(iso: string): string {
  if (!iso) return 'Current Issue';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const GrowthNewsletterPanel: React.FC<GrowthNewsletterPanelProps> = ({
  student,
  newsletters,
  language,
  canGenerate,
  onNewslettersChanged,
  onNavigateTab,
  onError,
}) => {
  const [selectedId, setSelectedId] = useState<string>(newsletters[0]?.id ?? '');
  const [generating, setGenerating] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (newsletters.length === 0) {
      setSelectedId('');
      return;
    }
    if (!newsletters.some((n) => n.id === selectedId)) {
      setSelectedId(newsletters[0].id);
    }
  }, [newsletters, selectedId, student.id]);

  const activeIssue =
    newsletters.find((n) => n.id === selectedId) ?? newsletters[0] ?? null;

  const handleGenerate = async () => {
    if (!canGenerate || generating) return;
    setGenerating(true);
    setLocalError(null);
    try {
      const created = await generateGrowthNewsletter(student.id, language);
      const nextList = [created, ...newsletters.filter((n) => n.id !== created.id)];
      onNewslettersChanged(nextList);
      setSelectedId(created.id);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to generate your weekly Growth Newsletter right now.';
      setLocalError(msg);
      onError(err, msg);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section
      aria-label="Weekly Growth Newsletter"
      className="pf-card p-6 space-y-5"
    >
      {/* Editorial Masthead */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pf-accent)]">
            <Mail className="w-3.5 h-3.5 text-[var(--pf-success)]" />
            <span>Weekly Dispatch</span>
            {activeIssue && (
              <>
                <span aria-hidden="true" className="text-[var(--pf-muted)]">·</span>
                <span className="font-mono text-[var(--pf-muted)] font-medium tabular-nums">
                  {activeIssue.weekLabel}
                </span>
              </>
            )}
          </div>
          <h3 className="text-lg font-bold text-[var(--pf-ink)]">
            Growth Newsletter
          </h3>
          <p className="text-xs text-[var(--pf-muted)]">
            Weekly digest delivered directly in your dashboard summarizing milestones reached, top skills developed, and personalized next-week learning recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {newsletters.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-[var(--pf-muted)]">
              <Calendar className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
              <span className="sr-only">Select newsletter edition</span>
              <select
                value={activeIssue?.id ?? ''}
                onChange={(e) => {
                  hapticSelection();
                  setSelectedId(e.target.value);
                }}
                className="px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border-strong)] rounded-xl cursor-pointer"
              >
                {newsletters.map((issue, idx) => (
                  <option key={issue.id} value={issue.id}>
                    {idx === 0 ? 'Latest · ' : ''}
                    {issue.weekLabel} ({formatIssueDate(issue.createdAt)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {canGenerate && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !student.parentalConsentVerified}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {generating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Composing Edition...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {!student.parentalConsentVerified
                    ? 'Awaiting Parental Consent'
                    : activeIssue
                      ? 'Generate New Edition'
                      : "Generate This Week's Edition"}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {!student.parentalConsentVerified && (
        <div className="p-3.5 rounded-2xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/30 text-xs text-[var(--pf-warning)]">
          <span className="font-bold">Parental Consent Required:</span> AI-generated weekly Growth Newsletters unlock once a linked Parent/Guardian grants data consent.
        </div>
      )}

      {localError && (
        <div className="p-4 rounded-2xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[var(--pf-danger)]">{localError}</p>
          {canGenerate && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[var(--pf-surface)] border border-[var(--pf-danger)]/30 text-[var(--pf-danger)] rounded-lg hover:bg-[var(--pf-surface-subtle)] cursor-pointer shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {generating && !activeIssue && (
        <div className="p-6 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3 animate-pulse">
          <div className="h-4 w-2/5 bg-[var(--pf-border-strong)] rounded" />
          <div className="h-3 w-full bg-[var(--pf-border)] rounded" />
          <div className="h-3 w-4/5 bg-[var(--pf-border)] rounded" />
        </div>
      )}

      {!activeIssue && !generating ? (
        <div className="p-6 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[var(--pf-ink)]">
              Your first Weekly Growth Newsletter is ready to compose
            </h4>
            <p className="text-xs text-[var(--pf-muted)] max-w-xl">
              Generate an edition grounded in {student.fullName.split(' ')[0]}&apos;s recorded deep work hours, goal streaks, documented skills, and academic momentum.
            </p>
          </div>
          {canGenerate && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate Weekly Newsletter
            </button>
          )}
        </div>
      ) : activeIssue ? (
        <div className="space-y-5">
          {/* Headline & Editorial Note */}
          <div className="rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pf-muted)]">
              <span className="font-semibold text-[var(--pf-accent)]">
                Prepared for {student.fullName} · {student.curriculum}
              </span>
              <span className="font-mono tabular-nums">
                Delivered {formatIssueDate(activeIssue.createdAt)}
              </span>
            </div>
            <h4 className="text-base sm:text-lg font-bold text-[var(--pf-ink)] leading-snug">
              {activeIssue.headline}
            </h4>
            <p className="text-sm text-[var(--pf-ink)]/85 leading-relaxed">
              {activeIssue.editorialSummary}
            </p>
          </div>

          {/* Weekly Snapshot Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Deep Work</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
                {activeIssue.weeklyMetrics.deepWorkHours} hrs
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Goal Streak</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
                {activeIssue.weeklyMetrics.goalStreakDays}{' '}
                {activeIssue.weeklyMetrics.goalStreakDays === 1 ? 'day' : 'days'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Milestones Done</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
                {activeIssue.weeklyMetrics.goalsCompletedCount}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Skills Logged</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
                {activeIssue.weeklyMetrics.skillsDocumentedCount}
              </p>
            </div>
          </div>

          {/* 3-Column Hairline-Divided Editorial Digest */}
          <div className="grid lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[var(--pf-border)] rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)]">
            {/* Column 1: Milestones & Progress */}
            <div className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--pf-accent)]">
                  <CheckCircle2 className="w-4 h-4 text-[var(--pf-success)]" />
                  <span>Milestones &amp; Progress</span>
                </div>
                {activeIssue.milestonesReached.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">
                    Complete a goal or focus sprint to highlight milestones here.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs text-[var(--pf-ink)] leading-relaxed">
                    {activeIssue.milestonesReached.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] font-bold text-[var(--pf-success)] mt-0.5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  onNavigateTab('careers');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer self-start"
              >
                Review Career &amp; Goals
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Column 2: Top Skills Developed */}
            <div className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--pf-accent)]">
                  <Award className="w-4 h-4 text-[var(--pf-accent)]" />
                  <span>Top Skills Developed</span>
                </div>
                {activeIssue.topSkillsDeveloped.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">
                    Document skills in your Skills Portfolio to feature them here.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs text-[var(--pf-ink)] leading-relaxed">
                    {activeIssue.topSkillsDeveloped.map((skill, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] font-bold text-[var(--pf-accent)] mt-0.5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span>{skill}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  onNavigateTab('portfolio');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pf-success)] hover:underline cursor-pointer self-start"
              >
                Open Skills Portfolio
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Column 3: Personalized Learning Recommendations */}
            <div className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--pf-accent)]">
                  <Compass className="w-4 h-4 text-[var(--pf-success)]" />
                  <span>Next-Week Learning Recommendations</span>
                </div>
                {activeIssue.learningRecommendations.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">
                    Generate a fresh edition once new academic records are added.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs text-[var(--pf-ink)] leading-relaxed">
                    {activeIssue.learningRecommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] font-bold text-[var(--pf-success)] mt-0.5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  onNavigateTab('tutor');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer self-start"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Practice in AI Tutor
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
};
