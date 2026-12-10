'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, FileCode2 } from 'lucide-react';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';

const LANGUAGE: Record<string, string> = { js: 'javascript', mjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', md: 'markdown' };

/** One changed file: its name and what was added and removed. Opening it shows the change itself. */
function Row({ name, before, now }: { name: string; before?: string; now: string }) {
  const [open, setOpen] = useState(false);
  const change = useMemo(() => (before === undefined || before === now ? undefined : lineChanges(before, now)), [before, now]);
  const added = change ? change.added : now.replace(/\n$/, '').split('\n').length;
  return <li className="border-t border-black/10 dark:border-white/10">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5">
      <FileCode2 className="h-4 w-4 shrink-0 opacity-60" />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{name}</span>
      {before === undefined ? <span className="text-[11px] opacity-60">new</span> : null}
      <span className="font-mono text-[12px] text-emerald-500">+{added}</span>
      <span className="font-mono text-[12px] text-rose-400">−{change?.removed ?? 0}</span>
      <ChevronDown className={`h-4 w-4 shrink-0 opacity-50 ${open ? 'rotate-180' : ''}`} />
    </button>
    {open ? <div className="px-3 pb-3">{change
      ? <pre style={{ overflow: 'auto', maxHeight: 360 }}><code>{change.lines.map((line, index) => <span key={index} style={{ display: 'block', background: line.mark === '+' ? '#16a34a33' : line.mark === '-' ? '#dc262633' : undefined }}>{line.mark + ' ' + line.text}</span>)}</code></pre>
      : <CodePanel code={now} language={LANGUAGE[name.split('.').pop()!] ?? name.split('.').pop()} />}</div> : null}
  </li>;
}

/** Everything a build changed, in one card at the end of the answer. */
export default function BuildFilesCard({ names, base, files }: { names: readonly string[]; base?: Record<string, string>; files: Record<string, string> }) {
  if (!names.length) return null;
  return <div className="overflow-hidden rounded-xl border border-black/15 text-sm dark:border-white/15">
    <p className="px-3 py-2 font-medium">{names.length} {names.length === 1 ? 'file' : 'files'} {base ? 'changed' : 'created'}</p>
    <ul>{names.map((name) => <Row key={name} name={name} before={base?.[name]} now={files[name]!} />)}</ul>
  </div>;
}
