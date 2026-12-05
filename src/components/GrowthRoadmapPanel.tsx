import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ListChecks,
  MapPin,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { addCareerMilestone, updateCareerMilestone } from '../lib/apiClient';
import { getElementConfettiOrigin, triggerMilestoneConfetti } from '../lib/celebrate';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  CareerMilestone,
  CareerMilestoneCategory,
  CareerMilestoneStatus,
  CareerMilestoneTask,
} from '../types/prowessify';

interface GrowthRoadmapPanelProps {
  studentId: string;
  studentName: string;
  studentInterests?: string[];
  milestones: CareerMilestone[];
  canEdit: boolean;
  onMilestonesChanged: (next: CareerMilestone[]) => void;
  onOpenCareersTab: () => void;
  onError: (err: unknown, fallback: string) => void;
}

const CATEGORIES: CareerMilestoneCategory[] = [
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

function formatRoadmapDate(iso: string): string {
  const dt = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getDefaultTasksForCategory(category: CareerMilestoneCategory): string[] {
  switch (category) {
    case 'Skill & Certification':
      return [
        'Complete core curriculum modules and practice labs',
        'Build a small applied exercise or mini-project',
        'Upload verified certificate or badge link',
      ];
    case 'Job Shadowing & Mentorship':
      return [
        'Shortlist 3 practitioners or alumni in your target field',
        'Draft 5 thoughtful career and prerequisite questions',
        'Write a reflection summary after your shadow session',
      ];
    case 'Internship & Volunteering':
      return [
        'Tailor personal portfolio summary and CV',
        'Submit applications to 3 partner organizations',
        'Document measurable impact from placement hours',
      ];
    case 'University & Scholarship Prep':
      return [
        'Compare 4 target degree programs and subject cutoffs',
        'Draft personal statement and gather referee letters',
        'Submit scholarship & early-admission checklist before deadline',
      ];
    case 'Capstone Project':
    default:
      return [
        'Define problem statement, scope, and success rubric',
        'Build prototype and record testing observations',
        'Present final demo to mentor or study circle',
      ];
  }
}

function createTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `tsk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const GrowthRoadmapPanel: React.FC<GrowthRoadmapPanelProps> = ({
  studentId,
  studentName,
  studentInterests = [],
  milestones,
  canEdit,
  onMilestonesChanged,
  onOpenCareersTab,
  onError,
}) => {
  const defaultTrack = studentInterests[0] || 'STEM & Applied Engineering';
  const scrollTrackRef = useRef<HTMLDivElement | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | CareerMilestoneStatus>('all');
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTrack, setNewTrack] = useState(defaultTrack);
  const [newCategory, setNewCategory] = useState<CareerMilestoneCategory>('Skill & Certification');
  const [newTargetDate, setNewTargetDate] = useState(() => futureIsoDate(45));
  const [newNotes, setNewNotes] = useState('');
  const [newStarterTasks, setNewStarterTasks] = useState('');
  const [creating, setCreating] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const sortedMilestones = useMemo(
    () =>
      [...milestones].sort((a, b) => {
        const cmp = a.targetDate.localeCompare(b.targetDate);
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title);
      }),
    [milestones]
  );

  const careerTracks = useMemo(
    () => Array.from(new Set(milestones.map((m) => m.careerTrack).filter(Boolean))).sort(),
    [milestones]
  );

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

  useEffect(() => {
    if (visibleMilestones.length === 0) {
      setSelectedId('');
      return;
    }
    if (!visibleMilestones.some((m) => m.id === selectedId)) {
      const preferred =
        visibleMilestones.find((m) => m.status === 'In Progress') || visibleMilestones[0];
      setSelectedId(preferred.id);
    }
  }, [visibleMilestones, selectedId]);

  const selectedMilestone =
    visibleMilestones.find((m) => m.id === selectedId) ?? visibleMilestones[0] ?? null;

  const summary = useMemo(() => {
    if (milestones.length === 0) {
      return { completed: 0, inProgress: 0, readiness: 0, tasksDone: 0, tasksTotal: 0 };
    }
    const completed = milestones.filter((m) => m.status === 'Completed').length;
    const inProgress = milestones.filter((m) => m.status === 'In Progress').length;
    const readiness = Math.round(
      milestones.reduce((sum, m) => sum + m.progress, 0) / milestones.length
    );
    const tasksTotal = milestones.reduce((sum, m) => sum + (m.tasks?.length ?? 0), 0);
    const tasksDone = milestones.reduce(
      (sum, m) => sum + (m.tasks?.filter((t) => t.completed).length ?? 0),
      0
    );
    return { completed, inProgress, readiness, tasksDone, tasksTotal };
  }, [milestones]);

  const scrollTimelineBy = (deltaPx: number) => {
    hapticSelection();
    scrollTrackRef.current?.scrollBy({ left: deltaPx, behavior: 'smooth' });
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || creating || !newTitle.trim()) return;
    setCreating(true);
    try {
      const parsedTasks: CareerMilestoneTask[] = newStarterTasks
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 10)
        .map((line) => ({ id: createTaskId(), title: line.slice(0, 140), completed: false }));

      const created = await addCareerMilestone(studentId, {
        title: newTitle.trim(),
        careerTrack: newTrack.trim() || defaultTrack,
        category: newCategory,
        targetDate: newTargetDate,
        progress: 0,
        status: 'Planned',
        notes: newNotes.trim(),
        tasks:
          parsedTasks.length > 0
            ? parsedTasks
            : getDefaultTasksForCategory(newCategory).map((t) => ({
                id: createTaskId(),
                title: t,
                completed: false,
              })),
      });
      onMilestonesChanged([...milestones, created]);
      setSelectedId(created.id);
      setNewTitle('');
      setNewNotes('');
      setNewStarterTasks('');
      setShowCreateForm(false);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to add milestone to your Growth Roadmap.');
    } finally {
      setCreating(false);
    }
  };

  const handleSeedRoadmapPack = async () => {
    if (!canEdit || creating) return;
    setCreating(true);
    try {
      const pack: Array<{
        title: string;
        careerTrack: string;
        category: CareerMilestoneCategory;
        targetDate: string;
        progress: number;
        status: CareerMilestoneStatus;
        notes: string;
        tasks: CareerMilestoneTask[];
      }> = [
        {
          title: 'Foundational Technical & Analytical Portfolio Badge',
          careerTrack: defaultTrack,
          category: 'Skill & Certification',
          targetDate: futureIsoDate(30),
          progress: 33,
          status: 'In Progress',
          notes: 'Build core technical fluency and publish your first verified exercise.',
          tasks: [
            { id: createTaskId(), title: 'Complete core skill track lessons', completed: true },
            { id: createTaskId(), title: 'Publish applied problem-solving notebook', completed: false },
            { id: createTaskId(), title: 'Link badge evidence to Skills Portfolio', completed: false },
          ],
        },
        {
          title: 'Practitioner Mentorship & Industry Shadow Day',
          careerTrack: defaultTrack,
          category: 'Job Shadowing & Mentorship',
          targetDate: futureIsoDate(90),
          progress: 0,
          status: 'Planned',
          notes: 'Connect with a university mentor or field practitioner to validate pathway goals.',
          tasks: getDefaultTasksForCategory('Job Shadowing & Mentorship').map((t) => ({
            id: createTaskId(),
            title: t,
            completed: false,
          })),
        },
        {
          title: 'Applied Capstone Build & Community Showcase',
          careerTrack: defaultTrack,
          category: 'Capstone Project',
          targetDate: futureIsoDate(180),
          progress: 0,
          status: 'Planned',
          notes: 'Deliver an end-to-end capstone addressing a real local or academic challenge.',
          tasks: getDefaultTasksForCategory('Capstone Project').map((t) => ({
            id: createTaskId(),
            title: t,
            completed: false,
          })),
        },
        {
          title: 'University & Scholarship Readiness Dossier',
          careerTrack: defaultTrack,
          category: 'University & Scholarship Prep',
          targetDate: futureIsoDate(300),
          progress: 0,
          status: 'Planned',
          notes: 'Align subject grades, portfolio artifacts, and scholarship applications.',
          tasks: getDefaultTasksForCategory('University & Scholarship Prep').map((t) => ({
            id: createTaskId(),
            title: t,
            completed: false,
          })),
        },
      ];

      const createdItems: CareerMilestone[] = [];
      for (const item of pack) {
        const created = await addCareerMilestone(studentId, item);
        createdItems.push(created);
      }
      onMilestonesChanged([...milestones, ...createdItems]);
      if (createdItems[0]) setSelectedId(createdItems[0].id);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to initialize your Growth Roadmap.');
    } finally {
      setCreating(false);
    }
  };

  const persistMilestoneTasks = async (
    milestone: CareerMilestone,
    nextTasks: CareerMilestoneTask[],
    sourceElement?: HTMLElement | null
  ) => {
    if (!canEdit || savingId === milestone.id) return;
    const origin = getElementConfettiOrigin(sourceElement);
    const wasCompleted = milestone.status === 'Completed';
    setSavingId(milestone.id);
    try {
      const updated = await updateCareerMilestone(studentId, milestone.id, {
        tasks: nextTasks,
      });
      onMilestonesChanged(milestones.map((m) => (m.id === updated.id ? updated : m)));
      if (updated.status === 'Completed' && !wasCompleted) {
        hapticSuccess();
        triggerMilestoneConfetti(origin);
      } else {
        hapticSelection();
      }
    } catch (err) {
      onError(err, 'Unable to update milestone tasks.');
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusTransition = async (
    milestone: CareerMilestone,
    nextProgress: number,
    nextStatus: CareerMilestoneStatus,
    sourceElement?: HTMLElement | null
  ) => {
    if (!canEdit || savingId === milestone.id) return;
    const origin = getElementConfettiOrigin(sourceElement);
    const wasCompleted = milestone.status === 'Completed';
    setSavingId(milestone.id);
    try {
      const nextTasks =
        nextStatus === 'Completed' && (milestone.tasks?.length ?? 0) > 0
          ? milestone.tasks!.map((t) => ({ ...t, completed: true }))
          : undefined;
      const updated = await updateCareerMilestone(studentId, milestone.id, {
        progress: nextProgress,
        status: nextStatus,
        ...(nextTasks ? { tasks: nextTasks } : {}),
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
      onError(err, 'Unable to update milestone status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAddTaskToSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMilestone || !canEdit || !newTaskTitle.trim()) return;
    const currentTasks = selectedMilestone.tasks ?? [];
    if (currentTasks.length >= 15) return;
    const nextTasks: CareerMilestoneTask[] = [
      ...currentTasks,
      { id: createTaskId(), title: newTaskTitle.trim().slice(0, 140), completed: false },
    ];
    setNewTaskTitle('');
    await persistMilestoneTasks(selectedMilestone, nextTasks);
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <section aria-label="Growth Roadmap" className="pf-card p-6 space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)] inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[var(--pf-success)]" />
            <span>Long-Term Horizon</span>
          </p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Growth Roadmap</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Scroll along {studentName.split(' ')[0]}&apos;s developmental timeline and click any milestone node to inspect details and required tasks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {milestones.length > 0 && (
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Done</span>
                <span className="font-bold text-[var(--pf-success)]">
                  {summary.completed}/{milestones.length}
                </span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Tasks</span>
                <span className="font-bold text-[var(--pf-accent)]">
                  {summary.tasksDone}/{summary.tasksTotal}
                </span>
              </div>
              <div>
                <span className="font-sans text-[var(--pf-muted)] mr-1.5">Readiness</span>
                <span className="font-bold text-[var(--pf-ink)]">{summary.readiness}%</span>
              </div>
            </div>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowCreateForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreateForm ? 'Close Form' : 'New Milestone'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Milestone Creation Form */}
      {showCreateForm && canEdit && (
        <form
          onSubmit={handleCreateMilestone}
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
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Publish Robotics Prototype or Complete IB Extended Essay"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Pathway Track
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={newTrack}
                onChange={(e) => setNewTrack(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Target Date
              </label>
              <input
                type="date"
                required
                value={newTargetDate}
                onChange={(e) => setNewTargetDate(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[42px] text-xs font-mono bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as CareerMilestoneCategory)}
                  className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Description / Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Context, deliverables, or mentor guidance"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Required Tasks (One per line, optional — auto-populates if blank)
              </label>
              <textarea
                rows={3}
                value={newStarterTasks}
                onChange={(e) => setNewStarterTasks(e.target.value)}
                placeholder={'Finish prerequisite reading\nBuild milestone deliverable\nReview with mentor'}
                className="w-full px-3.5 py-2.5 text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {creating ? 'Adding...' : 'Add to Roadmap'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Strip & Horizontal Scroll Navigation */}
      {milestones.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="Filter roadmap milestones"
              className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl overflow-x-auto max-w-full"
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
                  className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                aria-label="Filter roadmap by pathway track"
                value={effectiveTrackFilter}
                onChange={(e) => {
                  hapticSelection();
                  setTrackFilter(e.target.value);
                }}
                className="px-3.5 py-2 min-h-[36px] text-xs font-medium bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] cursor-pointer"
              >
                <option value="ALL">All Tracks ({milestones.length})</option>
                {careerTracks.map((track) => (
                  <option key={track} value={track}>
                    {track}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollTimelineBy(-300)}
              aria-label="Scroll roadmap left"
              className="w-9 h-9 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-center justify-center text-[var(--pf-ink)] hover:opacity-80 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTimelineBy(300)}
              aria-label="Scroll roadmap right"
              className="w-9 h-9 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-center justify-center text-[var(--pf-ink)] hover:opacity-80 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {milestones.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--pf-border-strong)] bg-[var(--pf-surface-subtle)] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[var(--pf-ink)]">
              Chart your multi-term Growth Roadmap
            </h4>
            <p className="text-xs text-[var(--pf-muted)] max-w-xl">
              {canEdit
                ? 'Launch a 4-milestone long-term roadmap with pre-structured tasks or create your first custom milestone above.'
                : 'Long-term developmental milestones logged for this student will appear along this horizontal roadmap.'}
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={creating}
              onClick={handleSeedRoadmapPack}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {creating ? 'Creating Roadmap...' : 'Launch 4-Step Growth Roadmap'}
            </button>
          )}
        </div>
      ) : visibleMilestones.length === 0 ? (
        <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
          No milestones match the active filter.
        </p>
      ) : (
        <div className="space-y-5">
          {/* Scrollable Interactive Horizontal Timeline */}
          <div
            ref={scrollTrackRef}
            className="overflow-x-auto pb-3 scroll-smooth snap-x snap-mandatory"
          >
            <div className="relative inline-flex items-stretch gap-4 min-w-full pt-3 px-1">
              {/* Connecting Horizontal Rail */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-4 right-4 top-[26px] h-[2px] bg-[var(--pf-border-strong)]"
              />

              {visibleMilestones.map((m, idx) => {
                const isSelected = selectedMilestone?.id === m.id;
                const isCompleted = m.status === 'Completed';
                const isActive = m.status === 'In Progress';
                const isOverdue = !isCompleted && m.targetDate < todayIso;
                const tasks = m.tasks ?? [];
                const tasksDone = tasks.filter((t) => t.completed).length;

                const nodeTone = isCompleted
                  ? 'bg-[var(--pf-success)] text-white border-[var(--pf-success)]'
                  : isActive
                    ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                    : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border-[var(--pf-border-strong)]';

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setSelectedId(m.id);
                    }}
                    aria-pressed={isSelected}
                    className="group relative flex flex-col items-start text-left w-[248px] sm:w-[270px] shrink-0 snap-start cursor-pointer focus-visible:outline-none"
                  >
                    {/* Node Marker Seated on Rail */}
                    <div className="relative z-10 flex items-center gap-2 mb-3 pl-3">
                      <span
                        className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform ${nodeTone} ${
                          isSelected ? 'scale-110 ring-4 ring-[var(--pf-accent-soft)]' : 'group-hover:scale-105'
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : isActive ? (
                          <Target className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--pf-surface)] border border-[var(--pf-border)] text-[11px] font-mono font-semibold text-[var(--pf-muted)] tabular-nums">
                        {String(idx + 1).padStart(2, '0')} · {formatRoadmapDate(m.targetDate)}
                      </span>
                    </div>

                    {/* Milestone Card */}
                    <div
                      className={`w-full flex-1 rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                        isSelected
                          ? 'bg-[var(--pf-surface)] border-[var(--pf-accent)] shadow-sm ring-1 ring-[var(--pf-accent)]/25'
                          : isCompleted
                            ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 hover:border-[var(--pf-success)]/50'
                            : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)] hover:bg-[var(--pf-surface)] hover:border-[var(--pf-border-strong)]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-[var(--pf-accent)] truncate">
                            {m.careerTrack}
                          </span>
                          {isOverdue && (
                            <span className="font-semibold text-[var(--pf-danger)] shrink-0">
                              Past Target
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-bold text-[var(--pf-ink)] leading-snug line-clamp-2">
                          {m.title}
                        </h4>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span
                            className={
                              isCompleted
                                ? 'font-bold text-[var(--pf-success)]'
                                : isActive
                                  ? 'font-bold text-[var(--pf-accent)]'
                                  : 'font-semibold text-[var(--pf-muted)]'
                            }
                          >
                            {m.status} · {m.progress}%
                          </span>
                          <span className="text-[var(--pf-muted)]">
                            {tasks.length > 0 ? `${tasksDone}/${tasks.length} tasks` : '0 tasks'}
                          </span>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-[var(--pf-surface)] border border-[var(--pf-border)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isCompleted ? 'bg-[var(--pf-success)]' : 'bg-[var(--pf-accent)]'
                            }`}
                            style={{ width: `${m.progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Milestone Detail & Required Tasks Inspector */}
          {selectedMilestone && (
            <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface-subtle)] p-5 space-y-5">
              {/* Top Details Row */}
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--pf-muted)]">
                    <span className="font-semibold text-[var(--pf-accent)]">
                      {selectedMilestone.careerTrack}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedMilestone.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums inline-flex items-center gap-1 text-[var(--pf-ink)] font-medium">
                      <Calendar className="w-3.5 h-3.5 text-[var(--pf-muted)]" />
                      Target {formatRoadmapDate(selectedMilestone.targetDate)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        selectedMilestone.status === 'Completed'
                          ? 'text-[var(--pf-success)]'
                          : selectedMilestone.status === 'In Progress'
                            ? 'text-[var(--pf-accent)]'
                            : 'text-[var(--pf-muted)]'
                      }`}
                    >
                      {selectedMilestone.status} ({selectedMilestone.progress}%)
                    </span>
                  </div>

                  <h4 className="text-base sm:text-lg font-bold text-[var(--pf-ink)] leading-snug">
                    {selectedMilestone.title}
                  </h4>

                  {selectedMilestone.notes && (
                    <p className="text-xs sm:text-sm text-[var(--pf-muted)] leading-relaxed max-w-3xl">
                      {selectedMilestone.notes}
                    </p>
                  )}

                  {isSafeHttpUrl(selectedMilestone.evidenceUrl) && (
                    <a
                      href={selectedMilestone.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pf-accent)] hover:underline pt-0.5"
                    >
                      View Reference / Proof Link
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEdit && selectedMilestone.status !== 'Completed' && (
                    <>
                      {selectedMilestone.status === 'Planned' && (
                        <button
                          type="button"
                          disabled={savingId === selectedMilestone.id}
                          onClick={(e) =>
                            handleStatusTransition(
                              selectedMilestone,
                              Math.max(20, selectedMilestone.progress),
                              'In Progress',
                              e.currentTarget
                            )
                          }
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-surface)] border border-[var(--pf-accent)]/25 rounded-xl hover:bg-[var(--pf-accent-soft)] cursor-pointer whitespace-nowrap"
                        >
                          Start Milestone
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingId === selectedMilestone.id}
                        onClick={(e) =>
                          handleStatusTransition(
                            selectedMilestone,
                            100,
                            'Completed',
                            e.currentTarget
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-[var(--pf-success)] rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Complete
                      </button>
                    </>
                  )}
                  {canEdit && selectedMilestone.status === 'Completed' && (
                    <button
                      type="button"
                      disabled={savingId === selectedMilestone.id}
                      onClick={(e) =>
                        handleStatusTransition(
                          selectedMilestone,
                          50,
                          'In Progress',
                          e.currentTarget
                        )
                      }
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-muted)] bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl hover:text-[var(--pf-ink)] cursor-pointer whitespace-nowrap"
                    >
                      Reopen Milestone
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      hapticNav();
                      onOpenCareersTab();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Open Career Timeline
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Required Tasks Checklist */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--pf-ink)]">
                    <ListChecks className="w-4 h-4 text-[var(--pf-accent)]" />
                    <span>Required Tasks</span>
                  </div>
                  <span className="text-xs font-mono text-[var(--pf-muted)] tabular-nums">
                    {(selectedMilestone.tasks ?? []).filter((t) => t.completed).length} of{' '}
                    {(selectedMilestone.tasks ?? []).length} completed
                  </span>
                </div>

                {(selectedMilestone.tasks ?? []).length === 0 ? (
                  <div className="p-4 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[var(--pf-muted)]">
                      No required tasks documented for this milestone yet.
                    </p>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={savingId === selectedMilestone.id}
                        onClick={() =>
                          persistMilestoneTasks(
                            selectedMilestone,
                            getDefaultTasksForCategory(selectedMilestone.category).map((title) => ({
                              id: createTaskId(),
                              title,
                              completed: selectedMilestone.status === 'Completed',
                            }))
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-semibold text-[var(--pf-accent)] bg-[var(--pf-accent-soft)] rounded-xl hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Add Suggested Checklist
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="divide-y divide-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] overflow-hidden">
                    {(selectedMilestone.tasks ?? []).map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[44px]"
                      >
                        <button
                          type="button"
                          disabled={!canEdit || savingId === selectedMilestone.id}
                          onClick={(e) => {
                            const updatedTasks = (selectedMilestone.tasks ?? []).map((t) =>
                              t.id === task.id ? { ...t, completed: !t.completed } : t
                            );
                            persistMilestoneTasks(selectedMilestone, updatedTasks, e.currentTarget);
                          }}
                          className="flex items-center gap-3 flex-1 text-left cursor-pointer disabled:cursor-default min-w-0"
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              task.completed
                                ? 'bg-[var(--pf-success)] border-[var(--pf-success)] text-white'
                                : 'bg-[var(--pf-surface)] border-[var(--pf-border-strong)] text-transparent hover:border-[var(--pf-accent)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                          <span
                            className={`text-xs sm:text-sm leading-snug ${
                              task.completed
                                ? 'line-through text-[var(--pf-muted)]'
                                : 'text-[var(--pf-ink)] font-medium'
                            }`}
                          >
                            {task.title}
                          </span>
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            disabled={savingId === selectedMilestone.id}
                            onClick={() => {
                              const nextTasks = (selectedMilestone.tasks ?? []).filter(
                                (t) => t.id !== task.id
                              );
                              persistMilestoneTasks(selectedMilestone, nextTasks);
                            }}
                            aria-label={`Remove task ${task.title}`}
                            className="p-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {canEdit && (selectedMilestone.tasks ?? []).length < 15 && (
                  <form onSubmit={handleAddTaskToSelected} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={140}
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Add a required task for this milestone..."
                      className="flex-1 px-3.5 py-2.5 min-h-[42px] text-xs sm:text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={!newTaskTitle.trim() || savingId === selectedMilestone.id}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Task
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
