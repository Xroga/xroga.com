'use client';

import { useMemo, useState } from 'react';
import { FileCode2, FileJson, FilePlus2, FileText, FileType2, type LucideIcon } from 'lucide-react';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';

const SHOWN = 3;
const ICON: Record<string, LucideIcon> = { json: FileJson, md: FileText, txt: FileText, css: FileType2 };

/** One changed file: its name and what was added and removed. Pressing it shows the change beside the chat. */
function Row({ name, before, now, onOpen }: { name: string; before?: string; now: string; onOpen: () => void }) {
  const change = useMemo(() => (before === undefined || before === now ? undefined : lineChanges(before, now)), [before, now]);
  const Icon = before === undefined ? FilePlus2 : ICON[name.split('.').pop()!] ?? FileCode2;
  return <li className="border-t border-black/10 dark:border-white/10">
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5">
      <Icon className="h-4 w-4 shrink-0 text-emerald-500" />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{name}</span>
      <span className="font-mono text-[12px] text-emerald-500">+{change ? change.added : now.replace(/\n$/, '').split('\n').length}</span>
      <span className="font-mono text-[12px] text-rose-400">−{change?.removed ?? 0}</span>
    </button>
  </li>;
}

/** Everything a build changed, in one card at the end of the answer. */
export default function BuildFilesCard({ names, base, files, onOpen }: { names: readonly string[]; base?: Record<string, string>; files: Record<string, string>; onOpen: (name: string) => void }) {
  const [all, setAll] = useState(false);
  if (!names.length) return null;
  return <div className="overflow-hidden rounded-xl border border-black/15 text-sm dark:border-white/15">
    <p className="px-3 py-2 font-medium">{base ? 'Edited' : 'Created'} {names.length} {names.length === 1 ? 'file' : 'files'}</p>
    <ul>{(all ? names : names.slice(0, SHOWN)).map((name) => <Row key={name} name={name} before={base?.[name]} now={files[name]!} onOpen={() => onOpen(name)} />)}</ul>
    {names.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} className="w-full border-t border-black/10 px-3 py-2 text-left text-xs opacity-70 hover:opacity-100 dark:border-white/10">{all ? 'Show less' : `Show ${names.length - SHOWN} more`}</button> : null}
  </div>;
}
