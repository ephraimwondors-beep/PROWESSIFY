import React, { useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  FileWarning,
  HelpCircle,
  Layers,
  Lightbulb,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  approveGeneratedQuestion,
  askConceptFollowUp,
  createErrorJournalEntry,
  createFlashcard,
  createKnowledgeNote,
  generateConceptExplanation,
  generatePracticeQuestions,
  submitQuestionAttempt,
} from '../../lib/apiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  ConceptComplexity,
  ConceptExplanation,
  EvaluatedLearningTopic,
  GeneratedQuestion,
  GeneratedQuestionType,
  QuestionAttempt,
  QuestionDifficulty,
  StudentProfile,
} from '../../types/prowessify';

interface ConceptExplainerStudioProps {
  student: StudentProfile;
  topics: EvaluatedLearningTopic[];
  explanations: ConceptExplanation[];
  canEdit: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const ConceptExplainerStudio: React.FC<ConceptExplainerStudioProps> = ({
  student,
  topics,
  explanations,
  canEdit,
  onRefresh,
  onSuccess,
  onError,
}) => {
  const [subject, setSubject] = useState(topics[0]?.subject || 'Mathematics');
  const [topicKey, setTopicKey] = useState(topics[0]?.topicKey || '');
  const [concept, setConcept] = useState('');
  const [complexity, setComplexity] = useState<ConceptComplexity>('intuitive');
  const [selectedId, setSelectedId] = useState<string>(explanations[0]?.id || '');
  const [viewLayer, setViewLayer] = useState<'intuitive' | 'steps' | 'advanced' | 'analogy'>('intuitive');
  const [followUpInput, setFollowUpInput] = useState('');
  const [busy, setBusy] = useState(false);

  const activeExplanation =
    explanations.find((e) => e.id === selectedId) || explanations[0] || null;

  const consentGranted =
    student.parentalConsentVerified || student.consentStatus === 'granted';

  const handleGenerate = async (priorExplanationId?: string) => {
    const targetConcept = priorExplanationId && activeExplanation
      ? activeExplanation.concept
      : concept.trim();
    const targetSubject = priorExplanationId && activeExplanation
      ? activeExplanation.subject
      : subject.trim() || 'General Studies';
    const targetTopicKey = priorExplanationId && activeExplanation
      ? activeExplanation.topicKey
      : topicKey || undefined;
    if (!targetConcept) return;

    setBusy(true);
    try {
      const res = await generateConceptExplanation(student.id, {
        concept: targetConcept,
        subject: targetSubject,
        complexityLevel: complexity,
        topicKey: targetTopicKey,
        priorExplanationId,
      });
      setSelectedId(res.explanation.id);
      if (!priorExplanationId) setConcept('');
      await onRefresh();
      hapticSuccess();
      onSuccess(
        priorExplanationId
          ? `Generated alternative angle (Attempt #${res.explanation.attemptNumber}).`
          : `Explained "${res.explanation.concept}" across 4 learning layers.`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to generate concept explanation.');
    } finally {
      setBusy(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExplanation || !followUpInput.trim()) return;
    setBusy(true);
    try {
      await askConceptFollowUp(student.id, activeExplanation.id, followUpInput.trim());
      setFollowUpInput('');
      await onRefresh();
      hapticSuccess();
      onSuccess('Saved follow-up answer to this concept guide.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to answer follow-up question.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToLibrary = async (exp: ConceptExplanation) => {
    setBusy(true);
    try {
      const stepsMarkdown = exp.stepByStepBreakdown
        .map((step, i) => `${i + 1}. ${step}`)
        .join('\n');
      await createKnowledgeNote(student.id, {
        title: `${exp.concept} (${exp.subject})`,
        subject: exp.subject,
        curriculum: exp.curriculum,
        summary: exp.intuitiveExplanation.slice(0, 220),
        contentMarkdown: `## Intuitive Idea\n${exp.intuitiveExplanation}\n\n## Step-by-Step Breakdown\n${stepsMarkdown}\n\n## Visual Analogy\n${exp.visualAnalogy}\n\n## Deeper Formal View\n${exp.advancedTreatment}`,
        tags: ['concept-explainer', exp.complexityLevel],
      });
      await onRefresh();
      hapticSuccess();
      onSuccess(`Saved "${exp.concept}" to Personal Knowledge Library.`);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save concept to Knowledge Library.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 pf-card p-6 space-y-4 h-fit">
          <div>
            <h3 className="text-base font-semibold text-[var(--pf-ink)]">
              Interactive Concept Explainer
            </h3>
            <p className="text-xs text-[var(--pf-muted)] mt-1">
              Request an explanation at your preferred depth. If one mental model does not click, request a completely fresh analogy.
            </p>
          </div>

          {!consentGranted && (
            <div className="p-3.5 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-warning)]">
              Parental or guardian AI consent is required before generating new explanations for this profile.
            </div>
          )}

          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleGenerate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Link to Curriculum Topic (Optional)
                </label>
                <select
                  value={topicKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    setTopicKey(key);
                    const found = topics.find((t) => t.topicKey === key);
                    if (found) {
                      setSubject(found.subject);
                      if (!concept.trim()) setConcept(found.title);
                    }
                  }}
                  className="w-full px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                >
                  <option value="">Custom Concept</option>
                  {topics.map((t) => (
                    <option key={t.topicKey} value={t.topicKey}>
                      {t.subject}: {t.title} ({t.classification})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Concept or Question
                </label>
                <input
                  type="text"
                  required
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="e.g., Why does completing the square find the vertex?"
                  className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--pf-ink)] mb-1.5">Depth Mode</p>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--pf-surface-subtle)] rounded-xl">
                  {(['intuitive', 'standard', 'advanced'] as ConceptComplexity[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setComplexity(lvl);
                      }}
                      className={`py-2 min-h-[38px] text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer ${
                        complexity === lvl
                          ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                          : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !consentGranted || !concept.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {busy ? 'Generating Multi-Layer Guide...' : 'Explain Concept'}
              </button>
            </form>
          )}

          {explanations.length > 0 && (
            <div className="pt-3 border-t border-[var(--pf-border)] space-y-2">
              <p className="text-xs font-semibold text-[var(--pf-muted)]">
                Saved Explanations ({explanations.length})
              </p>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {explanations.map((exp) => (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setSelectedId(exp.id);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      activeExplanation?.id === exp.id
                        ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]'
                        : 'bg-[var(--pf-surface-subtle)] border-transparent hover:border-[var(--pf-border-strong)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--pf-ink)] truncate">{exp.concept}</p>
                    <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                      {exp.subject} · {exp.complexityLevel} · Angle #{exp.attemptNumber}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {!activeExplanation ? (
            <div className="pf-card p-10 text-center space-y-2">
              <Lightbulb className="w-8 h-8 mx-auto text-[var(--pf-accent)]" />
              <h4 className="text-sm font-semibold text-[var(--pf-ink)]">No Concept Guides Yet</h4>
              <p className="text-xs text-[var(--pf-muted)] max-w-md mx-auto">
                Enter any challenging topic on the left to unlock an intuitive summary, step-by-step logic, a visual analogy, and deeper formal principles.
              </p>
            </div>
          ) : (
            <div className="pf-card p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--pf-muted)]">
                    {activeExplanation.subject} · {activeExplanation.curriculum} · Attempt #{activeExplanation.attemptNumber}
                  </p>
                  <h3 className="text-lg font-semibold text-[var(--pf-ink)] mt-0.5">
                    {activeExplanation.concept}
                  </h3>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || !consentGranted}
                      onClick={() => void handleGenerate(activeExplanation.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-[var(--pf-surface-subtle)] hover:border-[var(--pf-border-strong)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Still Confused? Explain Another Way
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveToLibrary(activeExplanation)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer disabled:opacity-50"
                    >
                      <BookMarked className="w-3.5 h-3.5" />
                      Save to Knowledge Library
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[var(--pf-surface-subtle)] rounded-xl">
                {[
                  { id: 'intuitive' as const, label: 'Intuitive Idea' },
                  { id: 'steps' as const, label: 'Step-by-Step' },
                  { id: 'analogy' as const, label: 'Visual Analogy' },
                  { id: 'advanced' as const, label: 'Formal Depth' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewLayer(tab.id)}
                    className={`py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      viewLayer === tab.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] text-sm text-[var(--pf-ink)] leading-relaxed">
                {viewLayer === 'intuitive' && <p>{activeExplanation.intuitiveExplanation}</p>}
                {viewLayer === 'analogy' && <p>{activeExplanation.visualAnalogy}</p>}
                {viewLayer === 'advanced' && <p>{activeExplanation.advancedTreatment}</p>}
                {viewLayer === 'steps' && (
                  <ol className="space-y-2.5 list-decimal pl-5">
                    {activeExplanation.stepByStepBreakdown.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                )}
              </div>

              {activeExplanation.followUpQuestion && activeExplanation.followUpAnswer && (
                <div className="p-4 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/20 space-y-1.5 text-xs">
                  <p className="font-semibold text-[var(--pf-ink)]">
                    Your Follow-Up: {activeExplanation.followUpQuestion}
                  </p>
                  <p className="text-[var(--pf-ink)] leading-relaxed">
                    {activeExplanation.followUpAnswer}
                  </p>
                </div>
              )}

              {canEdit && (
                <form onSubmit={handleFollowUp} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--pf-border)]">
                  <input
                    type="text"
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    placeholder="Ask a specific follow-up question about this concept..."
                    className="flex-1 px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={busy || !consentGranted || !followUpInput.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ask Follow-Up
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface QuestionGeneratorStudioProps {
  student: StudentProfile;
  topics: EvaluatedLearningTopic[];
  questions: GeneratedQuestion[];
  attempts: QuestionAttempt[];
  canEdit: boolean;
  isVerifiedEducator: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const QuestionGeneratorStudio: React.FC<QuestionGeneratorStudioProps> = ({
  student,
  topics,
  questions,
  attempts,
  canEdit,
  isVerifiedEducator,
  onRefresh,
  onSuccess,
  onError,
}) => {
  const [subject, setSubject] = useState(topics[0]?.subject || 'Mathematics');
  const [topicFocus, setTopicFocus] = useState(topics[0]?.title || 'Linear Equations');
  const [topicKey, setTopicKey] = useState(topics[0]?.topicKey || '');
  const [questionType, setQuestionType] = useState<GeneratedQuestionType>('multiple_choice');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('standard');
  const [quantity, setQuantity] = useState(2);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const consentGranted =
    student.parentalConsentVerified || student.consentStatus === 'granted';

  const handleGenerateQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !topicFocus.trim()) return;
    setBusy(true);
    try {
      const res = await generatePracticeQuestions(student.id, {
        subject: subject.trim(),
        topicFocus: topicFocus.trim(),
        topicKey: topicKey || undefined,
        questionType,
        difficulty,
        quantity,
      });
      await onRefresh();
      hapticSuccess();
      onSuccess(`Generated ${res.questions.length} AI practice question(s).`);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to generate practice questions.');
    } finally {
      setBusy(false);
    }
  };

  const handleAttempt = async (q: GeneratedQuestion) => {
    const draft = (answerDrafts[q.id] || '').trim();
    if (!draft) return;
    setBusy(true);
    try {
      const res = await submitQuestionAttempt(student.id, q.id, draft);
      await onRefresh();
      hapticSuccess();
      onSuccess(
        res.attempt.isCorrect
          ? `Nice work! Scored ${res.attempt.selfScorePct}% on practice check.`
          : `Answer recorded (${res.attempt.selfScorePct}% match). Review the explanation below.`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to submit practice answer.');
    } finally {
      setBusy(false);
    }
  };

  const handleEducatorApprove = async (q: GeneratedQuestion) => {
    setBusy(true);
    try {
      await approveGeneratedQuestion(student.id, q.id, !q.teacherApproved);
      await onRefresh();
      hapticSuccess();
      onSuccess(
        !q.teacherApproved
          ? 'Marked question as Educator Approved.'
          : 'Removed Educator Approved status.'
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to update question approval status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAsFlashcard = async (q: GeneratedQuestion) => {
    setBusy(true);
    try {
      await createFlashcard(student.id, {
        subject: q.subject,
        curriculum: q.curriculum,
        front: q.prompt,
        back: `${q.correctAnswer}\n\n${q.explanation}`,
        hint: q.markingCriteria[0] || '',
      });
      await onRefresh();
      hapticSuccess();
      onSuccess('Saved practice question as an SM-2 spaced repetition flashcard.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save question as flashcard.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogToErrorJournal = async (q: GeneratedQuestion, attempt?: QuestionAttempt) => {
    setBusy(true);
    try {
      await createErrorJournalEntry(student.id, {
        topicKey: q.topicKey,
        subject: q.subject,
        title: `Practice review: ${q.prompt.slice(0, 72)}`,
        category: 'conceptual',
        whatHappened: attempt
          ? `Answered "${attempt.studentAnswer}" instead of "${q.correctAnswer}".`
          : `Flagged question for conceptual review.`,
        correctionStrategy: q.explanation.slice(0, 400),
      });
      await onRefresh();
      hapticSuccess();
      onSuccess('Logged question to Error Analysis & Learning Journal.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to log question to Error Journal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 pf-card p-6 space-y-4 h-fit">
        <div>
          <h3 className="text-base font-semibold text-[var(--pf-ink)]">
            Intelligent Question Generator
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-1">
            Generate targeted curriculum practice items. Questions remain clearly labeled as AI-generated practice until reviewed by a verified educator.
          </p>
        </div>

        {!consentGranted && (
          <div className="p-3.5 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-warning)]">
            Parental consent is required before generating new AI practice questions.
          </div>
        )}

        {canEdit && (
          <form onSubmit={handleGenerateQuestions} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Target Learning Path Topic
              </label>
              <select
                value={topicKey}
                onChange={(e) => {
                  const key = e.target.value;
                  setTopicKey(key);
                  const found = topics.find((t) => t.topicKey === key);
                  if (found) {
                    setSubject(found.subject);
                    setTopicFocus(found.title);
                  }
                }}
                className="w-full px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              >
                <option value="">Custom Topic</option>
                {topics.map((t) => (
                  <option key={t.topicKey} value={t.topicKey}>
                    {t.subject}: {t.title} ({t.classification})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Topic Focus
              </label>
              <input
                type="text"
                required
                value={topicFocus}
                onChange={(e) => setTopicFocus(e.target.value)}
                className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Format
                </label>
                <select
                  value={questionType}
                  onChange={(e) => setQuestionType(e.target.value as GeneratedQuestionType)}
                  className="w-full px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                >
                  <option value="multiple_choice">Multiple Choice</option>
                  <option value="short_answer">Short Answer</option>
                  <option value="structured">Structured Problem</option>
                  <option value="numerical">Numerical</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty)}
                  className="w-full px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                >
                  <option value="foundational">Foundational</option>
                  <option value="standard">Standard</option>
                  <option value="challenging">Challenging</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                Number of Questions (1-4)
              </label>
              <input
                type="number"
                min={1}
                max={4}
                value={quantity}
                onChange={(e) => setQuantity(Math.min(4, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 min-h-[42px] text-sm font-mono tabular-nums bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={busy || !consentGranted}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
              {busy ? 'Generating Questions...' : 'Generate Practice Set'}
            </button>
          </form>
        )}
      </div>

      <div className="lg:col-span-8 space-y-4">
        {questions.length === 0 ? (
          <div className="pf-card p-10 text-center space-y-2">
            <HelpCircle className="w-8 h-8 mx-auto text-[var(--pf-accent)]" />
            <h4 className="text-sm font-semibold text-[var(--pf-ink)]">No Practice Questions Generated Yet</h4>
            <p className="text-xs text-[var(--pf-muted)] max-w-md mx-auto">
              Choose a curriculum topic and difficulty on the left to build interactive practice checks with step-by-step explanations.
            </p>
          </div>
        ) : (
          questions.map((q) => {
            const latestAttempt = attempts.find((a) => a.questionId === q.id);
            const draft = answerDrafts[q.id] ?? '';

            return (
              <div key={q.id} className="pf-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-xs text-[var(--pf-muted)]">
                    {q.subject} · {q.questionType.replace('_', ' ')} · {q.difficulty} ·{' '}
                    <span
                      className={
                        q.teacherApproved ? 'font-semibold text-[var(--pf-success)]' : 'font-semibold text-[var(--pf-warning)]'
                      }
                    >
                      {q.teacherApproved
                        ? 'Educator Approved'
                        : 'AI-Generated Practice (Unverified)'}
                    </span>
                  </p>
                  {isVerifiedEducator && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleEducatorApprove(q)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border cursor-pointer ${
                        q.teacherApproved
                          ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30 text-[var(--pf-success)]'
                          : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)] text-[var(--pf-ink)] hover:border-[var(--pf-accent)]'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {q.teacherApproved ? 'Approved' : 'Approve Question'}
                    </button>
                  )}
                </div>

                <p className="text-sm font-semibold text-[var(--pf-ink)] leading-relaxed">{q.prompt}</p>

                {q.questionType === 'multiple_choice' && q.options.length > 0 ? (
                  <div className="space-y-2">
                    {q.options.map((opt, idx) => (
                      <label
                        key={idx}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                          draft === opt
                            ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)] font-semibold text-[var(--pf-ink)]'
                            : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)] text-[var(--pf-ink)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={draft === opt}
                          disabled={!canEdit}
                          onChange={() =>
                            setAnswerDrafts((prev) => ({ ...prev, [q.id]: opt }))
                          }
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    disabled={!canEdit}
                    value={draft}
                    onChange={(e) =>
                      setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Write your working or answer..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy || !draft.trim()}
                      onClick={() => void handleAttempt(q)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Check Answer
                    </button>
                  )}
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveAsFlashcard(q)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-[var(--pf-surface-subtle)] hover:border-[var(--pf-border-strong)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Save as SM-2 Card
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleLogToErrorJournal(q, latestAttempt)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-[var(--pf-surface-subtle)] hover:border-[var(--pf-border-strong)] border border-[var(--pf-border)] text-[var(--pf-ink)] text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        <FileWarning className="w-3.5 h-3.5" />
                        Log to Error Journal
                      </button>
                    </div>
                  )}
                </div>

                {latestAttempt && (
                  <div
                    className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                      latestAttempt.isCorrect
                        ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-ink)]'
                        : 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-ink)]'
                    }`}
                  >
                    <p className="font-semibold">
                      {latestAttempt.isCorrect ? 'Correct' : 'Needs Review'} · Match{' '}
                      <span className="font-mono tabular-nums">{latestAttempt.selfScorePct}%</span>
                    </p>
                    <p>
                      <span className="font-semibold">Canonical Answer: </span>
                      {q.correctAnswer}
                    </p>
                    <p>{q.explanation}</p>
                    {q.markingCriteria.length > 0 && (
                      <ul className="list-disc pl-4 pt-1 text-[var(--pf-muted)]">
                        {q.markingCriteria.map((crit, idx) => (
                          <li key={idx}>{crit}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
