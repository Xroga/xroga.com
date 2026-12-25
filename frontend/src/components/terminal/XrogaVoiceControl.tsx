'use client';

import { Square, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, getAccessToken } from '@/lib/api';
import { transcribeVoiceAudio, warmVoiceBackend } from '@/lib/voiceApi';
import { openVoiceCapture, prepareVoiceAudioContext, voiceCaptureSupported, type VoiceCapture } from '@/lib/voiceCapture';
import { createVoiceSegmenter } from '@/lib/voiceSegmenter';
import { createDictationPipeline, MAX_RECORDING_SECONDS, type DictationPipeline } from '@/lib/voiceDictation';
import { describeVoiceFailure, describeVoiceStartFailure } from '@/lib/voiceMessages';
import { createVoiceWarmup } from '@/lib/voiceWarmup';
import { createScreenAwake } from '@/lib/voiceScreenAwake';
import {
  DICTATION_ERROR_MESSAGES,
  DictationController,
  dictationLanguage,
  getDictationConstructor,
  type DictationConstructor,
} from '@/lib/terminal/dictation';
import { AudioLinesIcon, type AudioLinesIconHandle } from '../icons/animated/AudioLinesIcon';
import { VoiceWaveform, voiceLevel, WAVE_HISTORY } from './VoiceWaveform';

interface CaptureSession {
  abort: AbortController;
  capture?: VoiceCapture;
  pipeline?: DictationPipeline;
  segmenter?: ReturnType<typeof createVoiceSegmenter>;
  stopping?: boolean;
  clickAt: number;
  recordingAt?: number;
  /** Some words of this recording are already in the chat box. */
  published?: boolean;
  stoppedAt?: number;
}

type Mode = 'idle' | 'requesting_permission' | 'listening' | 'finalizing';
type SpeechWindow = { SpeechRecognition?: DictationConstructor; webkitSpeechRecognition?: DictationConstructor };

/**
 * Recorded speech is sent in short segments to Xroga's authenticated voice API,
 * which transcribes it with Cloudflare Workers AI Whisper. When the browser
 * cannot capture raw audio, or NEXT_PUBLIC_VOICE_ENGINE=browser, the browser's
 * own speech recognition is used instead so the mic still works.
 */
const preferBrowserSpeech = process.env.NEXT_PUBLIC_VOICE_ENGINE === 'browser';
const cloudSupported = () => !preferBrowserSpeech && voiceCaptureSupported();
/** Words already transcribed, kept for this tab until they reach the chat box, so a reload or crash loses nothing. */
const DRAFT_KEY = 'xroga.voice.draft';
const keepDraft = (text: string) => { try { if (text) sessionStorage.setItem(DRAFT_KEY, text); else sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ } };
const keptDraft = () => { try { return sessionStorage.getItem(DRAFT_KEY) ?? ''; } catch { return ''; } };

/** Dictation only. Submission belongs exclusively to the composer's Send action. */
export function XrogaVoiceControl({ onVoiceDraft, disabled = false }: {
  onVoiceDraft: (transcript: string) => void;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<Mode>('idle');
  const activeMode = useRef<Mode>(mode); activeMode.current = mode;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retryable, setRetryable] = useState(false);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const meterRef = useRef<AudioLinesIconHandle>(null);
  const session = useRef<CaptureSession | null>(null);
  const kept = useRef<CaptureSession | null>(null);
  const speech = useRef<DictationController | null>(null);
  const [heard, setHeard] = useState('');
  const levels = useRef<number[]>([]);
  const [screen] = useState(() => createScreenAwake());
  const publish = useRef((text: string) => onVoiceDraft(text));
  publish.current = (text: string) => {
    onVoiceDraft(text);
    // Hand the finished text back to the original editor, cursor at the end, ready to edit.
    const root = trigger.current?.closest('form') ?? trigger.current?.parentElement;
    window.setTimeout(() => {
      const editor = root?.querySelector<HTMLTextAreaElement>('textarea');
      if (!editor) return;
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }, 60);
  };

  const release = useCallback((target: CaptureSession | null) => {
    if (!target) return;
    target.abort.abort();
    target.capture?.stop();
    target.pipeline?.dispose();
  }, []);
  const cancel = useCallback(() => {
    const current = session.current, retained = kept.current;
    session.current = null; kept.current = null;
    release(current); release(retained);
    speech.current?.abort(); speech.current = null; setHeard('');
    setRetryable(false); setError(''); setNotice('');
    levels.current = [];
    setMode('idle');
  }, [release]);

  const settle = useCallback(async (current: CaptureSession) => {
    try {
      await current.pipeline?.settle();
      // A short drop while speaking: the pieces that failed get one more try now that the network is back.
      if (navigator.onLine && current.pipeline && !current.pipeline.result().complete) await current.pipeline.retry();
      if (session.current !== current || current.abort.signal.aborted) return;
      const result = current.pipeline?.result();
      if (!result) { setError('Recording was interrupted. Please record again.'); release(current); return; }
      if (!result.complete) {
        // Keep the unsent audio for a user-initiated retry; never publish a partial transcript.
        // A signed-out or switched account can never resume this audio, so it is dropped.
        // Offline, a sign-in check cannot be trusted, so the audio is never thrown away then.
        const accountLost = navigator.onLine && ((result.error as { status?: number } | null)?.status === 401
          || (result.error as { data?: { code?: unknown } } | null)?.data?.code === 'VOICE_SESSION_CHANGED');
        setError(describeVoiceFailure(result.error));
        if (accountLost) { keepDraft(''); release(current); return; }
        const ready = current.pipeline?.takeReady() ?? '';
        if (ready) { current.published = true; publish.current(ready); }
        keepDraft('');
        kept.current = current; setRetryable(true);
        return;
      }
      if (!result.text && current.published) { release(current); keepDraft(''); return; }
      if (!result.text) { setError('No speech was heard. Check your microphone and record again.'); release(current); return; }
      const stoppedAt = current.stoppedAt ?? performance.now();
      window.dispatchEvent(new CustomEvent('xroga:voice-metrics', { detail: {
        clickToRecordingMs: Math.round((current.recordingAt ?? stoppedAt) - current.clickAt),
        stopToTextMs: Math.round(performance.now() - stoppedAt),
        recordedSeconds: Math.round(current.segmenter?.seconds ?? 0),
        segmentMs: result.segmentMs.map(Math.round),
      } }));
      release(current);
      keepDraft('');
      publish.current(result.text);
    } catch (failure) {
      if (session.current !== current || current.abort.signal.aborted) return;
      setError(describeVoiceFailure(failure)); release(current);
    } finally {
      if (session.current === current) { session.current = null; setMode('idle'); }
    }
  }, [release]);

  const finish = useCallback((current: CaptureSession, message = '') => {
    if (session.current !== current || current.stopping) return;
    current.stopping = true;
    // Fence visibility changes immediately, before React renders the stopped state.
    activeMode.current = 'finalizing';
    setMode('finalizing'); setNotice(message);
    current.stoppedAt = performance.now();
    void (async () => {
      // The last words are still inside the audio engine when Stop is pressed.
      await current.capture?.finish();
      if (session.current !== current || current.abort.signal.aborted) return;
      current.segmenter?.flush();
      await settle(current);
    })();
  }, [settle]);

  useEffect(() => {
    const composer = trigger.current?.closest('form') ?? trigger.current?.parentElement;
    setStage(composer?.querySelector<HTMLElement>('[data-xroga-voice-stage]') ?? null);
    // Switching to another tab or window keeps recording. A microphone that the system really takes
    // away is reported by the capture itself, which then transcribes what was said.
    window.addEventListener('pagehide', cancel);
    return () => {
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, [cancel]);
  useEffect(() => {
    // Words from a recording that a reload or crash cut short.
    const text = keptDraft();
    if (!text) return;
    const timer = setTimeout(() => { keepDraft(''); publish.current(text); }, 400);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => { if (disabled) cancel(); }, [disabled, cancel]);
  useEffect(() => {
    if (mode === 'listening') screen.hold();
    return () => screen.release();
  }, [mode, screen]);
  useEffect(() => {
    if (!cloudSupported()) return;
    const wake = createVoiceWarmup({ warm: warmVoiceBackend, token: getAccessToken, visible: () => !document.hidden });
    const activity = () => { void wake(); };
    const events = ['pointerdown', 'keydown', 'focus'] as const;
    activity();
    document.addEventListener('visibilitychange', activity);
    events.forEach(name => window.addEventListener(name, activity, { passive: true }));
    return () => {
      document.removeEventListener('visibilitychange', activity);
      events.forEach(name => window.removeEventListener(name, activity));
    };
  }, []);
  useEffect(() => {
    if (mode === 'listening') meterRef.current?.startAnimation();
    else meterRef.current?.stopAnimation();
  }, [mode]);

  const discard = () => { keepDraft(''); cancel(); };
  const stop = () => {
    if (speech.current) { speech.current.stop(); return; }
    if (session.current) finish(session.current);
  };
  const startSpeechFallback = (Recognition: DictationConstructor) => {
    setRetryable(false); setError(''); setNotice(''); setHeard('');
    const controller = new DictationController({
      Recognition,
      lang: dictationLanguage(navigator.languages, navigator.language),
      onState: state => {
        if (speech.current !== controller) return;
        setMode(state === 'idle' ? 'idle' : state === 'requesting' ? 'requesting_permission' : state === 'listening' ? 'listening' : 'finalizing');
      },
      onSpoken: (snapshot, done) => {
        if (speech.current !== controller) return;
        if (!done) { setHeard([snapshot.final, snapshot.interim].filter(Boolean).join(' ')); return; }
        setHeard('');
        if (snapshot.final.trim()) publish.current(snapshot.final);
      },
      onError: code => { if (speech.current === controller) setError(DICTATION_ERROR_MESSAGES[code]); },
    });
    speech.current = controller;
    controller.start();
  };
  const start = async () => {
    if (session.current || speech.current || disabled) return;
    const Recognition = getDictationConstructor(window as unknown as SpeechWindow);
    if (!cloudSupported()) {
      if (Recognition) { startSpeechFallback(Recognition); return; }
      setError('This browser cannot record audio. Try Chrome, Edge or Safari, or type instead.');
      return;
    }
    // iOS Safari starts an audio context only from the tap itself, so create it before the first await.
    const prepared = prepareVoiceAudioContext();
    const earlier = kept.current?.pipeline?.result().text;
    if (earlier) publish.current(earlier);
    release(kept.current); kept.current = null; setRetryable(false); setError(''); setNotice('');
    const current: CaptureSession = { abort: new AbortController(), clickAt: performance.now() };
    session.current = current;
    setMode('requesting_permission');
    try {
      const token = await getAccessToken();
      if (!token) throw new ApiError('Please sign in to use voice input.', 401);
      if (session.current !== current) { void prepared?.close().catch(() => {}); return; }
      warmVoiceBackend();
      const capture = await openVoiceCapture(
        () => finish(current, 'Recording was interrupted. Transcribing what was captured.'), current.abort.signal, prepared);
      if (session.current !== current) { capture.stop(); return; }
      current.capture = capture;
      const pipeline = createDictationPipeline({
        signal: current.abort.signal,
        onChange: () => { if (session.current === current) keepDraft(current.pipeline?.result().text ?? ''); },
        transcribe: async (wav, signal, script) => {
          let language: string | undefined;
          const text = await transcribeVoiceAudio(wav, signal, { freeOnly: true, preparedPcm: true, expectedToken: token, language: script, onLanguage: heard => { language = heard; } });
          return { text, language };
        },
      });
      current.pipeline = pipeline;
      current.segmenter = createVoiceSegmenter(capture.rate, segment => {
        pipeline.add(segment);
        if (pipeline.overloaded) finish(current, 'Your connection is too slow to keep up. Recording stopped; transcribing what was captured.');
      });
      levels.current = [];
      await capture.begin(samples => {
        levels.current.push(voiceLevel(samples));
        if (levels.current.length > WAVE_HISTORY) levels.current.splice(0, levels.current.length - WAVE_HISTORY);
        current.segmenter?.push(samples);
        if ((current.segmenter?.seconds ?? 0) >= MAX_RECORDING_SECONDS) finish(current, 'Reached the 30-minute recording limit. Transcribing now.');
      });
      if (session.current !== current) return;
      current.recordingAt = performance.now();
      if (!current.stopping) setMode('listening');
    } catch (failure) {
      void prepared?.close().catch(() => {});
      if (session.current !== current || current.abort.signal.aborted) return;
      session.current = null;
      release(current);
      setError(describeVoiceStartFailure(failure));
      setMode('idle');
    }
  };
  const retry = async () => {
    const current = kept.current;
    if (session.current || disabled || !current) return;
    kept.current = null; session.current = current;
    setError(''); setNotice(''); setRetryable(false); setMode('finalizing');
    current.stoppedAt = performance.now();
    void current.pipeline?.retry();
    await settle(current);
  };

  // Back online: the waiting part is sent by itself.
  const retryNow = useRef(retry); retryNow.current = retry;
  useEffect(() => {
    if (!retryable) return;
    const again = () => { void retryNow.current(); };
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [retryable]);

  // Back online while still speaking: send what failed straight away.
  useEffect(() => {
    if (mode !== 'listening') return;
    const resend = () => { void session.current?.pipeline?.retry(); };
    window.addEventListener('online', resend);
    return () => window.removeEventListener('online', resend);
  }, [mode]);

  const listening = mode === 'listening';
  const bar = mode !== 'idle' ? (<div className="xv-voice-capture-wrap">
      <div className={`xv-voice-capture-bar${mode === 'finalizing' ? ' is-transcribing' : ''}`} data-testid="xroga-voice-session">
        <button type="button" className="xv-voice-capture-button xv-voice-capture-cancel" aria-label="Cancel voice typing" onClick={discard}><X aria-hidden /></button>
        <div className="xv-voice-capture-middle" role="status" aria-live="polite">
          {mode === 'finalizing' ? <span className="xv-voice-capture-label">{notice ? 'Finishing transcription…' : 'Transcribing…'}</span>
            : mode === 'requesting_permission' ? <span className="xv-voice-capture-label">Allow microphone access</span>
            : speech.current ? <span className="xv-voice-capture-label">{heard ? `Listening… ${heard}` : 'Listening…'}</span>
            : <VoiceWaveform levels={levels} active={listening} />}
        </div>
        <button type="button" className="xv-voice-capture-button xv-voice-capture-send" aria-label="Stop dictation" disabled={!listening} onClick={stop}><Square aria-hidden fill="currentColor" /></button>
      </div>
      {notice && mode !== 'finalizing' ? <p role="status" className="xv-voice-v8-hint">{notice}</p> : null}
    </div>) : null;
  const problem = (mode === 'idle' && error) ? (<div className="xv-voice-v8-session">
      <p role="alert" className="xv-voice-v8-error">{error}</p>
      {retryable ? <div className="xv-voice-v8-primary"><button type="button" className="xv-voice-v8-control xv-voice-v8-action" aria-label="Retry transcription" onClick={() => void retry()}>Retry</button><button type="button" className="xv-voice-v8-control xv-voice-v8-action" aria-label="Discard voice recording" onClick={discard}>Discard</button></div> : null}
    </div>) : null;
  const feedback = bar ?? problem;
  return <>
    <button ref={trigger} type="button" className={`xv-voice-icon-only xv-mic-btn${listening ? ' is-listening' : ''}`}
      disabled={disabled || mode === 'requesting_permission' || mode === 'finalizing'}
      aria-label={listening ? 'Stop voice typing and keep text' : 'Start voice typing'}
      onClick={() => listening ? stop() : void start()}>
      <AudioLinesIcon ref={meterRef} loop size={22} />
    </button>
    {feedback && (stage ? createPortal(feedback, stage) : feedback)}
  </>;
}
