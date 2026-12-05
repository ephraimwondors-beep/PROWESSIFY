import React, { useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Target,
} from 'lucide-react';
import { getClientSessionHeaders, resolveApiUrl } from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  CareerSimulationEvaluation,
  CareerSimulationScenarioType,
  CareerSimulationTurn,
  StudentProfile,
  SupportedLanguage,
} from '../types/prowessify';

const SCENARIO_PRESETS: {
  type: CareerSimulationScenarioType;
  prompt: string;
}[] = [
  {
    type: 'Internship & Technical Screening',
    prompt:
      'Junior Software Engineering & Data Intern — behavioral and problem-solving screen with a technical team lead.',
  },
  {
    type: 'University & Scholarship Interview',
    prompt:
      'Competitive STEM & Leadership Scholarship panel interview — explain your impact and future academic direction.',
  },
  {
    type: 'Stakeholder Pitch & Demo',
    prompt:
      'Pitching a student-led school sustainability or civic technology proposal to the school board and community sponsors.',
  },
  {
    type: 'Team Conflict & Leadership',
    prompt:
      'Two teammates disagree on project scope 48 hours before the science fair deadline — align the team professionally.',
  },
];

interface CareerAiSimulationPanelProps {
  student: StudentProfile;
  language: SupportedLanguage;
}

export const CareerAiSimulationPanel: React.FC<CareerAiSimulationPanelProps> = ({
  student,
  language,
}) => {
  const [scenarioType, setScenarioType] = useState<CareerSimulationScenarioType>(
    'Internship & Technical Screening'
  );
  const [scenarioPrompt, setScenarioPrompt] = useState(SCENARIO_PRESETS[0].prompt);
  const [interviewerPersona, setInterviewerPersona] = useState('');
  const [scenarioBrief, setScenarioBrief] = useState('');
  const [turns, setTurns] = useState<CareerSimulationTurn[]>([]);
  const [latestEvaluation, setLatestEvaluation] = useState<CareerSimulationEvaluation | null>(null);

  const [studentResponse, setStudentResponse] = useState('');
  const [starting, setStarting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasActiveSession = turns.length > 0;

  const handleStartSimulation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!scenarioPrompt.trim() || starting || evaluating) return;
    setStarting(true);
    setError(null);
    setLatestEvaluation(null);
    hapticNav();
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/career-simulation'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          action: 'start',
          scenarioType,
          scenarioPrompt: scenarioPrompt.trim(),
          studentId: student.id,
          student,
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant data consent before AI Career Simulation can run.'
          );
        }
        throw new Error(data.error || 'Failed to launch career simulation.');
      }

      const persona =
        typeof data.interviewerPersona === 'string' && data.interviewerPersona.trim()
          ? data.interviewerPersona.trim()
          : 'Industry Panelist';
      setInterviewerPersona(persona);
      setScenarioBrief(typeof data.scenarioBrief === 'string' ? data.scenarioBrief.trim() : '');
      setTurns([
        {
          role: 'interviewer',
          speakerName: persona,
          text:
            typeof data.openingPrompt === 'string'
              ? data.openingPrompt.trim()
              : 'Tell me about a challenging project you completed recently and how you handled obstacles.',
        },
      ]);
      setStudentResponse('');
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setError(err instanceof Error ? err.message : 'Unable to start Career AI Simulation.');
    } finally {
      setStarting(false);
    }
  };

  const handleSubmitResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentResponse.trim() || evaluating || starting) return;
    const answer = studentResponse.trim();
    setEvaluating(true);
    setError(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/career-simulation'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          action: 'evaluate',
          scenarioType,
          scenarioPrompt: scenarioPrompt.trim(),
          studentResponse: answer,
          history: turns.map((t) => ({
            role: t.role,
            speakerName: t.speakerName,
            text: t.text,
          })),
          studentId: student.id,
          student,
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant data consent before AI Career Simulation can run.'
          );
        }
        throw new Error(data.error || 'Failed to evaluate simulation response.');
      }

      const evaluation: CareerSimulationEvaluation | undefined = data.evaluation;
      const nextReply =
        typeof data.interviewerReply === 'string' && data.interviewerReply.trim()
          ? data.interviewerReply.trim()
          : 'Thank you. Could you walk me through what you would measure next?';

      setTurns((prev) => [
        ...prev,
        {
          role: 'student',
          speakerName: student.fullName.split(' ')[0] || 'You',
          text: answer,
          evaluation,
        },
        {
          role: 'interviewer',
          speakerName: interviewerPersona || 'Industry Panelist',
          text: nextReply,
        },
      ]);
      if (evaluation) {
        setLatestEvaluation(evaluation);
      }
      setStudentResponse('');
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setError(err instanceof Error ? err.message : 'Unable to evaluate your response.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleReset = () => {
    hapticSelection();
    setTurns([]);
    setInterviewerPersona('');
    setScenarioBrief('');
    setLatestEvaluation(null);
    setStudentResponse('');
    setError(null);
  };

  return (
    <section className="pf-card p-6 space-y-5" aria-label="Career AI Simulation">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">
            Interview &amp; Workplace Communication Practice
          </p>
          <h3 className="text-lg font-semibold text-[var(--pf-ink)] mt-0.5 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[var(--pf-accent)]" />
            Career AI Simulation
          </h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Prompt any interview or industry scenario, respond in character, and receive structured coaching on clarity, structure, tone, and impact.
          </p>
        </div>

        {hasActiveSession && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-[var(--pf-ink)] rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer self-start lg:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Scenario
          </button>
        )}
      </div>

      {!student.parentalConsentVerified && (
        <div className="p-3.5 rounded-2xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-warning)]">
          <span className="font-semibold">Parental Consent Required:</span> External AI coaching is paused until a linked Parent/Guardian grants data consent in the Parent Portal.
        </div>
      )}

      {/* Scenario Setup */}
      <form
        onSubmit={handleStartSimulation}
        className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3.5"
      >
        <div className="flex flex-wrap gap-2">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.type}
              type="button"
              onClick={() => {
                hapticSelection();
                setScenarioType(preset.type);
                setScenarioPrompt(preset.prompt);
              }}
              className={`px-3 py-1.5 min-h-[32px] text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                scenarioType === preset.type
                  ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                  : 'bg-[var(--pf-surface)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:border-[var(--pf-accent)]/40'
              }`}
            >
              {preset.type}
            </button>
          ))}
        </div>

        <div className="grid md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="career-sim-type"
              className="block text-[11px] font-semibold text-[var(--pf-ink)] mb-1"
            >
              Simulation Mode
            </label>
            <select
              id="career-sim-type"
              value={scenarioType}
              onChange={(e) => setScenarioType(e.target.value as CareerSimulationScenarioType)}
              className="w-full px-3 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
            >
              <option value="Internship & Technical Screening">
                Internship &amp; Technical Screening
              </option>
              <option value="University & Scholarship Interview">
                University &amp; Scholarship Interview
              </option>
              <option value="Stakeholder Pitch & Demo">Stakeholder Pitch &amp; Demo</option>
              <option value="Team Conflict & Leadership">Team Conflict &amp; Leadership</option>
              <option value="Custom Scenario">Custom Scenario</option>
            </select>
          </div>

          <div className="md:col-span-6">
            <label
              htmlFor="career-sim-prompt"
              className="block text-[11px] font-semibold text-[var(--pf-ink)] mb-1"
            >
              Prompt Your Scenario or Target Role
            </label>
            <input
              id="career-sim-prompt"
              type="text"
              required
              value={scenarioPrompt}
              onChange={(e) => setScenarioPrompt(e.target.value)}
              placeholder="Describe the interview role, industry, or workplace scenario..."
              className="w-full px-3.5 py-2.5 min-h-[42px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={starting || evaluating || !scenarioPrompt.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-55 cursor-pointer whitespace-nowrap"
            >
              {starting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Starting...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {hasActiveSession ? 'Restart' : 'Start Sim'}
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 text-xs font-medium text-[var(--pf-danger)]">
          {error}
        </div>
      )}

      {!hasActiveSession ? (
        <div className="p-8 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-center space-y-2">
          <MessageSquare className="w-7 h-7 text-[var(--pf-accent)] mx-auto opacity-80" />
          <p className="text-sm font-semibold text-[var(--pf-ink)]">
            Ready to practice your professional communication
          </p>
          <p className="text-xs text-[var(--pf-muted)] max-w-lg mx-auto">
            Select a preset above or customize your own prompt, then click <strong>Start Sim</strong> to begin an interactive scenario with live rubric scoring.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Simulation Thread */}
          <div className="lg:col-span-7 space-y-4">
            {scenarioBrief && (
              <div className="p-3.5 rounded-xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20 text-xs text-[var(--pf-ink)]">
                <span className="font-semibold text-[var(--pf-accent)]">{interviewerPersona}: </span>
                <span className="text-[var(--pf-muted)]">{scenarioBrief}</span>
              </div>
            )}

            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {turns.map((turn, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    turn.role === 'student'
                      ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] ml-6'
                      : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] mr-6 border border-[var(--pf-border)]'
                  }`}
                >
                  <p
                    className={`text-[11px] font-semibold mb-1 ${
                      turn.role === 'student' ? 'opacity-80' : 'text-[var(--pf-accent)]'
                    }`}
                  >
                    {turn.speakerName}
                  </p>
                  <p>{turn.text}</p>
                </div>
              ))}
              {evaluating && (
                <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-xs text-[var(--pf-muted)] mr-6 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--pf-accent)]" />
                  <span>Evaluating clarity, structure, tone, and drafting your follow-up...</span>
                </div>
              )}
            </div>

            <form onSubmit={handleSubmitResponse} className="space-y-2.5 pt-2 border-t border-[var(--pf-border)]">
              <label
                htmlFor="career-sim-response"
                className="block text-xs font-semibold text-[var(--pf-ink)]"
              >
                Your Spoken / Written Response
              </label>
              <textarea
                id="career-sim-response"
                rows={3}
                required
                value={studentResponse}
                onChange={(e) => setStudentResponse(e.target.value)}
                placeholder="Draft a structured response (e.g., Situation, Task, Action, and measurable Result)..."
                className="w-full px-3.5 py-2.5 text-sm bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={evaluating || starting || !studentResponse.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-55 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {evaluating ? 'Coaching...' : 'Submit & Get Communication Feedback'}
                </button>
              </div>
            </form>
          </div>

          {/* Right: Actionable Professional Communication Rubric */}
          <aside className="lg:col-span-5 p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pf-border)]">
              <div>
                <p className="text-[11px] font-semibold text-[var(--pf-accent)]">Communication Rubric</p>
                <h4 className="text-sm font-semibold text-[var(--pf-ink)] flex items-center gap-1.5 mt-0.5">
                  <Target className="w-4 h-4 text-[var(--pf-accent)]" />
                  Actionable Coaching Feedback
                </h4>
              </div>
            </div>

            {!latestEvaluation ? (
              <p className="text-xs text-[var(--pf-muted)] py-6 text-center leading-relaxed">
                Submit your first response on the left to receive scores for clarity, STAR structure, professional tone, and concrete phrasing upgrades.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Clarity', value: latestEvaluation.clarity },
                    { label: 'Structure (STAR)', value: latestEvaluation.structure },
                    { label: 'Professional Tone', value: latestEvaluation.professionalTone },
                    { label: 'Evidence & Impact', value: latestEvaluation.evidenceAndImpact },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="p-3 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-border)]"
                    >
                      <p className="text-[11px] text-[var(--pf-muted)]">{metric.label}</p>
                      <p className="text-lg font-semibold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
                        {Math.min(100, Math.max(0, Math.round(metric.value)))}/100
                      </p>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--pf-success)] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    What Worked Well
                  </p>
                  <ul className="space-y-1 text-xs text-[var(--pf-ink)]">
                    {latestEvaluation.strengths.map((item, i) => (
                      <li key={i}>· {item}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--pf-accent)]">
                    Actionable Improvements
                  </p>
                  <ul className="space-y-1 text-xs text-[var(--pf-ink)]">
                    {latestEvaluation.actionableImprovements.map((item, i) => (
                      <li key={i}>· {item}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--pf-surface)] border border-[var(--pf-success)]/25 space-y-1">
                  <p className="text-[11px] font-semibold text-[var(--pf-success)]">
                    Polished Executive Rewrite
                  </p>
                  <p className="text-xs text-[var(--pf-ink)] leading-relaxed">
                    {latestEvaluation.polishedRewrite}
                  </p>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
};
