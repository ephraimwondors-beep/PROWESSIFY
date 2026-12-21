import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  ExternalLink,
  Film,
  Globe,
  GraduationCap,
  Info,
  Loader2,
  MessageSquare,
  Mic,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import { getClientSessionHeaders, resolveApiUrl } from '../lib/apiClient';
import { hapticError, hapticNav, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  AcademicRecord,
  CareerOpportunitiesResponse,
  ExtracurricularActivity,
  StudentProfile,
  SupportedLanguage,
} from '../types/prowessify';

type ChatModelId =
  | 'prowessify-edu-core-v1'
  | 'prowessify-edu-mid-14b'
  | 'prowessify-edu-fast-8b'
  | 'prowessify-local-hybrid-v1';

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

interface TutorEngineStatus {
  inferenceConfigured: boolean;
  hostedAiConfigured: boolean;
  hostedModelId: string;
  sttConfigured: boolean;
  activeModelId: string;
  executionMode: string;
}

interface BrowserSpeechRecognitionResultEvent {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognitionInstance;

function getBrowserSpeechRecognition(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[var(--pf-ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function formatTutorEngineLabel(modelUsed?: string): string {
  if (!modelUsed) return '';
  if (modelUsed === 'prowessify-local-hybrid-v1') return 'Local Tutor';
  if (modelUsed === 'gemini-3.5-flash-lite') return 'Fast Live AI';
  if (modelUsed === 'gemini-helium') return 'Live AI';
  if (modelUsed.startsWith('prowessify-edu-')) return 'Study Tutor';
  return modelUsed;
}

const CHATBOT_ROLE_OPTIONS: { id: ChatbotRoleId; label: string }[] = [
  { id: 'socratic_stem', label: 'Socratic STEM Mentor' },
  { id: 'writing_coach', label: 'Academic Writing Coach' },
  { id: 'exam_strategist', label: 'Exam & Rubric Strategist' },
  { id: 'holistic_counselor', label: 'Study Behavior Advisor' },
];

const SUBJECT_PRESETS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'English',
  'Computer Science',
  'Critical Thinking',
  'History',
  'Geography',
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
  const [selectedModel, setSelectedModel] = useState<ChatModelId>('prowessify-local-hybrid-v1');
  const [chatbotRole, setChatbotRole] = useState<ChatbotRoleId>('socratic_stem');
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);
  const [engineStatus, setEngineStatus] = useState<TutorEngineStatus | null>(null);

  const [question, setQuestion] = useState('');
  const buildWelcomeMessage = (): TutorMessage => ({
    role: 'assistant',
    text: `Hi ${student.fullName.split(' ')[0]}! I'm ready to help with **${student.curriculum} · ${suggestedSubject || 'Mathematics'}**, adapted for your ${student.learningStyle} style.\n\nTry asking a topic, pasting a math equation like *"solve 2x + 4 = 10"*, or tapping one of the quick starters on the right.`,
  });

  const [messages, setMessages] = useState<TutorMessage[]>([buildWelcomeMessage()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognitionInstance | null>(null);
  const timerRef = useRef<number | null>(null);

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
    let active = true;
    fetch(resolveApiUrl('/api/intelligence/status'), {
      credentials: 'include',
      headers: getClientSessionHeaders(),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const st = data.status && typeof data.status === 'object' ? data.status : data;
        const inferenceConfigured = Boolean(st.inferenceConfigured);
        const hostedAiConfigured = Boolean(st.hostedAiConfigured);
        const hostedModelId = typeof st.hostedModelId === 'string' ? st.hostedModelId : '';
        const sttConfigured = Boolean(st.sttConfigured);
        const activeModelId =
          typeof st.activeModelId === 'string'
            ? st.activeModelId
            : 'prowessify-local-hybrid-v1';
        setEngineStatus({
          inferenceConfigured,
          hostedAiConfigured,
          hostedModelId,
          sttConfigured,
          activeModelId,
          executionMode: String(st.executionMode || 'local_deterministic_hybrid'),
        });
        if (inferenceConfigured || hostedAiConfigured) {
          setSelectedModel('prowessify-edu-core-v1');
        } else {
          setSelectedModel('prowessify-local-hybrid-v1');
        }
      })
      .catch(() => {
        // Silently default to local mode indicator if status fetch fails.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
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
    setVoiceNote(null);

    if (isRecording) {
      hapticNav();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
        stopRecordingCleanup();
        setIsRecording(false);
        return;
      }
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    // If self-hosted STT is NOT attached, use instant browser dictation when supported
    if (!engineStatus?.sttConfigured) {
      const RecognitionCtor = getBrowserSpeechRecognition();
      if (RecognitionCtor) {
        try {
          hapticNav();
          const recognition = new RecognitionCtor();
          recognition.lang = language === 'sw' ? 'sw-KE' : language === 'fr' ? 'fr-FR' : 'en-US';
          recognition.interimResults = false;
          recognition.maxAlternatives = 1;
          recognition.onresult = (event) => {
            const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
            if (transcript) {
              hapticSuccess();
              setQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
              setVoiceNote('Transcribed with browser dictation.');
            }
          };
          recognition.onerror = (event) => {
            hapticError();
            setError(
              event.error === 'not-allowed'
                ? 'Microphone permission was blocked. Allow microphone access in your browser to use voice input.'
                : 'Browser dictation could not hear speech. Please try again or type your question.'
            );
            setIsRecording(false);
            stopRecordingCleanup();
            recognitionRef.current = null;
          };
          recognition.onend = () => {
            setIsRecording(false);
            stopRecordingCleanup();
            recognitionRef.current = null;
          };
          recognitionRef.current = recognition;
          setRecordingSeconds(0);
          setIsRecording(true);
          setVoiceNote('Listening using browser dictation...');
          timerRef.current = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
          recognition.start();
          return;
        } catch {
          recognitionRef.current = null;
          stopRecordingCleanup();
          setIsRecording(false);
        }
      }

      hapticError();
      setVoiceNote(
        'Voice transcription server is not connected yet and this browser does not support built-in dictation. You can type your question directly below.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      hapticError();
      setError('Microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      hapticNav();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenMime = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) audioChunksRef.current.push(event.data);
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

          const resp = await fetch(resolveApiUrl('/api/ai/transcribe'), {
            method: 'POST',
            credentials: 'include',
            headers: getClientSessionHeaders(),
            body: JSON.stringify({
              studentId: student.id,
              audioBase64: base64Audio,
              mimeType,
              promptHint: `Transcribe this student study question about ${subject} (${student.curriculum}).`,
            }),
          });
          const data = await resp.json();
          if (!resp.ok) {
            if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
              throw new Error(
                'Parental Consent Required: A linked Parent/Guardian must grant data consent before AI voice transcription can run.'
              );
            }
            throw new Error(data.error || 'Audio transcription failed.');
          }
          const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
          if (transcript) {
            hapticSuccess();
            setQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          } else {
            hapticError();
            setError('Transcription returned empty text. Try speaking closer to the microphone.');
          }
        } catch (err: unknown) {
          hapticError();
          setError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch (err: unknown) {
      stopRecordingCleanup();
      setIsRecording(false);
      hapticError();
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Unable to access microphone.'
      );
    }
  };

  const sendMessageText = async (rawText: string, overrideMode?: typeof mode) => {
    const userMsg = rawText.trim();
    if (!userMsg || loading) return;

    const activeMode = overrideMode || mode;
    if (overrideMode) setMode(overrideMode);
    setQuestion('');
    setError(null);
    setVoiceNote(null);

    const priorHistory = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    const sanitizeSources = (raw: unknown): GroundedSource[] =>
      Array.isArray(raw)
        ? raw.filter(
            (s: unknown): s is GroundedSource =>
              Boolean(
                s &&
                  typeof s === 'object' &&
                  'uri' in s &&
                  typeof (s as GroundedSource).uri === 'string' &&
                  (isSafeHttpUrl((s as GroundedSource).uri) ||
                    (s as GroundedSource).uri.startsWith('#curriculum-kb-'))
              )
          )
        : [];

    let placeholderAdded = false;
    let receivedAnyDelta = false;
    const updateLastAssistant = (updater: (prev: TutorMessage) => TutorMessage) => {
      setMessages((prev) => {
        if (prev.length === 0) return prev;
        const idx = prev.length - 1;
        const target = prev[idx];
        if (!target || target.role !== 'assistant') return prev;
        const next = prev.slice();
        next[idx] = updater(target);
        return next;
      });
    };

    try {
      const resp = await fetch(resolveApiUrl('/api/ai/tutor'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...getClientSessionHeaders(),
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          studentId: student.id,
          student,
          mode: activeMode,
          subject,
          question: userMsg,
          history: priorHistory,
          language,
          model: selectedModel,
          chatbotRole,
          useSearchGrounding,
          stream: true,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';

      if (!resp.ok) {
        let data: { error?: string; code?: string } = {};
        try {
          data = await resp.json();
        } catch {
          data = {};
        }
        if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant data consent before using the AI Tutor.'
          );
        }
        throw new Error(data.error || 'Tutor request failed.');
      }

      if (contentType.includes('text/event-stream') && resp.body) {
        placeholderAdded = true;
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: '', modelUsed: undefined, sources: [] },
        ]);

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamError: string | null = null;

        const handleBlock = (rawBlock: string) => {
          const lines = rawBlock.split('\n');
          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
          if (dataLines.length === 0) return;
          const payloadStr = dataLines.join('\n');
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(payloadStr) as Record<string, unknown>;
          } catch {
            return;
          }

          if (eventName === 'meta') {
            const safeSources = sanitizeSources(payload.sources);
            const metaModel =
              typeof payload.modelUsed === 'string' ? payload.modelUsed : undefined;
            updateLastAssistant((msg) => ({
              ...msg,
              modelUsed: metaModel || msg.modelUsed,
              sources: safeSources.length > 0 ? safeSources : msg.sources,
            }));
          } else if (eventName === 'delta') {
            const chunk = typeof payload.text === 'string' ? payload.text : '';
            if (chunk) {
              if (!receivedAnyDelta) {
                receivedAnyDelta = true;
                setLoading(false);
              }
              updateLastAssistant((msg) => ({
                ...msg,
                text: `${msg.text}${chunk}`,
              }));
            }
          } else if (eventName === 'done') {
            const finalReply =
              typeof payload.reply === 'string' ? payload.reply : undefined;
            const finalModel =
              typeof payload.modelUsed === 'string' ? payload.modelUsed : selectedModel;
            const finalSources = sanitizeSources(payload.sources);
            updateLastAssistant((msg) => ({
              ...msg,
              text: finalReply !== undefined ? finalReply : msg.text,
              modelUsed: finalModel,
              sources: finalSources,
            }));
          } else if (eventName === 'error') {
            streamError =
              typeof payload.error === 'string'
                ? payload.error
                : 'Unable to reach AI Tutor.';
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            if (block.trim()) handleBlock(block);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          handleBlock(buffer);
        }

        if (streamError) {
          throw new Error(streamError);
        }
        hapticSuccess();
        return;
      }

      const data = await resp.json();
      const safeSources = sanitizeSources(data.sources);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply,
          modelUsed: data.modelUsed || selectedModel,
          sources: safeSources,
        },
      ]);
      hapticSuccess();
    } catch (err: unknown) {
      if (placeholderAdded && !receivedAnyDelta) {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant' && !last.text) {
            return prev.slice(0, -1);
          }
          return prev;
        });
      }
      hapticError();
      setError(err instanceof Error ? err.message : 'Unable to reach AI Tutor.');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessageText(question);
  };

  const handleResetChat = () => {
    hapticSelection();
    setError(null);
    setVoiceNote(null);
    setMessages([buildWelcomeMessage()]);
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoPrompt.trim() || generatingVideo) return;

    setVideoError(null);
    setGeneratingVideo(true);
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/generate-video'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          studentId: student.id,
          prompt: videoPrompt.trim(),
          aspectRatio: videoAspectRatio,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || data.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant consent before generating AI video explainers.'
          );
        }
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
        hapticSuccess();
      } else if (typeof data.uri === 'string' && isSafeHttpUrl(data.uri)) {
        setGeneratedVideo({
          src: data.uri,
          aspectRatio: data.aspectRatio === '9:16' ? '9:16' : '16:9',
          mimeType,
          isDataUri: false,
        });
        hapticSuccess();
      } else {
        throw new Error('Video synthesis completed without a valid playback stream.');
      }
    } catch (err: unknown) {
      hapticError();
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

  const latestSources = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.sources && m.sources.length > 0)?.sources || [];

  const quickPrompts: { label: string; prompt: string; targetMode?: typeof mode }[] = [
    { label: 'Solve 2x + 4 = 10', prompt: 'solve 2x + 4 = 10', targetMode: 'explain' },
    { label: 'Explain photosynthesis', prompt: 'Explain photosynthesis', targetMode: 'explain' },
    { label: "Newton's 2nd law", prompt: "Explain Newton's laws of motion", targetMode: 'explain' },
    { label: `Quiz me on ${subject}`, prompt: `Quiz me on ${subject}`, targetMode: 'quiz' },
    { label: `5-day study plan`, prompt: `Give me a study plan for ${subject}`, targetMode: 'revise' },
    { label: 'What can you do?', prompt: 'What can you do?' },
  ];

  const isLocalEngine =
    !engineStatus?.inferenceConfigured && !engineStatus?.hostedAiConfigured;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT MAIN COLUMN: Conversation Workspace */}
        <div className="lg:col-span-8 pf-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--pf-border)]">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-semibold text-[var(--pf-ink)]">Study Tutor</h3>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    isLocalEngine
                      ? 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] border-[var(--pf-border-strong)]'
                      : 'bg-[var(--pf-success-soft)] text-[var(--pf-success)] border-[var(--pf-success)]/30'
                  }`}
                >
                  {isLocalEngine
                    ? 'Offline Local Mode'
                    : engineStatus?.inferenceConfigured
                      ? 'Self-Hosted AI Live'
                      : 'Live AI Connected'}
                </span>
              </div>
              <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                {student.curriculum} · {student.gradeLevel} · {student.learningStyle}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                list="tutor-subject-list"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                aria-label="Tutor Subject"
                placeholder="Subject"
                className="px-3 py-2 text-xs font-medium border border-[var(--pf-border)] rounded-xl w-36 bg-[var(--pf-surface)] text-[var(--pf-ink)]"
              />
              <datalist id="tutor-subject-list">
                {SUBJECT_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>

              <button
                type="button"
                onClick={handleResetChat}
                title="Start a fresh conversation"
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-semibold rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-[var(--pf-ink)] hover:border-[var(--pf-border-strong)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                New Chat
              </button>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl w-fit">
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
                onClick={() => {
                  hapticSelection();
                  setMode(val);
                }}
                className={`px-3.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === val
                    ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] shadow-sm'
                    : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Conversation Thread */}
          <div className="space-y-3 min-h-[260px] max-h-[460px] overflow-y-auto pr-1">
            {messages
              .filter((m) => m.role !== 'assistant' || m.text.length > 0)
              .map((m, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-2xl text-sm whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] ml-6 sm:ml-14'
                    : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] mr-4 sm:mr-10 border border-[var(--pf-border)]'
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-2 text-[11px] font-medium mb-1.5 ${
                    m.role === 'user' ? 'opacity-80' : 'text-[var(--pf-muted)]'
                  }`}
                >
                  <span>
                    {m.role === 'user' ? student.fullName.split(' ')[0] : 'Prowessify Tutor'}
                  </span>
                  {m.role === 'assistant' && m.modelUsed && (
                    <span className="text-[10px] text-[var(--pf-muted)]">
                      {formatTutorEngineLabel(m.modelUsed)}
                    </span>
                  )}
                </div>
                <div>{m.role === 'assistant' ? renderFormattedText(m.text) : m.text}</div>

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[var(--pf-border)] space-y-1">
                    <p className="text-[11px] font-semibold text-[var(--pf-muted)] uppercase tracking-wide">
                      Curriculum References
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {m.sources.map((src, sIdx) =>
                        isSafeHttpUrl(src.uri) ? (
                          <a
                            key={`${src.uri}-${sIdx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[var(--pf-accent)] font-medium underline underline-offset-2"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span
                            key={`${src.uri}-${sIdx}`}
                            className="inline-flex items-center gap-1 text-xs text-[var(--pf-accent)] font-medium"
                          >
                            <BookOpen className="w-3 h-3 shrink-0" />
                            <span>{src.title}</span>
                          </span>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {loading && !messages[messages.length - 1]?.text && (
              <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-sm text-[var(--pf-muted)] mr-8 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--pf-accent)] shrink-0" />
                <span>Thinking through your {subject} question...</span>
              </div>
            )}
            <div ref={threadEndRef} />
          </div>

          {!student.parentalConsentVerified && (
            <div className="p-3 bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 rounded-xl text-xs text-[var(--pf-warning)] font-medium">
              Parental Consent Required: AI Tutoring &amp; Video synthesis stay locked until a linked Parent/Guardian grants consent.
            </div>
          )}

          {voiceNote && (
            <div className="p-3 bg-[var(--pf-accent-soft)] border border-[var(--pf-border-strong)] rounded-xl text-xs text-[var(--pf-ink)] flex items-start gap-2">
              <Info className="w-4 h-4 text-[var(--pf-accent)] shrink-0 mt-0.5" />
              <span>{voiceNote}</span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 rounded-xl text-xs text-[var(--pf-danger)] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSend} className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <div className="flex flex-1 gap-2">
              <button
                type="button"
                onClick={handleToggleRecording}
                disabled={transcribing || loading}
                title={
                  isRecording
                    ? 'Stop voice input'
                    : engineStatus?.sttConfigured
                      ? 'Record voice question'
                      : 'Dictate question using browser microphone'
                }
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isRecording
                    ? 'bg-[var(--pf-danger)] text-white border-[var(--pf-danger)]'
                    : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:border-[var(--pf-border-strong)]'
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
                    ? `Try a ${subject} problem or ask for practice...`
                    : `Ask about ${subject}, solve an equation, or type "quiz me"...`
                }
                className="flex-1 px-4 py-2.5 min-h-[44px] text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-accent)]/30"
              />
            </div>

            <button
              type="submit"
              disabled={loading || transcribing || !question.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-sm font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>

        {/* RIGHT SIDEBAR: Quick Starters, Tutor Settings, Engine Status & Sources */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Quick Starters */}
          <div className="pf-card p-5 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--pf-muted)]">
              Try Asking
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {quickPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    hapticSelection();
                    void sendMessageText(item.prompt, item.targetMode);
                  }}
                  className="text-left px-3.5 py-2.5 text-xs font-semibold text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-accent)] hover:text-[var(--pf-accent)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tutor Controls */}
          <div className="pf-card p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--pf-muted)]">
              Tutor Settings
            </h4>

            <div>
              <label
                htmlFor="tutor-role-select"
                className="block text-[11px] font-semibold text-[var(--pf-ink)] mb-1"
              >
                Teaching Style
              </label>
              <select
                id="tutor-role-select"
                value={chatbotRole}
                onChange={(e) => setChatbotRole(e.target.value as ChatbotRoleId)}
                className="w-full px-3 py-2 text-xs border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)]"
              >
                {CHATBOT_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 rounded-xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1">
              <p className="text-[11px] font-semibold text-[var(--pf-ink)]">
                Active Engine:{' '}
                {engineStatus?.inferenceConfigured
                  ? 'Self-Hosted Server'
                  : engineStatus?.hostedAiConfigured
                    ? 'Hosted Live AI'
                    : 'Local Offline Tutor'}
              </p>
              <p className="text-[11px] text-[var(--pf-muted)] leading-relaxed">
                {engineStatus?.inferenceConfigured
                  ? 'Connected to your custom inference server with curriculum notes and safety rules.'
                  : engineStatus?.hostedAiConfigured
                    ? 'Fast streaming hosted AI paired with your curriculum notes and safety rules. Student chats are not stored for training.'
                    : 'Runs locally with built-in math steps, syllabus notes, and quizzes—no external AI server connected.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setUseSearchGrounding((v) => !v);
              }}
              aria-pressed={useSearchGrounding}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                useSearchGrounding
                  ? 'bg-[var(--pf-accent-soft)] text-[var(--pf-accent)] border-[var(--pf-border-strong)]'
                  : 'bg-[var(--pf-surface)] text-[var(--pf-muted)] border-[var(--pf-border)] hover:text-[var(--pf-ink)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {useSearchGrounding ? 'Curriculum Notes: On' : 'Curriculum Notes: Off'}
            </button>

            <button
              type="button"
              onClick={() => {
                hapticSelection();
                setShowVideoStudio((v) => !v);
              }}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                showVideoStudio
                  ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] border-[var(--pf-accent)]'
                  : 'bg-[var(--pf-surface-subtle)] text-[var(--pf-ink)] border-[var(--pf-border)] hover:border-[var(--pf-border-strong)]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              {showVideoStudio ? 'Hide Video Studio' : 'Open Video Studio'}
            </button>
          </div>

          {/* Sources matched from the latest turn */}
          {latestSources.length > 0 && (
            <div className="pf-card p-5 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--pf-muted)]">
                Matched Syllabus Notes
              </h4>
              <ul className="space-y-1.5 text-xs text-[var(--pf-ink)]">
                {latestSources.map((src, i) => (
                  <li key={`${src.uri}-${i}`} className="flex items-start gap-2">
                    <BookOpen className="w-3.5 h-3.5 text-[var(--pf-accent)] shrink-0 mt-0.5" />
                    <span>{src.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {showVideoStudio && (
        <div className="pf-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--pf-border)]">
            <div>
              <div className="flex items-center gap-2">
                <Film className="w-5 h-5 text-[var(--pf-accent)]" />
                <h4 className="text-base font-semibold text-[var(--pf-ink)]">Visual Concept Video Studio</h4>
              </div>
              <p className="text-xs text-[var(--pf-muted)] mt-0.5">
                Synthesize an 8-second 720p visual concept explainer for {subject}.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[var(--pf-surface-subtle)] rounded-xl self-start">
              {(['16:9', '9:16'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => {
                    hapticSelection();
                    setVideoAspectRatio(ratio);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    videoAspectRatio === ratio
                      ? 'bg-[var(--pf-accent)] text-[var(--pf-accent-ink)]'
                      : 'text-[var(--pf-muted)] hover:text-[var(--pf-ink)]'
                  }`}
                >
                  {ratio === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-ink)]">
            Video generation requires a connected self-hosted video renderer server (<span className="font-mono">PROWESSIFY_VIDEO_URL</span>). If none is attached in this environment, the server will report that it is currently offline.
          </div>

          <form onSubmit={handleGenerateVideo} className="space-y-3">
            <div>
              <label
                htmlFor="video-explainer-prompt"
                className="block text-xs font-semibold text-[var(--pf-ink)] mb-1.5"
              >
                Concept Visualization Prompt
              </label>
              <textarea
                id="video-explainer-prompt"
                rows={3}
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder={`Describe a visual science, math, or humanities concept in ${subject}...`}
                className="w-full px-3.5 py-2.5 text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)]"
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
                className="text-xs font-semibold text-[var(--pf-accent)] hover:underline cursor-pointer"
              >
                Use current subject ({subject}) template
              </button>

              <button
                type="submit"
                disabled={generatingVideo || !videoPrompt.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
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
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] text-xs text-[var(--pf-muted)] flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--pf-accent)] shrink-0" />
              <span>
                Synthesizing 8-second {videoAspectRatio} educational video. This typically takes 30–120 seconds.
              </span>
            </div>
          )}

          {videoError && (
            <div className="p-3 bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 rounded-xl text-xs text-[var(--pf-danger)]">
              {videoError}
            </div>
          )}

          {generatedVideo && (
            <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--pf-ink)]">
                  Generated Explainer ({generatedVideo.aspectRatio})
                </span>
                {generatedVideo.isDataUri && (
                  <a
                    href={generatedVideo.src}
                    download={`prowessify-${subject.toLowerCase().replace(/\s+/g, '-')}-explainer.mp4`}
                    className="text-xs font-semibold text-[var(--pf-accent)] hover:underline"
                  >
                    Download MP4
                  </a>
                )}
              </div>
              <div
                className={`mx-auto bg-black rounded-xl overflow-hidden ${
                  generatedVideo.aspectRatio === '9:16'
                    ? 'max-w-xs aspect-[9/16]'
                    : 'w-full aspect-video'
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
      const resp = await fetch(resolveApiUrl('/api/ai/career-opportunities'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          studentId: student.id,
          student,
          academics,
          extracurriculars,
          regionPreference,
          language,
        }),
      });
      const result = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || result.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant consent before discovering AI career pathways.'
          );
        }
        throw new Error(result.error || 'Failed to match opportunities.');
      }
      setData(result);
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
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
      const resp = await fetch(resolveApiUrl('/api/ai/search-grounding'), {
        method: 'POST',
        credentials: 'include',
        headers: getClientSessionHeaders(),
        body: JSON.stringify({
          studentId: student.id,
          query: queryText.trim(),
          student,
          regionPreference,
          language,
        }),
      });
      const result = await resp.json();
      if (!resp.ok) {
        if (resp.status === 412 || result.code === 'PARENTAL_CONSENT_REQUIRED') {
          throw new Error(
            'Parental Consent Required: A linked Parent/Guardian must grant consent before running AI-grounded search.'
          );
        }
        throw new Error(result.error || 'Live search verification failed.');
      }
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
      hapticSuccess();
    } catch (err: unknown) {
      hapticError();
      setSearchError(err instanceof Error ? err.message : 'Unable to verify live opportunities.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pf-hero-surface p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Holistic Pathway Scout
          </p>
          <h3 className="text-xl font-semibold text-white mt-1">
            Career Guidance, Universities &amp; Scholarships
          </h3>
          <p className="text-sm text-white/80 mt-1 max-w-2xl">
            Matches careers, degree requirements, and scholarship opportunities using both academic results and extracurricular talents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={regionPreference}
            onChange={(e) => setRegionPreference(e.target.value)}
            className="px-3.5 py-2.5 text-xs border border-white/20 rounded-xl bg-white/10 text-white"
          >
            <option value="East Africa & Global" className="text-slate-900">
              East Africa &amp; Global
            </option>
            <option value="Kenya & East Africa Universities" className="text-slate-900">
              Kenya &amp; East Africa
            </option>
            <option value="United Kingdom & Europe" className="text-slate-900">
              UK &amp; Europe
            </option>
            <option value="North America & Canada" className="text-slate-900">
              North America
            </option>
          </select>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-white text-[#1E1B4B] text-xs font-semibold rounded-xl hover:bg-white/90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Analyzing Fit...' : 'Discover Pathways'}
          </button>
        </div>
      </div>

      {!student.parentalConsentVerified && (
        <div className="p-3.5 rounded-2xl bg-[var(--pf-warning-soft)] border border-[var(--pf-warning)]/25 text-xs text-[var(--pf-warning)]">
          <span className="font-semibold">Parental Consent Required:</span> External AI career discovery and live web grounding are paused until a linked Parent/Guardian grants data consent.
        </div>
      )}

      {/* Live Google Search Verification Panel */}
      <div className="pf-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[var(--pf-accent)]" />
            <h4 className="text-base font-semibold text-[var(--pf-ink)]">
              Live Web Verification (Admission Cutoffs &amp; Scholarships)
            </h4>
          </div>
          <span className="text-xs font-mono text-[var(--pf-muted)]">grounded-search</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLiveSearch(searchQuery);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Verify current scholarship deadlines, KUCCPS/IB cutoffs, or exam dates..."
            className="flex-1 px-4 py-2.5 min-h-[44px] text-sm border border-[var(--pf-border)] rounded-xl bg-[var(--pf-surface)] text-[var(--pf-ink)]"
          />
          <button
            type="submit"
            disabled={searchLoading || !searchQuery.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[var(--pf-accent)] text-[var(--pf-accent-ink)] text-xs font-semibold rounded-xl hover:bg-[var(--pf-accent-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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
                hapticSelection();
                setSearchQuery(preset);
                runLiveSearch(preset);
              }}
              className="px-3 py-1.5 text-xs text-[var(--pf-ink)] bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] rounded-xl hover:border-[var(--pf-border-strong)] cursor-pointer text-left"
            >
              {preset}
            </button>
          ))}
        </div>

        {searchError && (
          <div className="p-3 bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 rounded-xl text-xs text-[var(--pf-danger)]">
            {searchError}
          </div>
        )}

        {searchResult && (
          <div className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-3">
            <div className="text-sm text-[var(--pf-ink)] whitespace-pre-wrap leading-relaxed">
              {searchResult.answer}
            </div>
            {searchResult.sources.length > 0 && (
              <div className="pt-2.5 border-t border-[var(--pf-border)] space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--pf-muted)] uppercase tracking-wide">
                  Grounded Sources
                </p>
                <div className="flex flex-wrap gap-3">
                  {searchResult.sources.map((src, idx) => (
                    <a
                      key={`${src.uri}-${idx}`}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[var(--pf-accent)] font-medium underline underline-offset-2"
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
        <div className="p-4 bg-[var(--pf-danger-soft)] border border-[var(--pf-danger)]/25 rounded-2xl text-sm text-[var(--pf-danger)]">
          {error}
        </div>
      )}

      {!data && !loading && (
        <div className="pf-card p-10 text-center space-y-2">
          <Compass className="w-7 h-7 text-[var(--pf-muted)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--pf-ink)]">
            Generate personalized career and university recommendations
          </p>
          <p className="text-xs text-[var(--pf-muted)] max-w-md mx-auto">
            Click Discover Pathways to analyze {student.fullName}&apos;s interests ({student.interests.join(', ')}), talents, and academic history.
          </p>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <div className="pf-card p-6 space-y-4">
            <h4 className="text-base font-semibold text-[var(--pf-ink)]">Recommended Career Tracks</h4>
            <div className="grid md:grid-cols-3 gap-4">
              {data.careers.map((c) => (
                <div key={c.title} className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-semibold text-sm text-[var(--pf-ink)]">{c.title}</h5>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[var(--pf-accent)]">
                      {c.fitScore}% Fit
                    </span>
                  </div>
                  <p className="text-xs text-[var(--pf-muted)] leading-relaxed">{c.rationale}</p>
                  <p className="text-[11px] text-[var(--pf-success)] font-medium pt-1">
                    Build: {c.keySkillsToBuild.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[var(--pf-accent)]" />
              <h4 className="text-base font-semibold text-[var(--pf-ink)]">
                University Courses &amp; Admission Benchmarks
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--pf-border)] text-xs text-[var(--pf-muted)]">
                    <th className="py-2 pr-4 font-semibold">Degree Program</th>
                    <th className="py-2 pr-4 font-semibold">Institution / Region</th>
                    <th className="py-2 pr-4 font-semibold">Admission Benchmark</th>
                    <th className="py-2 font-semibold">Holistic Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pf-border)]">
                  {data.universityPrograms.map((u, idx) => (
                    <tr key={idx}>
                      <td className="py-3 pr-4 font-semibold text-[var(--pf-ink)]">{u.programName}</td>
                      <td className="py-3 pr-4 text-[var(--pf-muted)]">
                        {u.institutionExample} · {u.region}
                      </td>
                      <td className="py-3 pr-4 text-xs font-mono text-[var(--pf-accent)]">
                        {u.admissionBenchmark}
                      </td>
                      <td className="py-3 text-xs text-[var(--pf-muted)]">{u.matchReason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pf-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[var(--pf-success)]" />
              <h4 className="text-base font-semibold text-[var(--pf-ink)]">Scholarship Recommendations</h4>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {data.scholarships.map((s, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-[var(--pf-surface-subtle)] border border-[var(--pf-border)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-semibold text-sm text-[var(--pf-ink)]">{s.name}</h5>
                    <span className="text-xs text-[var(--pf-success)] font-semibold">{s.focusArea}</span>
                  </div>
                  <p className="text-xs text-[var(--pf-ink)]">Eligibility: {s.eligibilityCriteria}</p>
                  <p className="text-xs text-[var(--pf-muted)]">Action: {s.preparationTip}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
