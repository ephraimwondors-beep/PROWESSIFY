import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Target,
} from 'lucide-react';
import { hapticNav, hapticSelection } from '../lib/haptics';
import type {
  CareerMilestone,
  DailyHabit,
  DevelopmentGoal,
  FocusSession,
} from '../types/prowessify';

type CalendarFilter = 'all' | 'study' | 'goals' | 'career';

interface CalendarEventItem {
  id: string;
  kind: 'study' | 'goal' | 'career';
  dateIso: string;
  title: string;
  subtitle: string;
  metaLabel: string;
  completed: boolean;
}

interface GrowthCalendarPanelProps {
  goals: DevelopmentGoal[];
  careerMilestones: CareerMilestone[];
  focusSessions: FocusSession[];
  habits: DailyHabit[];
  onNavigateTab: (tab: 'portfolio' | 'careers') => void;
}

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoToLocalDate(iso: string): Date | null {
  const clean = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getMondayOfWeek(baseDate: Date, weekOffset: number): Date {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon + weekOffset * 7);
  return d;
}

function computeWeekOffsetForDate(targetIso: string): number {
  const target = parseIsoToLocalDate(targetIso);
  if (!target) return 0;
  const currentMon = getMondayOfWeek(new Date(), 0);
  const targetMon = getMondayOfWeek(target, 0);
  const diffDays = Math.round((targetMon.getTime() - currentMon.getTime()) / 86_400_000);
  return Math.round(diffDays / 7);
}

export const GrowthCalendarPanel: React.FC<GrowthCalendarPanelProps> = ({
  goals,
  careerMilestones,
  focusSessions,
  habits,
  onNavigateTab,
}) => {
  const todayIso = toLocalIsoDate(new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [filter, setFilter] = useState<CalendarFilter>('all');

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(new Date(), weekOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      return {
        date,
        iso: toLocalIsoDate(date),
        weekdayShort: date.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: date.getDate(),
        monthShort: date.toLocaleDateString('en-US', { month: 'short' }),
      };
    });
  }, [weekOffset]);

  const weekRangeLabel = useMemo(() => {
    const first = weekDays[0];
    const last = weekDays[6];
    if (!first || !last) return '';
    return `${first.monthShort} ${first.dayNum} – ${last.monthShort} ${last.dayNum}, ${last.date.getFullYear()}`;
  }, [weekDays]);

  // Normalize goals, career milestones, and study sessions into calendar items
  const allEvents = useMemo<CalendarEventItem[]>(() => {
    const items: CalendarEventItem[] = [];

    for (const s of focusSessions) {
      const dateIso = (s.completedAt || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
      items.push({
        id: `study-${s.id}`,
        kind: 'study',
        dateIso,
        title: s.sessionLabel || `${s.subject} Study Session`,
        subtitle: `${s.subject} · ${s.sessionMode}`,
        metaLabel: `${s.durationMinutes} min`,
        completed: true,
      });
    }

    for (const g of goals) {
      const dateIso = (g.dueDate || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
      items.push({
        id: `goal-${g.id}`,
        kind: 'goal',
        dateIso,
        title: g.title,
        subtitle: `${g.dimension} · Target: ${g.targetMetric || 'Milestone'}`,
        metaLabel: `${g.progress}% (${g.status})`,
        completed: g.status === 'Completed' || g.progress >= 100,
      });
    }

    for (const m of careerMilestones) {
      const dateIso = (m.targetDate || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;
      items.push({
        id: `career-${m.id}`,
        kind: 'career',
        dateIso,
        title: m.title,
        subtitle: `${m.careerTrack} · ${m.category}`,
        metaLabel: `${m.progress}% (${m.status})`,
        completed: m.status === 'Completed' || m.progress >= 100,
      });
    }

    return items;
  }, [focusSessions, goals, careerMilestones]);

  const filteredEvents = useMemo(() => {
    if (filter === 'all') return allEvents;
    return allEvents.filter((ev) => ev.kind === filter);
  }, [allEvents, filter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.dateIso) ?? [];
      list.push(ev);
      map.set(ev.dateIso, list);
    }
    return map;
  }, [filteredEvents]);

  const habitsCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of habits) {
      for (const dateIso of h.completedDates || []) {
        map.set(dateIso, (map.get(dateIso) ?? 0) + 1);
      }
    }
    return map;
  }, [habits]);

  const weekSummary = useMemo(() => {
    const weekIsoSet = new Set(weekDays.map((d) => d.iso));
    let studyMinutes = 0;
    let studyCount = 0;
    let goalsDue = 0;
    let milestonesDue = 0;
    const activeDays = new Set<string>();

    for (const ev of allEvents) {
      if (!weekIsoSet.has(ev.dateIso)) continue;
      activeDays.add(ev.dateIso);
      if (ev.kind === 'study') {
        studyCount += 1;
        const minsMatch = parseInt(ev.metaLabel, 10);
        if (Number.isFinite(minsMatch)) studyMinutes += minsMatch;
      } else if (ev.kind === 'goal') {
        goalsDue += 1;
      } else if (ev.kind === 'career') {
        milestonesDue += 1;
      }
    }

    for (const iso of weekIsoSet) {
      if ((habitsCountByDate.get(iso) ?? 0) > 0) {
        activeDays.add(iso);
      }
    }

    return {
      studyMinutes,
      studyHoursLabel: (studyMinutes / 60).toFixed(1),
      studyCount,
      goalsDue,
      milestonesDue,
      activeDaysCount: activeDays.size,
    };
  }, [weekDays, allEvents, habitsCountByDate]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDateIso) ?? [],
    [eventsByDate, selectedDateIso]
  );

  const upcomingDeadlines = useMemo(() => {
    return allEvents
      .filter((ev) => (ev.kind === 'goal' || ev.kind === 'career') && !ev.completed && ev.dateIso >= todayIso)
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
      .slice(0, 3);
  }, [allEvents, todayIso]);

  const handleShiftWeek = (delta: number) => {
    hapticSelection();
    const nextOffset = weekOffset + delta;
    setWeekOffset(nextOffset);
    const nextMonday = getMondayOfWeek(new Date(), nextOffset);
    setSelectedDateIso(nextOffset === 0 ? todayIso : toLocalIsoDate(nextMonday));
  };

  const handleJumpToDate = (iso: string) => {
    hapticNav();
    setWeekOffset(computeWeekOffsetForDate(iso));
    setSelectedDateIso(iso);
  };

  return (
    <section className="pf-card p-6 space-y-5" aria-label="Growth Calendar">
      {/* Header & Week Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">
            Weekly Holistic Commitment
          </p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[var(--pf-accent)]" />
            Growth Calendar
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Automatically synced with your personal development goals, career milestones, daily habits, and focus study sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl">
            <button
              type="button"
              onClick={() => handleShiftWeek(-1)}
              aria-label="Previous week"
              className="p-2 rounded-lg text-[var(--pf-ink)] hover:bg-[var(--pf-surface)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setWeekOffset(0);
                setSelectedDateIso(todayIso);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[var(--pf-accent)] hover:bg-[var(--pf-surface)] rounded-lg cursor-pointer whitespace-nowrap"
            >
              {weekOffset === 0 ? 'This Week' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => handleShiftWeek(1)}
              aria-label="Next week"
              className="p-2 rounded-lg text-[var(--pf-ink)] hover:bg-[var(--pf-surface)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <span className="text-xs font-mono font-semibold text-[var(--pf-ink)] tabular-nums px-2">
            {weekRangeLabel}
          </span>
        </div>
      </div>

      {/* Weekly KPI Strip + Filter */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
          <div className="p-3 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Study This Week</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
              {weekSummary.studyHoursLabel} hrs ({weekSummary.studyCount})
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Goals Due</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
              {weekSummary.goalsDue}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Career Milestones</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
              {weekSummary.milestonesDue}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Active Days</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
              {weekSummary.activeDaysCount} / 7
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter calendar items"
          className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl self-start xl:self-auto"
        >
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'study' as const, label: 'Study' },
            { id: 'goals' as const, label: 'Goals' },
            { id: 'career' as const, label: 'Career' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => {
                hapticSelection();
                setFilter(tab.id);
              }}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 7-Day Weekly Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
        {weekDays.map((day) => {
          const dayEvents = eventsByDate.get(day.iso) ?? [];
          const habitCount = habitsCountByDate.get(day.iso) ?? 0;
          const isToday = day.iso === todayIso;
          const isSelected = day.iso === selectedDateIso;

          return (
            <button
              key={day.iso}
              type="button"
              onClick={() => {
                hapticSelection();
                setSelectedDateIso(day.iso);
              }}
              className={`text-left rounded-2xl p-3 min-h-[144px] border flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                isSelected
                  ? 'bg-[var(--pf-surface)] border-[var(--pf-accent)] ring-2 ring-[var(--pf-accent)]/20 shadow-sm'
                  : isToday
                    ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]/35 hover:border-[var(--pf-accent)]/55'
                    : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)] hover:border-[var(--pf-border-strong)]'
              }`}
            >
              <div className="space-y-2 w-full">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[11px] font-semibold ${
                      isToday ? 'text-[var(--pf-accent)]' : 'text-[var(--pf-muted)]'
                    }`}
                  >
                    {day.weekdayShort}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                      isToday
                        ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                        : 'text-[var(--pf-ink)]'
                    }`}
                  >
                    {day.dayNum}
                  </span>
                </div>

                {dayEvents.length === 0 ? (
                  <p className="text-[11px] text-[var(--pf-muted)]/75 italic pt-1">Open day</p>
                ) : (
                  <div className="space-y-1.5">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className={`px-2 py-1 rounded-lg border-l-2 text-[11px] leading-tight truncate text-[var(--pf-ink)] ${
                          ev.kind === 'study'
                            ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]'
                            : ev.kind === 'goal'
                              ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]'
                              : 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]'
                        }`}
                        title={`${ev.title} (${ev.metaLabel})`}
                      >
                        <span className="font-semibold">
                          {ev.kind === 'study' ? `${ev.metaLabel} ` : ''}
                        </span>
                        {ev.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="text-[10px] font-semibold text-[var(--pf-accent)] pl-1">
                        +{dayEvents.length - 3} more
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-1.5 border-t border-[var(--pf-border)] w-full flex items-center justify-between text-[10px] text-[var(--pf-muted)] font-mono tabular-nums">
                <span>{dayEvents.length} items</span>
                {habitCount > 0 && (
                  <span className="text-[var(--pf-success)] font-semibold">{habitCount} habit</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Day Agenda + Upcoming Deadlines */}
      <div className="grid lg:grid-cols-12 gap-4 pt-1">
        <div className="lg:col-span-7 p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[var(--pf-ink)]">
              Agenda for <span className="font-mono text-[var(--pf-accent)]">{selectedDateIso}</span>
            </h4>
            <span className="text-[11px] font-mono text-[var(--pf-muted)] tabular-nums">
              {selectedDayEvents.length} scheduled · {habitsCountByDate.get(selectedDateIso) ?? 0}{' '}
              habits logged
            </span>
          </div>

          {selectedDayEvents.length === 0 ? (
            <p className="text-xs text-[var(--pf-muted)] py-3">
              No goals, career milestones, or study sessions logged on this date. Run a Focus Timer session or schedule a goal due date to populate this day.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        ev.kind === 'study'
                          ? 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)]'
                          : ev.kind === 'goal'
                            ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                            : 'bg-[var(--pf-danger-soft)] text-[var(--pf-danger)]'
                      }`}
                    >
                      {ev.kind === 'study' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : ev.kind === 'goal' ? (
                        <Target className="w-3.5 h-3.5" />
                      ) : (
                        <Briefcase className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--pf-ink)] truncate">{ev.title}</p>
                      <p className="text-[11px] text-[var(--pf-muted)] truncate">{ev.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--pf-accent)] tabular-nums inline-flex items-center gap-1">
                      {ev.completed && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--pf-success)]" />}
                      {ev.metaLabel}
                    </span>
                    {ev.kind !== 'study' && (
                      <button
                        type="button"
                        onClick={() => {
                          hapticNav();
                          onNavigateTab(ev.kind === 'goal' ? 'portfolio' : 'careers');
                        }}
                        className="text-[11px] font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[var(--pf-ink)]">Upcoming Target Dates</h4>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  onNavigateTab('portfolio');
                }}
                className="font-semibold text-[var(--pf-success)] hover:underline cursor-pointer"
              >
                + Goal
              </button>
              <span className="text-[var(--pf-muted)]" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  onNavigateTab('careers');
                }}
                className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
              >
                + Milestone
              </button>
            </div>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <p className="text-xs text-[var(--pf-muted)] py-3">
              No upcoming goal or career milestone deadlines scheduled yet.
            </p>
          ) : (
            <div className="space-y-2">
              {upcomingDeadlines.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[var(--pf-muted)] tabular-nums">
                      {ev.dateIso} · {ev.kind === 'goal' ? 'Personal Goal' : 'Career Milestone'}
                    </p>
                    <p className="text-xs font-semibold text-[var(--pf-ink)] truncate">{ev.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJumpToDate(ev.dateIso)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-[var(--pf-surface-subtle)] border border-[var(--pf-border-strong)] text-[var(--pf-accent)] rounded-lg hover:bg-[var(--pf-accent)] hover:text-[var(--pf-accent-ink)] transition-colors shrink-0 cursor-pointer"
                  >
                    View Week
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
