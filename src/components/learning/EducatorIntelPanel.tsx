import React, { useCallback, useEffect, useState } from 'react';
import { Brain, FileText, Loader2, Sparkles, Users } from 'lucide-react';
import {
  draftEducatorRubricApi,
  fetchEducatorClassAnalyticsApi,
} from '../../lib/apiClient';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import type { EducatorClassAnalytics } from '../../types/prowessify';

export const EducatorIntelPanel: React.FC = () => {
  const [analytics, setAnalytics] = useState<EducatorClassAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Rubric generator state
  const [subject, setSubject] = useState('Mathematics');
  const [curriculum, setCurriculum] = useState('CBC');
  const [topic, setTopic] = useState('Linear & Quadratic Reasoning');
  const [gradeBand, setGradeBand] = useState('Secondary');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draft, setDraft] = useState<{
    title: string;
    samplePrompt: string;
    criteria: Array<{ criterion: string; exceeding: string; meeting: string; developing: string }>;
    aiGenerated: true;
    requiresEducatorApproval: true;
    modelUsed: string;
  } | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEducatorClassAnalyticsApi();
      setAnalytics(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load class intelligence analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleDraftRubric = async (e: React.FormEvent) => {
    e.preventDefault();
    setDraftBusy(true);
    try {
      const res = await draftEducatorRubricApi({ subject, curriculum, topic, gradeBand });
      setDraft(res.draft);
      hapticSuccess();
    } catch (err) {
      hapticError();
      setError(err instanceof Error ? err.message : 'Unable to draft rubric.');
    } finally {
      setDraftBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pf-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--pf-accent)] flex items-center gap-1.5">
              <Brain className="w-4 h-4" />
              PROWESSIFY Intelligence · Educator Co-Pilot
            </p>
            <h2 className="text-lg font-bold text-[var(--pf-ink)]">
              Cohort Misconception Clusters &amp; Differentiated Grouping
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-3.5 py-2 min-h-[38px] text-xs font-medium bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] cursor-pointer whitespace-nowrap"
          >
            Refresh Synthesis
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--pf-danger-soft)] text-xs text-[var(--pf-danger)]">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-[var(--pf-muted)]">Analyzing institution misconception clusters...</p>
        ) : analytics ? (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                <p className="text-[var(--pf-muted)]">Institution Scope Students</p>
                <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                  {analytics.studentsCount}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                <p className="text-[var(--pf-muted)]">Reasoning Evaluations Analyzed</p>
                <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-1">
                  {analytics.evaluationsAnalyzed}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                <p className="text-[var(--pf-muted)]">Recurring Misconception Clusters</p>
                <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                  {analytics.misconceptionClusters.length}
                </p>
              </div>
            </div>

            {analytics.misconceptionClusters.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--pf-muted)]">
                  Priority Misconception Clusters
                </h3>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  {analytics.misconceptionClusters.map((c, idx) => (
                    <div
                      key={`${c.domain}-${c.classification}-${idx}`}
                      className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1"
                    >
                      <div className="flex items-center justify-between font-semibold text-[var(--pf-ink)]">
                        <span>{c.domain.replace(/_/g, ' ')}</span>
                        <span className="font-mono text-[var(--pf-accent)]">{c.count} case(s)</span>
                      </div>
                      <p className="text-[var(--pf-muted)]">{c.sampleMisconception}</p>
                      <p className="text-[var(--pf-ink)]">
                        <span className="font-semibold">Suggested Action: </span>
                        {c.suggestedIntervention}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analytics.differentiatedGroups.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--pf-muted)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Draft Differentiated Study Groups (Requires Educator Approval)
                </h3>
                <div className="grid md:grid-cols-3 gap-3 text-xs">
                  {analytics.differentiatedGroups.map((grp) => (
                    <div
                      key={grp.groupName}
                      className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--pf-ink)]">{grp.groupName}</span>
                        <span className="font-mono tabular-nums font-bold text-[var(--pf-accent)]">
                          {grp.studentCount}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--pf-muted)]">{grp.criterion}</p>
                      <p className="text-[var(--pf-ink)]/85">{grp.recommendedInstruction}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[var(--pf-muted)]">{analytics.advisoryNotice}</p>
          </div>
        ) : null}
      </div>

      {/* Draft Rubric Generator */}
      <div className="pf-card p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-[var(--pf-ink)] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--pf-accent)]" />
            AI Draft Assessment Rubric Generator (Teacher Approval Required)
          </h3>
          <p className="text-xs text-[var(--pf-muted)]">
            Generates a 3-tier competency rubric and reasoning prompt aligned to curriculum criteria.
          </p>
        </div>

        <form onSubmit={handleDraftRubric} className="grid sm:grid-cols-4 gap-3 text-xs items-end">
          <div>
            <label className="block font-semibold text-[var(--pf-ink)] mb-1">Curriculum</label>
            <select
              value={curriculum}
              onChange={(e) => setCurriculum(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[40px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
            >
              <option value="CBC">CBC</option>
              <option value="8-4-4">8-4-4</option>
              <option value="IGCSE">IGCSE</option>
              <option value="IB">IB</option>
              <option value="National Standard">National Standard</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[var(--pf-ink)] mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[40px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
            />
          </div>
          <div>
            <label className="block font-semibold text-[var(--pf-ink)] mb-1">Topic / Strand</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3 py-2.5 min-h-[40px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={gradeBand}
              onChange={(e) => setGradeBand(e.target.value)}
              aria-label="Grade Band"
              className="w-full px-3 py-2.5 min-h-[40px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
            />
            <button
              type="submit"
              disabled={draftBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] font-semibold rounded-xl cursor-pointer whitespace-nowrap"
            >
              {draftBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Draft
            </button>
          </div>
        </form>

        {draft && (
          <div className="p-4 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-[var(--pf-ink)]">{draft.title}</p>
              <span className="font-mono text-[11px] text-amber-800 bg-amber-500/15 px-2 py-0.5 rounded-md">
                AI Draft · Educator Approval Required · {draft.modelUsed}
              </span>
            </div>
            <p className="text-[var(--pf-ink)]/85">
              <span className="font-semibold">Prompt: </span>
              {draft.samplePrompt}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--pf-border)] text-[var(--pf-muted)]">
                    <th className="py-1.5 pr-3">Criterion</th>
                    <th className="py-1.5 pr-3">Exceeding</th>
                    <th className="py-1.5 pr-3">Meeting</th>
                    <th className="py-1.5">Developing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pf-border)]">
                  {draft.criteria.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 font-semibold text-[var(--pf-ink)]">{c.criterion}</td>
                      <td className="py-2 pr-3 text-[var(--pf-muted)]">{c.exceeding}</td>
                      <td className="py-2 pr-3 text-[var(--pf-muted)]">{c.meeting}</td>
                      <td className="py-2 text-[var(--pf-muted)]">{c.developing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
