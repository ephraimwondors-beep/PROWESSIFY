import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  Flag,
  Globe,
  Languages,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Scale,
  School,
  Sparkles,
  ThumbsUp,
  Users,
  Volume2,
  WifiOff,
} from 'lucide-react';
import {
  acceptDiscussionReply,
  createCollabDoc,
  createCrossSchoolProject,
  createDiscussionThread,
  createEducationalEvent,
  fetchCommunityEquityBundle,
  flushOfflineQueue,
  getOfflineQueue,
  markExplanationHelpful,
  queueOfflineMutation,
  replyDiscussionThread,
  reportDiscussionThread,
  respondRepresentationEntry,
  reviewStudentPublication,
  rsvpEducationalEvent,
  submitDebateSession,
  submitPeerExplanation,
  submitRepresentationEntry,
  submitStudentPublication,
  toggleInterestCommunity,
  translateStudyContent,
  updateAccessibilityPrefs,
  updateCollabDoc,
  verifyPeerExplanation,
} from '../../lib/expansionApiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  CommunityAndEquityBundle,
  StudentProfile,
  SupportedLanguage,
  UserAccount,
} from '../../types/prowessify';

type CommunitySubTab = 'co_creation' | 'publications_events' | 'equity_accessibility';

interface CommunityEquityPanelProps {
  student: StudentProfile;
  currentUser: UserAccount;
  isVerifiedEducator: boolean;
  onSuccess: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export const CommunityEquityPanel: React.FC<CommunityEquityPanelProps> = ({
  student,
  currentUser,
  isVerifiedEducator,
  onSuccess,
  onError,
}) => {
  const [subTab, setSubTab] = useState<CommunitySubTab>('co_creation');
  const [bundle, setBundle] = useState<CommunityAndEquityBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // F41/F44 Co-creation doc state
  const [docTitle, setDocTitle] = useState('');
  const [docBody, setDocBody] = useState('');
  const [activeDocId, setActiveDocId] = useState('');
  const [docEditBody, setDocEditBody] = useState('');
  const [docEditSummary, setDocEditSummary] = useState('');

  // F42 Academic discussion state
  const [discSubject, setDiscSubject] = useState('Mathematics');
  const [discTitle, setDiscTitle] = useState('');
  const [discQuestion, setDiscQuestion] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // F43 Peer explanations
  const [expSubject, setExpSubject] = useState('Biology');
  const [expConcept, setExpConcept] = useState('');
  const [expText, setExpText] = useState('');

  // F45 Publications
  const [pubTitle, setPubTitle] = useState('');
  const [pubAbstract, setPubAbstract] = useState('');
  const [pubBody, setPubBody] = useState('');
  const [pubCitations, setPubCitations] = useState('');
  const [pubReviewNote, setPubReviewNote] = useState<Record<string, string>>({});

  // F46 Debate simulator
  const [debMotion, setDebMotion] = useState('Community renewable microgrids should take priority over diesel backup generators in rural schools');
  const [debStance, setDebStance] = useState<'for' | 'against'>('for');
  const [debOpening, setDebOpening] = useState('');
  const [debRebuttal, setDebRebuttal] = useState('');
  const [debCounter, setDebCounter] = useState('');

  // F47 Cross-school project
  const [crossTitle, setCrossTitle] = useState('');
  const [crossTheme, setCrossTheme] = useState('Climate Resilience & Clean Water');

  // F49 Events
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('2026-12-18');
  const [evMode, setEvMode] = useState<'in_person' | 'virtual' | 'hybrid'>('hybrid');
  const [evDesc, setEvDesc] = useState('');

  // F50 Representation
  const [repCategory, setRepCategory] = useState<'curriculum' | 'facilities' | 'wellbeing' | 'equity' | 'technology'>('equity');
  const [repTitle, setRepTitle] = useState('');
  const [repBody, setRepBody] = useState('');
  const [repAnon, setRepAnon] = useState(true);
  const [repResponses, setRepResponses] = useState<Record<string, string>>({});

  // F51 Translator
  const [transText, setTransText] = useState('');
  const [transTarget, setTransTarget] = useState<SupportedLanguage>('sw');

  // F52 TTS Assistant
  const [ttsSampleText, setTtsSampleText] = useState(
    'Osmosis is the net movement of water molecules across a selectively permeable membrane from higher water potential to lower water potential.'
  );
  const [ttsSpeakingIdx, setTtsSpeakingIdx] = useState<number | null>(null);
  const [ttsRate, setTtsRate] = useState(1);

  // F54-F55 Accessibility state
  const [fontScale, setFontScale] = useState(1);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [dyslexiaFont, setDyslexiaFont] = useState(false);

  // F56 Offline queue view
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineQueue());

  const onErrorRef = useRef(onError);
  const activeDocIdRef = useRef(activeDocId);
  useEffect(() => {
    onErrorRef.current = onError;
    activeDocIdRef.current = activeDocId;
  }, [onError, activeDocId]);

  const isGuardianOrAdmin =
    currentUser.role === 'parent' ||
    currentUser.role === 'school_admin' ||
    currentUser.role === 'platform_owner' ||
    isVerifiedEducator;

  const syncPrefsState = (data: CommunityAndEquityBundle) => {
    const p = data.accessibilityPrefs;
    if (p) {
      setFontScale(p.fontScale || 1);
      setReducedMotion(Boolean(p.reducedMotion));
      setLowBandwidth(Boolean(p.lowBandwidthMode));
      setTtsRate(p.ttsRate || 1);
      setHighContrast(Boolean(p.highContrast));
      setDyslexiaFont(Boolean(p.dyslexiaFont));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('prowessify:a11y-prefs', { detail: p }));
      }
    }
  };

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCommunityEquityBundle(student.id);
      setBundle(data);
      syncPrefsState(data);
      if (data.collabDocs.length > 0 && !activeDocIdRef.current) {
        setActiveDocId(data.collabDocs[0].id);
        setDocEditBody(data.collabDocs[0].contentMarkdown);
      }
    } catch (err) {
      onErrorRef.current(err, 'Unable to load community and equity workspace.');
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void loadBundle();
    const syncQueue = () => setOfflineQueue(getOfflineQueue());
    window.addEventListener('prowessify:offline-queue-change', syncQueue);
    return () => {
      window.removeEventListener('prowessify:offline-queue-change', syncQueue);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [loadBundle]);

  const runAction = async (key: string, fn: () => Promise<CommunityAndEquityBundle>, msg: string) => {
    setBusyKey(key);
    try {
      const updated = await fn();
      setBundle(updated);
      syncPrefsState(updated);
      hapticSuccess();
      onSuccess(msg);
    } catch (err) {
      hapticError();
      onError(err, 'Unable to complete community action.');
    } finally {
      setBusyKey(null);
    }
  };

  const speakSentences = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onError(new Error('Web Speech synthesis is unavailable in this browser.'), 'TTS unavailable.');
      return;
    }
    window.speechSynthesis.cancel();
    const parts = ttsSampleText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    let index = 0;
    const speakNext = () => {
      if (index >= parts.length) {
        setTtsSpeakingIdx(null);
        return;
      }
      setTtsSpeakingIdx(index);
      const utter = new SpeechSynthesisUtterance(parts[index]);
      utter.rate = ttsRate;
      utter.onend = () => {
        index += 1;
        speakNext();
      };
      utter.onerror = () => setTtsSpeakingIdx(null);
      window.speechSynthesis.speak(utter);
    };
    speakNext();
  };

  if (loading && !bundle) {
    return (
      <div className="pf-card p-10 text-center text-sm text-[var(--pf-muted)]">
        Loading community co-creation, inclusion, and accessibility tools...
      </div>
    );
  }

  const subtleFieldClass =
    'px-3 py-2 text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';
  const surfaceFieldClass =
    'px-3 py-2 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';

  const activeDoc = bundle?.collabDocs.find((d) => d.id === activeDocId) || null;
  const ttsSentences = ttsSampleText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="pf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--pf-accent)]">
            Collaboration &amp; Inclusion Studio
          </p>
          <p className="text-xs text-[var(--pf-muted)]">
            Safe moderated co-creation, multilingual equity, assistive reading, and offline resilience.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-1 rounded-xl">
          {(
            [
              { id: 'co_creation', label: 'Co-Creation & Forums' },
              { id: 'publications_events', label: 'Publications, Debates & Clubs' },
              { id: 'equity_accessibility', label: 'Translation, Audio & Offline' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                hapticNav();
                setSubTab(item.id);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                subTab === item.id
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: CO-CREATION DOCS, Q&A FORUMS & PEER EXPLANATIONS */}
      {subTab === 'co_creation' && bundle && (
        <div className="space-y-6">
          {/* F41 / F44 Collaborative Document Editor & Contribution Attribution */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[var(--pf-accent)]" />
                Collaborative Study Documents ({bundle.collabDocs.length})
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {bundle.collabDocs.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">Create a shared study document below.</p>
                ) : (
                  bundle.collabDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        hapticSelection();
                        setActiveDocId(doc.id);
                        setDocEditBody(doc.contentMarkdown);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        activeDocId === doc.id
                          ? 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]'
                          : 'bg-[var(--pf-surface-subtle)] border-[var(--pf-border)]'
                      }`}
                    >
                      <p className="text-xs font-bold text-[var(--pf-ink)]">{doc.title}</p>
                      <p className="text-[11px] text-[var(--pf-muted)]">
                        v{doc.version} · Last edit by {doc.lastEditedByName} · {doc.revisions.length} revisions
                      </p>
                    </button>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-doc',
                    () => createCollabDoc(student.id, { title: docTitle, contentMarkdown: docBody }),
                    'Created collaborative study document.'
                  ).then(() => {
                    setDocTitle('');
                    setDocBody('');
                  });
                }}
                className="space-y-2.5 pt-3 border-t border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="New shared document title"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <textarea
                  rows={2}
                  required
                  placeholder="Initial markdown study outline..."
                  value={docBody}
                  onChange={(e) => setDocBody(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busyKey === 'new-doc'}
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Create Shared Document
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 pf-card p-6 space-y-4">
              {activeDoc ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--pf-ink)]">{activeDoc.title}</h3>
                      <p className="text-xs text-[var(--pf-muted)]">
                        Version {activeDoc.version} · Updated {activeDoc.updatedAt.slice(0, 10)}
                      </p>
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    value={docEditBody}
                    onChange={(e) => setDocEditBody(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Revision note (e.g., Added worked equilibrium example)"
                      value={docEditSummary}
                      onChange={(e) => setDocEditSummary(e.target.value)}
                      className={`flex-1 px-3.5 ${subtleFieldClass}`}
                    />
                    <button
                      type="button"
                      disabled={busyKey === 'edit-doc'}
                      onClick={() => {
                        void runAction(
                          'edit-doc',
                          () =>
                            updateCollabDoc(student.id, activeDoc.id, {
                              contentMarkdown: docEditBody,
                              summary: docEditSummary || 'Peer revision update',
                            }),
                          'Saved collaborative revision.'
                        ).then(() => setDocEditSummary(''));
                      }}
                      className="px-4 py-2 min-h-[40px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Commit Revision
                    </button>
                  </div>

                  {/* F44 Contribution Analytics */}
                  <div className="pt-3 border-t border-[var(--pf-border)] space-y-2">
                    <p className="text-xs font-bold text-[var(--pf-ink)]">
                      Group Contribution Attribution ({activeDoc.revisions.length} logged edits)
                    </p>
                    <div className="max-h-32 overflow-y-auto space-y-1.5">
                      {activeDoc.revisions.map((rev) => (
                        <div
                          key={rev.id}
                          className="flex items-center justify-between text-xs p-2 rounded-lg bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)]"
                        >
                          <span>
                            <strong className="text-[var(--pf-accent)]">{rev.editorName}</strong>: {rev.summary}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--pf-muted)]">
                            +{Math.max(0, rev.charDelta)} / {rev.charDelta} chars
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-[var(--pf-muted)] py-12 text-center">
                  Select or create a collaborative study document to edit with contribution attribution.
                </p>
              )}
            </div>
          </div>

          {/* F42 Academic Discussion Forums & F43 Peer Explanations */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[var(--pf-accent)]" />
                Academic Q&amp;A Discussion Forums ({bundle.discussions.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-disc',
                    () =>
                      createDiscussionThread(student.id, {
                        subject: discSubject,
                        title: discTitle,
                        questionBody: discQuestion,
                      }),
                    'Posted academic question thread.'
                  ).then(() => {
                    setDiscTitle('');
                    setDiscQuestion('');
                  });
                }}
                className="grid sm:grid-cols-3 gap-2.5 pb-4 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Subject"
                  value={discSubject}
                  onChange={(e) => setDiscSubject(e.target.value)}
                  className={subtleFieldClass}
                />
                <input
                  type="text"
                  required
                  placeholder="Discussion title"
                  value={discTitle}
                  onChange={(e) => setDiscTitle(e.target.value)}
                  className={`sm:col-span-2 ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Ask your question clearly with context..."
                  value={discQuestion}
                  onChange={(e) => setDiscQuestion(e.target.value)}
                  className={`sm:col-span-2 ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busyKey === 'new-disc'}
                  className="px-4 py-2 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Post Question
                </button>
              </form>

              <div className="space-y-3 max-h-[420px] overflow-y-auto">
                {bundle.discussions.map((thread) => (
                  <div
                    key={thread.id}
                    className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-[var(--pf-accent)]">{thread.subject}</span>
                        <h4 className="text-sm font-bold text-[var(--pf-ink)]">{thread.title}</h4>
                        <p className="text-xs text-[var(--pf-ink)]/80 mt-0.5">{thread.questionBody}</p>
                        <p className="text-[11px] text-[var(--pf-muted)] mt-1">
                          Asked by {thread.authorName} · {thread.replies.length} replies
                          {thread.reportedCount > 0 ? ` · ${thread.reportedCount} moderation flag(s)` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `rep-${thread.id}`,
                            () => reportDiscussionThread(student.id, thread.id),
                            'Thread flagged for moderator review.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[var(--pf-danger)] hover:underline cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                        Report
                      </button>
                    </div>

                    <div className="space-y-1.5 pl-3 border-l-2 border-[var(--pf-accent)]/25">
                      {thread.replies.map((rep) => (
                        <div
                          key={rep.id}
                          className={`p-2.5 rounded-xl text-xs border ${
                            rep.isAcceptedAnswer
                              ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/30'
                              : 'bg-[var(--pf-surface)] border-[var(--pf-border)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--pf-ink)]">
                              {rep.authorName} ({rep.authorRole})
                            </span>
                            <div className="flex items-center gap-2">
                              {rep.isAcceptedAnswer ? (
                                <span className="text-[11px] font-bold text-[var(--pf-success)] inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Accepted Answer
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAction(
                                      `acc-${rep.id}`,
                                      () => acceptDiscussionReply(student.id, thread.id, rep.id),
                                      'Marked accepted peer answer.'
                                    )
                                  }
                                  className="text-[11px] font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                                >
                                  Accept Answer
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-[var(--pf-ink)] mt-1">{rep.body}</p>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Write a helpful explanation..."
                        value={replyDrafts[thread.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))
                        }
                        className={`flex-1 ${surfaceFieldClass}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const body = (replyDrafts[thread.id] || '').trim();
                          if (!body) return;
                          void runAction(
                            `reply-${thread.id}`,
                            () => replyDiscussionThread(student.id, thread.id, body),
                            'Posted reply.'
                          ).then(() => setReplyDrafts((prev) => ({ ...prev, [thread.id]: '' })));
                        }}
                        className="px-3.5 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* F43 Peer Explanations */}
            <div className="lg:col-span-5 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[var(--pf-success)]" />
                Peer Explanation Library ({bundle.peerExplanations.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-exp',
                    () =>
                      submitPeerExplanation(student.id, {
                        subject: expSubject,
                        conceptTitle: expConcept,
                        explanationText: expText,
                      }),
                    'Published peer explanation.'
                  ).then(() => {
                    setExpConcept('');
                    setExpText('');
                  });
                }}
                className="space-y-2.5 pb-4 border-b border-[var(--pf-border)]"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Subject"
                    value={expSubject}
                    onChange={(e) => setExpSubject(e.target.value)}
                    className={subtleFieldClass}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Concept title"
                    value={expConcept}
                    onChange={(e) => setExpConcept(e.target.value)}
                    className={subtleFieldClass}
                  />
                </div>
                <textarea
                  rows={3}
                  required
                  placeholder="Explain the concept in plain steps for fellow learners..."
                  value={expText}
                  onChange={(e) => setExpText(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  disabled={busyKey === 'new-exp'}
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Share Explanation
                </button>
              </form>

              <div className="space-y-2.5 max-h-[380px] overflow-y-auto">
                {bundle.peerExplanations.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--pf-ink)]">
                        {exp.subject}: {exp.conceptTitle}
                      </span>
                      {exp.verifiedByEducator ? (
                        <span className="text-[11px] font-bold text-[var(--pf-success)]">Educator Verified</span>
                      ) : (
                        <span className="text-[11px] text-[var(--pf-muted)]">Peer Draft</span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--pf-ink)]/85">{exp.explanationText}</p>
                    <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--pf-muted)]">
                      <span>By {exp.authorName}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `help-${exp.id}`,
                              () => markExplanationHelpful(student.id, exp.id),
                              'Marked helpful.'
                            )
                          }
                          className="inline-flex items-center gap-1 text-[var(--pf-accent)] font-semibold cursor-pointer"
                        >
                          <ThumbsUp className="w-3 h-3" />
                          Helpful ({exp.helpfulCount})
                        </button>
                        {isVerifiedEducator && !exp.verifiedByEducator && (
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                `verexp-${exp.id}`,
                                () => verifyPeerExplanation(student.id, exp.id),
                                'Verified peer explanation.'
                              )
                            }
                            className="px-2 py-0.5 rounded bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold cursor-pointer"
                          >
                            Verify
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: PUBLICATIONS, DEBATES, CROSS-SCHOOL, COMMUNITIES, EVENTS, STUDENT VOICE */}
      {subTab === 'publications_events' && bundle && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* F45 Student Research & Creative Publications */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--pf-accent)]" />
                Student Research &amp; Creative Publications ({bundle.publications.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-pub',
                    () =>
                      submitStudentPublication(student.id, {
                        title: pubTitle,
                        abstractText: pubAbstract,
                        bodyMarkdown: pubBody,
                        citations: pubCitations
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }),
                    'Submitted manuscript for educator review.'
                  ).then(() => {
                    setPubTitle('');
                    setPubAbstract('');
                    setPubBody('');
                    setPubCitations('');
                  });
                }}
                className="space-y-2.5 pb-4 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Article / Research paper title"
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Short abstract"
                  value={pubAbstract}
                  onChange={(e) => setPubAbstract(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <textarea
                  rows={3}
                  required
                  placeholder="Manuscript body..."
                  value={pubBody}
                  onChange={(e) => setPubBody(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  placeholder="Citations (comma separated)"
                  value={pubCitations}
                  onChange={(e) => setPubCitations(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Submit for Publication Review
                </button>
              </form>

              <div className="space-y-3 max-h-64 overflow-y-auto">
                {bundle.publications.map((pub) => (
                  <div
                    key={pub.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--pf-ink)]">{pub.title}</span>
                      <span
                        className={`font-semibold uppercase text-[11px] ${
                          pub.reviewStatus === 'published'
                            ? 'text-[var(--pf-success)]'
                            : 'text-[var(--pf-warning)]'
                        }`}
                      >
                        {pub.reviewStatus.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--pf-muted)]">{pub.abstractText}</p>
                    {pub.reviewerNotes && (
                      <p className="text-[11px] text-[var(--pf-accent)]">Reviewer Note: {pub.reviewerNotes}</p>
                    )}
                    {isVerifiedEducator && pub.reviewStatus !== 'published' && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          placeholder="Reviewer feedback..."
                          value={pubReviewNote[pub.id] || ''}
                          onChange={(e) =>
                            setPubReviewNote((prev) => ({ ...prev, [pub.id]: e.target.value }))
                          }
                          className={`flex-1 px-2.5 py-1.5 rounded-lg ${surfaceFieldClass}`}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewStudentPublication(pub.id, {
                              reviewStatus: 'published',
                              reviewerNotes: pubReviewNote[pub.id] || 'Approved for student journal',
                            });
                            await loadBundle();
                            hapticSuccess();
                            onSuccess('Approved student publication.');
                          }}
                          className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Publish
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F46 Structured Academic Debate & Argumentation Arena */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--pf-accent)]" />
                Academic Debate &amp; Argumentation Arena ({bundle.debates.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-debate',
                    () =>
                      submitDebateSession(student.id, {
                        motion: debMotion,
                        stance: debStance,
                        openingStatement: debOpening,
                        rebuttalPoints: debRebuttal,
                        counterargumentResponse: debCounter,
                      }),
                    'Evaluated structured debate argument.'
                  ).then(() => {
                    setDebOpening('');
                    setDebRebuttal('');
                    setDebCounter('');
                  });
                }}
                className="space-y-2.5 pb-4 border-b border-[var(--pf-border)]"
              >
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={debMotion}
                    onChange={(e) => setDebMotion(e.target.value)}
                    className={`col-span-2 ${subtleFieldClass}`}
                  />
                  <select
                    value={debStance}
                    onChange={(e) => setDebStance(e.target.value as 'for' | 'against')}
                    className={subtleFieldClass}
                  >
                    <option value="for">Proposition (For)</option>
                    <option value="against">Opposition (Against)</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Opening thesis + evidence..."
                  value={debOpening}
                  onChange={(e) => setDebOpening(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Key rebuttal point"
                  value={debRebuttal}
                  onChange={(e) => setDebRebuttal(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  placeholder="Strongest counterargument addressed"
                  value={debCounter}
                  onChange={(e) => setDebCounter(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Submit Debate Argument
                </button>
              </form>

              <div className="space-y-2.5 max-h-56 overflow-y-auto">
                {bundle.debates.map((deb) => (
                  <div
                    key={deb.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{deb.motion}</span>
                      <span className="uppercase text-[var(--pf-accent)]">{deb.stance}</span>
                    </div>
                    <p className="text-[var(--pf-success)] font-medium">{deb.rubricFeedback}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* F47 Cross-School Projects + F48 Interest Communities */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <School className="w-4 h-4 text-[var(--pf-accent)]" />
                Cross-School Collaborative Projects ({bundle.crossSchoolProjects.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-cross',
                    () => createCrossSchoolProject(student.id, { title: crossTitle, theme: crossTheme }),
                    'Created cross-school collaboration proposal.'
                  ).then(() => setCrossTitle(''));
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Project title (e.g., Lake Victoria Plastic Audit)"
                  value={crossTitle}
                  onChange={(e) => setCrossTitle(e.target.value)}
                  className={`flex-1 ${subtleFieldClass}`}
                />
                <input
                  type="text"
                  required
                  value={crossTheme}
                  onChange={(e) => setCrossTheme(e.target.value)}
                  className={subtleFieldClass}
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap transition-colors"
                >
                  Propose
                </button>
              </form>
              <div className="space-y-2">
                {bundle.crossSchoolProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-3.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{proj.title}</span>
                      <span className="text-[var(--pf-success)] uppercase">{proj.status}</span>
                    </div>
                    <p className="text-[var(--pf-muted)]">
                      Host: {proj.hostInstitutionName} · Theme: {proj.theme} · Partner Schools:{' '}
                      {proj.participatingInstitutions.length}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* F48 Shared-Interest Learning Communities */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--pf-success)]" />
                Shared-Interest Clubs &amp; Communities
              </h3>
              <div className="space-y-2.5">
                {bundle.interestCommunities.map((comm) => (
                  <div
                    key={comm.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-center justify-between gap-3"
                  >
                    <div className="text-xs">
                      <p className="font-bold text-[var(--pf-ink)]">{comm.name}</p>
                      <p className="text-[var(--pf-muted)]">{comm.description}</p>
                      <p className="text-[11px] text-[var(--pf-accent)] mt-0.5">
                        {comm.interestCategory} · {comm.memberCount} members · {comm.moderationLevel.replace('_', ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          `comm-${comm.id}`,
                          () => toggleInterestCommunity(student.id, comm.id),
                          comm.joined ? `Left ${comm.name}.` : `Joined ${comm.name}.`
                        )
                      }
                      className={`px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer shrink-0 transition-colors ${
                        comm.joined
                          ? 'bg-[var(--pf-success-soft)] text-[var(--pf-success)] border border-[var(--pf-success)]/30'
                          : 'bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)]'
                      }`}
                    >
                      {comm.joined ? 'Joined' : 'Join Club'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* F49 Educational Events + F50 Student Voice & Representation */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--pf-accent)]" />
                Educational Events &amp; Seminars ({bundle.events.length})
              </h3>
              {isVerifiedEducator && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      'new-ev',
                      () =>
                        createEducationalEvent(student.id, {
                          title: evTitle,
                          eventDate: evDate,
                          eventMode: evMode,
                          description: evDesc,
                        }),
                      'Published educational event.'
                    ).then(() => {
                      setEvTitle('');
                      setEvDesc('');
                    });
                  }}
                  className="grid grid-cols-3 gap-2 pb-3 border-b border-[var(--pf-border)]"
                >
                  <input
                    type="text"
                    required
                    placeholder="Event title"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    className={`col-span-2 ${subtleFieldClass}`}
                  />
                  <input
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className={subtleFieldClass}
                  />
                  <select
                    value={evMode}
                    onChange={(e) => setEvMode(e.target.value as 'in_person' | 'virtual' | 'hybrid')}
                    className={subtleFieldClass}
                  >
                    <option value="hybrid">Hybrid</option>
                    <option value="virtual">Virtual</option>
                    <option value="in_person">In-Person</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Event description"
                    value={evDesc}
                    onChange={(e) => setEvDesc(e.target.value)}
                    className={`col-span-2 ${subtleFieldClass}`}
                  />
                  <button
                    type="submit"
                    className="col-span-3 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    Publish Event
                  </button>
                </form>
              )}
              <div className="space-y-2.5">
                {bundle.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2 text-xs"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>{ev.title}</span>
                      <span className="font-mono text-[var(--pf-accent)]">{ev.eventDate}</span>
                    </div>
                    <p className="text-[var(--pf-muted)]">
                      {ev.organizerName} · {ev.eventMode.replace('_', ' ')} ·{' '}
                      {ev.requiresGuardianRsvp ? 'Guardian Confirmation Required for Under-18' : 'Open'}
                    </p>
                    <p className="text-[var(--pf-ink)]/80">{ev.description}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="font-semibold text-[var(--pf-success)]">
                        RSVP Status: {(ev.rsvpStatus || 'not_registered').replace('_', ' ')}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `rsvp-${ev.id}`,
                              () =>
                                rsvpEducationalEvent(
                                  student.id,
                                  ev.id,
                                  isGuardianOrAdmin ? 'confirmed' : 'pending_guardian'
                                ),
                              isGuardianOrAdmin ? 'Confirmed event RSVP.' : 'Requested guardian RSVP confirmation.'
                            )
                          }
                          className="px-3 py-1.5 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] font-semibold rounded-lg cursor-pointer transition-colors"
                        >
                          {isGuardianOrAdmin ? 'Confirm RSVP' : 'Request RSVP'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* F50 Student Voice & Representation */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[var(--pf-accent)]" />
                Student Voice &amp; Representation ({bundle.representationEntries.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'new-rep',
                    () =>
                      submitRepresentationEntry(student.id, {
                        category: repCategory,
                        title: repTitle,
                        feedbackBody: repBody,
                        isAnonymous: repAnon,
                      }),
                    'Submitted representation feedback.'
                  ).then(() => {
                    setRepTitle('');
                    setRepBody('');
                  });
                }}
                className="space-y-2.5 pb-4 border-b border-[var(--pf-border)]"
              >
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={repCategory}
                    onChange={(e) =>
                      setRepCategory(
                        e.target.value as 'curriculum' | 'facilities' | 'wellbeing' | 'equity' | 'technology'
                      )
                    }
                    className={subtleFieldClass}
                  >
                    <option value="equity">Equity &amp; Access</option>
                    <option value="curriculum">Curriculum</option>
                    <option value="wellbeing">Student Wellbeing</option>
                    <option value="facilities">Facilities</option>
                    <option value="technology">Technology</option>
                  </select>
                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--pf-ink)] px-2">
                    <input
                      type="checkbox"
                      checked={repAnon}
                      onChange={(e) => setRepAnon(e.target.checked)}
                      className="accent-[var(--pf-accent)]"
                    />
                    Submit Anonymously
                  </label>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Feedback topic or proposal"
                  value={repTitle}
                  onChange={(e) => setRepTitle(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <textarea
                  rows={2}
                  required
                  placeholder="Constructive feedback for school leadership..."
                  value={repBody}
                  onChange={(e) => setRepBody(e.target.value)}
                  className={`w-full ${subtleFieldClass}`}
                />
                <button
                  type="submit"
                  className="w-full py-2.5 min-h-[40px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Submit Student Voice Entry
                </button>
              </form>

              <div className="space-y-2.5 max-h-56 overflow-y-auto">
                {bundle.representationEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>[{entry.category}] {entry.title}</span>
                      <span className="uppercase text-[var(--pf-accent)]">{entry.status.replace('_', ' ')}</span>
                    </div>
                    <p className="text-[var(--pf-ink)]/80">{entry.feedbackBody}</p>
                    <p className="text-[11px] text-[var(--pf-muted)]">Author: {entry.authorDisplay}</p>
                    {entry.adminResponse && (
                      <p className="text-[11px] font-medium text-[var(--pf-success)]">
                        Institutional Response: {entry.adminResponse}
                      </p>
                    )}
                    {isVerifiedEducator && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          placeholder="Record leadership response..."
                          value={repResponses[entry.id] || ''}
                          onChange={(e) =>
                            setRepResponses((prev) => ({ ...prev, [entry.id]: e.target.value }))
                          }
                          className={`flex-1 px-2.5 py-1.5 rounded-lg ${surfaceFieldClass}`}
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await respondRepresentationEntry(entry.id, {
                              status: 'addressed',
                              adminResponse: repResponses[entry.id] || 'Reviewed by school team.',
                            });
                            await loadBundle();
                            hapticSuccess();
                            onSuccess('Recorded leadership response.');
                          }}
                          className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                        >
                          Respond
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: TRANSLATION, AUDIO ASSIST, ACCESSIBILITY & OFFLINE SYNC QUEUE */}
      {subTab === 'equity_accessibility' && bundle && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* F51 Consent-Gated Multilingual Content Translation */}
            <div className="pf-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Languages className="w-4 h-4 text-[var(--pf-accent)]" />
                  Multilingual Study Translator
                </h3>
                <span className="text-[11px] font-semibold text-[var(--pf-muted)]">
                  {student.parentalConsentVerified ? 'Guardian Consent Active' : 'Requires Parental Consent'}
                </span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    'translate',
                    () =>
                      translateStudyContent(student.id, {
                        sourceText: transText,
                        targetLanguage: transTarget,
                      }),
                    'Translated study passage.'
                  );
                }}
                className="space-y-3"
              >
                <textarea
                  rows={3}
                  required
                  placeholder="Paste any study paragraph or glossary note to translate..."
                  value={transText}
                  onChange={(e) => setTransText(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]"
                />
                <div className="flex gap-2">
                  <select
                    value={transTarget}
                    onChange={(e) => setTransTarget(e.target.value as SupportedLanguage)}
                    className={`px-3.5 py-2.5 ${subtleFieldClass}`}
                  >
                    <option value="sw">Kiswahili (SW)</option>
                    <option value="fr">Français (FR)</option>
                    <option value="en">English (EN)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busyKey === 'translate'}
                    className="flex-1 py-2.5 min-h-[42px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    {busyKey === 'translate' ? 'Translating...' : 'Translate Study Notes'}
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {bundle.translations.map((tr) => (
                  <div
                    key={tr.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                  >
                    <span className="font-bold uppercase text-[var(--pf-accent)]">Target: {tr.targetLanguage}</span>
                    <p className="text-[var(--pf-ink)] whitespace-pre-wrap">{tr.translatedText}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* F52 Audio Reading Assistant (Web Speech API) */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[var(--pf-success)]" />
                Audio Reading Assistant (Sentence Highlight)
              </h3>
              <textarea
                rows={3}
                value={ttsSampleText}
                onChange={(e) => setTtsSampleText(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-[var(--pf-ink)] flex items-center gap-2">
                  Speed: <span className="font-mono">{ttsRate.toFixed(2)}x</span>
                  <input
                    type="range"
                    min="0.7"
                    max="1.5"
                    step="0.05"
                    value={ttsRate}
                    onChange={(e) => setTtsRate(Number(e.target.value))}
                    className="accent-[var(--pf-accent)]"
                  />
                </label>
                <button
                  type="button"
                  onClick={speakSentences}
                  className="px-4 py-2 min-h-[40px] bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Read Aloud
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                    }
                    setTtsSpeakingIdx(null);
                  }}
                  className="px-3.5 py-2 min-h-[40px] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] hover:bg-[var(--pf-border)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Stop
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-sm leading-relaxed space-x-1">
                {ttsSentences.map((sentence, idx) => (
                  <span
                    key={`${idx}-${sentence.slice(0, 10)}`}
                    className={
                      ttsSpeakingIdx === idx
                        ? 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] font-semibold px-1 rounded'
                        : 'text-[var(--pf-ink)]'
                    }
                  >
                    {sentence}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F54 & F55 Accessibility Profile & Low-Bandwidth Mode */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Accessibility className="w-4 h-4 text-[var(--pf-accent)]" />
                Accessibility &amp; Low-Bandwidth Profile
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-[var(--pf-ink)] block mb-1">
                    Typography Scale ({Math.round(fontScale * 100)}%)
                  </label>
                  <input
                    type="range"
                    min="0.9"
                    max="1.35"
                    step="0.05"
                    value={fontScale}
                    onChange={(e) => setFontScale(Number(e.target.value))}
                    className="w-full accent-[var(--pf-accent)]"
                  />
                </div>
                <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                  <span className="font-medium text-[var(--pf-ink)]">Low-Bandwidth / Data-Saver Mode</span>
                  <input
                    type="checkbox"
                    checked={lowBandwidth}
                    onChange={(e) => setLowBandwidth(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                  <span className="font-medium text-[var(--pf-ink)]">Reduced Motion &amp; Transitions</span>
                  <input
                    type="checkbox"
                    checked={reducedMotion}
                    onChange={(e) => setReducedMotion(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                  <span className="font-medium text-[var(--pf-ink)]">High-Contrast Reading Surface</span>
                  <input
                    type="checkbox"
                    checked={highContrast}
                    onChange={(e) => setHighContrast(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
                  <span className="font-medium text-[var(--pf-ink)]">Dyslexia-Friendly Letter Spacing</span>
                  <input
                    type="checkbox"
                    checked={dyslexiaFont}
                    onChange={(e) => setDyslexiaFont(e.target.checked)}
                    className="accent-[var(--pf-accent)]"
                  />
                </label>
                <button
                  type="button"
                  disabled={busyKey === 'a11y'}
                  onClick={() =>
                    void runAction(
                      'a11y',
                      () =>
                        updateAccessibilityPrefs(student.id, {
                          fontScale,
                          reducedMotion,
                          lowBandwidthMode: lowBandwidth,
                          ttsRate,
                          highContrast,
                          dyslexiaFont,
                        }),
                      'Saved accessibility and bandwidth preferences.'
                    )
                  }
                  className="w-full py-2.5 min-h-[42px] bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Save &amp; Apply Accessibility Settings
                </button>
              </div>
            </div>

            {/* F56 Offline Synchronisation Queue */}
            <div className="pf-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-[var(--pf-accent)]" />
                  Offline Sync Queue ({offlineQueue.length} pending)
                </h3>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await flushOfflineQueue();
                    setOfflineQueue(getOfflineQueue());
                    hapticSuccess();
                    onSuccess(`Synced ${res.synced} queued action(s). Remaining: ${res.remaining}.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync Queue Now
                </button>
              </div>
              <p className="text-xs text-[var(--pf-muted)]">
                When studying without reliable internet, notes and progress reflections queue locally in your browser and synchronize automatically once reconnected.
              </p>
              <button
                type="button"
                onClick={() => {
                  queueOfflineMutation({
                    url: `/api/students/${encodeURIComponent(student.id)}/growth-mastery/decisions`,
                    method: 'POST',
                    body: JSON.stringify({
                      decisionTitle: 'Offline Study Checkpoint',
                      optionsConsidered: 'Reviewed cached CBC Science notes while travelling',
                      expectedOutcome: 'Sync automatically when signal returns',
                    }),
                    label: 'Offline study checkpoint entry',
                  });
                  setOfflineQueue(getOfflineQueue());
                  hapticSelection();
                  onSuccess('Added sample entry to local offline sync queue.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] hover:bg-[var(--pf-border)] text-xs font-semibold text-[var(--pf-ink)] rounded-xl cursor-pointer transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-[var(--pf-accent)]" />
                Queue Offline Checkpoint
              </button>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {offlineQueue.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)] py-4 text-center">
                    All local actions are currently synchronized.
                  </p>
                ) : (
                  offlineQueue.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex justify-between gap-2"
                    >
                      <span className="font-semibold text-[var(--pf-ink)]">{item.label}</span>
                      <span className="font-mono text-[var(--pf-muted)]">{item.queuedAt.slice(11, 19)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
