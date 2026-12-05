import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Plus,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import {
  createGlobalChallenge,
  fetchGlobalChallenges,
  joinGlobalChallenge,
  updateGlobalChallengeProgress,
} from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  ChallengeCategory,
  ChallengeLeaderboardEntry,
  GlobalChallenge,
  StudentProfile,
  UserAccount,
} from '../types/prowessify';

const CHALLENGE_CATEGORIES: ChallengeCategory[] = [
  'Academic Sprint',
  'Deep Work',
  'STEM & Problem Solving',
  'Reading & Communication',
  'Community & Habits',
];

interface GlobalChallengesPanelProps {
  student: StudentProfile;
  currentUser: UserAccount;
  onError: (err: unknown, fallback: string) => void;
}

export const GlobalChallengesPanel: React.FC<GlobalChallengesPanelProps> = ({
  student,
  currentUser,
  onError,
}) => {
  const [challenges, setChallenges] = useState<GlobalChallenge[]>([]);
  const [leaderboard, setLeaderboard] = useState<ChallengeLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'All' | ChallengeCategory>('All');
  const [busyChallengeId, setBusyChallengeId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Educator mission builder
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ChallengeCategory>('Academic Sprint');
  const [weekLabel, setWeekLabel] = useState('Weekly Mission · Nov W4');
  const [unitLabel, setUnitLabel] = useState('problems');
  const [targetValue, setTargetValue] = useState('10');
  const [xpReward, setXpReward] = useState('120');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canPublishMission =
    currentUser.role === 'teacher' ||
    currentUser.role === 'school_admin' ||
    currentUser.role === 'platform_owner';

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await fetchGlobalChallenges();
      setChallenges(snap.challenges);
      setLeaderboard(snap.leaderboard);
    } catch (err) {
      onErrorRef.current(err, 'Unable to load weekly challenges.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges, student.id]);

  const filteredChallenges = useMemo(() => {
    if (categoryFilter === 'All') return challenges;
    return challenges.filter((c) => c.category === categoryFilter);
  }, [challenges, categoryFilter]);

  const myStats = useMemo(() => {
    const joined = challenges.filter((c) => c.isJoined).length;
    const completed = challenges.filter((c) => c.myCompleted).length;
    const myRow = leaderboard.find((l) => l.isCurrentUser);
    return {
      joined,
      completed,
      rank: myRow ? `#${myRow.rank}` : 'Unranked',
      xp: myRow ? myRow.totalXp : 0,
    };
  }, [challenges, leaderboard]);

  const handleJoin = async (challenge: GlobalChallenge) => {
    setBusyChallengeId(challenge.id);
    setNotice(null);
    try {
      const snap = await joinGlobalChallenge(challenge.id);
      setChallenges(snap.challenges);
      setLeaderboard(snap.leaderboard);
      hapticSuccess();
      setNotice(`Joined "${challenge.title}". Log your progress below to climb the leaderboard.`);
    } catch (err) {
      onError(err, 'Unable to join challenge.');
    } finally {
      setBusyChallengeId(null);
    }
  };

  const handleUpdateProgress = async (challenge: GlobalChallenge, nextValue: number) => {
    const clamped = Math.max(0, Math.min(challenge.targetValue, Math.round(nextValue)));
    setBusyChallengeId(challenge.id);
    setNotice(null);
    try {
      const snap = await updateGlobalChallengeProgress(challenge.id, clamped);
      setChallenges(snap.challenges);
      setLeaderboard(snap.leaderboard);
      if (clamped >= challenge.targetValue && !challenge.myCompleted) {
        hapticSuccess();
        setNotice(`Mission complete! Earned +${challenge.xpReward} Challenge XP for "${challenge.title}".`);
      } else {
        hapticSelection();
      }
    } catch (err) {
      onError(err, 'Unable to update mission progress.');
    } finally {
      setBusyChallengeId(null);
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const snap = await createGlobalChallenge({
        title: title.trim(),
        category,
        weekLabel: weekLabel.trim() || 'Weekly Mission',
        unitLabel: unitLabel.trim() || 'tasks',
        targetValue: Math.max(1, Math.min(500, Number(targetValue || 10))),
        xpReward: Math.max(25, Math.min(300, Number(xpReward || 120))),
        description: description.trim(),
      });
      setChallenges(snap.challenges);
      setLeaderboard(snap.leaderboard);
      setTitle('');
      setDescription('');
      setShowCreateForm(false);
      hapticSuccess();
      setNotice('Published new weekly mission to Global Challenges.');
    } catch (err) {
      onError(err, 'Unable to publish weekly mission.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Personal Mission Standing */}
      <div className="pf-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[var(--pf-accent)]">Weekly Academic &amp; Skill Missions</p>
            <h2 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Global Challenges</h2>
            <p className="text-xs text-[var(--pf-muted)] mt-1 max-w-2xl">
              Join weekly sprints across deep work, problem solving, reading, and community habits to build consistency and compete on the friendly peer leaderboard.
            </p>
          </div>

          {canPublishMission && (
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowCreateForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer shrink-0 self-start lg:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreateForm ? 'Close Form' : 'Launch Weekly Mission'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--pf-border)]">
          <div className="p-3.5 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Leaderboard Rank</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
              {myStats.rank}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Challenge XP</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
              {myStats.xp} XP
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Missions Joined</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
              {myStats.joined}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
            <p className="text-[11px] font-medium text-[var(--pf-muted)]">Completed</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
              {myStats.completed} / {challenges.length}
            </p>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs font-medium text-[var(--pf-success)]">
            {notice}
          </div>
        )}

        {showCreateForm && canPublishMission && (
          <form
            onSubmit={handleCreateMission}
            className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4"
          >
            <h3 className="text-sm font-bold text-[var(--pf-ink)]">Publish New Weekly Mission</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Mission Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., 20 Geometry Proofs Sprint"
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ChallengeCategory)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                >
                  {CHALLENGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Week Label
                </label>
                <input
                  type="text"
                  required
                  value={weekLabel}
                  onChange={(e) => setWeekLabel(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Target Count
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Unit Label
                </label>
                <input
                  type="text"
                  required
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="problems, mins, pages..."
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  XP Reward (25–300)
                </label>
                <input
                  type="number"
                  min={25}
                  max={300}
                  required
                  value={xpReward}
                  onChange={(e) => setXpReward(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Mission Instructions
              </label>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what learners need to complete this week..."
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
                {submitting ? 'Publishing...' : 'Publish Mission'}
              </button>
            </div>
          </form>
        )}

        {/* Category Filter Strip */}
        <div
          role="tablist"
          aria-label="Filter weekly challenges by category"
          className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl overflow-x-auto max-w-full"
        >
          {(['All', ...CHALLENGE_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={categoryFilter === cat}
              onClick={() => {
                hapticSelection();
                setCategoryFilter(cat);
              }}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      {loading ? (
        <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
          Loading weekly missions and leaderboard...
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Weekly Missions */}
          <div className="lg:col-span-7 space-y-4">
            {filteredChallenges.length === 0 ? (
              <div className="pf-card p-8 text-center space-y-2">
                <Target className="w-7 h-7 text-[var(--pf-accent)] mx-auto opacity-75" />
                <p className="text-sm font-semibold text-[var(--pf-ink)]">
                  No weekly missions in this category
                </p>
              </div>
            ) : (
              filteredChallenges.map((c) => {
                const pct = Math.min(100, Math.round((c.myProgress / c.targetValue) * 100));
                const busy = busyChallengeId === c.id;
                const quickStep = c.targetValue >= 40 ? 10 : c.targetValue >= 15 ? 3 : 1;

                return (
                  <article
                    key={c.id}
                    className={`pf-card p-5 space-y-4 border ${
                      c.myCompleted
                        ? 'border-[var(--pf-success)]/35 bg-[var(--pf-success-soft)]'
                        : c.isJoined
                          ? 'border-[var(--pf-accent)]/30'
                          : 'border-[var(--pf-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="text-[var(--pf-accent)]">{c.category}</span>
                          <span aria-hidden="true" className="text-[var(--pf-muted)]">
                            ·
                          </span>
                          <span className="text-[var(--pf-muted)]">{c.weekLabel}</span>
                          <span aria-hidden="true" className="text-[var(--pf-muted)]">
                            ·
                          </span>
                          <span className="text-[var(--pf-success)] font-mono tabular-nums">
                            +{c.xpReward} XP
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[var(--pf-ink)]">{c.title}</h3>
                      </div>

                      {c.myCompleted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pf-success)] bg-[var(--pf-success-soft)] px-2.5 py-1 rounded-lg shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--pf-muted)] font-mono tabular-nums shrink-0">
                          Ends {c.endsAt}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{c.description}</p>

                    {/* Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--pf-muted)] inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                          <span className="font-mono tabular-nums">{c.participantCount}</span> peers active
                        </span>
                        <span className="font-mono font-bold text-[var(--pf-ink)] tabular-nums">
                          {c.myProgress} / {c.targetValue} {c.unitLabel} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            c.myCompleted ? 'bg-[var(--pf-success)]' : 'bg-[var(--pf-accent)]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--pf-border)]">
                      {!c.isJoined ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleJoin(c)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-60 cursor-pointer"
                        >
                          <Flame className="w-3.5 h-3.5" />
                          {busy ? 'Joining...' : 'Join Weekly Mission'}
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy || c.myProgress <= 0}
                              onClick={() => handleUpdateProgress(c, c.myProgress - 1)}
                              className="px-2.5 py-1.5 min-h-[34px] text-xs font-semibold bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-lg hover:opacity-80 disabled:opacity-45 cursor-pointer"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              disabled={busy || c.myCompleted}
                              onClick={() => handleUpdateProgress(c, c.myProgress + 1)}
                              className="px-3 py-1.5 min-h-[34px] text-xs font-semibold bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] rounded-lg hover:bg-[var(--pf-accent-hover)] disabled:opacity-45 cursor-pointer"
                            >
                              +1 {c.unitLabel}
                            </button>
                            {quickStep > 1 && (
                              <button
                                type="button"
                                disabled={busy || c.myCompleted}
                                onClick={() => handleUpdateProgress(c, c.myProgress + quickStep)}
                                className="px-3 py-1.5 min-h-[34px] text-xs font-semibold bg-[var(--pf-success)] text-white rounded-lg hover:opacity-90 disabled:opacity-45 cursor-pointer"
                              >
                                +{quickStep} {c.unitLabel}
                              </button>
                            )}
                          </div>

                          {!c.myCompleted && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateProgress(c, c.targetValue)}
                              className="text-xs font-semibold text-[var(--pf-success)] hover:underline cursor-pointer disabled:opacity-50"
                            >
                              Mark Done
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Right: Friendly Peer Leaderboard */}
          <aside className="lg:col-span-5 pf-card p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pf-border)]">
              <div>
                <p className="text-xs font-semibold text-[var(--pf-accent)]">Weekly Standings</p>
                <h3 className="text-base font-bold text-[var(--pf-ink)] mt-0.5 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[var(--pf-accent)]" />
                  Friendly Leaderboard
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[var(--pf-muted)] tabular-nums">
                Top {leaderboard.length}
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <p className="text-xs text-[var(--pf-muted)] text-center py-6">
                Join a mission and log progress to appear on this week&apos;s leaderboard.
              </p>
            ) : (
              <div className="space-y-2">
                {leaderboard.map((entry) => {
                  const isTopThree = entry.rank <= 3;
                  return (
                    <div
                      key={entry.userUid}
                      className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 ${
                        entry.isCurrentUser
                          ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]/30'
                          : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${
                            entry.rank === 1
                              ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                              : entry.rank === 2
                                ? 'bg-[var(--pf-success)] text-white'
                                : entry.rank === 3
                                  ? 'bg-[var(--pf-ink)] text-[var(--pf-surface)]'
                                  : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border border-[var(--pf-border)]'
                          }`}
                        >
                          {entry.rank}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--pf-ink)] truncate">
                            {entry.displayName}
                            {entry.isCurrentUser ? ' (You)' : ''}
                          </p>
                          <p className="text-[11px] text-[var(--pf-muted)] font-mono tabular-nums">
                            {entry.completedChallenges} completed · {entry.totalProgressUnits} units
                          </p>
                        </div>
                      </div>

                      <span
                        className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                          isTopThree ? 'text-[var(--pf-accent)]' : 'text-[var(--pf-ink)]'
                        }`}
                      >
                        {entry.totalXp} XP
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
