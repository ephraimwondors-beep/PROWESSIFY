import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  ExternalLink,
  Film,
  Globe,
  GraduationCap,
  Loader2,
  MessageSquare,
  Mic,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import type {
  AcademicRecord,
  CareerOpportunitiesResponse,
  ExtracurricularActivity,
  StudentProfile,
  SupportedLanguage,
} from '../types/prowessify';

type ChatModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-3.1-flash-lite';

type ChatbotRoleId =
  | 'socratic_stem'
  | 'writing_coach'
  | 'exam_strategist'
  | 'holistic_counselor';

interface GroundedSource {
  title: string;
  uri: string;
}

interface TutorMessage {
  role: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
  sources?: GroundedSource[];
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const CHAT_MODEL_OPTIONS: { id: ChatModelId; label: string; summary: string }[] = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', summary: 'General Tutor & Search' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', summary: 'Deep Reasoning' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', summary: 'Complex STEM' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', summary: 'Fast Revision' },
];

const CHATBOT_ROLE_OPTIONS: { id: ChatbotRoleId; label: string }[] = [
  { id: 'socratic_stem', label: 'Socratic STEM Mentor' },
  { id: 'writing_coach', label: 'Academic Writing Coach' },
  { id: 'exam_strategist', label: 'Exam & Rubric Strategist' },
  { id: 'holistic_counselor', label: 'Study Behavior Advisor' },
];

interface AiTutorPanelProps {
  student: StudentProfile;
  language: SupportedLanguage;
  suggestedSubject?: string;
}

export const AiTutorPanel: React.FC<AiTutorPanelProps> = ({
  student,
  language,
  suggestedSubject,
}) => {
  const [mode, setMode] = useState<'explain' | 'exercise' | 'revise' | 'quiz'>('explain');
  const [subject, setSubject] = useState(suggestedSubject || 'Mathematics');
  const [selectedModel, setSelectedModel] = useState<ChatModelId>('gemini-4-hydrogen');
  const [chatbotRole, setChatbotRole] = useState<ChatbotRoleId>('socratic_stem');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);

  const [question, setQuestion] = useState('');
  const buildWelcomeMessage = (): TutorMessage => ({
    role: 'assistant',
    text: `Hello ${student.fullName.split(' ')[0]}. I adapt explanations to your ${student.learningStyle} learning style and ${student.curriculum} curriculum. Choose a mode, persona, or model above—or use voice input—to begin.`,
    modelUsed: selectedModel,
  });

  const [messages, setMessages] = useState<TutorMessage[]>([buildWelcomeMessage()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Audio recording & transcription state
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Video generation studio state
  const [showVideoStudio, setShowVideoStudio] = useState(false);
  const [videoPrompt, setVideoPrompt] = useState(
    `Clear 3D educational animation illustrating a core ${suggestedSubject || 'Mathematics'} concept for ${student.curriculum} ${student.gradeLevel} learners, visual diagrams, clean lighting.`
  );
  const [videoAspectRatio, setVideoAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [generatedVideo, setGeneratedVideo] = useState<{
    src: string;
    aspectRatio: '16:9' | '9:16';
    mimeType: string;
    isDataUri: boolean;
  } | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const stopRecordingCleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const handleToggleRecording = async () => {
    setError(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenMime =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        stopRecordingCleanup();

        if (audioBlob.size === 0) {
          setError('No audio was captured. Please try speaking again.');
          return;
        }

        setTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              const base64Part = result.includes(',') ? result.split(',')[1] : result;
              resolve(base64Part);
            };
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(audioBlob);
          });

          const resp = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType,
              promptHint: `Transcribe this student study question about ${subject} (${student.curriculum}).`,
            }),
          });
          const data = await resp.json();
          if (!resp.ok) {
            throw new Error(data.error || 'Audio transcription failed.');
          }
          const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
          if (transcript) {
            setQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          } else {
            setError('Transcription returned empty text. Try speaking closer to the microphone.');
          }
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err: unknown) {
      stopRecordingCleanup();
      setIsRecording(false);
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Unable to access microphone.'
      );
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || loading) return;

    const userMsg = question.trim();
    setQuestion('');
    setError(null);

    const priorHistory = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    try {
      const resp = await fetch('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student,
          mode,
          subject,
          question: userMsg,
          history: priorHistory,
          language,
          model: selectedModel,
          chatbotRole,
          useSearchGrounding,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Tutor request failed.');
      }
      const safeSources: GroundedSource[] = Array.isArray(data.sources)
        ? data.sources.filter(
            (s: unknown): s is GroundedSource =>
              Boolean(
                s &&
                  typeof s === 'object' &&
                  'uri' in s &&
                  typeof (s as GroundedSource).uri === 'string' &&
                  isSafeHttpUrl((s as GroundedSource).uri)
              )
          )
        : [];

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply,
          modelUsed: data.modelUsed || selectedModel,
          sources: safeSources,
        },
      ]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Tutor.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetChat = () => {
    setError(null);
    setMessages([buildWelcomeMessage()]);
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoPrompt.trim() || generatingVideo) return;

    setVideoError(null);
    setGeneratingVideo(true);
    try {
      const resp = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: videoPrompt.trim(),
          aspectRatio: videoAspectRatio,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Educational video synthesis failed.');
      }

      const mimeType = typeof data.mimeType === 'string' ? data.mimeType : 'video/mp4';
      if (typeof data.data === 'string' && data.data.length > 0) {
        setGeneratedVideo({
          src: `data:${mimeType};base64,${data.data}`,
          aspectRatio: data.aspectRatio === '9:16' ? '9:16' : '16:9',
          mimeType,
          isDataUri: true,
        });
      } else if (typeof data.uri === 'string' && isSafeHttpUrl(data.uri)) {
        setGeneratedVideo({
          src: data.uri,
          aspectRatio: data.aspectRatio === '9:16' ? '9:16' : '16:9',
          mimeType,
          isDataUri: false,
        });
      } else {
        throw new Error('Video synthesis completed without a valid playback stream.');
      }
    } catch (err: unknown) {
      setVideoError(err instanceof Error ? err.message : 'Unable to generate video explainer.');
    } finally {
      setGeneratingVideo(false);
    }
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        {/* Header & Mode Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Adaptive AI Study Tutor</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tailored to {student.curriculum} · {student.learningStyle} · {student.gradeLevel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['explain', 'Explain'],
                  ['exercise', 'Exercises'],
                  ['revise', 'Revise'],
                  ['quiz', 'Quick Quiz'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMode(val)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === val
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-label="Tutor Subject"
              placeholder="Subject"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-36 bg-white"
            />

            <button
              type="button"
              onClick={() => setShowVideoStudio((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showVideoStudio
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              Video Studio
            </button>
          </div>
        </div>

        {/* Multi-Model Routing, Persona & Search Grounding Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="tutor-model-select"
              className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
            >
              Reasoning Model
            </label>
            <select
              id="tutor-model-select"
              value={useSearchGrounding ? 'gemini-4-hydrogen' : selectedModel}
              disabled={useSearchGrounding}
              onChange={(e) => setSelectedModel(e.target.value as ChatModelId)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 disabled:bg-slate-100 disabled:text-slate-500"
            >
              {CHAT_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} · {opt.summary}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="tutor-role-select"
              className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1"
            >
              Tutor Persona
            </label>
            <select
              id="tutor-role-select"
              value={chatbotRole}
              onChange={(e) => setChatbotRole(e.target.value as ChatbotRoleId)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              {CHATBOT_ROLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setUseSearchGrounding((v) => !v)}
              aria-pressed={useSearchGrounding}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                useSearchGrounding
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {useSearchGrounding ? 'Web Search: On' : 'Web Search: Off'}
            </button>

            <button
              type="button"
              onClick={handleResetChat}
              title="Reset conversation"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {/* Scrollable Multi-Turn Conversation Thread */}
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-lg text-sm whitespace-pre-wrap leading-relaxed ${
                m.role === 'user'
                  ? 'bg-blue-700 text-white ml-8'
                  : 'bg-slate-50 border border-slate-200 text-slate-800 mr-8'
              }`}
            >
              <div
                className={`flex items-center justify-between gap-2 text-[11px] font-medium mb-1 ${
                  m.role === 'user' ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                <span>{m.role === 'user' ? student.fullName.split(' ')[0] : 'Prowessify AI Tutor'}</span>
                {m.role === 'assistant' && m.modelUsed && (
                  <span className="font-mono text-[10px] text-slate-400">{m.modelUsed}</span>
                )}
              </div>
              <div>{m.text}</div>

              {m.sources && m.sources.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    Verified Web Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {m.sources.map((src, sIdx) => (
                      <a
                        key={`${src.uri}-${sIdx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-700 hover:text-blue-900 underline underline-offset-2"
                      >
                        <span>{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-500 mr-8 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
              <span>
                Preparing {useSearchGrounding ? 'web-grounded ' : ''}explanation adapted for{' '}
                {student.learningStyle}...
              </span>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Voice Transcription + Chat Input Form */}
        <form onSubmit={handleSend} className="flex flex-col sm:flex-row gap-2 pt-2">
          <div className="flex flex-1 gap-2">
            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={transcribing || loading}
              title={isRecording ? 'Stop voice recording' : 'Record voice question'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isRecording
                  ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              } disabled:opacity-50`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono tabular-nums">{formatDuration(recordingSeconds)}</span>
                </>
              ) : transcribing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Transcribing...</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span className="hidden sm:inline">Voice</span>
                </>
              )}
            </button>

            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                mode === 'exercise'
                  ? `Request practice exercises on ${subject}...`
                  : `Ask a question about ${subject} or use Voice...`
              }
              className="flex-1 px-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={loading || transcribing || !question.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>

      {/* Collapsible Educational Video Explainer Studio (gemini-omni-1.2-flash) */}
      {showVideoStudio && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <Film className="w-5 h-5 text-blue-700" />
                <h4 className="text-base font-bold text-slate-900">
                  Visual Concept Video Studio
                </h4>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Synthesize an 8-second 720p visual concept explainer with Gemini Omni 1.2 Flash.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {(['16:9', '9:16'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setVideoAspectRatio(ratio)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    videoAspectRatio === ratio
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ratio === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleGenerateVideo} className="space-y-3">
            <div>
              <label
                htmlFor="video-explainer-prompt"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Concept Visualization Prompt
              </label>
              <textarea
                id="video-explainer-prompt"
                rows={3}
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder={`Describe a visual science, math, or humanities concept in ${subject}...`}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setVideoPrompt(
                    `Animated step-by-step educational visualization explaining ${subject} for a ${student.curriculum} ${student.gradeLevel} student, crisp labeled geometry and diagrams.`
                  )
                }
                className="text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
              >
                Use current subject ({subject}) template
              </button>

              <button
                type="submit"
                disabled={generatingVideo || !videoPrompt.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {generatingVideo ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating 720p Video...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Generate Video Explainer
                  </>
                )}
              </button>
            </div>
          </form>

          {generatingVideo && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
              <span>
                Synthesizing 8-second {videoAspectRatio} educational video via Gemini Omni 1.2 Flash.
                This typically takes 30–120 seconds.
              </span>
            </div>
          )}

          {videoError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {videoError}
            </div>
          )}

          {generatedVideo && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Generated Explainer ({generatedVideo.aspectRatio})
                </span>
                {generatedVideo.isDataUri && (
                  <a
                    href={generatedVideo.src}
                    download={`prowessify-${subject.toLowerCase().replace(/\s+/g, '-')}-explainer.mp4`}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Download MP4
                  </a>
                )}
              </div>
              <div
                className={`mx-auto bg-slate-950 rounded-lg overflow-hidden ${
                  generatedVideo.aspectRatio === '9:16' ? 'max-w-xs aspect-[9/16]' : 'w-full aspect-video'
                }`}
              >
                <video
                  src={generatedVideo.src}
                  controls
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface CareerOpportunitiesPanelProps {
  student: StudentProfile;
  academics: AcademicRecord[];
  extracurriculars: ExtracurricularActivity[];
  language: SupportedLanguage;
}

export const CareerOpportunitiesPanel: React.FC<CareerOpportunitiesPanelProps> = ({
  student,
  academics,
  extracurriculars,
  language,
}) => {
  const [regionPreference, setRegionPreference] = useState('East Africa & Global');
  const [data, setData] = useState<CareerOpportunitiesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Google Search Grounding state
  const [searchQuery, setSearchQuery] = useState(
    `2026 university admission cluster points and open STEM scholarships for ${student.curriculum} graduates in ${regionPreference}`
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<{
    answer: string;
    sources: GroundedSource[];
  } | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/career-opportunities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student,
          academics,
          extracurriculars,
          regionPreference,
          language,
        }),
      });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result.error || 'Failed to match opportunities.');
      setData(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch career matches.');
    } finally {
      setLoading(false);
    }
  };

  const runLiveSearch = async (queryText: string) => {
    if (!queryText.trim() || searchLoading) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const resp = await fetch('/api/ai/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: queryText.trim(),
          student,
          regionPreference,
          language,
        }),
      });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result.error || 'Live search verification failed.');
      const safeSources: GroundedSource[] = Array.isArray(result.sources)
        ? result.sources.filter(
            (s: unknown): s is GroundedSource =>
              Boolean(
                s &&
                  typeof s === 'object' &&
                  'uri' in s &&
                  typeof (s as GroundedSource).uri === 'string' &&
                  isSafeHttpUrl((s as GroundedSource).uri)
              )
          )
        : [];
      setSearchResult({
        answer: typeof result.answer === 'string' ? result.answer : '',
        sources: safeSources,
      });
    } catch (err: unknown) {
      setSearchError(err instanceof Error ? err.message : 'Unable to verify live opportunities.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Career Guidance, Universities & Scholarships
          </h3>
          <p className="text-sm text-slate-600 mt-1">
            Matches careers, university degree requirements, and scholarship opportunities using both academic results and extracurricular talents.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <select
            value={regionPreference}
            onChange={(e) => setRegionPreference(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="East Africa & Global">East Africa & Global</option>
            <option value="Kenya & East Africa Universities">Kenya & East Africa</option>
            <option value="United Kingdom & Europe">UK & Europe</option>
            <option value="North America & Canada">North America</option>
          </select>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Analyzing Fit...' : 'Discover Pathways'}
          </button>
        </div>
      </div>

      {/* Live Google Search Verification Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-700" />
            <h4 className="text-base font-bold text-slate-900">
              Live Web Verification (Admission Cutoffs & Scholarships)
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500">gemini-4-hydrogen · googleSearch</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLiveSearch(searchQuery);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Verify current scholarship deadlines, KUCCPS/IB cutoffs, or exam dates..."
            className="flex-1 px-4 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={searchLoading || !searchQuery.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {searchLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            {searchLoading ? 'Searching...' : 'Verify Live'}
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {[
            `2026 KUCCPS degree cluster cutoffs and engineering requirements`,
            `Active international undergraduate scholarships 2026 deadlines`,
            `${student.curriculum} curriculum university entry requirements ${regionPreference}`,
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setSearchQuery(preset);
                runLiveSearch(preset);
              }}
              className="px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer text-left"
            >
              {preset}
            </button>
          ))}
        </div>

        {searchError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {searchError}
          </div>
        )}

        {searchResult && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {searchResult.answer}
            </div>
            {searchResult.sources.length > 0 && (
              <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Grounded Sources
                </p>
                <div className="flex flex-wrap gap-3">
                  {searchResult.sources.map((src, idx) => (
                    <a
                      key={`${src.uri}-${idx}`}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-700 hover:text-blue-900 underline underline-offset-2"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}

      {!data && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Compass className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            Generate personalized career and university recommendations
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click Discover Pathways to analyze {student.fullName}&apos;s interests ({student.interests.join(', ')}), talents, and academic history.
          </p>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          {/* Matched Careers */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900">Recommended Career Tracks</h4>
            <div className="grid md:grid-cols-3 gap-4">
              {data.careers.map((c) => (
                <div key={c.title} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-bold text-sm text-slate-900">{c.title}</h5>
                    <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                      {c.fitScore}% Fit
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{c.rationale}</p>
                  <p className="text-[11px] text-slate-500 pt-1">
                    Build: {c.keySkillsToBuild.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* University Course Comparisons */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-blue-700" />
              <h4 className="text-base font-bold text-slate-900">University Courses & Admission Benchmarks</h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4 font-medium">Degree Program</th>
                    <th className="py-2 pr-4 font-medium">Institution / Region</th>
                    <th className="py-2 pr-4 font-medium">Admission Benchmark</th>
                    <th className="py-2 font-medium">Holistic Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.universityPrograms.map((u, idx) => (
                    <tr key={idx}>
                      <td className="py-3 pr-4 font-medium text-slate-900">{u.programName}</td>
                      <td className="py-3 pr-4 text-slate-600">
                        {u.institutionExample} · {u.region}
                      </td>
                      <td className="py-3 pr-4 text-xs font-mono text-slate-700">{u.admissionBenchmark}</td>
                      <td className="py-3 text-xs text-slate-600">{u.matchReason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Scholarships */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-700" />
              <h4 className="text-base font-bold text-slate-900">Scholarship Recommendations</h4>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {data.scholarships.map((s, idx) => (
                <div key={idx} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-bold text-sm text-slate-900">{s.name}</h5>
                    <span className="text-xs text-emerald-700 font-medium">{s.focusArea}</span>
                  </div>
                  <p className="text-xs text-slate-700">Eligibility: {s.eligibilityCriteria}</p>
                  <p className="text-xs text-slate-500">Action: {s.preparationTip}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

