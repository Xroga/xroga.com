'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { recordVoice, voiceAsk, voiceFrom, watchVoiceAsk } from '@/lib/video/ownVoice';

/** Takes the person's own voice, live, after they agree. Nothing is stored or sent. */
export function OwnVoiceDialog() {
  const ask = useSyncExternalStore(watchVoiceAsk, voiceAsk, () => undefined), [agreed, setAgreed] = useState(false), [step, setStep] = useState<'ready' | 'recording' | 'checking'>('ready'), [problem, setProblem] = useState('');
  const live = useRef<Awaited<ReturnType<typeof recordVoice>>>();
  useEffect(() => { setAgreed(false); setStep('ready'); setProblem(''); return () => { live.current?.cancel(); live.current = undefined; }; }, [ask]);
  const close = useCallback(() => { live.current?.cancel(); live.current = undefined; ask?.refuse(); }, [ask]);
  const record = async () => {
    setProblem('');
    try { live.current = await recordVoice(); setStep('recording'); } catch { setProblem('The microphone could not be used. Allow it for this page and try again.'); }
  };
  const finish = async () => {
    const recorder = live.current;
    if (!recorder || !ask) return;
    live.current = undefined; setStep('checking');
    try { const { samples, rate } = await recorder.stop(); ask.give(await voiceFrom(samples, rate, ask.numbers)); } catch (error) { setStep('ready'); setProblem(error instanceof Error ? error.message : 'Your voice could not be read. Try again.'); }
  };
  return <Dialog open={Boolean(ask)} onClose={close} title="Use your own voice"
    description="Read these numbers aloud, slowly, in your own language. Only a live recording of you works. Your voice stays in this tab, is not sent anywhere, and is forgotten when you close the page."
    footer={<div className="ml-auto flex gap-2">
      <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={close}>Cancel</button>
      {step === 'recording'
        ? <button type="button" className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-medium text-white" onClick={() => void finish()}>I have read them</button>
        : <button type="button" disabled={!agreed || step === 'checking'} className="min-h-11 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white disabled:opacity-50" onClick={() => void record()}>{step === 'checking' ? 'Checking…' : 'Start recording'}</button>}
    </div>}>
    <ol className="my-3 grid grid-cols-2 gap-2 text-center text-2xl font-semibold tabular-nums" dir="ltr" aria-label="Numbers to read">{ask?.numbers.map((row, i) => <li key={i} className="rounded-lg border py-3">{row}</li>)}</ol>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agreed} disabled={step !== 'ready'} onChange={event => setAgreed(event.target.checked)} /> This is my own voice, and I agree that Xroga makes the speech I ask for with it.</label>
    <p role="status" className="mt-2 min-h-5 text-sm">{problem || (step === 'recording' ? 'Recording. Read all four groups.' : '')}</p>
  </Dialog>;
}
