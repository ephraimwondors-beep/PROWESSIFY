import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Plus, Search, ShieldCheck, Trash2, Volume2 } from 'lucide-react';
import { addLearningResource } from '../lib/apiClient';
import { fetchResourceAccessibilityAudits } from '../lib/expansionApiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../lib/haptics';
import type { LearningResource, ResourceAccessibilityAudit, UserRole } from '../types/prowessify';

const OFFLINE_CACHE_KEY = 'prowessify_offline_resources_v1';

interface ResourceLibraryViewProps {
  resources: LearningResource[];
  userRole: UserRole;
  isOffline: boolean;
  onRefresh: () => Promise<void>;
}

export const ResourceLibraryView: React.FC<ResourceLibraryViewProps> = ({
  resources,
  userRole,
  isOffline,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [curriculumFilter, setCurriculumFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedResource, setSelectedResource] = useState<LearningResource | null>(null);
  const [offlineSavedIds, setOfflineSavedIds] = useState<string[]>([]);
  const [cachedResources, setCachedResources] = useState<LearningResource[]>([]);
  const [auditMap, setAuditMap] = useState<Record<string, ResourceAccessibilityAudit>>({});

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [curriculum, setCurriculum] = useState<LearningResource['curriculum']>('CBC');
  const [resourceType, setResourceType] =
    useState<LearningResource['resourceType']>('Study Notes');
  const [gradeBand, setGradeBand] = useState('Grade 10');
  const [summary, setSummary] = useState('');
  const [contentMarkdown, setContentMarkdown] = useState('');
  const [saving, setSaving] = useState(false);
  const [formNotice, setFormNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LearningResource[];
        setCachedResources(parsed);
        setOfflineSavedIds(parsed.map((r) => r.id));
      }
    } catch {
      // ignore local storage parse issues
    }
  }, []);

  useEffect(() => {
    if (isOffline) return;
    fetchResourceAccessibilityAudits()
      .then((list) => {
        const next: Record<string, ResourceAccessibilityAudit> = {};
        for (const a of list) next[a.resourceId] = a;
        setAuditMap(next);
      })
      .catch(() => {
        // non-blocking audit enrichment
      });
  }, [resources.length, isOffline]);

  const toggleOfflineSave = (resItem: LearningResource) => {
    const exists = offlineSavedIds.includes(resItem.id);
    const updated = exists
      ? cachedResources.filter((r) => r.id !== resItem.id)
      : [...cachedResources, resItem];
    setCachedResources(updated);
    setOfflineSavedIds(updated.map((r) => r.id));
    try {
      localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(updated));
    } catch {
      // ignore quota error
    }
    if (exists) {
      hapticSelection();
    } else {
      hapticSuccess();
    }
  };

  const activePool = isOffline && resources.length === 0 ? cachedResources : resources;

  const filtered = activePool.filter((r) => {
    const matchesSearch =
      !search.trim() ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.subject.toLowerCase().includes(search.toLowerCase()) ||
      r.summary.toLowerCase().includes(search.toLowerCase());
    const matchesCurr = curriculumFilter === 'ALL' || r.curriculum === curriculumFilter;
    const matchesType = typeFilter === 'ALL' || r.resourceType === typeFilter;
    return matchesSearch && matchesCurr && matchesType;
  });

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormNotice(null);
    try {
      await addLearningResource({
        title,
        subject,
        curriculum,
        resourceType,
        gradeBand,
        summary,
        contentMarkdown,
        offlineReady: true,
      });
      setTitle('');
      setSummary('');
      setContentMarkdown('');
      setShowAddForm(false);
      await onRefresh();
      hapticSuccess();
      setFormNotice({ type: 'success', message: 'Resource published to library.' });
    } catch (err) {
      hapticError();
      setFormNotice({
        type: 'error',
        message:
          err instanceof Error && err.message ? err.message : 'Unable to publish resource.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pf-hero-surface p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Curriculum Playbook &amp; Offline Vault
          </p>
          <h2 className="text-2xl font-semibold text-white mt-1">
            Educational Resource Library
          </h2>
          <p className="text-sm text-white/80 mt-1 max-w-2xl">
            Curriculum-aligned notes, past papers, practice sets, and offline study packs across CBC, 8-4-4, IGCSE, and IB.
          </p>
        </div>

        {(userRole === 'teacher' || userRole === 'school_admin' || userRole === 'platform_owner') && (
          <button
            type="button"
            onClick={() => {
              hapticSelection();
              setShowAddForm((v) => !v);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-white text-[#1E1B4B] text-xs font-semibold rounded-xl hover:bg-white/90 transition-colors cursor-pointer self-start whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showAddForm ? 'Close Form' : 'Publish Resource'}
          </button>
        )}
      </div>

      {formNotice && (
        <div
          className={`p-4 rounded-2xl text-sm flex items-center justify-between gap-3 border ${
            formNotice.type === 'error'
              ? 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-danger)]'
              : 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-success)]'
          }`}
        >
          <span>{formNotice.message}</span>
          <button
            type="button"
            onClick={() => setFormNotice(null)}
            className="text-xs font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleCreateResource} className="pf-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--pf-ink)]">Add Curriculum Resource</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., CBC Grade 10 Algebra Problem Set"
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Grade Band</label>
              <input
                type="text"
                required
                value={gradeBand}
                onChange={(e) => setGradeBand(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Curriculum</label>
              <select
                value={curriculum}
                onChange={(e) => setCurriculum(e.target.value as LearningResource['curriculum'])}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Resource Type</label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as LearningResource['resourceType'])}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              >
                <option value="Study Notes">Study Notes</option>
                <option value="Past Paper">Past Paper</option>
                <option value="Practice Set">Practice Set</option>
                <option value="Textbook Guide">Textbook Guide</option>
                <option value="Video Lesson">Video Lesson</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">Short Summary</label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--pf-muted)] mb-1">
              Study Notes / Revision Content
            </label>
            <textarea
              required
              rows={4}
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Save to Library'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="pf-card p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--pf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, subjects, past papers..."
            className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] focus:bg-[var(--pf-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={curriculumFilter}
            onChange={(e) => setCurriculumFilter(e.target.value)}
            aria-label="Filter by curriculum"
            className="px-3.5 py-2.5 text-xs font-medium border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)]"
          >
            <option value="ALL">All Curricula</option>
            <option value="CBC">CBC</option>
            <option value="8-4-4">8-4-4</option>
            <option value="IGCSE">IGCSE</option>
            <option value="IB">IB</option>
            <option value="General">General</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by type"
            className="px-3.5 py-2.5 text-xs font-medium border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)]"
          >
            <option value="ALL">All Formats</option>
            <option value="Study Notes">Study Notes</option>
            <option value="Past Paper">Past Paper</option>
            <option value="Practice Set">Practice Set</option>
            <option value="Textbook Guide">Textbook Guide</option>
            <option value="Video Lesson">Video Lesson</option>
          </select>

          <span className="text-xs text-[var(--pf-muted)] font-mono tabular-nums px-2">
            {offlineSavedIds.length} offline
          </span>
        </div>
      </div>

      {/* Resource Grid + Reader Split */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          {filtered.length === 0 ? (
            <div className="pf-card p-10 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-[var(--pf-muted)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--pf-ink)]">No resources match your filter</p>
              <p className="text-xs text-[var(--pf-muted)]">
                Try clearing filters or ask an educator to publish a study pack.
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const savedOffline = offlineSavedIds.includes(item.id);
              const isSelected = selectedResource?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`pf-card p-5 transition-all duration-200 ${
                    isSelected ? 'ring-2 ring-[var(--pf-accent)]' : 'hover:border-[var(--pf-border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setSelectedResource(item);
                      }}
                      className="text-left flex-1 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--pf-muted)] mb-1">
                        <span className="font-semibold text-[var(--pf-accent)]">{item.curriculum}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.resourceType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.gradeBand}</span>
                        {auditMap[item.id] && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--pf-success)]">
                              {auditMap[item.id].isOpenOerFree ? 'Open OER · KES 0' : `KES ${auditMap[item.id].estimatedCostKes}`}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-[var(--pf-ink)]">{item.title}</h3>
                      <p className="text-sm text-[var(--pf-muted)] mt-1">{item.summary}</p>
                      {auditMap[item.id] && (
                        <p className="text-xs text-[var(--pf-muted)] mt-1.5">
                          Formats: {auditMap[item.id].multimodalFormats.join(', ')} ·{' '}
                          {auditMap[item.id].issuesFound.length === 0
                            ? 'Accessibility Verified'
                            : `${auditMap[item.id].issuesFound.length} structure note(s)`}
                        </p>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleOfflineSave(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-xl border transition-colors shrink-0 cursor-pointer ${
                        savedOffline
                          ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-success)]'
                          : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)] text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)]'
                      }`}
                    >
                      {savedOffline ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Offline
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          Save
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="pf-card p-6 sticky top-24">
            {selectedResource ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--pf-border)]">
                  <div className="text-xs text-[var(--pf-muted)]">
                    {selectedResource.curriculum} · {selectedResource.subject} ·{' '}
                    {selectedResource.gradeBand}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                          window.speechSynthesis.cancel();
                          const utter = new SpeechSynthesisUtterance(
                            `${selectedResource.title}. ${selectedResource.summary}. ${selectedResource.contentMarkdown}`
                          );
                          window.speechSynthesis.speak(utter);
                        }
                      }}
                      className="text-xs text-[var(--pf-success)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Listen
                    </button>
                    {offlineSavedIds.includes(selectedResource.id) && (
                      <button
                        type="button"
                        onClick={() => toggleOfflineSave(selectedResource)}
                        className="text-xs text-[var(--pf-danger)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="text-lg font-semibold text-[var(--pf-ink)]">{selectedResource.title}</h3>
                <p className="text-sm text-[var(--pf-muted)]">{selectedResource.summary}</p>
                {auditMap[selectedResource.id] && (
                  <div className="p-3 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/20 text-xs space-y-1">
                    <div className="flex items-center justify-between font-semibold text-[var(--pf-success)]">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Accessibility &amp; OER Audit
                      </span>
                      <span>
                        {auditMap[selectedResource.id].isOpenOerFree ? 'Free Open OER (KES 0)' : `KES ${auditMap[selectedResource.id].estimatedCostKes}`}
                      </span>
                    </div>
                    <p className="text-[var(--pf-ink)]">{auditMap[selectedResource.id].readabilitySummary}</p>
                    <p className="text-xs text-[var(--pf-muted)]">
                      Multimodal Formats: {auditMap[selectedResource.id].multimodalFormats.join(' · ')}
                    </p>
                    {auditMap[selectedResource.id].issuesFound.length > 0 && (
                      <p className="text-xs text-[var(--pf-warning)]">
                        Structure Audit: {auditMap[selectedResource.id].issuesFound.join('; ')}
                      </p>
                    )}
                  </div>
                )}
                <div className="p-4 bg-[var(--pf-surface-subtle)] rounded-2xl text-sm text-[var(--pf-ink)] whitespace-pre-wrap leading-relaxed">
                  {selectedResource.contentMarkdown}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <BookOpen className="w-6 h-6 text-[var(--pf-muted)] mx-auto" />
                <p className="text-sm font-semibold text-[var(--pf-ink)]">Select a resource to read</p>
                <p className="text-xs text-[var(--pf-muted)]">
                  Resources saved offline remain accessible even without an active internet connection.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
