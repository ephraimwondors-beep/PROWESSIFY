import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { deleteFocusSession, logFocusSession } from '../lib/apiClient';
import { hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type { AcademicRecord, FocusSession } from '../types/prowessify';

type TimerPresetKey = 'focus25' | 'deep50' | 'break5';

interface TimerPreset {
  key: TimerPresetKey;
  label: string;
  minutes: number;
  isBreak: boolean;
  sessionMode: FocusSession['sessionMode'];
}

const TIMER_PRESETS: TimerPreset[] = [
  { key: 'focus25', label: '25m Focus', minutes: 25, isBreak: false, sessionMode: '25m Focus' },
  { key: 'deep50', label: '50m Deep Block', minutes: 50, isBreak: false, sessionMode: '50m Deep Block' },
  { key: 'break5', label: '5m Break', minutes: 5, isBreak: true, sessionMode: 'Custom' },
];

interface FocusTimerPanelProps {
  studentId: string;
  academics: AcademicRecord[];
  sessions: FocusSession[];
  canEdit: boolean;
  onSessionsChanged: (sessions: FocusSession[]) => void;
  onError: (err: unknown, fallback: string) => void;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Ignore audio context restriction errors
  }
}

export const FocusTimerPanel: React.FC<FocusTimerPanelProps> = ({
  studentId,
  academics,
  sessions,
  canEdit,
  onSessionsChanged,
  onError,
}) => {
  const subjectOptions = useMemo(() => {
    const fromRecords = academics.map((a) => a.subject.trim()).filter(Boolean);
    return Array.from(
      new Set([
        ...fromRecords,
        'Mathematics',
        'Integrated Science',
        'English & Literature',
        'Computer Studies',
        'General Study',
      ])
    );
  }, [academics]);

  const [presetKey, setPresetKey] = useState<TimerPresetKey>('focus25');
  const activePreset = TIMER_PRESETS.find((p) => p.key === presetKey) || TIMER_PRESETS[0];

  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [subject, setSubject] = useState(subjectOptions[0] || 'Mathematics');
  const [sessionLabel, setSessionLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const totalPresetSeconds = activePreset.minutes * 60;
  const elapsedSeconds = Math.max(0, totalPresetSeconds - secondsLeft);
  const completedRef = useRef(false);

  // Keep selected subject valid when student changes
  useEffect(() => {
    setSubject((prev) =>
      subjectOptions.includes(prev) ? prev : subjectOptions[0] || 'Mathematics'
    );
  }, [studentId, subjectOptions]);

  const onSessionsChangedRef = useRef(onSessionsChanged);
  onSessionsChangedRef.current = onSessionsChanged;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  const persistSession = useCallback(
    async (durationMinutes: number, mode: FocusSession['sessionMode']) => {
      if (!canEdit) return;
      setSaving(true);
      setStatusMessage(null);
      try {
        const created = await logFocusSession(studentId, {
          subject: subject.trim() || 'General Study',
          sessionLabel: sessionLabel.trim() || `${subject.trim() || 'Study'} Pomodoro Session`,
          durationMinutes,
          sessionMode: mode,
          completedAt: new Date().toISOString(),
        });
        onSessionsChangedRef.current([created, ...sessionsRef.current]);
        setSessionLabel('');
        hapticSuccess();
        setStatusMessage(
          `Logged ${created.durationMinutes} min ${created.subject} session to your Deep Work profile.`
        );
      } catch (err) {
        onErrorRef.current(err, 'Unable to log focus session.');
      } finally {
        setSaving(false);
      }
    },
    [canEdit, sessionLabel, studentId, subject]
  );

  const persistSessionRef = useRef(persistSession);
  persistSessionRef.current = persistSession;

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setIsRunning(false);
          if (!completedRef.current) {
            completedRef.current = true;
            playGentleChime();
            if (!activePreset.isBreak && canEdit) {
              void persistSessionRef.current(activePreset.minutes, activePreset.sessionMode);
            } else if (activePreset.isBreak) {
              setStatusMessage('5-minute recharge break complete. Ready for your next focus sprint.');
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, activePreset.isBreak, activePreset.minutes, activePreset.sessionMode, canEdit]);

  const handleSelectPreset = (preset: TimerPreset) => {
    hapticSelection();
    setIsRunning(false);
    completedRef.current = false;
    setPresetKey(preset.key);
    setSecondsLeft(preset.minutes * 60);
    setStatusMessage(null);
  };

  const handleToggleStart = () => {
    hapticNav();
    if (secondsLeft === 0) {
      completedRef.current = false;
      setSecondsLeft(totalPresetSeconds);
    }
    setStatusMessage(null);
    setIsRunning((prev) => !prev);
  };

  const handleReset = () => {
    hapticSelection();
    setIsRunning(false);
    completedRef.current = false;
    setSecondsLeft(totalPresetSeconds);
  };

  const handleManualLog = async () => {
    if (!canEdit || activePreset.isBreak) return;
    const mins =
      elapsedSeconds >= 60 ? Math.max(1, Math.round(elapsedSeconds / 60)) : activePreset.minutes;
    setIsRunning(false);
    completedRef.current = false;
    setSecondsLeft(totalPresetSeconds);
    await persistSession(mins, activePreset.sessionMode);
  };

  const handleDeleteSession = async (sessionId: string) => {
    setDeletingId(sessionId);
    try {
      await deleteFocusSession(studentId, sessionId);
      onSessionsChanged(sessions.filter((s) => s.id !== sessionId));
      hapticSelection();
    } catch (err) {
      onError(err, 'Unable to remove focus session.');
    } finally {
      setDeletingId(null);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const progressFraction =
    totalPresetSeconds > 0 ? Math.min(1, Math.max(0, elapsedSeconds / totalPresetSeconds)) : 0;
  const ringRadius = 54;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressFraction);

  const deepWorkStats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    let totalMinutes = 0;
    let todayMinutes = 0;
    const bySubject = new Map<string, number>();

    for (const s of sessions) {
      totalMinutes += s.durationMinutes;
      if (s.completedAt.slice(0, 10) === todayPrefix) {
        todayMinutes += s.durationMinutes;
      }
      bySubject.set(s.subject, (bySubject.get(s.subject) ?? 0) + s.durationMinutes);
    }

    let topSubject = 'None yet';
    let topMins = 0;
    bySubject.forEach((mins, subj) => {
      if (mins > topMins) {
        topMins = mins;
        topSubject = subj;
      }
    });

    return {
      totalMinutes,
      totalHoursLabel: (totalMinutes / 60).toFixed(1),
      todayMinutes,
      sessionCount: sessions.length,
      topSubject,
    };
  }, [sessions]);

  return (
    <div className="pf-card p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--pf-border)]">
        <div>
          <p className="text-xs font-semibold text-[var(--pf-accent)]">Personal Development · Deep Work</p>
          <h3 className="text-lg font-bold text-[var(--pf-ink)] mt-0.5">Focus Timer (Pomodoro)</h3>
          <p className="text-xs text-[var(--pf-muted)] mt-0.5">
            Run a 25-minute focused study block and accumulate verified Deep Work hours in your learner profile.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl self-start sm:self-auto">
          {TIMER_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                presetKey === preset.key
                  ? 'bg-[var(--pf-surface)] text-[var(--pf-accent)] shadow-sm'
                  : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {!canEdit && (
        <div className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
          Viewing Deep Work history in read-only mode. Students and linked educators can log new focus sessions.
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-[var(--pf-success-soft)] border border-[var(--pf-success)]/25 text-xs font-medium text-[var(--pf-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Countdown Dial & Controls */}
        <div className="lg:col-span-6 p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128" aria-hidden="true">
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--pf-border-strong)"
                  strokeWidth="8"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke={activePreset.isBreak ? 'var(--pf-success)' : 'var(--pf-accent)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  aria-live="off"
                  className="text-2xl font-bold font-mono tabular-nums text-[var(--pf-ink)] tracking-tight"
                >
                  {mm}:{ss}
                </span>
                <span className="text-[11px] font-medium text-[var(--pf-muted)] mt-0.5">
                  {activePreset.label}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--pf-ink)] mb-1">
                  Subject Focus
                </label>
                <select
                  value={subject}
                  disabled={!canEdit}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl disabled:opacity-60"
                >
                  {subjectOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--pf-ink)] mb-1">
                  Session Target (Optional)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={sessionLabel}
                  onChange={(e) => setSessionLabel(e.target.value)}
                  placeholder="e.g., Solve 10 quadratic past-paper problems"
                  className="w-full px-3 py-2 min-h-[38px] text-xs bg-[var(--pf-surface)] text-[var(--pf-ink)] border border-[var(--pf-border)] rounded-xl disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--pf-border)]">
            <button
              type="button"
              onClick={handleToggleStart}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] transition-colors cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause Timer
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  {elapsedSeconds > 0 && secondsLeft > 0 ? 'Resume Focus' : 'Start Focus'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] bg-[var(--pf-surface)] border border-[var(--pf-border)] text-xs font-semibold text-[var(--pf-ink)] rounded-xl hover:opacity-85 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[var(--pf-muted)]" />
              Reset
            </button>

            {canEdit && !activePreset.isBreak && (
              <button
                type="button"
                disabled={saving}
                onClick={handleManualLog}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[40px] bg-[var(--pf-success)] text-white text-xs font-semibold rounded-xl hover:opacity-90 disabled:opacity-60 cursor-pointer ml-auto"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving
                  ? 'Logging...'
                  : elapsedSeconds >= 60
                    ? `Log ${Math.max(1, Math.round(elapsedSeconds / 60))}m Elapsed`
                    : `Complete & Log ${activePreset.minutes}m`}
              </button>
            )}
          </div>
        </div>

        {/* Right: Deep Work Profile Stats & Session History */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-[var(--pf-accent-soft)] border border-[var(--pf-accent)]/20">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Deep Work Total</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-accent)] mt-0.5">
                {deepWorkStats.totalHoursLabel} hrs
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Focused Today</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-success)] mt-0.5">
                {deepWorkStats.todayMinutes}m
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)]">
              <p className="text-[11px] font-medium text-[var(--pf-muted)]">Sessions</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[var(--pf-ink)] mt-0.5">
                {deepWorkStats.sessionCount}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--pf-ink)]">Recent Focus Sessions</span>
              <span className="text-[11px] text-[var(--pf-muted)]">
                Top subject: <strong className="text-[var(--pf-accent)]">{deepWorkStats.topSubject}</strong>
              </span>
            </div>

            {sessions.length === 0 ? (
              <div className="p-5 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] text-center space-y-1">
                <Clock className="w-5 h-5 text-[var(--pf-accent)] mx-auto opacity-75" />
                <p className="text-xs font-medium text-[var(--pf-ink)]">No Deep Work sessions logged yet</p>
                <p className="text-[11px] text-[var(--pf-muted)]">
                  Start a 25-minute timer block to record your first focused session.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {sessions.slice(0, 8).map((s) => (
                  <div
                    key={s.id}
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--pf-ink)] truncate">
                        {s.subject} · {s.sessionLabel}
                      </p>
                      <p className="text-[11px] text-[var(--pf-muted)] font-mono tabular-nums">
                        {s.durationMinutes} min · {s.sessionMode} · {s.completedAt.slice(0, 10)}
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => handleDeleteSession(s.id)}
                        aria-label={`Remove focus session ${s.sessionLabel}`}
                        className="p-1.5 rounded-lg text-[var(--pf-muted)] hover:text-[var(--pf-danger)] hover:bg-[var(--pf-surface)] cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
