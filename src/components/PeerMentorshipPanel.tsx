import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Handshake,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  acceptPeerMentorshipPost,
  createPeerMentorshipPost,
  deletePeerMentorshipPost,
  listPeerMentorshipPosts,
  updatePeerMentorshipStatus,
} from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  AcademicRecord,
  MentorshipPostType,
  MentorshipStatus,
  PeerMentorshipPost,
  StudentProfile,
} from '../types/prowessify';

interface PeerMentorshipPanelProps {
  student: StudentProfile;
  academics: AcademicRecord[];
  onError: (err: unknown, fallback: string) => void;
}

export const PeerMentorshipPanel: React.FC<PeerMentorshipPanelProps> = ({
  student,
  academics,
  onError,
}) => {
  const [posts, setPosts] = useState<PeerMentorshipPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'offer' | 'request' | 'mine'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form state
  const [postType, setPostType] = useState<MentorshipPostType>('offer');
  const [subject, setSubject] = useState(academics[0]?.subject || 'Mathematics');
  const [curriculum, setCurriculum] = useState<string>(student.curriculum || 'All Curricula');
  const [availability, setAvailability] = useState('Tue & Thu · 4:30 PM');
  const [topicSummary, setTopicSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listPeerMentorshipPosts();
      setPosts(items);
    } catch (err) {
      onErrorRef.current(err, 'Unable to load peer mentorship board.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts, student.id]);

  const studentSubjects = useMemo(
    () =>
      Array.from(
        new Set([
          ...academics.map((a) => a.subject.trim()).filter(Boolean),
          'Mathematics',
          'Integrated Science',
          'English & Literature',
          'Computer Studies',
          'Physics',
          'Chemistry',
          'Biology',
        ])
      ),
    [academics]
  );

  const enrichedPosts = useMemo(() => {
    const subjSet = new Set(academics.map((a) => a.subject.trim().toLowerCase()).filter(Boolean));
    const interestSet = new Set(
      [...student.interests, ...student.talents].map((s) => s.trim().toLowerCase()).filter(Boolean)
    );

    return posts.map((post) => {
      const pSubj = post.subject.toLowerCase();
      const matchesSubject = Array.from(subjSet).some(
        (s) => s.includes(pSubj) || pSubj.includes(s)
      );
      const matchesInterest = Array.from(interestSet).some(
        (i) => post.topicSummary.toLowerCase().includes(i) || pSubj.includes(i)
      );
      const matchesCurriculum =
        post.curriculum === 'All Curricula' ||
        post.curriculum.toLowerCase() === student.curriculum.toLowerCase();
      return {
        ...post,
        isRelevant: matchesSubject || matchesInterest,
        matchesCurriculum,
      };
    });
  }, [posts, academics, student.interests, student.talents, student.curriculum]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPosts
      .filter((p) => {
        if (filterMode === 'offer' && p.postType !== 'offer') return false;
        if (filterMode === 'request' && p.postType !== 'request') return false;
        if (filterMode === 'mine' && !p.isAuthor && !p.isPartner) return false;
        if (!q) return true;
        return (
          p.subject.toLowerCase().includes(q) ||
          p.topicSummary.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q) ||
          p.curriculum.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aMine = a.isAuthor || a.isPartner ? 1 : 0;
        const bMine = b.isAuthor || b.isPartner ? 1 : 0;
        if (bMine !== aMine) return bMine - aMine;
        if (a.status === 'Open' && b.status !== 'Open') return -1;
        if (b.status === 'Open' && a.status !== 'Open') return 1;
        return Number(b.isRelevant) - Number(a.isRelevant);
      });
  }, [enrichedPosts, filterMode, searchQuery]);

  const counts = useMemo(() => {
    const openOffers = posts.filter((p) => p.postType === 'offer' && p.status === 'Open').length;
    const openRequests = posts.filter((p) => p.postType === 'request' && p.status === 'Open').length;
    const matchedOrDone = posts.filter(
      (p) => (p.isAuthor || p.isPartner) && (p.status === 'Matched' || p.status === 'Completed')
    ).length;
    return { openOffers, openRequests, matchedOrDone };
  }, [posts]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !topicSummary.trim()) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const created = await createPeerMentorshipPost({
        postType,
        subject: subject.trim(),
        curriculum,
        topicSummary: topicSummary.trim(),
        availability: availability.trim() || 'Flexible · After school',
      });
      setPosts((prev) => [created, ...prev]);
      setTopicSummary('');
      setShowCreateForm(false);
      hapticSuccess();
      setNotice(
        postType === 'offer'
          ? `Published mentorship offer for ${created.subject}.`
          : `Posted mentorship request for ${created.subject}.`
      );
    } catch (err) {
      onError(err, 'Unable to publish mentorship post.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccept = async (post: PeerMentorshipPost) => {
    setBusyPostId(post.id);
    setNotice(null);
    try {
      const updated = await acceptPeerMentorshipPost(post.id);
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      hapticSuccess();
      setNotice(
        post.postType === 'offer'
          ? `Matched with ${post.authorName} for ${post.subject} mentorship.`
          : `Accepted mentorship request from ${post.authorName} in ${post.subject}.`
      );
    } catch (err) {
      onError(err, 'Unable to match with this mentorship post.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handleStatusChange = async (post: PeerMentorshipPost, nextStatus: MentorshipStatus) => {
    setBusyPostId(post.id);
    setNotice(null);
    try {
      const updated = await updatePeerMentorshipStatus(post.id, nextStatus);
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      hapticSuccess();
      setNotice(
        nextStatus === 'Completed'
          ? `Marked ${post.subject} mentorship as completed.`
          : `Reopened ${post.subject} mentorship post.`
      );
    } catch (err) {
      onError(err, 'Unable to update mentorship status.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handleDelete = async (postId: string) => {
    setBusyPostId(postId);
    setNotice(null);
    try {
      await deletePeerMentorshipPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      hapticSelection();
      setNotice('Mentorship post removed.');
    } catch (err) {
      onError(err, 'Unable to delete mentorship post.');
    } finally {
      setBusyPostId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="pf-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[var(--pf-accent)]">Collaborative Peer Support</p>
            <h2 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Peer Mentorship Exchange</h2>
            <p className="text-xs text-[var(--pf-muted)] mt-1 max-w-2xl">
              Offer subject coaching where you excel or request focused 1-on-1 peer support in topics you are strengthening.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticNav();
              setShowCreateForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer shrink-0 self-start lg:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            {showCreateForm ? 'Close Form' : 'Offer or Request Mentorship'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--pf-border)]">
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Open Mentor Offers</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
              {counts.openOffers}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Peers Seeking Help</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
              {counts.openRequests}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">My Active / Done</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
              {counts.matchedOrDone}
            </p>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs font-medium text-[var(--pf-success)]">
            {notice}
          </div>
        )}

        {/* Create Mentorship Post Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreatePost}
            className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[var(--pf-ink)]">New Mentorship Listing</h3>
              <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface)] rounded-xl border border-[var(--pf-border)] self-start">
                <button
                  type="button"
                  onClick={() => {
                    hapticSelection();
                    setPostType('offer');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    postType === 'offer'
                      ? 'bg-[var(--pf-success)] text-white'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  Offer Mentorship
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticSelection();
                    setPostType('request');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    postType === 'request'
                      ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  Request Mentorship
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  list="mentorship-subject-options"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Mathematics"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
                <datalist id="mentorship-subject-options">
                  {studentSubjects.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Curriculum
                </label>
                <select
                  value={curriculum}
                  onChange={(e) => setCurriculum(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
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
                  Availability Window
                </label>
                <input
                  type="text"
                  required
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  placeholder="e.g., Wed & Sat · 4:00 PM"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                {postType === 'offer'
                  ? 'Topics You Can Coach & How You Help'
                  : 'Specific Topics & Support Needed'}
              </label>
              <textarea
                rows={2}
                required
                value={topicSummary}
                onChange={(e) => setTopicSummary(e.target.value)}
                placeholder={
                  postType === 'offer'
                    ? 'e.g., Quadratic equations, past paper pacing, and structured step-by-step problem breakdowns.'
                    : 'e.g., Need help structuring lab uncertainty calculations and kinematics velocity-time graphs.'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--pf-muted)] hover:text-[var(--pf-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Publishing...'
                  : postType === 'offer'
                    ? 'Publish Mentor Offer'
                    : 'Post Mentorship Request'}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div
            role="tablist"
            aria-label="Filter peer mentorship posts"
            className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl overflow-x-auto max-w-full"
          >
            {[
              { id: 'all' as const, label: 'All Posts' },
              { id: 'offer' as const, label: 'Mentors Offering Help' },
              { id: 'request' as const, label: 'Peers Seeking Help' },
              { id: 'mine' as const, label: 'My Matches' },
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
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === tab.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative md:w-72">
            <Search className="w-3.5 h-3.5 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, topic, or peer..."
              className="w-full pl-8 pr-3 py-2 min-h-[38px] text-xs bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* Board Grid */}
      {loading ? (
        <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
          Loading peer mentorship exchange...
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="pf-card p-10 text-center space-y-2">
          <Handshake className="w-8 h-8 text-[var(--pf-accent)] mx-auto opacity-75" />
          <p className="text-sm font-semibold text-[var(--pf-ink)]">No mentorship posts match this filter</p>
          <p className="text-xs text-[var(--pf-muted)]">
            Try clearing your search or publish a mentorship offer or request above.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredPosts.map((post) => {
            const isOffer = post.postType === 'offer';
            const isParticipant = post.isAuthor || post.isPartner;
            const busy = busyPostId === post.id;

            return (
              <article
                key={post.id}
                className={`pf-card p-5 flex flex-col justify-between gap-4 border ${
                  post.status === 'Matched' && isParticipant
                    ? 'border-[var(--pf-success)]/35 bg-[var(--pf-success-soft)]'
                    : post.isRelevant && post.status === 'Open'
                      ? 'border-[var(--pf-accent)]/30'
                      : 'border-[var(--pf-border)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className={isOffer ? 'text-[var(--pf-success)]' : 'text-[var(--pf-accent)]'}>
                          {isOffer ? 'Offering Mentorship' : 'Seeking Mentorship'}
                        </span>
                        <span aria-hidden="true" className="text-[var(--pf-muted)]">
                          ·
                        </span>
                        <span className="text-[var(--pf-muted)]">{post.curriculum}</span>
                        {post.isRelevant && post.status === 'Open' && (
                          <>
                            <span aria-hidden="true" className="text-[var(--pf-muted)]">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 text-[var(--pf-success)]">
                              <Sparkles className="w-3 h-3" />
                              Matches Your Profile
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-[var(--pf-ink)] flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[var(--pf-accent)] shrink-0" />
                        {post.subject}
                      </h3>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
                        post.status === 'Completed'
                          ? 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)]'
                          : post.status === 'Matched'
                            ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                            : 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)]'
                      }`}
                    >
                      {post.status}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--pf-ink)]/85 leading-relaxed">{post.topicSummary}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--pf-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                      Posted by <strong className="text-[var(--pf-ink)]">{post.authorName}</strong>
                      {post.isAuthor ? ' (You)' : ''}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                      {post.availability}
                    </span>
                  </div>

                  {post.partnerName && (
                    <div className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs text-[var(--pf-ink)] flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--pf-success)] shrink-0" />
                      <span>
                        Matched peer: <strong>{post.partnerName}</strong>
                        {post.isPartner ? ' (You)' : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--pf-border)]">
                  <div className="flex flex-wrap items-center gap-2">
                    {post.status === 'Open' && !post.isAuthor && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAccept(post)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        {busy
                          ? 'Matching...'
                          : isOffer
                            ? 'Request Session Match'
                            : 'Offer to Mentor'}
                      </button>
                    )}

                    {post.status === 'Open' && post.isAuthor && (
                      <span className="text-[11px] text-[var(--pf-muted)] font-medium">
                        Awaiting a peer match
                      </span>
                    )}

                    {post.status === 'Matched' && isParticipant && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusChange(post, 'Completed')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusChange(post, 'Open')}
                          className="inline-flex items-center gap-1 px-3 py-2 min-h-[36px] bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl border border-[var(--pf-border)] hover:opacity-85 disabled:opacity-60 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reopen
                        </button>
                      </>
                    )}

                    {post.status === 'Completed' && isParticipant && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(post, 'Open')}
                        className="inline-flex items-center gap-1 px-3 py-2 min-h-[36px] bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl border border-[var(--pf-border)] hover:opacity-85 disabled:opacity-60 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reopen Listing
                      </button>
                    )}
                  </div>

                  {post.isAuthor && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(post.id)}
                      aria-label={`Delete mentorship post for ${post.subject}`}
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[36px] text-xs font-medium text-[var(--pf-muted)] hover:text-[var(--pf-danger)] rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
