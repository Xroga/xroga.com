'use client';

import { useMemo } from 'react';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';

const LANGUAGE: Record<string, string> = { js: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', md: 'markdown' };

/** One file, shown beside the chat: the lines removed and added, or the whole file when it is new. */
export default function BuildFileChange({ name, before, now }: { name: string; before?: string; now: string }) {
  const change = useMemo(() => (before === undefined || before === now ? undefined : lineChanges(before, now)), [before, now]);
  return <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{change
    ? <pre className="text-xs"><code>{change.lines.map((line, index) => <span key={index} style={{ display: 'block', background: line.mark === '+' ? '#16a34a33' : line.mark === '-' ? '#dc262633' : undefined }}>{line.mark + ' ' + line.text}</span>)}</code></pre>
    : <CodePanel code={now} language={LANGUAGE[name.split('.').pop()!] ?? name.split('.').pop()} />}</div>;
}
