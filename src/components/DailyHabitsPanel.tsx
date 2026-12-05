import React, { useMemo, useState } from 'react';
import { Check, Flame, Plus, Sparkles, Trash2 } from 'lucide-react';
import { addDailyHabit, deleteDailyHabit, toggleDailyHabitDate } from '../lib/apiClient';
import { getElementConfettiOrigin, triggerHabitConfetti } from '../lib/celebrate';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type { DailyHabit, HabitCategory } from '../types/prowessify';

interface DailyHabitsPanelProps {
  studentId: string;
  habits: DailyHabit[];
  canEdit: boolean;
  onHabitsChanged: (nextHabits: DailyHabit[]) => void;
  onError: (err: unknown, fallback: string) => void;
}

const HABIT_CATEGORIES: HabitCategory[] = [
  'Academic Focus',
  'Reading & Research',
  'Creative Practice',
  'Wellness & Balance',
  'Leadership & Service',
];

const STARTER_SUGGESTIONS: Array<{
  title: string;
  category: HabitCategory;
  cueOrTime: string;
  targetDaysPerWeek: number;
}> = [
  {
    title: '25 min focused study sprint',
    category: 'Academic Focus',
    cueOrTime: 'After school',
    targetDaysPerWeek: 5,
  },
  {
    title: 'Read 15 pages beyond syllabus',
    category: 'Reading & Research',
    cueOrTime: 'Evening',
    targetDaysPerWeek: 6,
  },
  {
    title: 'Solve 5 challenge problems',
    category: 'Academic Focus',
    cueOrTime: 'Morning',
    targetDaysPerWeek: 5,
  },
  {
    title: 'Journal 1 reflection & plan tomorrow',
    category: 'Wellness & Balance',
    cueOrTime: 'Before sleep',
    targetDaysPerWeek: 7,
  },
];

function getLocalIsoDate(offsetDays = 0): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRollingSevenDays(): Array<{ iso: string; shortDay: string; fullLabel: string; isToday: boolean }> {
  const days: Array<{ iso: string; shortDay: string; fullLabel: string; isToday: boolean }> = [];
  for (let offset = -6; offset <= 0; offset++) {
    const iso = getLocalIsoDate(offset);
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const shortDay = dt.toLocaleDateString('en-US', { weekday: 'narrow' });
    const fullLabel = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    days.push({
      iso,
      shortDay,
      fullLabel,
      isToday: offset === 0,
    });
  }
  return days;
}

export const DailyHabitsPanel: React.FC<DailyHabitsPanelProps> = ({
  studentId,
  habits,
  canEdit,
  onHabitsChanged,
  onError,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<HabitCategory>('Academic Focus');
  const [cueOrTime, setCueOrTime] = useState('After school');
  const [targetDays, setTargetDays] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'remaining' | 'done'>('all');

  const rollingDays = useMemo(() => getRollingSevenDays(), []);
  const todayIso = rollingDays[rollingDays.length - 1]?.iso || getLocalIsoDate(0);
  const rollingDaySet = useMemo(() => new Set(rollingDays.map((d) => d.iso)), [rollingDays]);

  const summary = useMemo(() => {
    if (habits.length === 0) {
      return { doneToday: 0, topStreak: 0, weeklyRate: 0 };
    }
    const doneToday = habits.filter((h) => h.completedDates.includes(todayIso)).length;
    const topStreak = Math.max(...habits.map((h) => h.currentStreak));
    const totalTarget = habits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);
    const totalCheckedThisWeek = habits.reduce(
      (sum, h) => sum + h.completedDates.filter((d) => rollingDaySet.has(d)).length,
      0
    );
    const weeklyRate =
      totalTarget > 0 ? Math.min(100, Math.round((totalCheckedThisWeek / totalTarget) * 100)) : 0;
    return { doneToday, topStreak, weeklyRate };
  }, [habits, todayIso, rollingDaySet]);

  const visibleHabits = useMemo(() => {
    if (filterMode === 'remaining') {
      return habits.filter((h) => !h.completedDates.includes(todayIso));
    }
    if (filterMode === 'done') {
      return habits.filter((h) => h.completedDates.includes(todayIso));
    }
    return habits;
  }, [habits, filterMode, todayIso]);

  const handleCreateHabit = async (payload: {
    title: string;
    category: HabitCategory;
    cueOrTime: string;
    targetDaysPerWeek: number;
  }) => {
    if (!canEdit || submitting) return;
    setSubmitting(true);
    try {
      const created = await addDailyHabit(studentId, payload);
      onHabitsChanged([...habits, created]);
      setTitle('');
      setShowForm(false);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to save daily habit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDate = async (
    habit: DailyHabit,
    isoDate: string,
    sourceElement?: HTMLElement | null
  ) => {
    if (!canEdit) return;
    const lockKey = `${habit.id}:${isoDate}`;
    if (busyKey === lockKey) return;
    const origin = getElementConfettiOrigin(sourceElement);
    setBusyKey(lockKey);
    const isCompleted = habit.completedDates.includes(isoDate);
    try {
      const updated = await toggleDailyHabitDate(studentId, habit.id, isoDate, !isCompleted);
      const nextHabits = habits.map((h) => (h.id === updated.id ? updated : h));
      onHabitsChanged(nextHabits);
      if (!isCompleted) {
        hapticSuccess();
        const allDoneToday =
          isoDate === todayIso &&
          nextHabits.length > 0 &&
          nextHabits.every((h) => h.completedDates.includes(todayIso));
        triggerHabitConfetti(origin, allDoneToday);
      } else {
        hapticSelection();
      }
    } catch (err) {
      onError(err, 'Unable to update habit check-in.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (habit: DailyHabit) => {
    if (!canEdit) return;
    const lockKey = `${habit.id}:delete`;
    if (busyKey === lockKey) return;
    setBusyKey(lockKey);
    try {
      await deleteDailyHabit(studentId, habit.id);
      onHabitsChanged(habits.filter((h) => h.id !== habit.id));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to delete daily habit.');
    } finally {
      setBusyKey(null);
    }
  };

  const todayPercent =
    habits.length > 0 ? Math.round((summary.doneToday / habits.length) * 100) : 0;

  return (
    <div className="pf-card p-6 space-y-5">
      {/* Header & Momentum Metrics */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">Consistent Momentum</p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Daily Habits</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Define small, repeatable personal development routines and track your 7-day streak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {habits.length > 0 && (
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Today</span>
                <span className="font-bold text-[var(--pf-ink)]">
                  {summary.doneToday}/{habits.length}
                </span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Top Streak</span>
                <span className="font-bold text-[var(--pf-accent)]">{summary.topStreak}d</span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">7-Day Target</span>
                <span className="font-bold text-[var(--pf-success)]">{summary.weeklyRate}%</span>
              </div>
            </div>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showForm ? 'Close Form' : 'New Habit'}
            </button>
          )}
        </div>
      </div>

      {/* Today Progress Bar & Filter Row */}
      {habits.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--pf-muted)] font-medium">Today&apos;s completion</span>
              <span className="font-mono font-semibold text-[var(--pf-ink)] tabular-nums">
                {todayPercent}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Daily habits completed today"
              aria-valuenow={todayPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full rounded-full bg-[var(--pf-surface-subtle)] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[var(--pf-success)] transition-all duration-300"
                style={{ width: `${todayPercent}%` }}
              />
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter daily habits"
            className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl shrink-0"
          >
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'remaining' as const, label: 'Remaining' },
              { id: 'done' as const, label: 'Done Today' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterMode === tab.id}
                onClick={() => {
                  hapticSelection();
                  setFilterMode(tab.id);
                }}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Creation Form */}
      {showForm && canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            handleCreateHabit({
              title: title.trim(),
              category,
              cueOrTime: cueOrTime.trim() || 'Daily',
              targetDaysPerWeek: targetDays,
            });
          }}
          className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Daily Habit Action
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Review class notes for 20 minutes"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as HabitCategory)}
                className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                {HABIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Cue / Time</label>
                <input
                  type="text"
                  maxLength={60}
                  value={cueOrTime}
                  onChange={(e) => setCueOrTime(e.target.value)}
                  placeholder="Evening"
                  className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Days / Wk</label>
                <select
                  value={targetDays}
                  onChange={(e) => setTargetDays(Number(e.target.value))}
                  className="w-full px-2.5 py-2.5 min-h-[42px] text-xs font-mono bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
                >
                  {[3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n}d/wk
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-[var(--pf-muted)]">
              Tip: Start with a small 10–25 minute habit you can sustain even on busy school days.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Habit'}
            </button>
          </div>
        </form>
      )}

      {/* Empty State with Quick-Add Templates */}
      {habits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--pf-border-strong)] bg-[var(--pf-surface-subtle)] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[var(--pf-ink)]">No daily habits configured yet</h4>
              <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                {canEdit
                  ? 'Add a starter routine in one click or define your own habit above.'
                  : 'Daily habits added by the student or educator will appear here.'}
              </p>
            </div>
          </div>
          {canEdit && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {STARTER_SUGGESTIONS.map((s) => (
                <button
                  key={s.title}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateHabit(s)}
                  className="text-left p-3.5 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] hover:border-[var(--pf-accent)]/40 transition-colors cursor-pointer space-y-1"
                >
                  <span className="text-[11px] font-semibold text-[var(--pf-accent)] inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {s.category}
                  </span>
                  <p className="text-xs font-bold text-[var(--pf-ink)] leading-snug">{s.title}</p>
                  <p className="text-[11px] text-[var(--pf-muted)] font-mono">
                    {s.cueOrTime} · {s.targetDaysPerWeek}d/wk
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : visibleHabits.length === 0 ? (
        <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
          No habits match this filter for today.
        </p>
      ) : (
        <div className="space-y-3">
          {visibleHabits.map((habit) => {
            const doneToday = habit.completedDates.includes(todayIso);
            const weekCount = habit.completedDates.filter((d) => rollingDaySet.has(d)).length;
            const todayBusy = busyKey === `${habit.id}:${todayIso}`;

            return (
              <div
                key={habit.id}
                className={`rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                  doneToday
                    ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30'
                    : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    type="button"
                    disabled={!canEdit || todayBusy}
                    onClick={(e) => handleToggleDate(habit, todayIso, e.currentTarget)}
                    aria-label={
                      doneToday ? `Mark ${habit.title} incomplete today` : `Complete ${habit.title} today`
                    }
                    aria-pressed={doneToday}
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:cursor-default ${
                      doneToday
                        ? 'bg-[var(--pf-success)] text-white dark:text-[#0F1117] shadow-sm'
                        : 'bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] text-[var(--pf-muted)] hover:border-[var(--pf-accent)] hover:text-[var(--pf-accent)]'
                    }`}
                  >
                    <Check className="w-5 h-5" />
                  </button>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--pf-muted)]">
                      <span className="font-semibold text-[var(--pf-accent)]">{habit.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{habit.cueOrTime}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {weekCount}/{habit.targetDaysPerWeek} this wk
                      </span>
                    </div>
                    <h4
                      className={`text-sm font-bold leading-snug ${
                        doneToday ? 'text-[var(--pf-success)]' : 'text-[var(--pf-ink)]'
                      }`}
                    >
                      {habit.title}
                    </h4>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 shrink-0">
                  {/* 7-day rolling check-in strip */}
                  <div className="flex items-center gap-1.5" aria-label={`7-day history for ${habit.title}`}>
                    {rollingDays.map((day) => {
                      const checked = habit.completedDates.includes(day.iso);
                      const cellBusy = busyKey === `${habit.id}:${day.iso}`;
                      return (
                        <button
                          key={day.iso}
                          type="button"
                          disabled={!canEdit || cellBusy}
                          onClick={(e) => handleToggleDate(habit, day.iso, e.currentTarget)}
                          title={`${day.fullLabel}: ${checked ? 'Completed' : 'Not logged'}`}
                          aria-label={`${habit.title} on ${day.fullLabel}`}
                          aria-pressed={checked}
                          className={`w-7 h-8 rounded-lg flex flex-col items-center justify-center text-[10px] font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                            checked
                              ? 'bg-[var(--pf-success)] text-white dark:text-[#0F1117]'
                              : day.isToday
                                ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] border border-[var(--pf-accent)]/45 hover:bg-[var(--pf-accent-soft)]'
                                : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border border-[var(--pf-border)] hover:border-[var(--pf-border-strong)]'
                          }`}
                        >
                          <span>{day.shortDay}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Streak & delete */}
                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-xs font-bold text-[var(--pf-accent)] inline-flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-[var(--pf-warning)]" />
                        {habit.currentStreak}d streak
                      </p>
                      <p className="text-[10px] text-[var(--pf-muted)]">Best {habit.bestStreak}d</p>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        disabled={busyKey === `${habit.id}:delete`}
                        onClick={() => handleDelete(habit)}
                        aria-label={`Delete habit ${habit.title}`}
                        className="p-2 text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!canEdit && (
        <p className="text-[11px] text-[var(--pf-muted)]">
          Daily habit check-ins are read-only for linked guardians.
        </p>
      )}
    </div>
  );
};
