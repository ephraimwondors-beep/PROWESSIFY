import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  Brain,
  CheckCircle2,
  Compass,
  Download,
  FileWarning,
  HelpCircle,
  Layers,
  Lightbulb,
  Link2,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import {
  convertNoteToFlashcard,
  createErrorJournalEntry,
  createFlashcard,
  createKnowledgeNote,
  deleteErrorJournalEntry,
  deleteFlashcard,
  deleteKnowledgeNote,
  exportKnowledgeLibraryText,
  fetchLearningLabsBundle,
  fetchLearningStudiosBundle,
  reviewFlashcard,
  submitDiagnosticCheck,
  updateErrorJournalEntry,
  updateLearningPathTopic,
} from '../lib/apiClient';
import {
  ConceptExplainerStudio,
  QuestionGeneratorStudio,
} from './learning/ConceptAndQuestionStudio';
import { CriticalThinkingStudio, ProblemSolvingStudio } from './learning/ReasoningStudios';
import type {
  ConfidenceLevel,
  DiagnosticAttempt,
  ErrorCategory,
  EvaluatedLearningTopic,
  KnowledgeNote,
  LearningLabsBundle,
  LearningStudiosBundle,
  ReviewRating,
  StudentProfile,
  TopicMasteryClassification,
} from '../types/prowessify';

type SubLab = 'path' | 'explainer' | 'questions' | 'flashcards' | 'library' | 'diagnostics';
type DiagnosticsMode = 'calibration' | 'critical' | 'problem';

interface LearningLabsPanelProps {
  student: StudentProfile;
  canEdit: boolean;
  isVerifiedEducator: boolean;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const CLASSIFICATION_STYLES: Record<TopicMasteryClassification, string> = {
  Strong: 'bg-[var(--pf-success-soft)] text-[var(--pf-success)] border-[var(--pf-success)]/25',
  'Needs Practice': 'bg-[var(--pf-warning-soft)] text-[var(--pf-warning)] border-[var(--pf-warning)]/25',
  'Confirmed Prerequisite Gap': 'bg-[var(--pf-danger-soft)] text-[var(--pf-danger)] border-[var(--pf-danger)]/25',
  'Possible Gap': 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] border-[var(--pf-accent)]/25',
  'Insufficient Evidence': 'bg-[var(--pf-surface-subtle)] text-[var(--pf-muted)] border-[var(--pf-border)]',
};

const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
  conceptual: 'Conceptual Misunderstanding',
  calculation: 'Calculation Slip',
  misread: 'Misread Prompt / Constraint',
  incomplete_reasoning: 'Incomplete Reasoning',
};

export const LearningLabsPanel: React.FC<LearningLabsPanelProps> = ({
  student,
  canEdit,
  isVerifiedEducator,
  onSuccess,
  onError,
}) => {
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [subLab, setSubLab] = useState<SubLab>('path');
  const [diagMode, setDiagMode] = useState<DiagnosticsMode>('calibration');
  const [bundle, setBundle] = useState<LearningLabsBundle | null>(null);
  const [studiosBundle, setStudiosBundle] = useState<LearningStudiosBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Educator note draft per topic
  const [educatorNoteDrafts, setEducatorNoteDrafts] = useState<Record<string, string>>({});

  // Flashcard state
  const [cardSubject, setCardSubject] = useState('Mathematics');
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [cardHint, setCardHint] = useState('');
  const [showBack, setShowBack] = useState(false);
  const [studyAllCards, setStudyAllCards] = useState(false);

  // Knowledge Library state
  const [noteSearch, setNoteSearch] = useState('');
  const [noteTagFilter, setNoteTagFilter] = useState('ALL');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteSubject, setNoteSubject] = useState('Biology');
  const [noteSummary, setNoteSummary] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteLinks, setNoteLinks] = useState<string[]>([]);

  // Diagnostics + Calibration + Error Journal state
  const [activeDiagTopicKey, setActiveDiagTopicKey] = useState<string>('');
  const [diagConfidence, setDiagConfidence] = useState<ConfidenceLevel>('medium');
  const [diagChoice, setDiagChoice] = useState<number | null>(null);
  const [lastAttemptFeedback, setLastAttemptFeedback] = useState<DiagnosticAttempt | null>(null);

  const [errSubject, setErrSubject] = useState('Mathematics');
  const [errTitle, setErrTitle] = useState('');
  const [errCategory, setErrCategory] = useState<ErrorCategory>('conceptual');
  const [errWhatHappened, setErrWhatHappened] = useState('');
  const [errRootCause, setErrRootCause] = useState('');
  const [errStrategy, setErrStrategy] = useState('');

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const [data, studios] = await Promise.all([
        fetchLearningLabsBundle(student.id),
        fetchLearningStudiosBundle(student.id),
      ]);
      setBundle(data);
      setStudiosBundle(studios);
      const drafts: Record<string, string> = {};
      for (const topic of data.learningPath.topics) {
        drafts[topic.topicKey] = topic.educatorNote || '';
      }
      setEducatorNoteDrafts(drafts);
      if (data.learningPath.topics.length > 0) {
        setActiveDiagTopicKey((prev) =>
          prev && data.learningPath.topics.some((t) => t.topicKey === prev)
            ? prev
            : data.learningPath.recommendedNext[0]?.topicKey || data.learningPath.topics[0].topicKey
        );
      }
      if (data.notes.length > 0) {
        setSelectedNoteId((prev) =>
          prev && data.notes.some((n) => n.id === prev) ? prev : data.notes[0].id
        );
      }
    } catch (err) {
      onErrorRef.current(err, 'Unable to load Learning Labs data.');
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  if (loading && !bundle) {
    return (
      <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
        Loading Adaptive Path, SM-2 Flashcards, Knowledge Library &amp; Diagnostics...
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="pf-card p-10 text-center space-y-3">
        <p className="text-sm text-[var(--pf-muted)]">Unable to load Learning Labs.</p>
        <button
          type="button"
          onClick={() => void loadBundle()}
          className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const {
    learningPath,
    cards,
    retentionAnalytics,
    notes,
    diagnosticAttempts,
    calibrationSummary,
    errorJournal,
    errorPatterns,
  } = bundle;

  const nowIsoStr = new Date().toISOString();
  const dueCards = cards.filter((c) => c.nextReviewAt <= nowIsoStr);
  const reviewQueue = studyAllCards && dueCards.length === 0 ? cards : dueCards;
  const activeReviewCard = reviewQueue[0] ?? null;

  const activeDiagTopic: EvaluatedLearningTopic | undefined =
    learningPath.topics.find((t) => t.topicKey === activeDiagTopicKey) ||
    learningPath.topics[0];

  const allNoteTags = Array.from(new Set(notes.flatMap((n) => n.tags))).sort();
  const filteredNotes = notes.filter((n) => {
    const q = noteSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.subject.toLowerCase().includes(q) ||
      n.contentMarkdown.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q));
    const matchesTag = noteTagFilter === 'ALL' || n.tags.includes(noteTagFilter);
    return matchesSearch && matchesTag;
  });
  const selectedNote: KnowledgeNote | undefined =
    filteredNotes.find((n) => n.id === selectedNoteId) || filteredNotes[0];

  const handleTogglePinTopic = async (topic: EvaluatedLearningTopic) => {
    setBusy(true);
    try {
      await updateLearningPathTopic(student.id, topic.topicKey, {
        studentPinned: !topic.studentPinned,
        priorityRank: !topic.studentPinned ? 10 : 50,
      });
      await loadBundle();
      hapticSuccess();
      onSuccess(
        !topic.studentPinned
          ? `Pinned "${topic.title}" to top of your Adaptive Path.`
          : `Unpinned "${topic.title}".`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to update topic priority.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEducatorNote = async (topicKey: string) => {
    setBusy(true);
    try {
      await updateLearningPathTopic(student.id, topicKey, {
        educatorNote: educatorNoteDrafts[topicKey] || '',
      });
      await loadBundle();
      hapticSuccess();
      onSuccess('Saved educator guidance note on learning pathway topic.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to save educator note.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardFront.trim() || !cardBack.trim()) return;
    setBusy(true);
    try {
      await createFlashcard(student.id, {
        subject: cardSubject,
        curriculum: student.curriculum,
        front: cardFront,
        back: cardBack,
        hint: cardHint,
      });
      setCardFront('');
      setCardBack('');
      setCardHint('');
      await loadBundle();
      hapticSuccess();
      onSuccess('Added spaced repetition flashcard to due review queue.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to create flashcard.');
    } finally {
      setBusy(false);
    }
  };

  const handleRateCard = async (rating: ReviewRating) => {
    if (!activeReviewCard) return;
    setBusy(true);
    try {
      const res = await reviewFlashcard(student.id, activeReviewCard.id, rating);
      setShowBack(false);
      await loadBundle();
      hapticSuccess();
      onSuccess(
        `Scheduled next review in ${res.card.intervalDays} day(s) (Ease ${res.card.easeFactor.toFixed(2)}).`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to record flashcard rating.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    setBusy(true);
    try {
      const tags = noteTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await createKnowledgeNote(student.id, {
        title: noteTitle,
        subject: noteSubject,
        curriculum: student.curriculum,
        summary: noteSummary,
        contentMarkdown: noteContent,
        tags,
        linkedNoteIds: noteLinks,
      });
      setNoteTitle('');
      setNoteSummary('');
      setNoteContent('');
      setNoteTags('');
      setNoteLinks([]);
      setSelectedNoteId(res.note.id);
      await loadBundle();
      hapticSuccess();
      onSuccess('Saved note to Personal Knowledge Library.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to create knowledge note.');
    } finally {
      setBusy(false);
    }
  };

  const handleNoteToFlashcard = async (note: KnowledgeNote) => {
    setBusy(true);
    try {
      await convertNoteToFlashcard(student.id, note.id);
      await loadBundle();
      hapticSuccess();
      onSuccess(`Converted "${note.title}" into an SM-2 flashcard.`);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to convert note to flashcard.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportLibrary = async (format: 'json' | 'markdown') => {
    try {
      const text = await exportKnowledgeLibraryText(student.id, format);
      const blob = new Blob([text], {
        type: format === 'json' ? 'application/json' : 'text/markdown;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `knowledge-library-${student.id}.${format === 'json' ? 'json' : 'md'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      hapticSuccess();
      onSuccess(`Exported Personal Knowledge Library (${format.toUpperCase()}).`);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to export library.');
    }
  };

  const handleSubmitDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDiagTopic || diagChoice === null) return;
    setBusy(true);
    try {
      const res = await submitDiagnosticCheck(student.id, activeDiagTopic.topicKey, {
        selectedOptionIndex: diagChoice,
        confidenceLevel: diagConfidence,
      });
      setLastAttemptFeedback(res.attempt);
      setDiagChoice(null);
      await loadBundle();
      hapticSuccess();
      onSuccess(
        res.attempt.isCorrect
          ? `Diagnostic passed (${res.attempt.calibrationBucket}).`
          : `Diagnostic logged (${res.attempt.calibrationBucket}) — adaptive path updated.`
      );
    } catch (err) {
      hapticError();
      onError(err, 'Unable to submit diagnostic check.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateErrorEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errTitle.trim() || !errWhatHappened.trim() || !errStrategy.trim()) return;
    setBusy(true);
    try {
      await createErrorJournalEntry(student.id, {
        subject: errSubject,
        title: errTitle,
        category: errCategory,
        whatHappened: errWhatHappened,
        rootCause: errRootCause,
        correctionStrategy: errStrategy,
      });
      setErrTitle('');
      setErrWhatHappened('');
      setErrRootCause('');
      setErrStrategy('');
      await loadBundle();
      hapticSuccess();
      onSuccess('Logged reflection to Error Analysis & Learning Journal.');
    } catch (err) {
      hapticError();
      onError(err, 'Unable to log error entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="pf-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--pf-accent)]">
            Phase 1 · Learning Intelligence
          </p>
          <h2 className="text-lg font-bold text-[var(--pf-ink)]">
            Adaptive Learning Labs &amp; Personal Knowledge System
          </h2>
          <p className="text-xs text-[var(--pf-muted)]">
            Understand what you know, surface prerequisite gaps early, retain concepts with SM-2 spacing, and turn errors into durable mastery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-2xl">
          {[
            { id: 'path' as SubLab, label: 'Adaptive Path & Gaps', icon: Compass },
            {
              id: 'explainer' as SubLab,
              label: `Concept Explainer (${studiosBundle?.explanations.length ?? 0})`,
              icon: Lightbulb,
            },
            {
              id: 'questions' as SubLab,
              label: `Practice Questions (${studiosBundle?.questions.length ?? 0})`,
              icon: HelpCircle,
            },
            {
              id: 'flashcards' as SubLab,
              label: `Spaced Review (${dueCards.length} due)`,
              icon: Layers,
            },
            { id: 'library' as SubLab, label: `Knowledge Library (${notes.length})`, icon: BookMarked },
            { id: 'diagnostics' as SubLab, label: 'Diagnostics & Reasoning', icon: Brain },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  hapticNav();
                  setSubLab(item.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                  subLab === item.id
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-LAB: F04 INTERACTIVE CONCEPT EXPLAINER */}
      {subLab === 'explainer' && studiosBundle && (
        <ConceptExplainerStudio
          student={student}
          topics={learningPath.topics}
          explanations={studiosBundle.explanations}
          canEdit={canEdit}
          onRefresh={loadBundle}
          onSuccess={onSuccess}
          onError={onError}
        />
      )}

      {/* SUB-LAB: F05 INTELLIGENT QUESTION GENERATOR */}
      {subLab === 'questions' && studiosBundle && (
        <QuestionGeneratorStudio
          student={student}
          topics={learningPath.topics}
          questions={studiosBundle.questions}
          attempts={studiosBundle.questionAttempts}
          canEdit={canEdit}
          isVerifiedEducator={isVerifiedEducator}
          onRefresh={loadBundle}
          onSuccess={onSuccess}
          onError={onError}
        />
      )}

      {/* SUB-LAB 1: ADAPTIVE PATH & PREREQUISITE GAP ENGINE */}
      {subLab === 'path' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="pf-card p-4">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Strong Mastery</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-1">
                {learningPath.summary.strongCount}
              </p>
            </div>
            <div className="pf-card p-4">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Needs Practice</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-warning)] mt-1">
                {learningPath.summary.needsPracticeCount}
              </p>
            </div>
            <div className="pf-card p-4">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Confirmed Gaps</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-danger)] mt-1">
                {learningPath.summary.confirmedGapCount}
              </p>
            </div>
            <div className="pf-card p-4">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Possible Gaps</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-1">
                {learningPath.summary.possibleGapCount}
              </p>
            </div>
            <div className="pf-card p-4 col-span-2 md:col-span-1">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Unverified Topics</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-muted)] mt-1">
                {learningPath.summary.insufficientEvidenceCount}
              </p>
            </div>
          </div>

          {learningPath.recommendedNext.length > 0 && (
            <div className="pf-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Recommended Next Focus (Explained)
                  </h3>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Ordered by confirmed foundational prerequisites first, then learner-pinned goals.
                  </p>
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {learningPath.recommendedNext.map((topic) => (
                  <div
                    key={topic.topicKey}
                    className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold text-[var(--pf-muted)]">
                          {topic.subject} · {topic.gradeBand} · ~{topic.estimatedMinutes} min
                        </p>
                        <h4 className="text-sm font-bold text-[var(--pf-ink)] mt-0.5">{topic.title}</h4>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-md border shrink-0 ${CLASSIFICATION_STYLES[topic.classification]}`}
                      >
                        {topic.classification}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--pf-ink)]/85 leading-relaxed">
                      <span className="font-semibold text-[var(--pf-accent)]">Why next: </span>
                      {topic.recommendationReason}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDiagTopicKey(topic.topicKey);
                          setDiagChoice(null);
                          setLastAttemptFeedback(null);
                          setSubLab('diagnostics');
                          hapticNav();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                      >
                        Run 1-Min Diagnostic
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTogglePinTopic(topic)}
                          className={`inline-flex items-center gap-1 px-3 py-2 min-h-[40px] text-xs font-semibold rounded-xl border cursor-pointer ${
                            topic.studentPinned
                              ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30 text-[var(--pf-success)]'
                              : 'bg-[var(--pf-surface)] border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-surface-subtle)]'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                          {topic.studentPinned ? 'Pinned Priority' : 'Pin Priority'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full Prerequisite Concept Map */}
          <div className="pf-card p-6 space-y-4">
            <h3 className="text-base font-bold text-[var(--pf-ink)]">
              Full Curriculum Dependency &amp; Mastery Sequence
            </h3>
            <div className="space-y-3">
              {learningPath.topics.map((topic) => (
                <div
                  key={topic.topicKey}
                  className="p-4 rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--pf-muted)]">
                        <span className="font-mono font-semibold text-[var(--pf-accent)]">
                          Stage {topic.orderIndex}
                        </span>
                        <span>·</span>
                        <span>{topic.subject}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {topic.evidenceCount > 0
                            ? `${topic.masteryScore}% mastery (${topic.evidenceCount} signal${topic.evidenceCount === 1 ? '' : 's'})`
                            : 'No direct evidence yet'}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-[var(--pf-ink)] mt-0.5">{topic.title}</h4>
                    </div>
                    <span
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border self-start sm:self-center ${CLASSIFICATION_STYLES[topic.classification]}`}
                    >
                      {topic.classification}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--pf-muted)]">{topic.summary}</p>

                  {topic.prerequisiteKeys.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--pf-ink)]">Prerequisites:</span>
                      {topic.prerequisiteKeys.map((pk) => {
                        const match = learningPath.topics.find((x) => x.topicKey === pk);
                        if (!match) return null;
                        return (
                          <span
                            key={pk}
                            className="px-2 py-0.5 rounded-md bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[11px] font-medium text-[var(--pf-ink)]"
                          >
                            {match.title} ({match.classification})
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {topic.educatorNote && !isVerifiedEducator && (
                    <div className="p-3 rounded-xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 text-xs text-[var(--pf-ink)]">
                      <span className="font-bold text-[var(--pf-accent)]">Educator Guidance: </span>
                      {topic.educatorNote}
                    </div>
                  )}

                  {isVerifiedEducator && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={educatorNoteDrafts[topic.topicKey] ?? ''}
                        onChange={(e) =>
                          setEducatorNoteDrafts((prev) => ({
                            ...prev,
                            [topic.topicKey]: e.target.value,
                          }))
                        }
                        placeholder="Add verified educator recommendation or adjustment note..."
                        className="flex-1 px-3 py-2 min-h-[40px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEducatorNote(topic.topicKey)}
                        className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer shrink-0"
                      >
                        Save Educator Note
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-LAB 2: SPACED REPETITION SM-2 */}
      {subLab === 'flashcards' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Due Now</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-danger)] mt-1">
                {retentionAnalytics.dueNowCount}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Long-Term Retention</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-1">
                {retentionAnalytics.totalReviews > 0 ? `${retentionAnalytics.retentionRatePct}%` : '—'}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Mastered Cards (14d+)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-1">
                {retentionAnalytics.masteredCount}/{retentionAnalytics.totalCards}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Average SM-2 Ease</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                {retentionAnalytics.averageEaseFactor.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Active Recall Session */}
            <div className="lg:col-span-7 pf-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">Active Recall Review Session</h3>
                {cards.length > 0 && dueCards.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setStudyAllCards((v) => !v)}
                    className="text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                  >
                    {studyAllCards ? 'Show Due Only' : 'Practice Deck Ahead of Schedule'}
                  </button>
                )}
              </div>

              {!activeReviewCard ? (
                <div className="p-8 rounded-2xl bg-[var(--pf-surface-subtle)] text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[var(--pf-success)] mx-auto" />
                  <p className="text-sm font-bold text-[var(--pf-ink)]">
                    {cards.length === 0
                      ? 'No revision cards created yet.'
                      : 'All due SM-2 reviews caught up!'}
                  </p>
                  <p className="text-xs text-[var(--pf-muted)]">
                    Create a flashcard on the right or convert any note in your Knowledge Library with 1 click.
                  </p>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4">
                  <div className="flex items-center justify-between text-xs text-[var(--pf-muted)]">
                    <span className="font-semibold text-[var(--pf-accent)]">{activeReviewCard.subject}</span>
                    <span className="font-mono tabular-nums">
                      Interval {activeReviewCard.intervalDays}d · Ease {activeReviewCard.easeFactor.toFixed(2)} · Reps {activeReviewCard.repetitions}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-wider font-semibold text-[var(--pf-muted)]">
                      Prompt
                    </p>
                    <p className="text-base font-bold text-[var(--pf-ink)] whitespace-pre-wrap">
                      {activeReviewCard.front}
                    </p>
                    {activeReviewCard.hint && !showBack && (
                      <p className="text-xs text-[var(--pf-muted)]">Hint: {activeReviewCard.hint}</p>
                    )}
                  </div>

                  {!showBack ? (
                    <button
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setShowBack(true);
                      }}
                      className="w-full py-3 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-bold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                    >
                      Reveal Answer &amp; Rate Recall
                    </button>
                  ) : (
                    <div className="space-y-4 pt-3 border-t border-[var(--pf-border)]">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider font-semibold text-[var(--pf-success)]">
                          Answer
                        </p>
                        <p className="text-sm text-[var(--pf-ink)] mt-1 whitespace-pre-wrap">
                          {activeReviewCard.back}
                        </p>
                      </div>
                      {canEdit && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRateCard('impossible')}
                            className="px-3 py-2.5 min-h-[44px] text-xs font-bold rounded-xl bg-[var(--pf-danger-soft)] text-[var(--pf-danger)] hover:opacity-90 cursor-pointer"
                          >
                            Impossible (Reset)
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRateCard('difficult')}
                            className="px-3 py-2.5 min-h-[44px] text-xs font-bold rounded-xl bg-[var(--pf-warning-soft)] text-[var(--pf-warning)] hover:opacity-90 cursor-pointer"
                          >
                            Difficult
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRateCard('good')}
                            className="px-3 py-2.5 min-h-[44px] text-xs font-bold rounded-xl bg-[var(--pf-success-soft)] text-[var(--pf-success)] hover:opacity-90 cursor-pointer"
                          >
                            Good
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRateCard('easy')}
                            className="px-3 py-2.5 min-h-[44px] text-xs font-bold rounded-xl bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                          >
                            Easy
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {cards.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--pf-muted)]">
                    Deck Schedule ({cards.length})
                  </h4>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {cards.map((card) => (
                      <div
                        key={card.id}
                        className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--pf-ink)] truncate">{card.front}</p>
                          <p className="text-[11px] text-[var(--pf-muted)] font-mono tabular-nums">
                            {card.subject} · Next:{' '}
                            {card.nextReviewAt <= nowIsoStr
                              ? 'Due Now'
                              : new Date(card.nextReviewAt).toLocaleDateString()}{' '}
                            · Interval {card.intervalDays}d
                          </p>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteFlashcard(student.id, card.id);
                                await loadBundle();
                              } catch (err) {
                                onError(err, 'Unable to delete card.');
                              }
                            }}
                            aria-label="Delete flashcard"
                            className="p-2 text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* New Flashcard Composer */}
            {canEdit && (
              <form onSubmit={handleCreateCard} className="lg:col-span-5 pf-card p-6 space-y-3 h-fit">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">Add Revision Card</h3>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={cardSubject}
                    onChange={(e) => setCardSubject(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    Question / Prompt (Front)
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={cardFront}
                    onChange={(e) => setCardFront(e.target.value)}
                    placeholder="e.g., State the formula for work done and its SI unit."
                    className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    Answer / Explanation (Back)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={cardBack}
                    onChange={(e) => setCardBack(e.target.value)}
                    placeholder="Work = Force × displacement (cos θ), measured in Joules (N·m)."
                    className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    Optional Memory Cue
                  </label>
                  <input
                    type="text"
                    value={cardHint}
                    onChange={(e) => setCardHint(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-bold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Flashcard
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SUB-LAB 3: PERSONAL KNOWLEDGE LIBRARY */}
      {subLab === 'library' && (
        <div className="space-y-6">
          <div className="pf-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[var(--pf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Search notes, formulas, concepts, or tags..."
                  className="w-full pl-9 pr-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                />
              </div>
              <select
                value={noteTagFilter}
                onChange={(e) => setNoteTagFilter(e.target.value)}
                className="px-3 py-2 min-h-[42px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
              >
                <option value="ALL">All Tags</option>
                {allNoteTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportLibrary('markdown')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                Export Markdown
              </button>
              <button
                type="button"
                onClick={() => void handleExportLibrary('json')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl hover:bg-[var(--pf-surface-subtle)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[var(--pf-success)]" />
                Export JSON
              </button>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Note List + Connected Relationship View */}
            <div className="lg:col-span-7 space-y-4">
              <div className="pf-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--pf-ink)]">
                  Saved Concept Notes ({filteredNotes.length})
                </h3>
                {filteredNotes.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)] py-6 text-center">
                    No matching knowledge notes yet. Add explanations, formulas, or research summaries on the right.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                    {filteredNotes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          hapticSelection();
                          setSelectedNoteId(n.id);
                        }}
                        className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          selectedNote?.id === n.id
                            ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                            : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:opacity-90'
                        }`}
                      >
                        <p className="text-xs font-bold truncate">{n.title}</p>
                        <p
                          className={`text-[11px] mt-0.5 truncate ${
                            selectedNote?.id === n.id ? 'opacity-80' : 'text-[var(--pf-muted)]'
                          }`}
                        >
                          {n.subject} · {n.linkedNoteIds.length} link(s)
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedNote && (
                <div className="pf-card p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--pf-accent)]">
                        {selectedNote.subject} · {selectedNote.curriculum}
                      </p>
                      <h3 className="text-lg font-bold text-[var(--pf-ink)]">{selectedNote.title}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleNoteToFlashcard(selectedNote)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          1-Click Flashcard
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteKnowledgeNote(student.id, selectedNote.id);
                              await loadBundle();
                              onSuccess('Deleted note from Personal Knowledge Library.');
                            } catch (err) {
                              onError(err, 'Unable to delete note.');
                            }
                          }}
                          className="p-2 min-h-[40px] text-[var(--pf-muted)] hover:text-[var(--pf-danger)] cursor-pointer"
                          aria-label="Delete knowledge note"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedNote.summary && (
                    <p className="text-xs font-medium text-[var(--pf-muted)] p-3 rounded-xl bg-[var(--pf-surface-subtle)]">
                      {selectedNote.summary}
                    </p>
                  )}

                  <div className="text-sm text-[var(--pf-ink)] whitespace-pre-wrap leading-relaxed">
                    {selectedNote.contentMarkdown}
                  </div>

                  {selectedNote.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--pf-muted)]">
                      {selectedNote.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-md bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Bidirectional Concept Connections */}
                  <div className="pt-3 border-t border-[var(--pf-border)] space-y-2">
                    <p className="text-xs font-bold text-[var(--pf-ink)] inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                      Connected Concepts ({selectedNote.linkedNoteIds.length})
                    </p>
                    {selectedNote.linkedNoteIds.length === 0 ? (
                      <p className="text-xs text-[var(--pf-muted)]">
                        No concept links attached yet. Connect related topics when creating notes.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {selectedNote.linkedNoteIds.map((linkedId) => {
                          const target = notes.find((n) => n.id === linkedId);
                          if (!target) return null;
                          return (
                            <button
                              key={linkedId}
                              type="button"
                              onClick={() => setSelectedNoteId(target.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] hover:opacity-90 cursor-pointer"
                            >
                              <Link2 className="w-3 h-3" />
                              {target.title}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* New Knowledge Note Composer */}
            {canEdit && (
              <form onSubmit={handleCreateNote} className="lg:col-span-5 pf-card p-6 space-y-3 h-fit">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">Save New Knowledge Entry</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Title</label>
                    <input
                      type="text"
                      required
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="e.g., Osmosis vs Active Transport"
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">Subject</label>
                    <input
                      type="text"
                      required
                      value={noteSubject}
                      onChange={(e) => setNoteSubject(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    One-Line Takeaway (used for 1-click Flashcards)
                  </label>
                  <input
                    type="text"
                    value={noteSummary}
                    onChange={(e) => setNoteSummary(e.target.value)}
                    placeholder="Concise formula, definition, or core mechanism"
                    className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    Detailed Notes / Markdown
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Write explanations, worked steps, diagrams notes, or source URLs..."
                    className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={noteTags}
                    onChange={(e) => setNoteTags(e.target.value)}
                    placeholder="cells, membranes, term-2"
                    className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                  />
                </div>
                {notes.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--pf-ink)]">
                      Link to Existing Concepts
                    </label>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-xl bg-[var(--pf-surface-subtle)]">
                      {notes.map((n) => {
                        const checked = noteLinks.includes(n.id);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() =>
                              setNoteLinks((prev) =>
                                checked ? prev.filter((id) => id !== n.id) : [...prev, n.id]
                              )
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                              checked
                                ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                                : 'bg-[var(--pf-surface)] text-[var(--pf-ink)] border-[var(--pf-border)]'
                            }`}
                          >
                            {checked ? 'Linked: ' : '+ '}
                            {n.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-bold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Save Note to Library
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SUB-LAB 4: DIAGNOSTICS, CALIBRATION, CRITICAL THINKING, PROBLEM-SOLVING & ERROR JOURNAL */}
      {subLab === 'diagnostics' && (
        <div className="space-y-6">
          <div className="pf-card p-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[var(--pf-muted)] px-2">
              Assessment &amp; Reasoning Studios
            </p>
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] rounded-xl">
              {[
                {
                  id: 'calibration' as DiagnosticsMode,
                  label: 'Diagnostics & Error Journal',
                  icon: Brain,
                },
                {
                  id: 'critical' as DiagnosticsMode,
                  label: `Critical Thinking (${studiosBundle?.criticalSubmissions.length ?? 0})`,
                  icon: Scale,
                },
                {
                  id: 'problem' as DiagnosticsMode,
                  label: `Problem-Solving Studio (${studiosBundle?.problemSubmissions.length ?? 0})`,
                  icon: Wrench,
                },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      hapticSelection();
                      setDiagMode(m.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      diagMode === m.id
                        ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                        : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {diagMode === 'critical' && studiosBundle && (
            <CriticalThinkingStudio
              student={student}
              scenarios={studiosBundle.criticalScenarios}
              submissions={studiosBundle.criticalSubmissions}
              canEdit={canEdit}
              isVerifiedEducator={isVerifiedEducator}
              onRefresh={loadBundle}
              onSuccess={onSuccess}
              onError={onError}
            />
          )}

          {diagMode === 'problem' && studiosBundle && (
            <ProblemSolvingStudio
              student={student}
              scenarios={studiosBundle.problemScenarios}
              submissions={studiosBundle.problemSubmissions}
              canEdit={canEdit}
              isVerifiedEducator={isVerifiedEducator}
              onRefresh={loadBundle}
              onSuccess={onSuccess}
              onError={onError}
            />
          )}

          {diagMode === 'calibration' && (
            <>
              {/* Calibration KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="pf-card p-5">
                  <p className="text-xs text-[var(--pf-muted)]">Diagnostic Checks</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-1">
                    {calibrationSummary.totalAttempts}
                  </p>
                </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Calibration Accuracy</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-1">
                {calibrationSummary.totalAttempts > 0
                  ? `${calibrationSummary.calibrationScorePct}%`
                  : '—'}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Overconfident Misses</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-danger)] mt-1">
                {calibrationSummary.overconfidentCount}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Underconfident Wins</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-1">
                {calibrationSummary.underconfidentCount}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Diagnostic + Confidence Calibration Card */}
            <form
              onSubmit={handleSubmitDiagnostic}
              className="lg:col-span-6 pf-card p-6 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[var(--pf-ink)]">
                  Topic Diagnostic &amp; Confidence Calibration
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setLastAttemptFeedback(null);
                    setDiagChoice(null);
                  }}
                  className="text-xs text-[var(--pf-muted)] hover:text-[var(--pf-ink)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <p className="text-xs text-[var(--pf-muted)]">
                Diagnostics check existing understanding and help calibrate how accurately you judge your readiness. They are never a judgment of potential.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                  Select Curriculum Topic
                </label>
                <select
                  value={activeDiagTopic?.topicKey || ''}
                  onChange={(e) => {
                    setActiveDiagTopicKey(e.target.value);
                    setDiagChoice(null);
                    setLastAttemptFeedback(null);
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                >
                  {learningPath.topics.map((t) => (
                    <option key={t.topicKey} value={t.topicKey}>
                      {t.subject}: {t.title} ({t.classification})
                    </option>
                  ))}
                </select>
              </div>

              {activeDiagTopic && (
                <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] space-y-3">
                  <p className="text-sm font-bold text-[var(--pf-ink)]">
                    {activeDiagTopic.diagnosticPrompt}
                  </p>
                  <div className="space-y-2">
                    {activeDiagTopic.diagnosticOptions.map((opt, idx) => (
                      <label
                        key={idx}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                          diagChoice === idx
                            ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)] font-semibold text-[var(--pf-ink)]'
                            : 'bg-[var(--pf-surface)] border-[var(--pf-border)] text-[var(--pf-ink)]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="diagOption"
                          checked={diagChoice === idx}
                          onChange={() => setDiagChoice(idx)}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>

                  <div className="pt-2 space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--pf-ink)]">
                      Before submitting: How confident are you in this answer?
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(['low', 'medium', 'high'] as ConfidenceLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setDiagConfidence(lvl)}
                          className={`py-2 min-h-[40px] text-xs font-semibold rounded-xl border capitalize cursor-pointer ${
                            diagConfidence === lvl
                              ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                              : 'bg-[var(--pf-surface)] text-[var(--pf-ink)] border-[var(--pf-border)]'
                          }`}
                        >
                          {lvl} Confidence
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {canEdit && (
                <button
                  type="submit"
                  disabled={busy || diagChoice === null}
                  className="w-full py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-bold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer"
                >
                  Check Understanding &amp; Record Calibration
                </button>
              )}

              {lastAttemptFeedback && (
                <div
                  className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                    lastAttemptFeedback.isCorrect
                      ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-ink)]'
                      : 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-ink)]'
                  }`}
                >
                  <p className="font-bold">
                    {lastAttemptFeedback.isCorrect ? 'Correct!' : 'Needs Review'} · Calibration:{' '}
                    {lastAttemptFeedback.calibrationBucket}
                  </p>
                  <p>{lastAttemptFeedback.explanation}</p>
                  {!lastAttemptFeedback.isCorrect && canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrSubject(lastAttemptFeedback.subject);
                        setErrTitle(`Diagnostic miss: ${lastAttemptFeedback.topicTitle}`);
                        setErrWhatHappened(
                          `Missed diagnostic prompt with ${lastAttemptFeedback.confidenceLevel} confidence.`
                        );
                        setErrStrategy(lastAttemptFeedback.explanation);
                      }}
                      className="mt-1 inline-flex items-center gap-1 text-[var(--pf-accent)] font-bold hover:underline cursor-pointer"
                    >
                      Pre-fill Error Journal Entry <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {diagnosticAttempts.length > 0 && (
                <div className="pt-2 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--pf-muted)]">
                    Recent Diagnostic Checks
                  </p>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {diagnosticAttempts.slice(0, 8).map((att) => (
                      <div
                        key={att.id}
                        className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-[var(--pf-ink)] truncate">
                          {att.topicTitle}
                        </span>
                        <span className="font-mono text-[11px] shrink-0 text-[var(--pf-muted)]">
                          {att.isCorrect ? 'Pass' : 'Review'} · {att.calibrationBucket}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>

            {/* Error Analysis & Learning Journal */}
            <div className="lg:col-span-6 space-y-4">
              {errorPatterns.length > 0 && (
                <div className="pf-card p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-[var(--pf-ink)] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[var(--pf-warning)]" />
                    Recurring Error Patterns Detected
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {errorPatterns.map((pat) => (
                      <div
                        key={pat.category}
                        className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs"
                      >
                        <p className="font-bold text-[var(--pf-ink)]">
                          {ERROR_CATEGORY_LABELS[pat.category]}
                        </p>
                        <p className="text-[var(--pf-muted)] font-mono tabular-nums mt-0.5">
                          {pat.count} logged ({pat.unresolvedCount} open) ·{' '}
                          {pat.topSubjects.join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {canEdit && (
                <form onSubmit={handleCreateErrorEntry} className="pf-card p-6 space-y-3">
                  <h3 className="text-base font-bold text-[var(--pf-ink)]">
                    Error Analysis &amp; Learning Journal
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                        Subject
                      </label>
                      <input
                        type="text"
                        required
                        value={errSubject}
                        onChange={(e) => setErrSubject(e.target.value)}
                        className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                        Error Category
                      </label>
                      <select
                        value={errCategory}
                        onChange={(e) => setErrCategory(e.target.value as ErrorCategory)}
                        className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                      >
                        <option value="conceptual">Conceptual Misunderstanding</option>
                        <option value="calculation">Calculation Slip</option>
                        <option value="misread">Misread Question / Constraints</option>
                        <option value="incomplete_reasoning">Incomplete Reasoning</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                      Problem / Concept Title
                    </label>
                    <input
                      type="text"
                      required
                      value={errTitle}
                      onChange={(e) => setErrTitle(e.target.value)}
                      placeholder="e.g., Sign reversal when distributing negative bracket"
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                      What Happened?
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={errWhatHappened}
                      onChange={(e) => setErrWhatHappened(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                      Root Cause (Optional)
                    </label>
                    <input
                      type="text"
                      value={errRootCause}
                      onChange={(e) => setErrRootCause(e.target.value)}
                      placeholder="e.g., Rushed step 2 without substituting value back"
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pf-ink)] mb-1">
                      Correction &amp; Prevention Rule
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={errStrategy}
                      onChange={(e) => setErrStrategy(e.target.value)}
                      placeholder="Always check sign distribution and plug final x back into original equation."
                      className="w-full px-3 py-2 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-bold rounded-xl hover:bg-[var(--pf-accent-hover)] cursor-pointer"
                  >
                    <FileWarning className="w-4 h-4" />
                    Record Error Reflection
                  </button>
                </form>
              )}

              <div className="pf-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[var(--pf-ink)]">
                    Journal Entries ({errorJournal.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => void loadBundle()}
                    className="text-xs text-[var(--pf-muted)] hover:text-[var(--pf-ink)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>
                {errorJournal.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)] py-4 text-center">
                    No errors logged yet. Reflecting on mistakes turns stumbling blocks into mastery signals.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {errorJournal.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-[var(--pf-ink)]">{entry.title}</p>
                            <p className="text-[11px] text-[var(--pf-muted)]">
                              {entry.subject} · {ERROR_CATEGORY_LABELS[entry.category]}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-md ${
                              entry.resolved
                                ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)]'
                                : 'bg-[var(--pf-warning-soft)] text-[var(--pf-warning)]'
                            }`}
                          >
                            {entry.resolved ? 'Resolved' : 'Active'}
                          </span>
                        </div>
                        <p className="text-[var(--pf-muted)]">{entry.whatHappened}</p>
                        <p className="text-[var(--pf-ink)]">
                          <span className="font-semibold">Fix: </span>
                          {entry.correctionStrategy}
                        </p>
                        {canEdit && (
                          <div className="flex items-center justify-end gap-3 pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await updateErrorJournalEntry(student.id, entry.id, {
                                    resolved: !entry.resolved,
                                  });
                                  await loadBundle();
                                } catch (err) {
                                  onError(err, 'Unable to update error entry.');
                                }
                              }}
                              className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                            >
                              {entry.resolved ? 'Reopen' : 'Mark Resolved'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteErrorJournalEntry(student.id, entry.id);
                                  await loadBundle();
                                } catch (err) {
                                  onError(err, 'Unable to delete error entry.');
                                }
                              }}
                              className="text-[var(--pf-danger)] hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
