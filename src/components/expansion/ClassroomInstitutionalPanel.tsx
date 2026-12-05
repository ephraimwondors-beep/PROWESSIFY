import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Radio,
  RefreshCw,
  Scale,
  ShoppingBag,
} from 'lucide-react';
import {
  addInstitutionalProgramme,
  addSchoolInventoryItem,
  bookSchoolInventoryItem,
  closeLivePoll,
  createAssessmentRubric,
  createClassAssignment,
  createLessonVersion,
  createLivePoll,
  createTeachingExperiment,
  fetchAssignmentSubmissions,
  fetchInstitutionalSuite,
  fetchMarketplaceListings,
  gradeAssignmentSubmission,
  logTeacherCpd,
  submitClassAssignment,
  submitMarketplaceListing,
  toggleCurriculumCoverage,
  updateDifficultyAlert,
  verifyTeacherCpd,
  voteLivePoll,
} from '../../lib/expansionApiClient';
import { resolveApiUrl } from '../../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type {
  AssignmentSubmission,
  CurriculumSystem,
  InstitutionalSuiteBundle,
  MarketplaceListing,
  StudentProfile,
  UserAccount,
} from '../../types/prowessify';

type InstTab = 'classroom' | 'curriculum_lessons' | 'operations_equity';

interface ClassroomInstitutionalPanelProps {
  currentUser: UserAccount;
  mode: 'teacher' | 'admin' | 'student';
  student?: StudentProfile;
}

export const ClassroomInstitutionalPanel: React.FC<ClassroomInstitutionalPanelProps> = ({
  currentUser,
  mode,
  student,
}) => {
  const [subTab, setSubTab] = useState<InstTab>('classroom');
  const [bundle, setBundle] = useState<InstitutionalSuiteBundle | null>(null);
  const [marketplace, setMarketplace] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Student assignment submission drafts
  const [submissionDrafts, setSubmissionDrafts] = useState<Record<string, string>>({});
  const [extensionDrafts, setExtensionDrafts] = useState<Record<string, string>>({});

  // Teacher assignment & grading state
  const [assignTitle, setAssignTitle] = useState('');
  const [assignSubject, setAssignSubject] = useState('Mathematics');
  const assignCurriculum: CurriculumSystem = 'CBC';
  const [assignDue, setAssignDue] = useState('2026-12-20');
  const [assignRubricId, setAssignRubricId] = useState('');
  const [assignInstr, setAssignInstr] = useState('');
  const [activeAssignId, setActiveAssignId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [gradeScores, setGradeScores] = useState<Record<string, string>>({});
  const [gradeNotes, setGradeNotes] = useState<Record<string, string>>({});

  // F64 Rubric builder
  const [rubricTitle, setRubricTitle] = useState('');
  const [rubricSubject, setRubricSubject] = useState('Mathematics');
  const [rubricCrit1, setRubricCrit1] = useState('Conceptual Accuracy (40%)');
  const [rubricCrit2, setRubricCrit2] = useState('Working Steps & Evidence (35%)');
  const [rubricCrit3, setRubricCrit3] = useState('Clear Communication (25%)');

  // F63 Live Poll creator
  const [pollPrompt, setPollPrompt] = useState('');
  const [pollOptionsCsv, setPollOptionsCsv] = useState('Ready to move on, Need one more example, Want guided practice');

  // F62 Lesson Authoring
  const [lesTitle, setLesTitle] = useState('');
  const [lesSubject, setLesSubject] = useState('Biology');
  const lesCurriculum: CurriculumSystem = 'CBC';
  const [lesStatus, setLesStatus] = useState<'draft' | 'published'>('published');
  const [lesOrigin, setLesOrigin] = useState<'educator_authored' | 'ai_assisted_reviewed'>('educator_authored');
  const [lesBody, setLesBody] = useState('');

  // F67 Teaching Experiment
  const [expTitle, setExpTitle] = useState('');
  const [expHypothesis, setExpHypothesis] = useState('');
  const [expStrategy, setExpStrategy] = useState('');
  const [expObservation, setExpObservation] = useState('');
  const [expConfounders, setExpConfounders] = useState('');

  // F68 Resource Inventory & Bookings
  const [invName, setInvName] = useState('');
  const [invCategory, setInvCategory] = useState<'lab_kit' | 'textbook_set' | 'device_cart' | 'library_room'>('lab_kit');
  const [invQty, setInvQty] = useState('12');
  const invLoc = 'Science Block B';
  const bookDate = '2026-12-12';
  const bookPurpose = 'Practical Lab Session';

  // F69 Programmes
  const [progName, setProgName] = useState('');
  const [progObj, setProgObj] = useState('');
  const [progCount, setProgCount] = useState('45');
  const [progOutcome, setProgOutcome] = useState('');

  // F70 CPD Log
  const [cpdTitle, setCpdTitle] = useState('');
  const [cpdHours, setCpdHours] = useState('4');
  const [cpdNotes, setCpdNotes] = useState('');
  const cpdDate = '2026-12-01';

  // F19 Difficulty alerts notes
  const [alertNotes, setAlertNotes] = useState<Record<string, string>>({});

  // F91 Marketplace submit
  const [mktTitle, setMktTitle] = useState('');
  const [mktLicense, setMktLicense] = useState<'open_educational_resource' | 'institutional_share' | 'commercial_pending_gateway'>('open_educational_resource');
  const [mktPrice, setMktPrice] = useState('0');
  const mktVersion = 'v1.0';

  const isStaff = mode === 'teacher' || mode === 'admin';
  const instId = student?.institutionId || currentUser.institutionId || '';

  const loadSuite = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [suiteData, mkt] = await Promise.all([
          fetchInstitutionalSuite(instId || undefined),
          fetchMarketplaceListings().catch(() => []),
        ]);
        setBundle(suiteData);
        setMarketplace(mkt);
      } catch (err) {
        if (!silent) {
          setNotice({
            type: 'error',
            message: err instanceof Error ? err.message : 'Unable to load institutional workspace.',
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [instId]
  );

  useEffect(() => {
    void loadSuite();
    if (!instId && currentUser.role !== 'platform_owner') return;

    let source: EventSource | null = null;
    try {
      source = new EventSource(resolveApiUrl('/api/institutional/polls/stream'), {
        withCredentials: true,
      });
      source.onmessage = () => {
        void loadSuite(true);
      };
      source.onerror = () => {
        source?.close();
      };
    } catch {
      // Fallback gracefully when native EventSource is unavailable
    }
    return () => {
      source?.close();
    };
  }, [instId, currentUser.role, loadSuite]);

  const runMutation = async (fn: () => Promise<InstitutionalSuiteBundle>, successMsg: string) => {
    setNotice(null);
    try {
      const updated = await fn();
      setBundle(updated);
      hapticSuccess();
      setNotice({ type: 'success', message: successMsg });
    } catch (err) {
      hapticError();
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Institutional operation failed.',
      });
    }
  };

  if (loading && !bundle) {
    return (
      <div className="pf-card p-8 text-center text-sm text-[var(--pf-muted)]">
        Loading institutional classroom, curriculum, and equity suite...
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="pf-card p-6 text-xs text-[var(--pf-muted)]">
        {notice?.message || 'Link to a verified school institution to activate Institutional Suite features.'}
      </div>
    );
  }

  const subtleInputClass =
    'px-3 py-1.5 text-xs bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';
  const surfaceInputClass =
    'px-3 py-1.5 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]';

  return (
    <div className="space-y-6">
      <div className="pf-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--pf-accent)]">
            {mode === 'student'
              ? 'School Classroom Feed & Live Polls'
              : mode === 'admin'
                ? 'School Leadership & Equity Intelligence Suite'
                : 'Classroom Intelligence, Rubrics & Curriculum Studio'}
          </p>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            {currentUser.institutionName || student?.institutionName || 'Institution Workspace'} · Curriculum Coverage{' '}
            <span className="font-mono font-bold text-[var(--pf-success)]">
              {bundle.equityInsights.curriculumCoveragePct}%
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setSubTab('classroom');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                subTab === 'classroom'
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              Polls &amp; Assignments
            </button>
            <button
              type="button"
              onClick={() => {
                hapticNav();
                setSubTab('curriculum_lessons');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                subTab === 'curriculum_lessons'
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              Curriculum, Lessons &amp; Gaps
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={() => {
                  hapticNav();
                  setSubTab('operations_equity');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                  subTab === 'operations_equity'
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                Equity, Resources &amp; CPD
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void loadSuite()}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl hover:bg-[var(--pf-border)] cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl text-xs flex justify-between items-center border ${
            notice.type === 'error'
              ? 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-danger)]'
              : 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-success)]'
          }`}
        >
          <span>{notice.message}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: LIVE POLLS & CLASS ASSIGNMENTS / RUBRICS */}
      {subTab === 'classroom' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            {/* F63 Live Classroom Polling */}
            <div className="lg:col-span-5 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Radio className="w-4 h-4 text-[var(--pf-danger)]" />
                Live Classroom Polling ({bundle.livePolls.length})
              </h3>
              {isStaff && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const options = pollOptionsCsv
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    void runMutation(
                      () => createLivePoll({ questionPrompt: pollPrompt, options }),
                      'Launched live classroom poll.'
                    ).then(() => setPollPrompt(''));
                  }}
                  className="space-y-2 pb-3 border-b border-[var(--pf-border)]"
                >
                  <input
                    type="text"
                    required
                    placeholder="Quick formative check-in prompt..."
                    value={pollPrompt}
                    onChange={(e) => setPollPrompt(e.target.value)}
                    className={`w-full py-2 rounded-xl ${subtleInputClass}`}
                  />
                  <input
                    type="text"
                    required
                    value={pollOptionsCsv}
                    onChange={(e) => setPollOptionsCsv(e.target.value)}
                    className={`w-full py-2 rounded-xl ${subtleInputClass}`}
                  />
                  <button
                    type="submit"
                    className="w-full py-2 min-h-[38px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Launch Live Poll
                  </button>
                </form>
              )}

              <div className="space-y-3 max-h-80 overflow-y-auto">
                {bundle.livePolls.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">No classroom polls active in this school yet.</p>
                ) : (
                  bundle.livePolls.map((poll) => (
                    <div key={poll.id} className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[var(--pf-ink)]">{poll.questionPrompt}</p>
                        <span className={poll.isActive ? 'text-[var(--pf-success)] font-bold' : 'text-[var(--pf-muted)]'}>
                          {poll.isActive ? 'LIVE' : 'Closed'}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {poll.options.map((opt, idx) => {
                          const count = poll.tallies[idx] || 0;
                          const pct = poll.totalResponses > 0 ? Math.round((count / poll.totalResponses) * 100) : 0;
                          return (
                            <button
                              key={`${poll.id}-${idx}`}
                              type="button"
                              disabled={!poll.isActive}
                              onClick={() =>
                                void runMutation(() => voteLivePoll(poll.id, idx), 'Recorded poll vote.')
                              }
                              className="w-full text-left p-2 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] hover:border-[var(--pf-accent)] disabled:opacity-75 cursor-pointer transition-colors"
                            >
                              <div className="flex justify-between font-medium text-[var(--pf-ink)]">
                                <span>{opt}</span>
                                <span className="font-mono text-[var(--pf-accent)]">
                                  {count} ({pct}%)
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between items-center text-[11px] text-[var(--pf-muted)]">
                        <span>
                          By {poll.createdByName} · {poll.totalResponses} vote(s)
                        </span>
                        {isStaff && poll.isActive && (
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(() => closeLivePoll(poll.id), 'Closed live poll.')
                            }
                            className="text-[var(--pf-danger)] font-semibold hover:underline cursor-pointer"
                          >
                            Close Poll
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* F65 Assignments & Submissions + F64 Rubric Builder */}
            <div className="lg:col-span-7 pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[var(--pf-accent)]" />
                Class Assignments &amp; Rubric Assessment ({bundle.assignments.length})
              </h3>

              {isStaff && (
                <div className="grid sm:grid-cols-2 gap-4 pb-4 border-b border-[var(--pf-border)]">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runMutation(
                        () =>
                          createClassAssignment({
                            title: assignTitle,
                            subject: assignSubject,
                            curriculum: assignCurriculum,
                            dueDate: assignDue,
                            rubricId: assignRubricId || undefined,
                            instructions: assignInstr,
                          }),
                        'Distributed class assignment.'
                      ).then(() => {
                        setAssignTitle('');
                        setAssignInstr('');
                      });
                    }}
                    className="space-y-2 p-3 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]"
                  >
                    <p className="text-xs font-bold text-[var(--pf-ink)]">Distribute Assignment</p>
                    <input
                      type="text"
                      required
                      placeholder="Assignment title"
                      value={assignTitle}
                      onChange={(e) => setAssignTitle(e.target.value)}
                      className={`w-full ${surfaceInputClass}`}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={assignSubject}
                        onChange={(e) => setAssignSubject(e.target.value)}
                        className={surfaceInputClass}
                      />
                      <input
                        type="date"
                        required
                        value={assignDue}
                        onChange={(e) => setAssignDue(e.target.value)}
                        className={surfaceInputClass}
                      />
                    </div>
                    <select
                      value={assignRubricId}
                      onChange={(e) => setAssignRubricId(e.target.value)}
                      className={`w-full ${surfaceInputClass}`}
                    >
                      <option value="">Optional attached rubric...</option>
                      {bundle.rubrics.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} ({r.subject})
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      required
                      placeholder="Instructions..."
                      value={assignInstr}
                      onChange={(e) => setAssignInstr(e.target.value)}
                      className={`w-full ${surfaceInputClass}`}
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      Publish Assignment
                    </button>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runMutation(
                        () =>
                          createAssessmentRubric({
                            title: rubricTitle,
                            subject: rubricSubject,
                            criteria: [
                              { name: rubricCrit1, weightPct: 40, descriptor: 'Demonstrated conceptual clarity' },
                              { name: rubricCrit2, weightPct: 35, descriptor: 'Logical evidence & step accuracy' },
                              { name: rubricCrit3, weightPct: 25, descriptor: 'Structured written communication' },
                            ],
                          }),
                        'Created weighted assessment rubric.'
                      ).then(() => setRubricTitle(''));
                    }}
                    className="space-y-2 p-3 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]"
                  >
                    <p className="text-xs font-bold text-[var(--pf-ink)]">
                      F64 Assessment Rubric Builder ({bundle.rubrics.length})
                    </p>
                    <input
                      type="text"
                      required
                      placeholder="Rubric title"
                      value={rubricTitle}
                      onChange={(e) => setRubricTitle(e.target.value)}
                      className={`w-full ${surfaceInputClass}`}
                    />
                    <input
                      type="text"
                      required
                      value={rubricSubject}
                      onChange={(e) => setRubricSubject(e.target.value)}
                      className={`w-full ${surfaceInputClass}`}
                    />
                    <input
                      type="text"
                      value={rubricCrit1}
                      onChange={(e) => setRubricCrit1(e.target.value)}
                      className="w-full px-2.5 py-1 text-[11px] bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)]"
                    />
                    <input
                      type="text"
                      value={rubricCrit2}
                      onChange={(e) => setRubricCrit2(e.target.value)}
                      className="w-full px-2.5 py-1 text-[11px] bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)]"
                    />
                    <input
                      type="text"
                      value={rubricCrit3}
                      onChange={(e) => setRubricCrit3(e.target.value)}
                      className="w-full px-2.5 py-1 text-[11px] bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)]"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-[var(--pf-success)] text-white dark:text-[#0F1117] text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Save Rubric
                    </button>
                  </form>
                </div>
              )}

              <div className="space-y-3 max-h-96 overflow-y-auto">
                {bundle.assignments.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">No class assignments posted yet.</p>
                ) : (
                  bundle.assignments.map((asg) => (
                    <div key={asg.id} className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-[var(--pf-accent)]">
                            {asg.subject} · {asg.curriculum}
                          </span>
                          <p className="text-sm font-semibold text-[var(--pf-ink)]">{asg.title}</p>
                        </div>
                        <span className="font-mono text-[var(--pf-muted)]">Due {asg.dueDate}</span>
                      </div>
                      <p className="text-[var(--pf-ink)]/85">{asg.instructions}</p>

                      {mode === 'student' && (
                        <div className="space-y-2 pt-2 border-t border-[var(--pf-border)]">
                          {asg.mySubmission ? (
                            <div className="p-2.5 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] space-y-1">
                              <p className="font-bold text-[var(--pf-success)] uppercase">
                                Status: {asg.mySubmission.status.replace('_', ' ')}
                                {asg.mySubmission.scorePct !== undefined ? ` · Score ${asg.mySubmission.scorePct}%` : ''}
                              </p>
                              <p className="text-[var(--pf-ink)]">{asg.mySubmission.submissionText}</p>
                              {asg.mySubmission.educatorFeedback && (
                                <p className="text-[var(--pf-accent)] font-medium">
                                  Educator Feedback: {asg.mySubmission.educatorFeedback}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                placeholder="Write your submission or solution..."
                                value={submissionDrafts[asg.id] || ''}
                                onChange={(e) =>
                                  setSubmissionDrafts((prev) => ({ ...prev, [asg.id]: e.target.value }))
                                }
                                className="w-full px-3 py-2 bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]"
                              />
                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="date"
                                  aria-label="Optional extension request date"
                                  value={extensionDrafts[asg.id] || ''}
                                  onChange={(e) =>
                                    setExtensionDrafts((prev) => ({ ...prev, [asg.id]: e.target.value }))
                                  }
                                  className="px-2.5 py-1.5 bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runMutation(
                                      () =>
                                        submitClassAssignment(asg.id, {
                                          studentId: student?.id,
                                          submissionText: submissionDrafts[asg.id] || '',
                                          extensionRequestedUntil: extensionDrafts[asg.id] || undefined,
                                        }),
                                      'Submitted class assignment.'
                                    )
                                  }
                                  className="px-4 py-1.5 bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] hover:bg-[var(--pf-accent-hover)] font-semibold rounded-lg transition-colors cursor-pointer"
                                >
                                  Submit Work / Request Extension
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {isStaff && (
                        <div className="pt-2 border-t border-[var(--pf-border)] space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--pf-muted)]">
                              By {asg.teacherName} · {asg.submissionCount} submission(s)
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                hapticSelection();
                                if (activeAssignId === asg.id) {
                                  setActiveAssignId(null);
                                  return;
                                }
                                const list = await fetchAssignmentSubmissions(asg.id);
                                setSubmissions(list);
                                setActiveAssignId(asg.id);
                              }}
                              className="font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
                            >
                              {activeAssignId === asg.id ? 'Hide Submissions' : 'Grade Submissions'}
                            </button>
                          </div>

                          {activeAssignId === asg.id && (
                            <div className="space-y-2">
                              {submissions.length === 0 ? (
                                <p className="text-[var(--pf-muted)]">No student submissions yet.</p>
                              ) : (
                                submissions.map((sub) => (
                                  <div key={sub.id} className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)] space-y-2">
                                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                                      <span>{sub.studentName}</span>
                                      <span className="uppercase text-[var(--pf-success)]">
                                        {sub.status}
                                        {sub.scorePct !== undefined ? ` · ${sub.scorePct}%` : ''}
                                      </span>
                                    </div>
                                    <p className="text-[var(--pf-ink)]/85">{sub.submissionText}</p>
                                    <div className="flex gap-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        placeholder="Score %"
                                        value={gradeScores[sub.id] ?? (sub.scorePct !== undefined ? String(sub.scorePct) : '')}
                                        onChange={(e) =>
                                          setGradeScores((prev) => ({ ...prev, [sub.id]: e.target.value }))
                                        }
                                        className="w-20 px-2 py-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)]"
                                      />
                                      <input
                                        type="text"
                                        placeholder="Educator feedback..."
                                        value={gradeNotes[sub.id] ?? sub.educatorFeedback}
                                        onChange={(e) =>
                                          setGradeNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                                        }
                                        className="flex-1 px-2.5 py-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-lg text-[var(--pf-ink)] placeholder:text-[var(--pf-muted)]"
                                      />
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await gradeAssignmentSubmission(sub.id, {
                                            scorePct: Number(gradeScores[sub.id] || 75),
                                            educatorFeedback: gradeNotes[sub.id] || 'Good structured reasoning.',
                                          });
                                          const list = await fetchAssignmentSubmissions(asg.id);
                                          setSubmissions(list);
                                          await loadSuite(true);
                                          hapticSuccess();
                                          setNotice({ type: 'success', message: `Graded ${sub.studentName}'s submission.` });
                                        }}
                                        className="px-3 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                                      >
                                        Save Grade
                                      </button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CURRICULUM COVERAGE, LESSON STUDIO, CLASS GAPS & DIFFICULTY ALERTS */}
      {subTab === 'curriculum_lessons' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* F61 Curriculum Outcome Coverage Tracker */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--pf-success)]" />
                Curriculum Coverage Tracker ({bundle.equityInsights.curriculumCoveragePct}%)
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {bundle.outcomes.map((out) => (
                  <div
                    key={out.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-start justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-[var(--pf-accent)]">
                        {out.outcomeCode} · {out.curriculum} · {out.subject}
                      </span>
                      <p className="text-[var(--pf-ink)] mt-0.5">{out.description}</p>
                    </div>
                    {isStaff ? (
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            () =>
                              toggleCurriculumCoverage(out.id, {
                                covered: !out.covered,
                                evidenceNote: 'Verified against classroom unit delivery.',
                                institutionId: instId || undefined,
                              }),
                            'Updated curriculum outcome status.'
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg font-semibold shrink-0 cursor-pointer transition-colors ${
                          out.covered
                            ? 'bg-[var(--pf-success)] text-white dark:text-[#0F1117]'
                            : 'bg-[var(--pf-surface)] border border-[var(--pf-border-strong)] text-[var(--pf-ink)] hover:bg-[var(--pf-border)]'
                        }`}
                      >
                        {out.covered ? 'Covered' : 'Mark Covered'}
                      </button>
                    ) : (
                      <span className={out.covered ? 'text-[var(--pf-success)] font-bold' : 'text-[var(--pf-muted)]'}>
                        {out.covered ? 'Covered' : 'Upcoming'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F62 Lesson Authoring Studio (Versioned + Provenance) */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[var(--pf-accent)]" />
                Lesson Authoring &amp; Publishing ({bundle.lessons.length})
              </h3>
              {isStaff && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        createLessonVersion({
                          title: lesTitle,
                          subject: lesSubject,
                          curriculum: lesCurriculum,
                          status: lesStatus,
                          sourceOrigin: lesOrigin,
                          contentMarkdown: lesBody,
                        }),
                      'Published lesson resource version.'
                    ).then(() => {
                      setLesTitle('');
                      setLesBody('');
                    });
                  }}
                  className="space-y-2 pb-3 border-b border-[var(--pf-border)]"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Lesson title"
                      value={lesTitle}
                      onChange={(e) => setLesTitle(e.target.value)}
                      className={subtleInputClass}
                    />
                    <input
                      type="text"
                      required
                      value={lesSubject}
                      onChange={(e) => setLesSubject(e.target.value)}
                      className={subtleInputClass}
                    />
                    <select
                      value={lesStatus}
                      onChange={(e) => setLesStatus(e.target.value as 'draft' | 'published')}
                      className={subtleInputClass}
                    >
                      <option value="published">Published (Visible to Learners)</option>
                      <option value="draft">Draft (Educators Only)</option>
                    </select>
                    <select
                      value={lesOrigin}
                      onChange={(e) => setLesOrigin(e.target.value as 'educator_authored' | 'ai_assisted_reviewed')}
                      className={subtleInputClass}
                    >
                      <option value="educator_authored">Educator Authored</option>
                      <option value="ai_assisted_reviewed">AI-Assisted &amp; Educator Reviewed</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder="Lesson plan objectives, examples & discussion questions..."
                    value={lesBody}
                    onChange={(e) => setLesBody(e.target.value)}
                    className={`w-full ${subtleInputClass}`}
                  />
                  <button
                    type="submit"
                    className="w-full py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    Save Lesson Version
                  </button>
                </form>
              )}

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {bundle.lessons.map((les) => (
                  <div
                    key={les.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                      <span>
                        {les.title} (v{les.versionNumber})
                      </span>
                      <span className="uppercase text-[var(--pf-success)]">{les.status}</span>
                    </div>
                    <p className="text-[11px] text-[var(--pf-accent)]">
                      {les.subject} · {les.sourceOrigin.replace(/_/g, ' ')} · By {les.authorName}
                    </p>
                    <p className="text-[var(--pf-ink)]/80 line-clamp-2">{les.contentMarkdown}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {isStaff && (
            <div className="grid lg:grid-cols-2 gap-6">
              {/* F66 Class Knowledge Gap Dashboard */}
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[var(--pf-accent)]" />
                  Cohort Knowledge Gap Analytics ({bundle.classKnowledgeGaps.length})
                </h3>
                {bundle.classKnowledgeGaps.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">
                    Diagnostic coverage is evenly distributed across cohort topics.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {bundle.classKnowledgeGaps.map((gap) => (
                      <div
                        key={gap.topicKey}
                        className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex justify-between items-center"
                      >
                        <div>
                          <p className="font-bold text-[var(--pf-ink)]">{gap.topicTitle}</p>
                          <p className="text-[var(--pf-muted)]">
                            {gap.subject} · {gap.studentsTested} tested · Avg calibration {gap.avgConfidenceAccuracyPct}%
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[var(--pf-danger)]">{gap.gapCount} gap(s)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* F19 Learning Difficulty Pattern Alerts */}
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[var(--pf-warning)]" />
                  Early Support Indicators ({bundle.difficultyAlerts.length})
                </h3>
                <p className="text-[11px] text-[var(--pf-muted)]">
                  Non-diagnostic support signals synthesized when multiple unresolved learning reflections cluster in a topic.
                </p>
                {bundle.difficultyAlerts.length === 0 ? (
                  <p className="text-xs text-[var(--pf-muted)]">No recurring difficulty clusters active right now.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {bundle.difficultyAlerts.map((al) => (
                      <div
                        key={al.id}
                        className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs space-y-1.5"
                      >
                        <div className="flex justify-between font-bold text-[var(--pf-ink)]">
                          <span>
                            {al.studentName} · {al.subject}
                          </span>
                          <span className="uppercase text-[var(--pf-accent)]">
                            {al.interventionStatus.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[var(--pf-muted)]">{al.patternSummary}</p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Educator scaffolding plan..."
                            value={alertNotes[al.id] ?? al.educatorActionNote}
                            onChange={(e) =>
                              setAlertNotes((prev) => ({ ...prev, [al.id]: e.target.value }))
                            }
                            className={`flex-1 px-2.5 py-1 ${surfaceInputClass}`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                () =>
                                  updateDifficultyAlert(al.id, {
                                    interventionStatus: 'supported',
                                    educatorActionNote: alertNotes[al.id] || 'Scheduled 1:1 worked examples.',
                                  }),
                                'Updated learner support action.'
                              )
                            }
                            className="px-3 py-1 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                          >
                            Mark Supported
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EQUITY INSIGHTS, TEACHING EXPERIMENTS, SCHOOL RESOURCES, PROGRAMMES, CPD, MARKETPLACE SUBMIT */}
      {subTab === 'operations_equity' && isStaff && (
        <div className="space-y-6">
          {/* F60 Educational Equity Insights */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Enrolled Cohort Learners</p>
              <p className="text-2xl font-bold font-mono text-[var(--pf-accent)] mt-1">
                {bundle.equityInsights.totalStudents}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Low-Bandwidth Users</p>
              <p className="text-2xl font-bold font-mono text-[var(--pf-success)] mt-1">
                {bundle.equityInsights.lowBandwidthAdoptionCount}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Unlogged Accommodations</p>
              <p className="text-2xl font-bold font-mono text-[var(--pf-danger)] mt-1">
                {bundle.equityInsights.missingAccommodationsCount}
              </p>
            </div>
            <div className="pf-card p-5">
              <p className="text-xs text-[var(--pf-muted)]">Priority Gap Subjects</p>
              <p className="text-xs font-bold text-[var(--pf-ink)] mt-2">
                {bundle.equityInsights.resourceAvailabilityGapSubjects.join(', ') || 'Balanced'}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F68 School Resource Inventory & Reservations */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[var(--pf-accent)]" />
                School Equipment &amp; Room Bookings ({bundle.schoolResources.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(
                    () =>
                      addSchoolInventoryItem({
                        itemName: invName,
                        category: invCategory,
                        quantityTotal: Number(invQty) || 1,
                        locationNote: invLoc,
                      }),
                    'Added shared school resource.'
                  ).then(() => setInvName(''));
                }}
                className="grid grid-cols-2 gap-2 pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Resource name"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className={subtleInputClass}
                />
                <select
                  value={invCategory}
                  onChange={(e) =>
                    setInvCategory(e.target.value as 'lab_kit' | 'textbook_set' | 'device_cart' | 'library_room')
                  }
                  className={subtleInputClass}
                >
                  <option value="lab_kit">Lab Kit</option>
                  <option value="textbook_set">Textbook Set</option>
                  <option value="device_cart">Device Cart</option>
                  <option value="library_room">Study Room</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                  className={subtleInputClass}
                />
                <button
                  type="submit"
                  className="py-1.5 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Add Inventory Item
                </button>
              </form>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {bundle.schoolResources.map((res) => (
                  <div
                    key={res.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-[var(--pf-ink)]">{res.itemName}</p>
                      <p className="text-[var(--pf-muted)]">
                        {res.quantityAvailable}/{res.quantityTotal} available · {res.locationNote}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runMutation(
                          () => bookSchoolInventoryItem(res.id, { bookingDate: bookDate, purpose: bookPurpose }),
                          `Reserved ${res.itemName} for ${bookDate}.`
                        )
                      }
                      className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                    >
                      Book
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* F67 Teaching Experiments + F69 Programmes */}
            <div className="space-y-6">
              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[var(--pf-success)]" />
                  Teaching Strategy Experiments ({bundle.teachingExperiments.length})
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(
                      () =>
                        createTeachingExperiment({
                          title: expTitle,
                          hypothesis: expHypothesis,
                          strategyUsed: expStrategy,
                          cohortObservation: expObservation,
                          confoundingFactors: expConfounders,
                        }),
                      'Logged pedagogy action experiment.'
                    ).then(() => {
                      setExpTitle('');
                      setExpHypothesis('');
                      setExpStrategy('');
                      setExpObservation('');
                      setExpConfounders('');
                    });
                  }}
                  className="grid grid-cols-2 gap-2 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Pedagogy trial title"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    className={`col-span-2 ${subtleInputClass}`}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Hypothesis"
                    value={expHypothesis}
                    onChange={(e) => setExpHypothesis(e.target.value)}
                    className={subtleInputClass}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Teaching strategy"
                    value={expStrategy}
                    onChange={(e) => setExpStrategy(e.target.value)}
                    className={subtleInputClass}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Cohort observation"
                    value={expObservation}
                    onChange={(e) => setExpObservation(e.target.value)}
                    className={subtleInputClass}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Confounding factors"
                    value={expConfounders}
                    onChange={(e) => setExpConfounders(e.target.value)}
                    className={subtleInputClass}
                  />
                  <button
                    type="submit"
                    className="col-span-2 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    Record Pedagogy Trial
                  </button>
                </form>
              </div>

              <div className="pf-card p-6 space-y-3">
                <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[var(--pf-accent)]" />
                  Institutional Programmes Evaluation ({bundle.programmes.length})
                </h3>
                {mode === 'admin' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runMutation(
                        () =>
                          addInstitutionalProgramme({
                            programmeName: progName,
                            objective: progObj,
                            participantsCount: Number(progCount) || 0,
                            outcomeSummary: progOutcome,
                          }),
                        'Saved institutional programme outcome.'
                      ).then(() => {
                        setProgName('');
                        setProgObj('');
                        setProgOutcome('');
                      });
                    }}
                    className="grid grid-cols-2 gap-2 text-xs"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Programme name"
                      value={progName}
                      onChange={(e) => setProgName(e.target.value)}
                      className={subtleInputClass}
                    />
                    <input
                      type="number"
                      min={1}
                      value={progCount}
                      onChange={(e) => setProgCount(e.target.value)}
                      className={subtleInputClass}
                    />
                    <input
                      type="text"
                      required
                      placeholder="Objective"
                      value={progObj}
                      onChange={(e) => setProgObj(e.target.value)}
                      className={`col-span-2 ${subtleInputClass}`}
                    />
                    <input
                      type="text"
                      required
                      placeholder="Measured outcome summary"
                      value={progOutcome}
                      onChange={(e) => setProgOutcome(e.target.value)}
                      className={`col-span-2 ${subtleInputClass}`}
                    />
                    <button
                      type="submit"
                      className="col-span-2 py-2 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                    >
                      Save Programme Outcome
                    </button>
                  </form>
                )}
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {bundle.programmes.map((p) => (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs"
                    >
                      <p className="font-bold text-[var(--pf-ink)]">
                        {p.programmeName} ({p.participantsCount} learners)
                      </p>
                      <p className="text-[var(--pf-muted)]">{p.outcomeSummary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* F70 Educator CPD Log */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--pf-success)]" />
                Teacher Professional Development (CPD) Log ({bundle.cpdRecords.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(
                    () =>
                      logTeacherCpd({
                        workshopTitle: cpdTitle,
                        hoursCompleted: Number(cpdHours) || 2,
                        reflectionNotes: cpdNotes,
                        completedDate: cpdDate,
                      }),
                    'Logged educator CPD credit.'
                  ).then(() => {
                    setCpdTitle('');
                    setCpdNotes('');
                  });
                }}
                className="grid grid-cols-3 gap-2 text-xs pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Workshop or micro-credential"
                  value={cpdTitle}
                  onChange={(e) => setCpdTitle(e.target.value)}
                  className={`col-span-2 ${subtleInputClass}`}
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={cpdHours}
                  onChange={(e) => setCpdHours(e.target.value)}
                  className={subtleInputClass}
                />
                <input
                  type="text"
                  required
                  placeholder="Classroom application reflection"
                  value={cpdNotes}
                  onChange={(e) => setCpdNotes(e.target.value)}
                  className={`col-span-2 ${subtleInputClass}`}
                />
                <button
                  type="submit"
                  className="py-1.5 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Log CPD
                </button>
              </form>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {bundle.cpdRecords.map((cpd) => (
                  <div
                    key={cpd.id}
                    className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex justify-between items-center gap-2"
                  >
                    <div>
                      <p className="font-bold text-[var(--pf-ink)]">
                        {cpd.workshopTitle} ({cpd.hoursCompleted} hrs)
                      </p>
                      <p className="text-[var(--pf-muted)]">
                        {cpd.teacherName} · {cpd.completedDate} · {cpd.verifiedByAdmin ? 'Admin Verified' : 'Pending Verification'}
                      </p>
                    </div>
                    {mode === 'admin' && !cpd.verifiedByAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(() => verifyTeacherCpd(cpd.id), 'Verified educator CPD.')
                        }
                        className="px-3 py-1.5 bg-[var(--pf-success)] text-white dark:text-[#0F1117] font-semibold rounded-lg cursor-pointer"
                      >
                        Verify
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* F91 Educator Content Marketplace Sharing */}
            <div className="pf-card p-6 space-y-4">
              <h3 className="text-base font-semibold text-[var(--pf-ink)] flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[var(--pf-accent)]" />
                Educator Resource Marketplace ({marketplace.length} approved)
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await submitMarketplaceListing({
                      title: mktTitle,
                      licenseType: mktLicense,
                      priceKes: Number(mktPrice) || 0,
                      versionTag: mktVersion,
                    });
                    setMktTitle('');
                    hapticSuccess();
                    setNotice({ type: 'success', message: res.message });
                  } catch (err) {
                    hapticError();
                    setNotice({ type: 'error', message: err instanceof Error ? err.message : 'Submission failed.' });
                  }
                }}
                className="grid grid-cols-2 gap-2 text-xs pb-3 border-b border-[var(--pf-border)]"
              >
                <input
                  type="text"
                  required
                  placeholder="Curriculum resource pack title"
                  value={mktTitle}
                  onChange={(e) => setMktTitle(e.target.value)}
                  className={`col-span-2 ${subtleInputClass}`}
                />
                <select
                  value={mktLicense}
                  onChange={(e) =>
                    setMktLicense(
                      e.target.value as 'open_educational_resource' | 'institutional_share' | 'commercial_pending_gateway'
                    )
                  }
                  className={subtleInputClass}
                >
                  <option value="open_educational_resource">Open OER (KES 0 Free)</option>
                  <option value="institutional_share">Institutional Share</option>
                  <option value="commercial_pending_gateway">Commercial (Pending Payment Gateway)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={mktPrice}
                  onChange={(e) => setMktPrice(e.target.value)}
                  placeholder="KES price"
                  className={subtleInputClass}
                />
                <button
                  type="submit"
                  className="col-span-2 py-2 bg-[var(--pf-accent)] hover:bg-[var(--pf-accent-hover)] text-[var(--pf-accent-ink)] font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Submit Resource to Marketplace Moderation
                </button>
              </form>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {marketplace.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs flex justify-between"
                  >
                    <div>
                      <p className="font-bold text-[var(--pf-ink)]">{m.title}</p>
                      <p className="text-[var(--pf-muted)]">
                        {m.authorName} · {m.licenseType.replace(/_/g, ' ')} · {m.versionTag}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-[var(--pf-success)]">
                      {m.priceKes === 0 ? 'Free OER' : `KES ${m.priceKes}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
