import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ExternalLink,
  Heart,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  createStudentSpotlight,
  deleteStudentSpotlight,
  listStudentSpotlights,
  toggleSpotlightApplause,
} from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  SpotlightCategory,
  StudentProfile,
  StudentSpotlight,
  UserAccount,
} from '../types/prowessify';

const SPOTLIGHT_CATEGORIES: SpotlightCategory[] = [
  'STEM & Engineering',
  'Academic Breakthrough',
  'Leadership & Community',
  'Creative & Arts',
  'Athletics & Resilience',
];

interface StudentSpotlightPanelProps {
  student: StudentProfile;
  currentUser: UserAccount;
  onError: (err: unknown, fallback: string) => void;
}

export const StudentSpotlightPanel: React.FC<StudentSpotlightPanelProps> = ({
  student,
  currentUser,
  onError,
}) => {
  const [spotlights, setSpotlights] = useState<StudentSpotlight[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'All' | SpotlightCategory>('All');
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Submission form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SpotlightCategory>('STEM & Engineering');
  const [curriculum, setCurriculum] = useState<string>(student.curriculum || 'All Curricula');
  const [impactMetric, setImpactMetric] = useState('');
  const [artifactUrl, setArtifactUrl] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isEducatorOrAdmin =
    currentUser.role === 'teacher' ||
    currentUser.role === 'school_admin' ||
    currentUser.role === 'platform_owner';

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadSpotlights = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listStudentSpotlights();
      setSpotlights(items);
    } catch (err) {
      onErrorRef.current(err, 'Unable to load Student Spotlight showcase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSpotlights();
  }, [student.id, loadSpotlights]);

  const featuredSpotlight = useMemo(() => {
    if (spotlights.length === 0) return null;
    return spotlights[0];
  }, [spotlights]);

  const gallerySpotlights = useMemo(() => {
    const rest = featuredSpotlight
      ? spotlights.filter((s) => s.id !== featuredSpotlight.id)
      : spotlights;
    if (categoryFilter === 'All') return rest;
    return rest.filter((s) => s.category === categoryFilter);
  }, [spotlights, featuredSpotlight, categoryFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !summary.trim() || !impactMetric.trim()) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await createStudentSpotlight({
        title: title.trim(),
        category,
        curriculum,
        impactMetric: impactMetric.trim(),
        summary: summary.trim(),
        artifactUrl: artifactUrl.trim() || undefined,
        studentName: isEducatorOrAdmin && nomineeName.trim() ? nomineeName.trim() : undefined,
      });
      setSpotlights((prev) => [created, ...prev]);
      setTitle('');
      setImpactMetric('');
      setArtifactUrl('');
      setNomineeName('');
      setSummary('');
      setShowForm(false);
      hapticSuccess();
      setNotice(`Shared "${created.title}" in the Student Spotlight community showcase.`);
    } catch (err) {
      onError(err, 'Unable to submit Student Spotlight entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplaud = async (item: StudentSpotlight) => {
    setBusyId(item.id);
    try {
      const updated = await toggleSpotlightApplause(item.id);
      setSpotlights((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to update community applause.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (spotlightId: string) => {
    setBusyId(spotlightId);
    setNotice(null);
    try {
      await deleteStudentSpotlight(spotlightId);
      setSpotlights((prev) => prev.filter((s) => s.id !== spotlightId));
      hapticSelection();
      setNotice('Spotlight entry removed.');
    } catch (err) {
      onError(err, 'Unable to remove spotlight entry.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="pf-card p-6 space-y-5" aria-label="Student Spotlight">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">
            Community Recognition &amp; Peer Showcase
          </p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Student Spotlight</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Celebrating standout peer projects, academic breakthroughs, and community leadership across Prowessify.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            hapticNav();
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Submit Accomplishment'}
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs font-medium text-[var(--pf-success)]">
          {notice}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4"
        >
          <h4 className="text-sm font-bold text-[var(--pf-ink)]">
            Share a Standout Project or Accomplishment
          </h4>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Project or Accomplishment Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Solar Irrigation Telemetry Prototype"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Recognition Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SpotlightCategory)}
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                {SPOTLIGHT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Curriculum Track
              </label>
              <select
                value={curriculum}
                onChange={(e) => setCurriculum(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                <option value="All Curricula">All Curricula</option>
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="National Standard">National Standard</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Key Impact or Milestone Highlight
              </label>
              <input
                type="text"
                required
                value={impactMetric}
                onChange={(e) => setImpactMetric(e.target.value)}
                placeholder="e.g., Regional Science Fair Finalist"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Artifact Link (Optional)
              </label>
              <input
                type="url"
                value={artifactUrl}
                onChange={(e) => setArtifactUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>

            {isEducatorOrAdmin && (
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Student Nominated (Optional)
                </label>
                <input
                  type="text"
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value)}
                  placeholder={`Defaults to ${currentUser.displayName}`}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
              Project Story &amp; What Peers Can Learn
            </label>
            <textarea
              rows={2}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Summarize what was built or achieved and the outcome for your school or peers..."
              className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Publish to Spotlight'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-[var(--pf-muted)]">
          Loading featured student accomplishments...
        </div>
      ) : !featuredSpotlight ? (
        <div className="p-8 text-center space-y-2 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <Trophy className="w-7 h-7 text-[var(--pf-accent)] mx-auto opacity-80" />
          <p className="text-sm font-semibold text-[var(--pf-ink)]">No spotlight entries yet</p>
          <p className="text-xs text-[var(--pf-muted)]">
            Share the first peer project or milestone above to kick off community recognition.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Featured Peer Spotlight Card */}
          <article className="pf-hero-surface p-6 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                    <Trophy className="w-3.5 h-3.5" />
                    Featured Peer Spotlight
                  </span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="text-white/80 font-medium">{featuredSpotlight.category}</span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="text-white/75">{featuredSpotlight.curriculum}</span>
                </div>
                <h4 className="text-xl font-bold text-white leading-snug">
                  {featuredSpotlight.title}
                </h4>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === featuredSpotlight.id}
                  onClick={() => handleApplaud(featuredSpotlight)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-colors cursor-pointer ${
                    featuredSpotlight.hasApplauded
                      ? 'bg-emerald-400 text-[#0F172A]'
                      : 'bg-white/12 text-white hover:bg-white/20 border border-white/15'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      featuredSpotlight.hasApplauded ? 'fill-[#0F172A]' : ''
                    }`}
                  />
                  <span>{featuredSpotlight.hasApplauded ? 'Applauded' : 'Applaud'}</span>
                  <span className="font-mono tabular-nums font-bold">
                    {featuredSpotlight.applauseCount}
                  </span>
                </button>
                {featuredSpotlight.isOwner && (
                  <button
                    type="button"
                    disabled={busyId === featuredSpotlight.id}
                    onClick={() => handleDelete(featuredSpotlight.id)}
                    aria-label={`Remove spotlight ${featuredSpotlight.title}`}
                    className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <p className="text-sm text-white/85 leading-relaxed max-w-3xl">
              {featuredSpotlight.summary}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/15 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-white/80">
                <span>
                  Recognized Peer:{' '}
                  <strong className="text-white">{featuredSpotlight.studentName}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  {featuredSpotlight.impactMetric}
                </span>
              </div>

              {featuredSpotlight.artifactUrl && (
                <a
                  href={featuredSpotlight.artifactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-300 font-semibold hover:underline"
                >
                  View Project Artifact
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </article>

          {/* Filter & Community Recognition Feed */}
          {spotlights.length > 1 && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-[var(--pf-ink)]">More Community Accomplishments</h4>
                <div
                  role="tablist"
                  aria-label="Filter student spotlights by category"
                  className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl overflow-x-auto max-w-full"
                >
                  {(['All', ...SPOTLIGHT_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={categoryFilter === cat}
                      onClick={() => {
                        hapticSelection();
                        setCategoryFilter(cat);
                      }}
                      className={`px-3 py-1.5 min-h-[32px] text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                          : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {gallerySpotlights.length === 0 ? (
                <p className="text-xs text-[var(--pf-muted)] py-4 text-center">
                  No additional accomplishments in this category yet.
                </p>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {gallerySpotlights.map((item) => (
                    <article
                      key={item.id}
                      className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold text-[var(--pf-accent)]">
                              {item.category} · <span className="text-[var(--pf-muted)]">{item.curriculum}</span>
                            </p>
                            <h5 className="text-sm font-bold text-[var(--pf-ink)] mt-0.5 leading-snug">
                              {item.title}
                            </h5>
                          </div>
                          {item.isOwner && (
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleDelete(item.id)}
                              aria-label={`Remove spotlight ${item.title}`}
                              className="p-1.5 rounded-lg text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <p className="text-xs text-[var(--pf-ink)]/85 leading-relaxed">{item.summary}</p>
                        <p className="text-[11px] font-semibold text-[var(--pf-success)] inline-flex items-center gap-1">
                          <Award className="w-3.5 h-3.5 shrink-0" />
                          {item.impactMetric}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--pf-border)] text-xs">
                        <span className="text-[11px] text-[var(--pf-muted)]">
                          By <strong className="text-[var(--pf-ink)]">{item.studentName}</strong>
                        </span>

                        <div className="flex items-center gap-2">
                          {item.artifactUrl && (
                            <a
                              href={item.artifactUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pf-accent)] hover:underline"
                            >
                              Artifact
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleApplaud(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                              item.hasApplauded
                                ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                                : 'bg-[var(--pf-surface)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:border-[var(--pf-accent)]/40'
                            }`}
                          >
                            <Heart
                              className={`w-3 h-3 ${item.hasApplauded ? 'fill-current' : ''}`}
                            />
                            <span className="font-mono tabular-nums">{item.applauseCount}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
