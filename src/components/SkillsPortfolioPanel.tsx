import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  ExternalLink,
  Link2,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import {
  addStudentSkill,
  deleteStudentSkill,
  updateStudentSkill,
  verifyStudentSkill,
} from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  SkillCategory,
  SkillProficiency,
  StudentSkill,
} from '../types/prowessify';

interface SkillsPortfolioPanelProps {
  studentId: string;
  skills: StudentSkill[];
  canEdit: boolean;
  isTeacher: boolean;
  onSkillsChanged: (nextSkills: StudentSkill[]) => void;
  onError: (err: unknown, fallback: string) => void;
}

const PROFICIENCY_LEVELS: SkillProficiency[] = [
  'Developing',
  'Proficient',
  'Advanced',
  'Mastery',
];

const PROFICIENCY_PERCENT: Record<SkillProficiency, number> = {
  Developing: 25,
  Proficient: 50,
  Advanced: 75,
  Mastery: 100,
};

function toSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const SkillsPortfolioPanel: React.FC<SkillsPortfolioPanelProps> = ({
  studentId,
  skills,
  canEdit,
  isTeacher,
  onSkillsChanged,
  onError,
}) => {
  const [filter, setFilter] = useState<'all' | 'Technical' | 'Soft Skill' | 'evidenced'>('all');
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<SkillCategory>('Technical');
  const [proficiency, setProficiency] = useState<SkillProficiency>('Proficient');
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const summary = useMemo(() => {
    const technical = skills.filter((s) => s.category === 'Technical').length;
    const soft = skills.filter((s) => s.category === 'Soft Skill').length;
    const evidenced = skills.filter((s) => Boolean(toSafeHttpUrl(s.evidenceUrl))).length;
    const verified = skills.filter((s) => s.verifiedByTeacher).length;
    return {
      total: skills.length,
      technical,
      soft,
      evidenced,
      verified,
    };
  }, [skills]);

  const filteredSkills = useMemo(() => {
    if (filter === 'Technical' || filter === 'Soft Skill') {
      return skills.filter((s) => s.category === filter);
    }
    if (filter === 'evidenced') {
      return skills.filter((s) => Boolean(toSafeHttpUrl(s.evidenceUrl)));
    }
    return skills;
  }, [skills, filter]);

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await addStudentSkill(studentId, {
        name: name.trim(),
        category,
        proficiency,
        evidenceTitle: evidenceTitle.trim(),
        evidenceUrl: evidenceUrl.trim(),
        evidenceNote: evidenceNote.trim(),
      });
      onSkillsChanged([created, ...skills]);
      setName('');
      setEvidenceTitle('');
      setEvidenceUrl('');
      setEvidenceNote('');
      setShowForm(false);
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to save skill record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProficiencyChange = async (skill: StudentSkill, nextProficiency: SkillProficiency) => {
    if (!canEdit || busyId === skill.id || skill.proficiency === nextProficiency) return;
    setBusyId(skill.id);
    try {
      const updated = await updateStudentSkill(studentId, skill.id, {
        proficiency: nextProficiency,
      });
      onSkillsChanged(skills.map((s) => (s.id === updated.id ? updated : s)));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to update skill proficiency.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyToggle = async (skill: StudentSkill) => {
    if (!isTeacher || busyId === skill.id) return;
    setBusyId(skill.id);
    try {
      const updated = await verifyStudentSkill(studentId, skill.id, !skill.verifiedByTeacher);
      onSkillsChanged(skills.map((s) => (s.id === updated.id ? updated : s)));
      hapticSuccess();
    } catch (err) {
      onError(err, 'Unable to update skill verification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (skill: StudentSkill) => {
    if (!canEdit || busyId === skill.id) return;
    setBusyId(skill.id);
    try {
      await deleteStudentSkill(studentId, skill.id);
      onSkillsChanged(skills.filter((s) => s.id !== skill.id));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to delete skill.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="pf-card p-6 space-y-5" aria-label="Skills Portfolio">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">Capability &amp; Evidence Showcase</p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Skills Portfolio</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Document your technical competencies and soft skills backed by concrete project links, notebooks, or presentations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Filter skills portfolio"
            className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl overflow-x-auto max-w-full"
          >
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'Technical' as const, label: 'Technical' },
              { id: 'Soft Skill' as const, label: 'Soft Skills' },
              { id: 'evidenced' as const, label: 'With Evidence' },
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
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {showForm ? 'Close Form' : 'Document Skill'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Documented Skills</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
            {summary.total}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Technical</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
            {summary.technical}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">Soft Skills</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
            {summary.soft}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
          <p className="text-[11px] font-medium text-[var(--pf-muted)]">With Evidence Links</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
            {summary.evidenced}
          </p>
        </div>
      </div>

      {/* Document Skill Form */}
      {showForm && canEdit && (
        <form
          onSubmit={handleAddSkill}
          className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4"
        >
          <h4 className="text-sm font-bold text-[var(--pf-ink)]">Add Technical or Soft Skill</h4>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Skill Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Python Data Modeling or Public Speaking"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SkillCategory)}
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                <option value="Technical">Technical</option>
                <option value="Soft Skill">Soft Skill</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Proficiency Level
              </label>
              <select
                value={proficiency}
                onChange={(e) => setProficiency(e.target.value as SkillProficiency)}
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              >
                {PROFICIENCY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Evidence Label
              </label>
              <input
                type="text"
                maxLength={120}
                value={evidenceTitle}
                onChange={(e) => setEvidenceTitle(e.target.value)}
                placeholder="e.g., Science Fair Analysis Repository or Debate Video"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Evidence URL (https://...)
              </label>
              <input
                type="url"
                maxLength={300}
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border-strong)] rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
              Development Evidence &amp; Application Notes
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={evidenceNote}
              onChange={(e) => setEvidenceNote(e.target.value)}
              placeholder="Summarize how you practiced and demonstrated this skill in projects, labs, or team leadership..."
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
              {submitting ? 'Saving...' : 'Save Skill'}
            </button>
          </div>
        </form>
      )}

      {/* Skills Grid */}
      {filteredSkills.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-center space-y-2">
          <p className="text-sm font-semibold text-[var(--pf-ink)]">
            {skills.length === 0
              ? 'No skills documented in your portfolio yet'
              : 'No skills match the selected filter'}
          </p>
          <p className="text-xs text-[var(--pf-muted)] max-w-md mx-auto">
            Add technical abilities and soft skills with links to projects, notebooks, presentations, or competition work to showcase growth over time.
          </p>
          {canEdit && skills.length === 0 && (
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setShowForm(true);
              }}
              className="mt-2 px-4 py-2 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
            >
              Document First Skill
            </button>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredSkills.map((skill) => {
            const safeUrl = toSafeHttpUrl(skill.evidenceUrl);
            const pct = PROFICIENCY_PERCENT[skill.proficiency] ?? 50;
            const isBusy = busyId === skill.id;
            return (
              <article
                key={skill.id}
                className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            skill.category === 'Technical' ? 'text-[var(--pf-accent)]' : 'text-[var(--pf-success)]'
                          }`}
                        >
                          {skill.category === 'Technical' ? (
                            <Code2 className="w-3.5 h-3.5" />
                          ) : (
                            <Users className="w-3.5 h-3.5" />
                          )}
                          {skill.category}
                        </span>
                        <span aria-hidden="true" className="text-[var(--pf-muted)]">
                          ·
                        </span>
                        <span className="font-mono text-[var(--pf-ink)] tabular-nums">
                          {skill.proficiency}
                        </span>
                        {skill.verifiedByTeacher && (
                          <>
                            <span aria-hidden="true" className="text-[var(--pf-muted)]">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 text-[var(--pf-success)]">
                              <CheckCircle2 className="w-3 h-3" />
                              Verified
                            </span>
                          </>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-[var(--pf-ink)]">{skill.name}</h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isTeacher && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyToggle(skill)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer ${
                            skill.verifiedByTeacher
                              ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                              : 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] hover:opacity-85'
                          }`}
                        >
                          {skill.verifiedByTeacher ? 'Verified' : 'Verify'}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(skill)}
                          aria-label={`Delete skill ${skill.name}`}
                          className="p-1.5 text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {skill.evidenceNote && (
                    <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{skill.evidenceNote}</p>
                  )}

                  {/* Proficiency bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--pf-muted)]">Proficiency Progression</span>
                      <span className="font-mono font-semibold text-[var(--pf-ink)] tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--pf-surface)] border border-[var(--pf-border)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          skill.category === 'Technical' ? 'bg-[var(--pf-accent)]' : 'bg-[var(--pf-success)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[var(--pf-border)] flex flex-wrap items-center justify-between gap-2">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pf-accent)] hover:underline min-w-0 truncate max-w-full"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {skill.evidenceTitle || 'View Supporting Evidence'}
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-[var(--pf-muted)]">
                      {skill.evidenceTitle ? `Evidence: ${skill.evidenceTitle}` : 'No evidence link attached'}
                    </span>
                  )}

                  {canEdit && (
                    <select
                      aria-label={`Proficiency for ${skill.name}`}
                      disabled={isBusy}
                      value={skill.proficiency}
                      onChange={(e) =>
                        void handleProficiencyChange(skill, e.target.value as SkillProficiency)
                      }
                      className="px-2 py-1 text-[11px] font-semibold bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] rounded-lg text-[var(--pf-ink)] cursor-pointer"
                    >
                      {PROFICIENCY_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
