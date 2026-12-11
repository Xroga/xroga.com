'use client';

import { useEffect, useState } from 'react';
import { inPlainWords } from '@/lib/browserBuilder/summary';

/** A build that fails to start would show a blank page, so what happened is said over it in everyday words. */
export function PreviewProblem() {
  const [problems, setProblems] = useState<string[]>([]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      const data = event.data as { xrogaProgram?: unknown; problems?: unknown } | null;
      if (data?.xrogaProgram === 'preview' && Array.isArray(data.problems)) setProblems(data.problems.filter((text): text is string => typeof text === 'string'));
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, []);
  if (!problems.length) return null;
  return <div className="xv-preview-problem" role="alert">
    <strong>This app could not start properly</strong>
    {[...new Set(problems.map(inPlainWords))].map((text) => <p key={text}>{text}</p>)}
    <p>Send <b>fix the problems</b> in the chat and I will repair it.</p>
    <details><summary>Technical details</summary>{problems.map((text) => <code key={text}>{text}</code>)}</details>
  </div>;
}
