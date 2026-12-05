import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Target,
  Trash2,
} from 'lucide-react';
import { toggleGoalStreakDate } from '../lib/apiClient';
import { hapticSelection, hapticSuccess } from '../lib/haptics';
import type { DevelopmentGoal, GoalStreakCheckin } from '../types/prowessify';

interface GoalStreakPanelProps {
  studentId: string;
  goals: DevelopmentGoal[];
  checkins: GoalStreakCheckin[];
  canEdit: boolean;
  onCheckinsChanged: (next: GoalStreakCheckin[]) => void;
  onError: (err: unknown, fallback: string) => void;
  variant?: 'full' | 'compact';
  onOpenGoalsTab?: () => void;
}

function toLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIso(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return toLocalIso(dt);
}

function computeGoalStreaks(checkins: GoalStreakCheckin[], todayIso: string) {
  const validDates = Array.from(
    new Set(checkins.map((c) => c.dateIso).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();

  const dateSet = new Set(validDates);
  let longestStreak = 0;
  let run = 0;
  let prev = '';

  for (const d of validDates) {
    if (prev && shiftIso(prev, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = d;
  }

  const yesterdayIso = shiftIso(todayIso, -1);
  let currentStreak = 0;
  let cursor = dateSet.has(todayIso)
    ? todayIso
    : dateSet.has(yesterdayIso)
      ? yesterdayIso
      : '';

  while (cursor && dateSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftIso(cursor, -1);
  }

  let metLast30 = 0;
  for (let offset = 0; offset < 30; offset++) {
    if (dateSet.has(shiftIso(todayIso, -offset))) {
      metLast30 += 1;
    }
  }
  const thirtyDayPct = Math.round((metLast30 / 30) * 100);

  return {
    dateSet,
    currentStreak,
    longestStreak,
    totalDaysMet: validDates.length,
    metLast30,
    thirtyDayPct,
    isMetToday: dateSet.has(todayIso),
  };
}

export const GoalStreakPanel: React.FC<GoalStreakPanelProps> = ({
  studentId,
  goals,
  checkins,
  canEdit,
  onCheckinsChanged,
  onError,
  variant = 'full',
  onOpenGoalsTab,
}) => {
  const todayIso = toLocalIso(new Date());
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  const checkinMap = useMemo(() => {
    const map = new Map<string, GoalStreakCheckin>();
    for (const c of checkins) {
      map.set(c.dateIso, c);
    }
    return map;
  }, [checkins]);

  const stats = useMemo(
    () => computeGoalStreaks(checkins, todayIso),
    [checkins, todayIso]
  );

  // Sync selected date editor fields when changing selectedDateIso or checkins
  useEffect(() => {
    const existing = checkinMap.get(selectedDateIso);
    if (existing) {
      setSelectedGoalIds(existing.goalIds);
      setNoteInput(existing.note || '');
    } else {
      const defaultIds = goals
        .filter((g) => g.status === 'Active')
        .slice(0, 1)
        .map((g) => g.id);
      setSelectedGoalIds(defaultIds);
      setNoteInput('');
    }
  }, [selectedDateIso, checkinMap, goals]);

  const calendarMonth = useMemo(() => {
    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const year = firstOfMonth.getFullYear();
    const month = firstOfMonth.getMonth();
    const monthLabel = firstOfMonth.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });

    // Monday-first grid: Mon=0..Sun=6
    const rawWeekday = firstOfMonth.getDay();
    const leadingEmpty = rawWeekday === 0 ? 6 : rawWeekday - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{
      iso: string | null;
      dayNum: number | null;
      isToday: boolean;
      isFuture: boolean;
      isMet: boolean;
      inConsecutiveRun: boolean;
    }> = [];

    for (let i = 0; i < leadingEmpty; i++) {
      cells.push({
        iso: null,
        dayNum: null,
        isToday: false,
        isFuture: false,
        isMet: false,
        inConsecutiveRun: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toLocalIso(new Date(year, month, day));
      const isMet = stats.dateSet.has(iso);
      const prevMet = stats.dateSet.has(shiftIso(iso, -1));
      const nextMet = stats.dateSet.has(shiftIso(iso, 1));
      cells.push({
        iso,
        dayNum: day,
        isToday: iso === todayIso,
        isFuture: iso > todayIso,
        isMet,
        inConsecutiveRun: isMet && (prevMet || nextMet),
      });
    }

    while (cells.length % 7 !== 0) {
      cells.push({
        iso: null,
        dayNum: null,
        isToday: false,
        isFuture: false,
        isMet: false,
        inConsecutiveRun: false,
      });
    }

    return { monthLabel, cells };
  }, [monthOffset, stats.dateSet, todayIso]);

  const rolling14Days = useMemo(() => {
    return Array.from({ length: 14 }, (_, idx) => {
      const offset = idx - 13;
      const iso = shiftIso(todayIso, offset);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      return {
        iso,
        dayNum: dt.getDate(),
        shortDay: dt.toLocaleDateString('en-US', { weekday: 'narrow' }),
        isMet: stats.dateSet.has(iso),
        isToday: iso === todayIso,
      };
    });
  }, [todayIso, stats.dateSet]);

  const handleQuickToggleToday = async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const nextCompleted = !stats.isMetToday;
      const activeIds = goals
        .filter((g) => g.status === 'Active')
        .slice(0, 2)
        .map((g) => g.id);
      const updated = await toggleGoalStreakDate(studentId, {
        date: todayIso,
        completed: nextCompleted,
        goalIds: nextCompleted ? activeIds : [],
        note: nextCompleted ? 'Met daily goal target' : '',
      });
      onCheckinsChanged(updated);
      setSelectedDateIso(todayIso);
      if (nextCompleted) hapticSuccess();
      else hapticSelection();
    } catch (err) {
      onError(err, 'Unable to update today’s goal streak check-in.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSelectedDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving || selectedDateIso > todayIso) return;
    setSaving(true);
    try {
      const updated = await toggleGoalStreakDate(studentId, {
        date: selectedDateIso,
        completed: true,
        goalIds: selectedGoalIds,
        note: noteInput.trim(),
      });
      onCheckinsChanged(updated);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to save goal check-in for selected day.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSelectedDay = async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const updated = await toggleGoalStreakDate(studentId, {
        date: selectedDateIso,
        completed: false,
      });
      onCheckinsChanged(updated);
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to remove check-in.');
    } finally {
      setSaving(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold text-[var(--pf-accent)]">Goal Streak</p>
            <p className="text-sm font-bold font-mono tabular-nums text-[var(--pf-ink)] flex items-center gap-1.5 mt-0.5">
              <Flame className="w-4 h-4 text-[var(--pf-success)]" />
              {stats.currentStreak} day{stats.currentStreak === 1 ? '' : 's'}
              <span className="text-xs font-normal text-[var(--pf-muted)]">
                · Best {stats.longestStreak}d
              </span>
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleQuickToggleToday}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stats.isMetToday
                  ? 'bg-[var(--pf-success)] text-white hover:opacity-90'
                  : 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)]'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {stats.isMetToday ? 'Today Met' : 'Mark Today Met'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1.5" aria-label="Last 14 days goal streak">
          {rolling14Days.map((day) => (
            <div
              key={day.iso}
              title={`${day.iso}${day.isMet ? ' · Goal met' : ''}`}
              className={`h-8 rounded-lg flex flex-col items-center justify-center text-[10px] font-mono tabular-nums border ${
                day.isMet
                  ? 'bg-[var(--pf-success)] text-white border-[var(--pf-success)]'
                  : day.isToday
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] border-[var(--pf-accent)]'
                    : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border-[var(--pf-border)]'
              }`}
            >
              <span className="leading-none opacity-80">{day.shortDay}</span>
              <span className="leading-none font-bold mt-0.5">{day.dayNum}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const selectedExisting = checkinMap.get(selectedDateIso);

  return (
    <section className="pf-card p-6 space-y-5" aria-label="Goal Streak Calendar">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">Long-Term Consistency</p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-[var(--pf-success)]" />
            Goal Streak
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Track consecutive days you meet your personal development goals and sustain study momentum.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleQuickToggleToday}
              className={`inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                stats.isMetToday
                  ? 'bg-[var(--pf-success)] text-white hover:opacity-90'
                  : 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)]'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {stats.isMetToday ? 'Today Goal Met' : 'Mark Today Met'}
            </button>
          )}
          {onOpenGoalsTab && (
            <button
              type="button"
              onClick={onOpenGoalsTab}
              className="px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Goals
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Current Streak</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5 flex items-center gap-1.5">
            <Flame className="w-4 h-4 shrink-0" />
            {stats.currentStreak} days
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Longest Streak</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
            {stats.longestStreak} days
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">30-Day Consistency</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
            {stats.thirtyDayPct}% ({stats.metLast30}/30)
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Total Days Met</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
            {stats.totalDaysMet}
          </p>
        </div>
      </div>

      {/* Main Split: Visual Calendar + Selected Day Log */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Monthly Visual Calendar */}
        <div className="lg:col-span-7 p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[var(--pf-ink)]">{calendarMonth.monthLabel}</h4>
            <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface)] rounded-xl border border-[var(--pf-border)]">
              <button
                type="button"
                onClick={() => {
                  hapticSelection();
                  setMonthOffset((v) => v - 1);
                }}
                aria-label="Previous month"
                className="p-1.5 rounded-lg text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticSelection();
                  setMonthOffset(0);
                  setSelectedDateIso(todayIso);
                }}
                className="px-2.5 py-1 text-xs font-semibold text-[var(--pf-accent)] hover:bg-[var(--pf-surface-subtle)] rounded-lg cursor-pointer whitespace-nowrap"
              >
                This Month
              </button>
              <button
                type="button"
                disabled={monthOffset >= 0}
                onClick={() => {
                  hapticSelection();
                  setMonthOffset((v) => Math.min(0, v + 1));
                }}
                aria-label="Next month"
                className="p-1.5 rounded-lg text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[var(--pf-muted)]">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarMonth.cells.map((cell, idx) => {
              if (!cell.iso || !cell.dayNum) {
                return <div key={`empty-${idx}`} className="h-11 rounded-xl" />;
              }
              const isSelected = cell.iso === selectedDateIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={cell.isFuture}
                  onClick={() => {
                    hapticSelection();
                    setSelectedDateIso(cell.iso!);
                  }}
                  aria-label={`${cell.iso}${cell.isMet ? ', goal met' : ''}`}
                  className={`h-11 rounded-xl font-mono text-xs font-bold tabular-nums flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    cell.isMet
                      ? 'bg-[var(--pf-success)] text-white hover:opacity-90'
                      : 'bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] hover:border-[var(--pf-accent)]'
                  } ${
                    isSelected
                      ? 'ring-2 ring-[var(--pf-accent)] ring-offset-1 ring-offset-[var(--pf-surface-subtle)]'
                      : cell.isToday && !cell.isMet
                        ? 'border-[var(--pf-accent)] text-[var(--pf-accent)]'
                        : ''
                  }`}
                >
                  <span className="leading-none">{cell.dayNum}</span>
                  {cell.isMet ? (
                    <Check className="w-3 h-3 text-white" />
                  ) : cell.isToday ? (
                    <span className="text-[9px] font-sans font-semibold leading-none text-[var(--pf-accent)]">
                      Today
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--pf-border)] text-[11px] text-[var(--pf-muted)]">
            <span>Click any past or current day to log or inspect goal progress.</span>
            <span className="font-semibold text-[var(--pf-success)]">Green = Goal Target Met</span>
          </div>
        </div>

        {/* Selected Day Details & Check-In Form */}
        <div className="lg:col-span-5 p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-[var(--pf-accent)]">Daily Check-In</p>
              <h4 className="text-sm font-bold text-[var(--pf-ink)] font-mono tabular-nums">
                {selectedDateIso}
              </h4>
            </div>
            <span
              className={`text-xs font-semibold inline-flex items-center gap-1 ${
                selectedExisting ? 'text-[var(--pf-success)]' : 'text-[var(--pf-muted)]'
              }`}
            >
              {selectedExisting ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Goal Met
                </>
              ) : (
                'Not Logged'
              )}
            </span>
          </div>

          <form onSubmit={handleSaveSelectedDay} className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--pf-ink)]">
                Personal Development Goals Worked On
              </p>
              {goals.length === 0 ? (
                <p className="text-xs text-[var(--pf-muted)]">
                  No personal goals added yet. You can still log a general consistency check-in below.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {goals.map((g) => {
                    const checked = selectedGoalIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[var(--pf-surface)] border-[var(--pf-success)]/45 text-[var(--pf-ink)]'
                            : 'bg-[var(--pf-surface)]/75 border-[var(--pf-border)] text-[var(--pf-muted)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={checked}
                          onChange={() => {
                            hapticSelection();
                            setSelectedGoalIds((prev) =>
                              prev.includes(g.id)
                                ? prev.filter((id) => id !== g.id)
                                : [...prev, g.id]
                            );
                          }}
                          className="accent-[var(--pf-success)] rounded cursor-pointer"
                        />
                        <Target className="w-3.5 h-3.5 text-[var(--pf-accent)] shrink-0" />
                        <span className="truncate font-medium flex-1">{g.title}</span>
                        <span className="font-mono text-[11px] tabular-nums shrink-0">
                          {g.progress}%
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Progress Reflection (optional)
              </label>
              <input
                type="text"
                maxLength={200}
                disabled={!canEdit}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g., Completed 25-min math sprint and reviewed notes"
                className="w-full px-3 py-2 min-h-[40px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl disabled:opacity-65"
              />
            </div>

            {canEdit && (
              <div className="flex items-center justify-between gap-2 pt-1">
                {selectedExisting ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleRemoveSelectedDay}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[36px] text-xs font-semibold text-[var(--pf-danger)] hover:bg-[var(--pf-danger-soft)] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Unmark Day
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'Saving...'
                    : selectedExisting
                      ? 'Update Day Check-In'
                      : 'Mark Day as Met'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
};
