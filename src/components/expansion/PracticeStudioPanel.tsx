import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Beaker,
  BookOpen,
  Briefcase,
  Calculator,
  CheckCircle2,
  Compass,
  FileEdit,
  FlaskConical,
  Lightbulb,
  Mic,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { getClientSessionHeaders, resolveApiUrl } from '../../lib/apiClient';
import {
  addResearchSource,
  approveCommunityFieldwork,
  createPblProject,
  createResearchProject,
  fetchPracticeStudioBundle,
  logWorkExposure,
  recordPracticalAssessment,
  reviewWritingDraft,
  runDigitalSimulation,
  saveEntrepreneurshipPlan,
  saveFinancialLiteracyRun,
  submitCommunityFieldwork,
  submitInnovationLog,
  submitMathSession,
  submitReadingLabAttempt,
  submitScientificLabRun,
  submitWritingDraft,
  updatePblProject,
  verifyWorkExposure,
  type PracticeStudioResponse,
} from '../../lib/expansionApiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type { StudentProfile, UserAccount } from '../../types/prowessify';

type StudioSection = 'subjects' | 'problems_pbl' | 'sims_finance' | 'research_practical';

interface PracticeStudioPanelProps {
  student: StudentProfile;
  currentUser: UserAccount;
  onDataChanged?: () => Promise<void>;
}

export const PracticeStudioPanel: React.FC<PracticeStudioPanelProps> = ({
  student,
  currentUser,
  onDataChanged,
}) => {
  const [section, setSection] = useState<StudioSection>('subjects');
  const [bundle, setBundle] = useState<PracticeStudioResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isGuardian =
    currentUser.role === 'platform_owner' ||
    (currentUser.role === 'parent' &&
      (student.linkedParentUids.includes(currentUser.uid) || student.ownerUid === currentUser.uid));
  const isVerifiedEducator =
    currentUser.role === 'platform_owner' ||
    (currentUser.verificationStatus === 'verified' &&
      (currentUser.role === 'teacher' || currentUser.role === 'school_admin'));

  // Math Lab (F07)
  const [mathEq, setMathEq] = useState('2*x + 6 = 14');
  const [mathTopic, setMathTopic] = useState('Linear Equations');
  const [mathSteps, setMathSteps] = useState('2*x = 8');
  const [mathFinal, setMathFinal] = useState('x = 4');

  // Reading Lab (F08)
  const [passageKey, setPassageKey] = useState('read-lake-turkana-wind');
  const [readAnnot, setReadAnnot] = useState('Night wind peak vs daytime demand');
  const [readVocab, setReadVocab] = useState('distribution lines: local county power delivery network');
  const [readComp, setReadComp] = useState('');
  const [readInf, setReadInf] = useState('');

  // Writing Lab (F09 + F53 STT)
  const [writeTitle, setWriteTitle] = useState('');
  const [writeGenre, setWriteGenre] = useState('Analytical Essay');
  const [writeBody, setWriteBody] = useState('');
  const [writeNotes, setWriteNotes] = useState('');
  const [independentNoAiMode, setIndependentNoAiMode] = useState(true);
  const [saveWritingToLibrary, setSaveWritingToLibrary] = useState(true);
  const [dictating, setDictating] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);

  // Science Lab (F10)
  const [sciTitle, setSciTitle] = useState('');
  const [sciDiscipline, setSciDiscipline] = useState('Physics');
  const [sciMode, setSciMode] = useState<'simulated' | 'physical_observation'>('simulated');
  const [sciHyp, setSciHyp] = useState('');
  const [sciInd, setSciInd] = useState('');
  const [sciDep, setSciDep] = useState('');
  const [sciControls, setSciControls] = useState('Room temperature, identical container');
  const [sciObs, setSciObs] = useState('');
  const [sciConc, setSciConc] = useState('');

  // Real-world problems & PBL (F21-F23)
  const [probFilter, setProbFilter] = useState<'all' | 'real_civic' | 'fictional_case'>('all');
  const [pblTitle, setPblTitle] = useState('');
  const [pblProbId, setPblProbId] = useState('rwp-periurban-water');
  const [pblResearch, setPblResearch] = useState('');
  const [pblSkills, setPblSkills] = useState('Systems Design, Budgeting');
  const [invTitle, setInvTitle] = useState('');
  const [invGoal, setInvGoal] = useState('');
  const [invFailed, setInvFailed] = useState('');
  const [invNext, setInvNext] = useState('');

  // Simulations & Finance (F24-F26)
  const [simType, setSimType] = useState<'projectile_motion' | 'population_ecology' | 'supply_demand_kes' | 'circuit_ohms'>('projectile_motion');
  const [simParamA, setSimParamA] = useState('25');
  const [simParamB, setSimParamB] = useState('45');
  const [simInterp, setSimInterp] = useState('');

  const [venName, setVenName] = useState('');
  const [venProblem, setVenProblem] = useState('');
  const [venValue, setVenValue] = useState('');
  const [venPrice, setVenPrice] = useState('350');
  const [venCost, setVenCost] = useState('150');
  const [venFixed, setVenFixed] = useState('6000');
  const [venUnits, setVenUnits] = useState('60');

  const [finName, setFinName] = useState('Term 1 Savings Plan');
  const [finIncome, setFinIncome] = useState('5000');
  const [finNeeds, setFinNeeds] = useState('2600');
  const [finWants, setFinWants] = useState('900');
  const [finSavings, setFinSavings] = useState('1500');
  const [finFee, setFinFee] = useState('1.5');
  const [finInterest, setFinInterest] = useState('9');
  const [finMonths, setFinMonths] = useState('12');

  // Research, Fieldwork, Practical Rubric & Work Exposure (F27-F30)
  const [resQuestion, setResQuestion] = useState('');
  const [resMethod, setResMethod] = useState<'survey' | 'literature_review' | 'field_measurement' | 'comparative_case'>('literature_review');
  const [resSummary, setResSummary] = useState('');
  const [resSrcTitle, setResSrcTitle] = useState('');
  const [resSrcRef, setResSrcRef] = useState('');

  const [fwTitle, setFwTitle] = useState('');
  const [fwLocation, setFwLocation] = useState('');
  const [fwObs, setFwObs] = useState('');
  const [fwSafety, setFwSafety] = useState('');

  const [pracSkill, setPracSkill] = useState('Laboratory Titration');
  const [pracTask, setPracTask] = useState('');
  const [pracScore, setPracScore] = useState('85');
  const [pracNotes, setPracNotes] = useState('');

  const [weOrg, setWeOrg] = useState('');
  const [weRole, setWeRole] = useState('');
  const [weType, setWeType] = useState<'job_shadow' | 'internship' | 'industry_visit' | 'career_talk'>('job_shadow');
  const [weHours, setWeHours] = useState('6');
  const [weNotes, setWeNotes] = useState('');

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPracticeStudioBundle(student.id);
      setBundle(data);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load Practice Studio.' });
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const runAction = async (fn: () => Promise<PracticeStudioResponse>, msg: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await fn();
      setBundle(updated);
      hapticSuccess();
      setNotice({ type: 'success', text: msg });
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      hapticError();
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  // F53: Speech-to-Text dictation inside Writing Lab
  const toggleVoiceDictation = async () => {
    if (dictating && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setDictating(false);
      return;
    }
    if (!student.parentalConsentVerified) {
      setNotice({ type: 'error', text: 'Parental consent required before using external voice transcription.' });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const base64 = String(reader.result || '').split(',')[1] || '';
            const res = await fetch(resolveApiUrl('/api/ai/transcribe'), {
              method: 'POST',
              credentials: 'include',
              headers: getClientSessionHeaders(),
              body: JSON.stringify({
                studentId: student.id,
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
                language: 'en',
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Transcription failed.');
            setWriteBody((prev) => `${prev}${prev ? ' ' : ''}${data.transcript || ''}`.trim());
            hapticSuccess();
            setNotice({ type: 'success', text: 'Voice transcript appended to draft — review and edit before saving.' });
          } catch (err) {
            setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Voice transcription error.' });
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = rec;
      rec.start();
      setDictating(true);
    } catch {
      setNotice({ type: 'error', text: 'Microphone access unavailable in this browser.' });
    }
  };

  if (loading && !bundle) {
    return <div className="pf-card p-8 text-sm text-[var(--pf-muted)]">Loading Practice Studio...</div>;
  }

  const subtleFieldClass =
    'px-3 py-2 text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';

  const passages = bundle?.readingPassages || [];
  const activePassage = passages.find((p) => p.passageKey === passageKey) || passages[0];
  const problems = (bundle?.realWorldProblems || []).filter(
    (p) => probFilter === 'all' || p.problemKind === probFilter
  );

  const subTabs: { id: StudioSection; label: string }[] = [
    { id: 'subjects', label: 'Subject Labs (Math · Reading · Writing · Science)' },
    { id: 'problems_pbl', label: 'Real-World Problems & PBL' },
    { id: 'sims_finance', label: 'Simulations · Ventures · KES Money' },
    { id: 'research_practical', label: 'Research · Fieldwork · Practicals' },
  ];

  return (
    <div className="space-y-6">
      <div className="pf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--pf-ink)]">Applied Practice &amp; Practical Intelligence Studio</h2>
            <p className="text-xs text-[var(--pf-muted)]">
              Step-by-step reasoning, non-AI independent drafting, real-world Kenyan/global engineering problems, KES entrepreneurship, and verified fieldwork.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {subTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  hapticSelection();
                  setSection(t.id);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer transition-colors ${
                  section === t.id
                    ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                    : 'bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-border)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between border ${
              notice.type === 'error'
                ? 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-danger)]'
                : 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-success)]'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: CORE SUBJECT LABS (F07-F10) */}
      {section === 'subjects' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* F07: Math Workspace */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[var(--pf-accent)]">
              <Calculator className="w-4 h-4" />
              <h3 className="text-sm font-bold text-[var(--pf-ink)]">F07 · Interactive Mathematical Workspace</h3>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    submitMathSession(student.id, {
                      subject: 'Mathematics',
                      topicTitle: mathTopic,
                      equationOrExpression: mathEq,
                      stepsShown: mathSteps.split('\n').map((s) => s.trim()).filter(Boolean),
                      finalExpression: mathFinal,
                    }),
                  'Mathematical derivation checked and saved.'
                );
              }}
              className="space-y-3"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  value={mathTopic}
                  onChange={(e) => setMathTopic(e.target.value)}
                  placeholder="Topic (e.g., Linear Equations)"
                  className={subtleFieldClass}
                />
                <input
                  value={mathEq}
                  onChange={(e) => setMathEq(e.target.value)}
                  placeholder="Equation (e.g., 2*x + 6 = 14)"
                  className={`font-mono ${subtleFieldClass}`}
                />
              </div>
              <textarea
                rows={2}
                value={mathSteps}
                onChange={(e) => setMathSteps(e.target.value)}
                placeholder="Intermediate working steps (one per line)"
                className={`w-full font-mono ${subtleFieldClass}`}
              />
              <div className="flex gap-2">
                <input
                  value={mathFinal}
                  onChange={(e) => setMathFinal(e.target.value)}
                  placeholder="Final expression (e.g., x = 4)"
                  className={`flex-1 font-mono ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                >
                  Check Steps
                </button>
              </div>
            </form>
            {(bundle?.mathSessions || []).slice(0, 3).map((ms) => (
              <div
                key={ms.id}
                className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl space-y-1 text-xs"
              >
                <div className="flex justify-between font-semibold text-[var(--pf-ink)]">
                  <span className="font-mono">{ms.equationOrExpression} → {ms.finalExpression}</span>
                  <span className="font-mono text-[var(--pf-success)]">{ms.ruleMasteryPct}% rule check</span>
                </div>
                {ms.stepValidationNotes.map((n, idx) => (
                  <p key={idx} className="text-[var(--pf-muted)]">• {n}</p>
                ))}
              </div>
            ))}
          </div>

          {/* F08: Reading Comprehension Lab */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[var(--pf-accent)]">
              <BookOpen className="w-4 h-4" />
              <h3 className="text-sm font-bold text-[var(--pf-ink)]">F08 · Reading Comprehension Laboratory</h3>
            </div>
            <select
              value={passageKey}
              onChange={(e) => setPassageKey(e.target.value)}
              className={`w-full ${subtleFieldClass}`}
            >
              {passages.map((p) => (
                <option key={p.passageKey} value={p.passageKey}>
                  {p.genre}: {p.title}
                </option>
              ))}
            </select>
            {activePassage && (
              <div className="p-3.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs text-[var(--pf-ink)] leading-relaxed border-l-4 border-l-[var(--pf-accent)]">
                {activePassage.text}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    submitReadingLabAttempt(student.id, {
                      passageKey,
                      annotations: readAnnot.split(';').map((s) => s.trim()).filter(Boolean),
                      vocabularyNotes: readVocab.split(';').map((s) => s.trim()).filter(Boolean),
                      comprehensionAnswer: readComp,
                      inferenceAnswer: readInf,
                    }),
                  'Reading analysis evaluated.'
                );
              }}
              className="space-y-2.5"
            >
              <input
                value={readAnnot}
                onChange={(e) => setReadAnnot(e.target.value)}
                placeholder="Key passage annotations (semicolon separated)"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                value={readVocab}
                onChange={(e) => setReadVocab(e.target.value)}
                placeholder="Context vocabulary notes"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={readComp}
                onChange={(e) => setReadComp(e.target.value)}
                placeholder="Literal comprehension summary"
                className={`w-full ${subtleFieldClass}`}
              />
              <textarea
                required
                rows={2}
                value={readInf}
                onChange={(e) => setReadInf(e.target.value)}
                placeholder="Deeper inference & author argument reasoning"
                className={`w-full ${subtleFieldClass}`}
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
              >
                Evaluate Reading Analysis
              </button>
            </form>
            {(bundle?.readingAttempts || []).slice(0, 2).map((ra) => (
              <div
                key={ra.id}
                className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs"
              >
                <div className="flex justify-between font-semibold text-[var(--pf-ink)]">
                  <span>{ra.passageTitle}</span>
                  <span className="font-mono text-[var(--pf-success)]">{ra.rubricScorePct}%</span>
                </div>
                <p className="text-[var(--pf-muted)] mt-1">{ra.feedbackSummary}</p>
              </div>
            ))}
          </div>

          {/* F09: Writing Development Lab */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[var(--pf-accent)]">
                <FileEdit className="w-4 h-4" />
                <h3 className="text-sm font-bold text-[var(--pf-ink)]">F09 · Writing Development Studio</h3>
              </div>
              <button
                type="button"
                onClick={toggleVoiceDictation}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer transition-colors ${
                  dictating
                    ? 'bg-[var(--pf-danger)] text-white dark:text-[#0F1117]'
                    : 'bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-border)]'
                }`}
              >
                <Mic className="w-3 h-3" />
                {dictating ? 'Stop Voice Input' : 'Voice Dictate (F53)'}
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    submitWritingDraft(student.id, {
                      promptTitle: writeTitle,
                      genre: writeGenre,
                      contentText: writeBody,
                      structureNotes: writeNotes,
                      independentNoAiMode,
                      saveToLibrary: saveWritingToLibrary,
                    }),
                  'Writing draft saved with version tracking.'
                );
                setWriteBody('');
              }}
              className="space-y-3"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  required
                  value={writeTitle}
                  onChange={(e) => setWriteTitle(e.target.value)}
                  placeholder="Essay / Report Title"
                  className={subtleFieldClass}
                />
                <input
                  value={writeGenre}
                  onChange={(e) => setWriteGenre(e.target.value)}
                  placeholder="Genre (Essay, Lab Report...)"
                  className={subtleFieldClass}
                />
              </div>
              <textarea
                required
                rows={4}
                value={writeBody}
                onChange={(e) => setWriteBody(e.target.value)}
                placeholder="Write independently or revise a previous draft..."
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                value={writeNotes}
                onChange={(e) => setWriteNotes(e.target.value)}
                placeholder="Thesis & structural outline notes"
                className={`w-full ${subtleFieldClass}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[var(--pf-ink)]">
                  <input
                    type="checkbox"
                    checked={independentNoAiMode}
                    onChange={(e) => setIndependentNoAiMode(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                  Independent Non-AI Authorship Mode
                </label>
                <label className="inline-flex items-center gap-1.5 text-[var(--pf-ink)]">
                  <input
                    type="checkbox"
                    checked={saveWritingToLibrary}
                    onChange={(e) => setSaveWritingToLibrary(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                  Save to Knowledge Library
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                >
                  Save Draft
                </button>
              </div>
            </form>

            {(bundle?.writingDrafts || []).slice(0, 3).map((wd) => (
              <div
                key={wd.id}
                className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl space-y-1.5 text-xs"
              >
                <div className="flex justify-between font-semibold text-[var(--pf-ink)]">
                  <span>
                    {wd.promptTitle} · Draft #{wd.draftNumber} ({wd.wordCount} words)
                  </span>
                  <span className="text-[var(--pf-accent)]">
                    {wd.independentNoAiMode ? 'Independent Human Draft' : 'Assisted Draft'}
                  </span>
                </div>
                {wd.educatorRubricScore !== undefined ? (
                  <p className="text-[var(--pf-success)] font-medium">
                    Educator Rubric: {wd.educatorRubricScore}% — {wd.educatorFeedback}
                  </p>
                ) : isVerifiedEducator ? (
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        () =>
                          reviewWritingDraft(student.id, wd.id, {
                            educatorRubricScore: 86,
                            educatorFeedback: 'Verified coherent thesis structure and clear textual support.',
                          }),
                        'Educator rubric feedback recorded.'
                      )
                    }
                    className="px-2.5 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-[11px] font-semibold rounded-lg cursor-pointer"
                  >
                    Record Educator Rubric (86%)
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {/* F10: Scientific Reasoning Lab */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[var(--pf-accent)]">
              <FlaskConical className="w-4 h-4" />
              <h3 className="text-sm font-bold text-[var(--pf-ink)]">F10 · Scientific Reasoning Laboratory</h3>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    submitScientificLabRun(student.id, {
                      experimentTitle: sciTitle,
                      discipline: sciDiscipline,
                      labMode: sciMode,
                      hypothesis: sciHyp,
                      independentVar: sciInd,
                      dependentVar: sciDep,
                      controlVars: sciControls.split(',').map((s) => s.trim()).filter(Boolean),
                      recordedObservations: sciObs,
                      conclusionText: sciConc,
                    }),
                  'Scientific inquiry recorded and evaluated.'
                );
              }}
              className="space-y-2.5"
            >
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  required
                  value={sciTitle}
                  onChange={(e) => setSciTitle(e.target.value)}
                  placeholder="Experiment Title"
                  className={subtleFieldClass}
                />
                <input
                  value={sciDiscipline}
                  onChange={(e) => setSciDiscipline(e.target.value)}
                  placeholder="Subject"
                  className={subtleFieldClass}
                />
                <select
                  value={sciMode}
                  onChange={(e) => setSciMode(e.target.value as 'simulated' | 'physical_observation')}
                  className={subtleFieldClass}
                >
                  <option value="simulated">Digital Simulated Trial</option>
                  <option value="physical_observation">Physical Lab Observation</option>
                </select>
              </div>
              <input
                required
                value={sciHyp}
                onChange={(e) => setSciHyp(e.target.value)}
                placeholder="Testable hypothesis (If... then... because...)"
                className={`w-full ${subtleFieldClass}`}
              />
              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  required
                  value={sciInd}
                  onChange={(e) => setSciInd(e.target.value)}
                  placeholder="Independent variable"
                  className={subtleFieldClass}
                />
                <input
                  required
                  value={sciDep}
                  onChange={(e) => setSciDep(e.target.value)}
                  placeholder="Dependent variable"
                  className={subtleFieldClass}
                />
              </div>
              <input
                value={sciControls}
                onChange={(e) => setSciControls(e.target.value)}
                placeholder="Control variables (comma separated)"
                className={`w-full ${subtleFieldClass}`}
              />
              <textarea
                required
                rows={2}
                value={sciObs}
                onChange={(e) => setSciObs(e.target.value)}
                placeholder="Empirical observations & measurements"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={sciConc}
                onChange={(e) => setSciConc(e.target.value)}
                placeholder="Evidence-backed conclusion"
                className={`w-full ${subtleFieldClass}`}
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
              >
                Log Scientific Trial
              </button>
            </form>
            {(bundle?.scientificRuns || []).slice(0, 2).map((sr) => (
              <div
                key={sr.id}
                className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs"
              >
                <div className="flex justify-between font-semibold text-[var(--pf-ink)]">
                  <span>{sr.experimentTitle} ({sr.labMode === 'physical_observation' ? 'Physical Lab' : 'Simulated'})</span>
                  <span className="font-mono text-[var(--pf-success)]">{sr.reasoningScorePct}% methodology</span>
                </div>
                <p className="text-[var(--pf-muted)] mt-1">IV: {sr.independentVar} · DV: {sr.dependentVar}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 2: REAL-WORLD PROBLEMS, PBL -> PORTFOLIO & INNOVATION WORKSPACE (F21-F23) */}
      {section === 'problems_pbl' && (
        <div className="space-y-6">
          {/* F21: Real-World Problem Database */}
          <div className="pf-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
                <Compass className="w-4 h-4 text-[var(--pf-accent)]" />
                F21 · Real-World vs Fictional Classroom Problem Database
              </h3>
              <select
                value={probFilter}
                onChange={(e) => setProbFilter(e.target.value as 'all' | 'real_civic' | 'fictional_case')}
                className="px-3 py-1.5 text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)]"
              >
                <option value="all">All Problem Types</option>
                <option value="real_civic">Verified Civic / Kenya Problems</option>
                <option value="fictional_case">Fictional Teaching Scenarios</option>
              </select>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              {problems.map((p) => (
                <div key={p.id} className="p-4 bg-[var(--pf-surface-subtle)] rounded-2xl space-y-2 border border-[var(--pf-border)]">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span className={p.problemKind === 'real_civic' ? 'text-[var(--pf-success)]' : 'text-[var(--pf-accent)]'}>
                      {p.problemKind === 'real_civic' ? 'Real Civic Challenge' : 'Fictional Case'}
                    </span>
                    <span className="text-[var(--pf-muted)] capitalize">{p.difficulty}</span>
                  </div>
                  <h4 className="text-sm font-bold text-[var(--pf-ink)]">{p.title}</h4>
                  <p className="text-xs text-[var(--pf-muted)]">{p.summary}</p>
                  <p className="text-[11px] text-[var(--pf-muted)]">Source: {p.sourceReference} ({p.verifiedDate})</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPblProbId(p.id);
                      setPblTitle(`${p.title} Solution`);
                      hapticSelection();
                    }}
                    className="px-3 py-1.5 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-[11px] font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    Use in PBL Studio
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F22: Project-Based Learning Studio */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-[var(--pf-accent)]" />
                F22 · Project-Based Learning (PBL) Studio → Skills Portfolio
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    () =>
                      createPblProject(student.id, {
                        title: pblTitle,
                        problemId: pblProbId,
                        researchNotes: pblResearch,
                        skillsTargeted: pblSkills.split(',').map((s) => s.trim()).filter(Boolean),
                      }),
                    'PBL project initialized.'
                  );
                  setPblTitle('');
                  setPblResearch('');
                }}
                className="space-y-2.5"
              >
                <input
                  required
                  value={pblTitle}
                  onChange={(e) => setPblTitle(e.target.value)}
                  placeholder="Project title"
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  value={pblSkills}
                  onChange={(e) => setPblSkills(e.target.value)}
                  placeholder="Targeted skills (comma separated)"
                  className={`w-full ${subtleFieldClass}`}
                />
                <textarea
                  rows={2}
                  value={pblResearch}
                  onChange={(e) => setPblResearch(e.target.value)}
                  placeholder="Initial research findings & local constraints"
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                >
                  Start PBL Project
                </button>
              </form>

              <div className="space-y-3">
                {(bundle?.pblProjects || []).map((proj) => {
                  const stages: ('research' | 'design' | 'prototype' | 'test' | 'published')[] = [
                    'research',
                    'design',
                    'prototype',
                    'test',
                    'published',
                  ];
                  const nextIdx = Math.min(stages.length - 1, stages.indexOf(proj.currentStage) + 1);
                  const nextStage = stages[nextIdx];
                  return (
                    <div key={proj.id} className="p-3.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl space-y-2 text-xs">
                      <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                        <span>{proj.title}</span>
                        <span className="uppercase text-[var(--pf-accent)]">{proj.currentStage}</span>
                      </div>
                      <p className="text-[var(--pf-muted)]">Skills: {proj.skillsTargeted.join(', ')}</p>
                      {proj.portfolioItemId ? (
                        <p className="text-[var(--pf-success)] font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Published into Holistic Skills Portfolio
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () =>
                                updatePblProject(student.id, proj.id, {
                                  currentStage: nextStage,
                                  designPlan: proj.designPlan || 'System architecture & cost budget outlined.',
                                  prototypeNotes: proj.prototypeNotes || 'Bench prototype assembled cleanly.',
                                  testFindings: proj.testFindings || 'Tested under constraint thresholds.',
                                }),
                              nextStage === 'published'
                                ? 'Project published directly into Skills Portfolio!'
                                : `Advanced project to ${nextStage} stage.`
                            )
                          }
                          className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-[11px] font-semibold rounded-lg cursor-pointer"
                        >
                          {nextStage === 'published' ? 'Publish to Portfolio' : `Advance to ${nextStage}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* F23: Private Innovation & Invention Workspace */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-sm font-bold text-[var(--pf-ink)]">
                F23 · Innovation &amp; Prototype Iteration Log (Student IP Protected)
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    () =>
                      submitInnovationLog(student.id, {
                        inventionTitle: invTitle,
                        hypothesisOrGoal: invGoal,
                        whatFailedOrChanged: invFailed,
                        nextDesignAdjustment: invNext,
                        isPrivate: true,
                      }),
                    'Invention iteration logged privately with IP ownership timestamp.'
                  );
                  setInvTitle('');
                  setInvGoal('');
                  setInvFailed('');
                  setInvNext('');
                }}
                className="space-y-2.5"
              >
                <input
                  required
                  value={invTitle}
                  onChange={(e) => setInvTitle(e.target.value)}
                  placeholder="Invention / Prototype Title"
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  required
                  value={invGoal}
                  onChange={(e) => setInvGoal(e.target.value)}
                  placeholder="Design goal / hypothesis"
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  required
                  value={invFailed}
                  onChange={(e) => setInvFailed(e.target.value)}
                  placeholder="What failed or changed in this iteration?"
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  required
                  value={invNext}
                  onChange={(e) => setInvNext(e.target.value)}
                  placeholder="Next engineering adjustment"
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
                >
                  Log Private Iteration
                </button>
              </form>
              {(bundle?.innovationLogs || []).slice(0, 3).map((il) => (
                <div key={il.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                  <div className="flex justify-between font-semibold text-[var(--pf-ink)]">
                    <span>{il.inventionTitle} · v{il.iterationNumber}</span>
                    <span className="text-[var(--pf-success)]">Private IP Record</span>
                  </div>
                  <p className="text-[var(--pf-muted)]">Changed: {il.whatFailedOrChanged} → Next: {il.nextDesignAdjustment}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SIMULATIONS, ENTREPRENEURSHIP & KES FINANCIAL LITERACY (F24-F26) */}
      {section === 'sims_finance' && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* F24: Digital Simulations */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
              <Beaker className="w-4 h-4 text-[var(--pf-accent)]" />
              F24 · Digital STEM &amp; Economics Simulator
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const params: Record<string, number> =
                  simType === 'projectile_motion'
                    ? { velocityMs: Number(simParamA), angleDeg: Number(simParamB), gravityMs2: 9.81 }
                    : simType === 'population_ecology'
                      ? { initialPop: Number(simParamA), carryingCapacity: Number(simParamB) * 10, growthRate: 0.45, generations: 12 }
                      : simType === 'supply_demand_kes'
                        ? { baseDemand: Number(simParamA) * 20, baseSupply: Number(simParamB), demandSlope: 2, supplySlope: 2.5 }
                        : { voltageV: Number(simParamA), resistance1Ohm: Number(simParamB), resistance2Ohm: 8, series: 1 };
                void runAction(
                  () => runDigitalSimulation(student.id, { simType, parameters: params, studentInterpretation: simInterp }),
                  'Digital model executed and logged.'
                );
              }}
              className="space-y-2.5"
            >
              <select
                value={simType}
                onChange={(e) => setSimType(e.target.value as typeof simType)}
                className={`w-full ${subtleFieldClass}`}
              >
                <option value="projectile_motion">Projectile Kinematics (Velocity m/s &amp; Angle °)</option>
                <option value="population_ecology">Logistic Population Ecology (Init N₀ &amp; K/10)</option>
                <option value="supply_demand_kes">Market Supply &amp; Demand Equilibrium (KES)</option>
                <option value="circuit_ohms">Ohm&apos;s Law Series Circuit (Voltage V &amp; R1 Ω)</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={simParamA}
                  onChange={(e) => setSimParamA(e.target.value)}
                  className={`${subtleFieldClass} font-mono`}
                />
                <input
                  type="number"
                  value={simParamB}
                  onChange={(e) => setSimParamB(e.target.value)}
                  className={`${subtleFieldClass} font-mono`}
                />
              </div>
              <textarea
                required
                rows={2}
                value={simInterp}
                onChange={(e) => setSimInterp(e.target.value)}
                placeholder="Predict & interpret how changing the variable affects the output"
                className={`w-full ${subtleFieldClass}`}
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
              >
                Run Simulation
              </button>
            </form>
            {(bundle?.simulations || []).slice(0, 2).map((sim) => (
              <div key={sim.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                <p className="font-semibold capitalize text-[var(--pf-ink)]">{sim.simType.replace(/_/g, ' ')}</p>
                <p className="font-mono text-[var(--pf-success)] text-[11px]">{JSON.stringify(sim.outputsJson)}</p>
              </div>
            ))}
          </div>

          {/* F25: Entrepreneurship Lab */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--pf-accent)]" />
              F25 · Entrepreneurship Venture Canvas (KES)
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    saveEntrepreneurshipPlan(student.id, {
                      ventureName: venName,
                      targetProblem: venProblem,
                      valueProposition: venValue,
                      unitPriceKes: Number(venPrice),
                      unitCostKes: Number(venCost),
                      fixedMonthlyCostKes: Number(venFixed),
                      projectedMonthlyUnits: Number(venUnits),
                      riskNotes: 'Supply price sensitivity check required.',
                    }),
                  'Venture unit economics calculated & saved.'
                );
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={venName}
                onChange={(e) => setVenName(e.target.value)}
                placeholder="Venture Name"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={venProblem}
                onChange={(e) => setVenProblem(e.target.value)}
                placeholder="Customer problem solved"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={venValue}
                onChange={(e) => setVenValue(e.target.value)}
                placeholder="Value proposition"
                className={`w-full ${subtleFieldClass}`}
              />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-[var(--pf-muted)]">
                  Price (KES)
                  <input type="number" value={venPrice} onChange={(e) => setVenPrice(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" />
                </label>
                <label className="text-[var(--pf-muted)]">
                  Unit Cost (KES)
                  <input type="number" value={venCost} onChange={(e) => setVenCost(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" />
                </label>
                <label className="text-[var(--pf-muted)]">
                  Fixed Cost/mo
                  <input type="number" value={venFixed} onChange={(e) => setVenFixed(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" />
                </label>
                <label className="text-[var(--pf-muted)]">
                  Units/mo
                  <input type="number" value={venUnits} onChange={(e) => setVenUnits(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
              >
                Calculate Break-Even
              </button>
            </form>
            {(bundle?.entrepreneurshipPlans || []).slice(0, 2).map((ep) => (
              <div key={ep.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                <p className="font-bold text-[var(--pf-ink)]">{ep.ventureName}</p>
                <p className="font-mono text-[var(--pf-muted)]">
                  Break-even: {ep.breakEvenUnits < 0 ? 'Negative margin' : `${ep.breakEvenUnits} units`} · Monthly Net: KES {ep.projectedMonthlyNetKes.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          {/* F26: Financial Literacy Simulator */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)]">
              F26 · KES &amp; Mobile Money Financial Simulator
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    saveFinancialLiteracyRun(student.id, {
                      scenarioName: finName,
                      monthlyIncomeKes: Number(finIncome),
                      needsKes: Number(finNeeds),
                      wantsKes: Number(finWants),
                      savingsKes: Number(finSavings),
                      mobileMoneyFeePct: Number(finFee),
                      annualInterestPct: Number(finInterest),
                      monthsHorizon: Number(finMonths),
                    }),
                  'KES savings & budget trade-offs simulated.'
                );
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={finName}
                onChange={(e) => setFinName(e.target.value)}
                placeholder="Scenario Name"
                className={`w-full ${subtleFieldClass}`}
              />
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-[var(--pf-muted)]">Income (KES)<input type="number" value={finIncome} onChange={(e) => setFinIncome(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
                <label className="text-[var(--pf-muted)]">Needs (KES)<input type="number" value={finNeeds} onChange={(e) => setFinNeeds(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
                <label className="text-[var(--pf-muted)]">Wants (KES)<input type="number" value={finWants} onChange={(e) => setFinWants(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
                <label className="text-[var(--pf-muted)]">Savings (KES)<input type="number" value={finSavings} onChange={(e) => setFinSavings(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
                <label className="text-[var(--pf-muted)]">Mobile Fee %<input type="number" step="0.1" value={finFee} onChange={(e) => setFinFee(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
                <label className="text-[var(--pf-muted)]">Interest % p.a.<input type="number" step="0.1" value={finInterest} onChange={(e) => setFinInterest(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" /></label>
              </div>
              <label className="block text-xs text-[var(--pf-muted)]">
                Months Horizon
                <input type="number" value={finMonths} onChange={(e) => setFinMonths(e.target.value)} className="w-full px-2.5 py-1.5 mt-0.5 font-mono text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg" />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 transition-colors"
              >
                Simulate KES Horizon
              </button>
            </form>
            {(bundle?.financialRuns || []).slice(0, 2).map((fr) => (
              <div key={fr.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                  <span>{fr.scenarioName}</span>
                  <span className="font-mono text-[var(--pf-success)]">KES {fr.projectedBalanceKes.toLocaleString()}</span>
                </div>
                <p className="text-[var(--pf-muted)]">{fr.healthNote}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 4: RESEARCH LAB, FIELDWORK, PRACTICAL RUBRICS & WORK EXPOSURE (F27-F30) */}
      {section === 'research_practical' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* F27: Research Skills Lab */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)]">F27 · Research Skills &amp; Source Credibility Lab</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    createResearchProject(student.id, {
                      researchQuestion: resQuestion,
                      methodologyType: resMethod,
                      methodologySummary: resSummary,
                      sourceTitle: resSrcTitle,
                      sourceRef: resSrcRef,
                    }),
                  'Research design and citation credibility logged.'
                );
                setResQuestion('');
                setResSummary('');
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={resQuestion}
                onChange={(e) => setResQuestion(e.target.value)}
                placeholder="Research Question"
                className={`w-full ${subtleFieldClass}`}
              />
              <select
                value={resMethod}
                onChange={(e) => setResMethod(e.target.value as typeof resMethod)}
                className={`w-full ${subtleFieldClass}`}
              >
                <option value="literature_review">Literature Review</option>
                <option value="survey">Structured Survey</option>
                <option value="field_measurement">Field Measurement</option>
                <option value="comparative_case">Comparative Case Study</option>
              </select>
              <textarea
                required
                rows={2}
                value={resSummary}
                onChange={(e) => setResSummary(e.target.value)}
                placeholder="Methodology & sampling controls"
                className={`w-full ${subtleFieldClass}`}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={resSrcTitle}
                  onChange={(e) => setResSrcTitle(e.target.value)}
                  placeholder="Initial source title"
                  className={subtleFieldClass}
                />
                <input
                  value={resSrcRef}
                  onChange={(e) => setResSrcRef(e.target.value)}
                  placeholder="URL or DOI (e.g., https://...)"
                  className={subtleFieldClass}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Create Research Study
              </button>
            </form>
            {(bundle?.researchProjects || []).map((rp) => (
              <div key={rp.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1.5">
                <p className="font-bold text-[var(--pf-ink)]">{rp.researchQuestion}</p>
                {rp.sources.map((s, idx) => (
                  <p key={idx} className="text-[var(--pf-muted)]">
                    [{s.credibilityScore}/100] {s.title} — {s.verifiedNote}
                  </p>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      () =>
                        addResearchSource(student.id, rp.id, {
                          title: 'KNBS Statistical Reference',
                          urlOrRef: 'https://www.knbs.or.ke',
                        }),
                      'Institutional reference source verified & added.'
                    )
                  }
                  className="text-[11px] font-semibold text-[var(--pf-accent)] underline cursor-pointer"
                >
                  + Quick-Attach Verified Institutional Source
                </button>
              </div>
            ))}
          </div>

          {/* F28: Community Research & Fieldwork (Safeguarding Dual Approval) */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--pf-success)]" />
              F28 · Community Research &amp; Safeguarding-Gated Fieldwork
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    submitCommunityFieldwork(student.id, {
                      title: fwTitle,
                      locationContext: fwLocation,
                      observationNotes: fwObs,
                      safetyPlan: fwSafety,
                    }),
                  'Fieldwork plan submitted for guardian & educator safeguarding review.'
                );
                setFwTitle('');
                setFwLocation('');
                setFwObs('');
                setFwSafety('');
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={fwTitle}
                onChange={(e) => setFwTitle(e.target.value)}
                placeholder="Community Observation Title"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={fwLocation}
                onChange={(e) => setFwLocation(e.target.value)}
                placeholder="Safe observation location context"
                className={`w-full ${subtleFieldClass}`}
              />
              <textarea
                required
                rows={2}
                value={fwObs}
                onChange={(e) => setFwObs(e.target.value)}
                placeholder="Objective observation notes (no peer personal data)"
                className={`w-full ${subtleFieldClass}`}
              />
              <input
                required
                value={fwSafety}
                onChange={(e) => setFwSafety(e.target.value)}
                placeholder="Adult supervision & safeguarding safety plan"
                className={`w-full ${subtleFieldClass}`}
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Submit Fieldwork Log
              </button>
            </form>
            {(bundle?.fieldworkEntries || []).map((fw) => (
              <div key={fw.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1.5">
                <p className="font-bold text-[var(--pf-ink)]">{fw.title} ({fw.locationContext})</p>
                <div className="flex flex-wrap gap-2 items-center">
                  <span className={fw.guardianApproved ? 'text-[var(--pf-success)] font-semibold' : 'text-[var(--pf-warning)]'}>
                    Guardian: {fw.guardianApproved ? 'Approved' : 'Pending'}
                  </span>
                  <span className={fw.educatorApproved ? 'text-[var(--pf-success)] font-semibold' : 'text-[var(--pf-warning)]'}>
                    Educator: {fw.educatorApproved ? 'Approved' : 'Pending'}
                  </span>
                  {isGuardian && !fw.guardianApproved && (
                    <button
                      type="button"
                      onClick={() => void runAction(() => approveCommunityFieldwork(student.id, fw.id, 'guardian'), 'Guardian fieldwork sign-off recorded.')}
                      className="px-2 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-[11px] rounded-lg cursor-pointer"
                    >
                      Approve (Guardian)
                    </button>
                  )}
                  {isVerifiedEducator && !fw.educatorApproved && (
                    <button
                      type="button"
                      onClick={() => void runAction(() => approveCommunityFieldwork(student.id, fw.id, 'educator'), 'Educator fieldwork sign-off recorded.')}
                      className="px-2 py-1 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-[11px] rounded-lg cursor-pointer transition-colors"
                    >
                      Approve (Educator)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* F29: Practical Skills Assessment Centre */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)]">F29 · Criterion-Based Practical Assessment Centre</h3>
            {isVerifiedEducator ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const scoreNum = Math.max(0, Math.min(100, Number(pracScore) || 0));
                  void runAction(
                    () =>
                      recordPracticalAssessment(student.id, {
                        skillName: pracSkill,
                        taskTitle: pracTask,
                        criterionScores: [
                          { criterion: 'Safety & Tool Setup', score: Math.round(scoreNum * 0.3), maxScore: 30 },
                          { criterion: 'Precision & Procedure', score: Math.round(scoreNum * 0.4), maxScore: 40 },
                          { criterion: 'Analysis & Cleanup', score: Math.round(scoreNum * 0.3), maxScore: 30 },
                        ],
                        assessorNotes: pracNotes,
                      }),
                    'Verified practical rubric recorded.'
                  );
                  setPracTask('');
                  setPracNotes('');
                }}
                className="space-y-2.5"
              >
                <div className="grid sm:grid-cols-2 gap-2">
                  <input value={pracSkill} onChange={(e) => setPracSkill(e.target.value)} placeholder="Practical Skill" className={subtleFieldClass} />
                  <input required value={pracTask} onChange={(e) => setPracTask(e.target.value)} placeholder="Observed Practical Task" className={subtleFieldClass} />
                </div>
                <div className="flex gap-2">
                  <input type="number" min={0} max={100} value={pracScore} onChange={(e) => setPracScore(e.target.value)} className={`w-24 ${subtleFieldClass} font-mono`} />
                  <input value={pracNotes} onChange={(e) => setPracNotes(e.target.value)} placeholder="Assessor feedback" className={`flex-1 ${subtleFieldClass}`} />
                  <button type="submit" disabled={busy} className="px-3 py-2 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer">
                    Record Rubric
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-[var(--pf-muted)]">
                Verified teachers and institutional assessors score hands-on practical demonstrations here using multi-criterion rubrics.
              </p>
            )}
            {(bundle?.practicalAssessments || []).map((pa) => (
              <div key={pa.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                  <span>{pa.skillName} · {pa.taskTitle}</span>
                  <span className="font-mono text-[var(--pf-success)]">{pa.totalPct}%</span>
                </div>
                <p className="text-[var(--pf-muted)]">Verified Assessor: {pa.assessorName}</p>
              </div>
            ))}
          </div>

          {/* F30: Work Exposure & Career Shadowing */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[var(--pf-ink)] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[var(--pf-accent)]" />
              F30 · Work Experience &amp; Career Exposure Tracker
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    logWorkExposure(student.id, {
                      organizationName: weOrg,
                      roleShadowed: weRole,
                      exposureType: weType,
                      hoursLogged: Number(weHours) || 4,
                      reflectionNotes: weNotes,
                      supervisorName: 'Site Coordinator',
                      dateCompleted: new Date().toISOString().slice(0, 10),
                    }),
                  'Work exposure reflection recorded.'
                );
                setWeOrg('');
                setWeRole('');
                setWeNotes('');
              }}
              className="space-y-2.5"
            >
              <div className="grid sm:grid-cols-2 gap-2">
                <input required value={weOrg} onChange={(e) => setWeOrg(e.target.value)} placeholder="Organization / Workplace" className={subtleFieldClass} />
                <input required value={weRole} onChange={(e) => setWeRole(e.target.value)} placeholder="Role shadowed / observed" className={subtleFieldClass} />
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <select value={weType} onChange={(e) => setWeType(e.target.value as typeof weType)} className={subtleFieldClass}>
                  <option value="job_shadow">Job Shadowing</option>
                  <option value="industry_visit">Industry / Lab Visit</option>
                  <option value="career_talk">Practitioner Career Talk</option>
                  <option value="internship">Holiday Internship</option>
                </select>
                <input type="number" step="0.5" value={weHours} onChange={(e) => setWeHours(e.target.value)} placeholder="Hours" className={`${subtleFieldClass} font-mono`} />
              </div>
              <textarea required rows={2} value={weNotes} onChange={(e) => setWeNotes(e.target.value)} placeholder="Key skills observed & personal career takeaway" className={`w-full ${subtleFieldClass}`} />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Log Work Exposure
              </button>
            </form>
            {(bundle?.workExposureLogs || []).map((we) => (
              <div key={we.id} className="p-3 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-xs space-y-1">
                <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                  <span>{we.roleShadowed} · {we.organizationName} ({we.hoursLogged}h)</span>
                  <span className={we.verifiedByEducator ? 'text-[var(--pf-success)]' : 'text-[var(--pf-warning)]'}>
                    {we.verifiedByEducator ? 'Verified' : 'Self-Logged'}
                  </span>
                </div>
                {isVerifiedEducator && !we.verifiedByEducator && (
                  <button
                    type="button"
                    onClick={() => void runAction(() => verifyWorkExposure(student.id, we.id), 'Work exposure verified.')}
                    className="px-2.5 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-[11px] rounded-lg cursor-pointer"
                  >
                    Verify Exposure Log
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
