import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Plus, Search, Trash2 } from 'lucide-react';
import { addLearningResource } from '../lib/firestoreService';
import type { LearningResource, UserRole } from '../types/prowessify';

const OFFLINE_CACHE_KEY = 'prowessify_offline_resources_v1';

interface ResourceLibraryViewProps {
  resources: LearningResource[];
  userUid: string;
  userRole: UserRole;
  isOffline: boolean;
  onRefresh: () => Promise<void>;
}

export const ResourceLibraryView: React.FC<ResourceLibraryViewProps> = ({
  resources,
  userUid,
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

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [curriculum, setCurriculum] = useState<LearningResource['curriculum']>('CBC');
  const [resourceType, setResourceType] = useState<LearningResource['resourceType']>('Study Notes');
  const [gradeBand, setGradeBand] = useState('Grade 10');
  const [summary, setSummary] = useState('');
  const [contentMarkdown, setContentMarkdown] = useState('');
  const [saving, setSaving] = useState(false);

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
        createdByUid: userUid,
      });
      setTitle('');
      setSummary('');
      setContentMarkdown('');
      setShowAddForm(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Educational Resource Library</h2>
          <p className="text-sm text-slate-600">
            Curriculum-aligned notes, past papers, practice sets, and offline study packs across CBC, 8-4-4, IGCSE, and IB.
          </p>
        </div>

        {(userRole === 'teacher' || userRole === 'school_admin' || userRole === 'platform_owner') && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 transition-colors cursor-pointer self-start whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {showAddForm ? 'Close Form' : 'Publish Resource'}
          </button>
        )}
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateResource}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">Add Curriculum Resource</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., CBC Grade 10 Algebra Problem Set"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Grade Band</label>
              <input
                type="text"
                required
                value={gradeBand}
                onChange={(e) => setGradeBand(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Curriculum</label>
              <select
                value={curriculum}
                onChange={(e) => setCurriculum(e.target.value as LearningResource['curriculum'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="CBC">CBC</option>
                <option value="8-4-4">8-4-4</option>
                <option value="IGCSE">IGCSE</option>
                <option value="IB">IB</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Resource Type</label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as LearningResource['resourceType'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Study Notes">Study Notes</option>
                <option value="Past Paper">Past Paper</option>
                <option value="Practice Set">Practice Set</option>
                <option value="Textbook Guide">Textbook Guide</option>
                <option value="Video Lesson">Video Lesson</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Short Summary</label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Study Notes / Revision Content</label>
            <textarea
              required
              rows={4}
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Save to Library'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, subjects, past papers..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={curriculumFilter}
            onChange={(e) => setCurriculumFilter(e.target.value)}
            aria-label="Filter by curriculum"
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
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
            className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">All Formats</option>
            <option value="Study Notes">Study Notes</option>
            <option value="Past Paper">Past Paper</option>
            <option value="Practice Set">Practice Set</option>
            <option value="Textbook Guide">Textbook Guide</option>
            <option value="Video Lesson">Video Lesson</option>
          </select>

          <span className="text-xs text-slate-500 font-mono tabular-nums px-2">
            {offlineSavedIds.length} saved offline
          </span>
        </div>
      </div>

      {/* Resource Grid + Reader Split */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          {filtered.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">No resources match your filter</p>
              <p className="text-xs text-slate-500">
                Load the Sample Cohort from the top workspace or publish a new study guide.
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const savedOffline = offlineSavedIds.includes(item.id);
              const isSelected = selectedResource?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-xl p-5 transition-colors ${
                    isSelected ? 'border-blue-600' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setSelectedResource(item)}
                      className="text-left flex-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <span className="font-medium text-blue-700">{item.curriculum}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.resourceType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.gradeBand}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                      <p className="text-sm text-slate-600 mt-1">{item.summary}</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleOfflineSave(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors shrink-0 cursor-pointer ${
                        savedOffline
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {savedOffline ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Offline Cached
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          Save Offline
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
          <div className="bg-white border border-slate-200 rounded-xl p-6 sticky top-6">
            {selectedResource ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="text-xs text-slate-500">
                    {selectedResource.curriculum} · {selectedResource.subject} · {selectedResource.gradeBand}
                  </div>
                  {offlineSavedIds.includes(selectedResource.id) && (
                    <button
                      type="button"
                      onClick={() => toggleOfflineSave(selectedResource)}
                      className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Offline Copy
                    </button>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900">{selectedResource.title}</h3>
                <p className="text-sm text-slate-600">{selectedResource.summary}</p>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selectedResource.contentMarkdown}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Select a resource to read</p>
                <p className="text-xs text-slate-500">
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
