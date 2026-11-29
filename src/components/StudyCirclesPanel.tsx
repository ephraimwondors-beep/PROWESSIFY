import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  createStudyCircle,
  deleteStudyCircle,
  joinStudyCircle,
  leaveStudyCircle,
  listStudyCircles,
} from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type { AcademicRecord, StudentProfile, StudyCircle } from '../types/prowessify';

interface StudyCirclesPanelProps {
  student: StudentProfile;
  academics: AcademicRecord[];
  onError: (err: unknown, fallback: string) => void;
}

function computeCircleMatches(
  circle: StudyCircle,
  student: StudentProfile,
  academics: AcademicRecord[]
): string[] {
  const reasons: string[] = [];
  const subjLower = circle.subject.toLowerCase();
  const tagsLower = circle.focusTags.map((t) => t.toLowerCase());
  const haystack = `${circle.name} ${circle.subject} ${circle.description} ${tagsLower.join(' ')}`.toLowerCase();

  const studentSubjects = Array.from(new Set(academics.map((a) => a.subject.trim()).filter(Boolean)));
  for (const subj of studentSubjects) {
    const sLow = subj.toLowerCase();
    if (subjLower.includes(sLow) || sLow.includes(subjLower) || haystack.includes(sLow)) {
      reasons.push(`Subject: ${subj}`);
      break;
    }
  }

  for (const interest of [...student.interests, ...student.talents]) {
    const iLow = interest.trim().toLowerCase();
    if (!iLow) continue;
    if (haystack.includes(iLow) || tagsLower.some((t) => t.includes(iLow) || iLow.includes(t))) {
      reasons.push(`Interest: ${interest}`);
      break;
    }
  }

  if (
    circle.curriculum === 'All Curricula' ||
    circle.curriculum.toLowerCase() === student.curriculum.toLowerCase()
  ) {
    reasons.push(`${student.curriculum} aligned`);
  }

  return reasons;
}

export const StudyCirclesPanel: React.FC<StudyCirclesPanelProps> = ({
  student,
  academics,
  onError,
}) => {
  const [circles, setCircles] = useState<StudyCircle[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'recommended' | 'joined'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [busyCircleId, setBusyCircleId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [subject, setSubject] = useState(academics[0]?.subject || 'Mathematics');
  const [curriculum, setCurriculum] = useState<string>(student.curriculum || 'All Curricula');
  const [cadence, setCadence] = useState('Wed & Sat · 4:30 PM');
  const [tagsInput, setTagsInput] = useState(student.interests.slice(0, 3).join(', '));
  const [maxMembers, setMaxMembers] = useState('14');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCircles = async () => {
    setLoading(true);
    try {
      const items = await listStudyCircles();
      setCircles(items);
    } catch (err) {
      onError(err, 'Unable to load peer study circles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCircles();
  }, [student.id]);

  const enrichedCircles = useMemo(() => {
    return circles
      .map((c) => {
        const matchReasons = computeCircleMatches(c, student, academics);
        return {
          ...c,
          matchReasons,
          matchStrength: matchReasons.length,
        };
      })
      .sort((a, b) => {
        if (filterMode === 'recommended') {
          if (b.matchStrength !== a.matchStrength) return b.matchStrength - a.matchStrength;
        }
        if (a.isMember !== b.isMember) return a.isMember ? -1 : 1;
        return b.matchStrength - a.matchStrength;
      });
  }, [circles, student, academics, filterMode]);

  const visibleCircles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedCircles.filter((c) => {
      if (filterMode === 'joined' && !c.isMember) return false;
      if (filterMode === 'recommended' && c.matchStrength === 0) return false;
      if (!q) return true;
      const hay = `${c.name} ${c.subject} ${c.curriculum} ${c.description} ${c.focusTags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedCircles, filterMode, searchQuery]);

  const joinedCount = useMemo(() => circles.filter((c) => c.isMember).length, [circles]);
  const recommendedCount = useMemo(
    () => enrichedCircles.filter((c) => c.matchStrength >= 2).length,
    [enrichedCircles]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await createStudyCircle({
        name: name.trim(),
        subject: subject.trim() || 'General Studies',
        curriculum: curriculum || 'All Curricula',
        meetingCadence: cadence.trim() || 'Weekly',
        focusTags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        maxMembers: Number(maxMembers) || 14,
        description: description.trim(),
      });
      setCircles((prev) => [created, ...prev]);
      setName('');
      setDescription('');
      setShowCreateForm(false);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to create study circle.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMembership = async (circle: StudyCircle) => {
    if (busyCircleId === circle.id) return;
    setBusyCircleId(circle.id);
    try {
      const updated = circle.isMember
        ? await leaveStudyCircle(circle.id)
        : await joinStudyCircle(circle.id);
      setCircles((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (!circle.isMember) {
        hapticSuccess();
      } else {
        hapticSelection();
      }
    } catch (err) {
      onError(err, circle.isMember ? 'Unable to leave study circle.' : 'Unable to join study circle.');
    } finally {
      setBusyCircleId(null);
    }
  };

  const handleDelete = async (circle: StudyCircle) => {
    if (busyCircleId === circle.id) return;
    setBusyCircleId(circle.id);
    try {
      await deleteStudyCircle(circle.id);
      setCircles((prev) => prev.filter((c) => c.id !== circle.id));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to delete study circle.');
    } finally {
      setBusyCircleId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="apple-card p-6 space-y-5">
        {/* Header & Metrics */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-black/[0.06]">
          <div>
            <p className="text-xs font-semibold text-[#37003C] inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Peer Learning Network
            </p>
            <h3 className="text-lg font-bold text-[#1D1D1F] mt-0.5">Study Circles</h3>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Discover and join peer-led study groups matched to your subjects, interests, and{' '}
              {student.curriculum} track.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-[#6E6E73] mr-1.5">Joined</span>
                <span className="font-bold text-[#047857]">{joinedCount}</span>
              </div>
              <div>
                <span className="font-sans text-[#6E6E73] mr-1.5">Strong Matches</span>
                <span className="font-bold text-[#37003C]">{recommendedCount}</span>
              </div>
              <div>
                <span className="font-sans text-[#6E6E73] mr-1.5">Circles</span>
                <span className="font-bold text-[#1D1D1F]">{circles.length}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowCreateForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreateForm ? 'Close Form' : 'Start a Circle'}
            </button>
          </div>
        </div>

        {/* Discovery Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter study circles"
            className="flex items-center gap-1 p-1 bg-[#F5F5F7] rounded-xl overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All Circles' },
                { id: 'recommended', label: 'Recommended for You' },
                { id: 'joined', label: `My Circles (${joinedCount})` },
              ] as const
            ).map((tab) => (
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
                    ? 'bg-white text-[#37003C] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, interest, topic..."
              aria-label="Search study circles"
              className="pl-8 pr-3 py-2 min-h-[38px] text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl w-full sm:w-60"
            />
          </div>
        </div>

        {/* Create New Circle Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] space-y-3"
          >
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Study Circle Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Grade 10 Applied Physics & Lab Prep"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-white border border-black/[0.08] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Primary Subject
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Mathematics"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-white border border-black/[0.08] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Curriculum
                </label>
                <select
                  value={curriculum}
                  onChange={(e) => setCurriculum(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-white border border-black/[0.08] rounded-xl"
                >
                  <option value="All Curricula">All Curricula</option>
                  <option value="CBC">CBC</option>
                  <option value="8-4-4">8-4-4</option>
                  <option value="IGCSE">IGCSE</option>
                  <option value="IB">IB</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Meeting Cadence
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value)}
                  placeholder="Wed & Sat · 4:30 PM"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-white border border-black/[0.08] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Shared Interests / Topics (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Calculus, Robotics, Past Papers"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-white border border-black/[0.08] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                  Max Peers
                </label>
                <select
                  value={maxMembers}
                  onChange={(e) => setMaxMembers(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] text-xs font-mono bg-white border border-black/[0.08] rounded-xl"
                >
                  {[8, 12, 14, 18, 24, 30].map((cap) => (
                    <option key={cap} value={String(cap)}>
                      {cap} peers max
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1D1D1F] mb-1">
                Circle Focus &amp; Study Goals
              </label>
              <textarea
                rows={2}
                required
                maxLength={400}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what peers practice together each week..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-black/[0.08] rounded-xl"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 min-h-[40px] bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#240028] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Creating...' : 'Launch Study Circle'}
              </button>
            </div>
          </form>
        )}

        {/* Circles Grid */}
        {loading ? (
          <p className="text-sm text-[#6E6E73] py-8 text-center">
            Loading peer-led study circles...
          </p>
        ) : visibleCircles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/[0.12] bg-[#F5F5F7]/60 p-8 text-center space-y-2">
            <BookOpen className="w-6 h-6 text-[#6E6E73] mx-auto" />
            <p className="text-sm font-semibold text-[#1D1D1F]">
              No study circles match this filter
            </p>
            <p className="text-xs text-[#6E6E73]">
              Try switching to All Circles or start a new study circle around your favorite subject.
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {visibleCircles.map((circle) => {
              const isFull = circle.memberCount >= circle.maxMembers;
              const isBusy = busyCircleId === circle.id;
              const topMatch = circle.matchReasons.filter((r) => !r.endsWith('aligned'))[0];

              return (
                <div
                  key={circle.id}
                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                    circle.isMember
                      ? 'bg-[#047857]/[0.05] border-[#047857]/25'
                      : 'bg-[#F5F5F7]/75 border-black/[0.06]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6E6E73]">
                        <span className="font-semibold text-[#37003C]">{circle.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{circle.curriculum}</span>
                        {topMatch && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#047857] inline-flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              {topMatch}
                            </span>
                          </>
                        )}
                      </div>

                      {circle.isLead && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(circle)}
                          aria-label={`Delete circle ${circle.name}`}
                          className="p-1 text-[#6E6E73] hover:text-[#E90052] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-[#1D1D1F] leading-snug">
                        {circle.name}
                      </h4>
                      <p className="text-[11px] text-[#6E6E73] mt-0.5">
                        Led by {circle.createdByName}
                      </p>
                    </div>

                    <p className="text-xs text-[#1D1D1F]/85 leading-relaxed">{circle.description}</p>

                    {circle.focusTags.length > 0 && (
                      <p className="text-[11px] font-medium text-[#37003C]">
                        Focus: {circle.focusTags.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 text-[11px] text-[#6E6E73]">
                      <p className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                        <Calendar className="w-3.5 h-3.5 text-[#37003C]" />
                        {circle.meetingCadence}
                      </p>
                      <p className="font-mono tabular-nums">
                        {circle.memberCount}/{circle.maxMembers} peers
                        {circle.memberNames.length > 0
                          ? ` · ${circle.memberNames.slice(0, 3).join(', ')}${
                              circle.memberNames.length > 3 ? '…' : ''
                            }`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {circle.isMember ? (
                        <>
                          <span className="text-xs font-semibold text-[#047857] inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Joined
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleMembership(circle)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#6E6E73] bg-white border border-black/[0.08] rounded-xl hover:text-[#E90052] cursor-pointer"
                          >
                            Leave
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy || isFull}
                          onClick={() => handleToggleMembership(circle)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[#37003C] text-white rounded-xl hover:bg-[#240028] disabled:opacity-50 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          {isFull ? 'Circle Full' : 'Join Circle'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
