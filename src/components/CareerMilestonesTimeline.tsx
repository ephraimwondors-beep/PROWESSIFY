import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import {
  addCareerMilestone,
  deleteCareerMilestone,
  updateCareerMilestone,
} from '../lib/apiClient';
import { getElementConfettiOrigin, triggerMilestoneConfetti } from '../lib/celebrate';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  CareerMilestone,
  CareerMilestoneCategory,
  CareerMilestoneStatus,
} from '../types/prowessify';

interface CareerMilestonesTimelineProps {
  studentId: string;
  studentInterests?: string[];
  milestones: CareerMilestone[];
  canEdit: boolean;
  onMilestonesChanged: (next: CareerMilestone[]) => void;
  onError: (err: unknown, fallback: string) => void;
}

const MILESTONE_CATEGORIES: CareerMilestoneCategory[] = [
  'Skill & Certification',
  'Job Shadowing & Mentorship',
  'Internship & Volunteering',
  'University & Scholarship Prep',
  'Capstone Project',
];

function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function futureIsoDate(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function formatTimelineDate(iso: string): string {
  const dt = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export const CareerMilestonesTimeline: React.FC<CareerMilestonesTimelineProps> = ({
  studentId,
  studentInterests = [],
  milestones,
  canEdit,
  onMilestonesChanged,
  onError,
}) => {
  const defaultTrack = studentInterests[0] || 'STEM & Applied Engineering';
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [careerTrack, setCareerTrack] = useState(defaultTrack);
  const [category, setCategory] = useState<CareerMilestoneCategory>('Skill & Certification');
  const [targetDate, setTargetDate] = useState(() => futureIsoDate(45));
  const [notes, setNotes] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | CareerMilestoneStatus>('all');
  const [trackFilter, setTrackFilter] = useState<string>('ALL');

  const sortedMilestones = useMemo(
    () =>
      [...milestones].sort((a, b) => {
        const cmp = a.targetDate.localeCompare(b.targetDate);
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title);
      }),
    [milestones]
  );

  const careerTracks = useMemo(() => {
    const unique = Array.from(new Set(milestones.map((m) => m.careerTrack).filter(Boolean)));
    return unique.sort((a, b) => a.localeCompare(b));
  }, [milestones]);

  const effectiveTrackFilter =
    trackFilter === 'ALL' || careerTracks.includes(trackFilter) ? trackFilter : 'ALL';

  const visibleMilestones = useMemo(() => {
    return sortedMilestones.filter((m) => {
      const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
      const matchesTrack =
        effectiveTrackFilter === 'ALL' || m.careerTrack === effectiveTrackFilter;
      return matchesStatus && matchesTrack;
    });
  }, [sortedMilestones, statusFilter, effectiveTrackFilter]);

  const stats = useMemo(() => {
    if (milestones.length === 0) {
      return { completed: 0, inProgress: 0, readiness: 0 };
    }
    const completed = milestones.filter((m) => m.status === 'Completed').length;
    const inProgress = milestones.filter((m) => m.status === 'In Progress').length;
    const readiness = Math.round(
      milestones.reduce((sum, m) => sum + m.progress, 0) / milestones.length
    );
    return { completed, inProgress, readiness };
  }, [milestones]);

  const starterTemplates = useMemo(
    () => [
      {
        title: 'Complete foundational industry skill badge or certification',
        careerTrack: defaultTrack,
        category: 'Skill & Certification' as CareerMilestoneCategory,
        targetDate: futureIsoDate(30),
        progress: 20,
        status: 'In Progress' as CareerMilestoneStatus,
        notes: 'Finish structured coursework and save certificate proof link.',
      },
      {
        title: 'Shadow a mentor or university practitioner for 1 day',
        careerTrack: defaultTrack,
        category: 'Job Shadowing & Mentorship' as CareerMilestoneCategory,
        targetDate: futureIsoDate(60),
        progress: 0,
        status: 'Planned' as CareerMilestoneStatus,
        notes: 'Prepare 5 career & prerequisite questions before the session.',
      },
      {
        title: 'Build university shortlist & scholarship deadline calendar',
        careerTrack: defaultTrack,
        category: 'University & Scholarship Prep' as CareerMilestoneCategory,
        targetDate: futureIsoDate(90),
        progress: 0,
        status: 'Planned' as CareerMilestoneStatus,
        notes: 'Compare 4 target degree programs and align subject cutoffs.',
      },
    ],
    [defaultTrack]
  );

  const handleCreate = async (payload: {
    title: string;
    careerTrack: string;
    category: CareerMilestoneCategory;
    targetDate: string;
    progress?: number;
    status?: CareerMilestoneStatus;
    notes?: string;
    evidenceUrl?: string;
  }) => {
    if (!canEdit || submitting) return;
    setSubmitting(true);
    try {
      const created = await addCareerMilestone(studentId, payload);
      onMilestonesChanged([...milestones, created]);
      setTitle('');
      setNotes('');
      setEvidenceUrl('');
      setShowForm(false);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to save career milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProgress = async (
    milestone: CareerMilestone,
    nextProgress: number,
    explicitStatus?: CareerMilestoneStatus,
    sourceElement?: HTMLElement | null
  ) => {
    if (!canEdit || busyId === milestone.id) return;
    const origin = getElementConfettiOrigin(sourceElement);
    const wasCompleted = milestone.status === 'Completed';
    setBusyId(milestone.id);
    try {
      const updated = await updateCareerMilestone(studentId, milestone.id, {
        progress: nextProgress,
        status: explicitStatus,
      });
      onMilestonesChanged(milestones.map((m) => (m.id === updated.id ? updated : m)));
      if (updated.status === 'Completed') {
        hapticSuccess();
        if (!wasCompleted) {
          triggerMilestoneConfetti(origin);
        }
      } else {
        hapticSelection();
      }
    } catch (err) {
      onError(err, 'Unable to update milestone progress.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (milestone: CareerMilestone) => {
    if (!canEdit || busyId === milestone.id) return;
    setBusyId(milestone.id);
    try {
      await deleteCareerMilestone(studentId, milestone.id);
      onMilestonesChanged(milestones.filter((m) => m.id !== milestone.id));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to delete career milestone.');
    } finally {
      setBusyId(null);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="pf-card p-6 space-y-5">
      {/* Header & Readiness Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)] inline-flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5" />
            Long-Term Pathway Planning
          </p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Career Milestones</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Log certifications, job shadowing, internships, and university readiness steps on a chronological timeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {milestones.length > 0 && (
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Completed</span>
                <span className="font-bold text-[var(--pf-success)]">
                  {stats.completed}/{milestones.length}
                </span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Active</span>
                <span className="font-bold text-[var(--pf-accent)]">{stats.inProgress}</span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Readiness</span>
                <span className="font-bold text-[var(--pf-ink)]">{stats.readiness}%</span>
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
              {showForm ? 'Close Form' : 'New Milestone'}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      {milestones.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter career milestones by status"
            className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'Planned', label: 'Planned' },
                { id: 'In Progress', label: 'In Progress' },
                { id: 'Completed', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                onClick={() => {
                  hapticSelection();
                  setStatusFilter(tab.id);
                }}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {careerTracks.length > 1 && (
            <select
              aria-label="Filter career milestones by pathway"
              value={effectiveTrackFilter}
              onChange={(e) => setTrackFilter(e.target.value)}
              className="px-3.5 py-2 min-h-[38px] text-xs font-medium bg-[var(--pf-surface-subtle)] border border-[var(--pf-border-strong)] rounded-xl text-[var(--pf-ink)] cursor-pointer"
            >
              <option value="ALL">All Career Tracks ({milestones.length})</option>
              {careerTracks.map((track) => (
                <option key={track} value={track}>
                  {track}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Creation Form */}
      {showForm && canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            handleCreate({
              title: title.trim(),
              careerTrack: careerTrack.trim() || defaultTrack,
              category,
              targetDate,
              progress: 0,
              status: 'Planned',
              notes: notes.trim(),
              evidenceUrl: evidenceUrl.trim(),
            });
          }}
          className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Milestone Title
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Complete Robotics Internship or AWS Cloud Practitioner"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Career Track
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={careerTrack}
                onChange={(e) => setCareerTrack(e.target.value)}
                placeholder="e.g., Software Engineering"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Target Date
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[42px] text-xs font-mono bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CareerMilestoneCategory)}
                className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                {MILESTONE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Notes / Next Steps (Optional)
              </label>
              <input
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key requirements, mentor contact, or deliverables"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Resource / Proof URL (Optional)
              </label>
              <input
                type="url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Add to Timeline'}
            </button>
          </div>
        </form>
      )}

      {/* Timeline Body */}
      {milestones.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--pf-border-strong)] bg-[var(--pf-surface-subtle)] p-6 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-[var(--pf-ink)]">No career milestones mapped yet</h4>
            <p className="text-xs text-[var(--pf-muted)] mt-0.5">
              {canEdit
                ? 'Launch your career timeline with a starter milestone below or add a custom goal above.'
                : 'Career milestones logged by the student or educator will appear here.'}
            </p>
          </div>

          {canEdit && (
            <div className="grid md:grid-cols-3 gap-3">
              {starterTemplates.map((tpl) => (
                <button
                  key={tpl.title}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreate(tpl)}
                  className="text-left p-4 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] hover:border-[var(--pf-accent)]/40 transition-colors cursor-pointer space-y-1.5"
                >
                  <span className="text-[11px] font-semibold text-[var(--pf-accent)] inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {tpl.category}
                  </span>
                  <p className="text-xs font-bold text-[var(--pf-ink)] leading-snug">{tpl.title}</p>
                  <p className="text-[11px] text-[var(--pf-muted)] font-mono">
                    Target {formatTimelineDate(tpl.targetDate)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : visibleMilestones.length === 0 ? (
        <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
          No career milestones match this filter.
        </p>
      ) : (
        <div className="relative pl-6 sm:pl-8 space-y-4 before:content-[''] before:absolute before:left-[11px] sm:before:left-[15px] before:top-3 before:bottom-3 before:w-[2px] before:bg-[var(--pf-border-strong)]">
          {visibleMilestones.map((m) => {
            const isCompleted = m.status === 'Completed';
            const isActive = m.status === 'In Progress';
            const isOverdue = !isCompleted && m.targetDate < todayIso;
            const safeLink = isSafeHttpUrl(m.evidenceUrl);
            const isBusy = busyId === m.id;

            const nodeClass = isCompleted
              ? 'bg-[var(--pf-success)] text-white dark:text-[#0F1117] border-[var(--pf-success)]'
              : isActive
                ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border-[var(--pf-border-strong)]';

            const statusColor = isCompleted
              ? 'text-[var(--pf-success)]'
              : isActive
                ? 'text-[var(--pf-accent)]'
                : 'text-[var(--pf-muted)]';

            return (
              <div key={m.id} className="relative">
                {/* Timeline Node Marker */}
                <span
                  aria-hidden="true"
                  className={`absolute -left-6 sm:-left-8 top-4 w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center shadow-xs ${nodeClass}`}
                >
                  {isCompleted ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : isActive ? (
                    <Target className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                </span>

                {/* Milestone Card */}
                <div
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors ${
                    isCompleted
                      ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30'
                      : isActive
                        ? 'bg-[var(--pf-surface)] border-[var(--pf-accent)]/25 shadow-xs'
                        : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--pf-muted)]">
                        <span className="font-mono font-semibold text-[var(--pf-ink)] inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3 h-3 text-[var(--pf-muted)]" />
                          {formatTimelineDate(m.targetDate)}
                        </span>
                        {isOverdue && (
                          <span className="font-semibold text-[var(--pf-danger)]">· Past Target</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--pf-accent)]">{m.careerTrack}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.category}</span>
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-[var(--pf-ink)] leading-snug">
                        {m.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className={`text-xs font-mono font-bold tabular-nums ${statusColor}`}>
                        {m.status} · {m.progress}%
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(m)}
                          aria-label={`Delete milestone ${m.title}`}
                          className="p-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {m.notes && <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{m.notes}</p>}

                  {safeLink && (
                    <div>
                      <a
                        href={m.evidenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pf-accent)] hover:underline"
                      >
                        View Reference / Evidence
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {/* Progress Bar + Interactive Controls */}
                  <div className="pt-2 border-t border-[var(--pf-border)] space-y-2.5">
                    <div
                      role="progressbar"
                      aria-label={`${m.title} progress`}
                      aria-valuenow={m.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 w-full rounded-full bg-[var(--pf-border)] overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isCompleted ? 'bg-[var(--pf-success)]' : 'bg-[var(--pf-accent)]'
                        }`}
                        style={{ width: `${m.progress}%` }}
                      />
                    </div>

                    {canEdit && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="10"
                          disabled={isBusy}
                          value={m.progress}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            handleUpdateProgress(
                              m,
                              val,
                              val >= 100 ? 'Completed' : val > 0 ? 'In Progress' : 'Planned',
                              e.currentTarget
                            );
                          }}
                          aria-label={`Adjust progress for ${m.title}`}
                          className="w-full sm:max-w-xs accent-[var(--pf-accent)] cursor-pointer disabled:opacity-50"
                        />

                        {!isCompleted ? (
                          <div className="flex items-center gap-2 shrink-0">
                            {m.status === 'Planned' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) =>
                                  handleUpdateProgress(
                                    m,
                                    Math.max(20, m.progress),
                                    'In Progress',
                                    e.currentTarget
                                  )
                                }
                                className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-xl hover:opacity-85 cursor-pointer"
                              >
                                Start
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={(e) =>
                                handleUpdateProgress(
                                  m,
                                  Math.min(100, m.progress + 25),
                                  undefined,
                                  e.currentTarget
                                )
                              }
                              className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-xl hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
                            >
                              +25%
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={(e) =>
                                handleUpdateProgress(m, 100, 'Completed', e.currentTarget)
                              }
                              className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white dark:text-[#0F1117] bg-[var(--pf-success)] rounded-xl hover:opacity-90 cursor-pointer"
                            >
                              Mark Complete
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateProgress(m, 50, 'In Progress')}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-[var(--pf-muted)] bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-xl hover:text-[var(--pf-ink)] self-end sm:self-auto cursor-pointer"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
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
          Career milestones are read-only for linked guardians.
        </p>
      )}
    </div>
  );
};
