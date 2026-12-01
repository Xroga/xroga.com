'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { CHECK_SANDBOX, previewCheckDocument, previewCheckHeadline, readPreviewCheckReport, type PreviewCheckReport } from '@/lib/previewCheck';

/** Silence this long means the page stopped answering. A hidden tab runs slowly, so every step starts the wait again. */
const GIVE_UP_MS = 20_000;

export function PreviewCheck({ html, css, js }: { html: string; css: string; js: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const [report, setReport] = useState<PreviewCheckReport | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const page = useMemo(() => previewCheckDocument(html, css, js, nonce), [html, css, js, nonce]);

  useEffect(() => {
    setReport(null);
    setGaveUp(false);
    let timer = window.setTimeout(() => setGaveUp(true), GIVE_UP_MS);
    let steps = 0;
    const heard = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.xrogaCheck !== nonce) return;
      const read = readPreviewCheckReport(event.data.report);
      if (read) {
        window.clearTimeout(timer);
        setReport(read);
        return;
      }
      // Only real progress, at most one step for each of the forty controls, extends the wait.
      if (typeof event.data.step === 'number' && event.data.step > steps && event.data.step <= 40) {
        steps = event.data.step;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setGaveUp(true), GIVE_UP_MS);
      }
    };
    window.addEventListener('message', heard);
    return () => {
      window.removeEventListener('message', heard);
      window.clearTimeout(timer);
    };
  }, [page, nonce]);

  const problems = report ? [...report.loadErrors.map((error) => ({ name: 'While opening', error })), ...report.failed] : [];
  const Icon = report ? (problems.length ? CircleAlert : CircleCheck) : gaveUp ? CircleAlert : LoaderCircle;
  return (
    <div className="text-[13px] text-[var(--foreground)]" data-testid="preview-check">
      <p className="flex items-center gap-2" role="status">
        <Icon className={'h-4 w-4 shrink-0' + (!report && !gaveUp ? ' motion-safe:animate-spin' : '')} aria-hidden="true" />
        {report ? previewCheckHeadline(report) : gaveUp ? 'The browser check did not finish. Try the preview yourself.' : 'Trying the buttons in your browser…'}
      </p>
      {report && (problems.length || report.quiet.length) ? (
        <details className="mt-1 pl-6 text-[12px] text-[var(--muted)]">
          <summary className="cursor-pointer select-none">What happened</summary>
          <ul className="mt-1 space-y-0.5">
            {problems.map((item, index) => (
              <li key={index} className="break-words">{item.name}: {item.error}</li>
            ))}
            {report.quiet.length ? <li className="break-words">No visible change: {report.quiet.join(', ')}</li> : null}
          </ul>
        </details>
      ) : null}
      {report || gaveUp ? null : (
        <iframe ref={frame} title="Button check" aria-hidden="true" tabIndex={-1} sandbox={CHECK_SANDBOX} referrerPolicy="no-referrer" srcDoc={page}
          style={{ position: 'fixed', left: -12000, top: 0, width: 1024, height: 768, border: 0, pointerEvents: 'none' }} />
      )}
    </div>
  );
}
