'use client';

import { useMemo, useState, type ComponentType } from 'react';
import { Braces, Database, FileCode2, FileText, FileType2, Globe, Atom, Palette, Terminal, FlaskConical, type LucideIcon, Lock, LockOpen } from 'lucide-react';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';

const SHOWN = 3;
/** Each kind of file has its own icon and colour. */
const ICON: Record<string, [LucideIcon, string]> = { html: [Globe, '#f97316'], css: [Palette, '#a78bfa'], tsx: [Atom, '#38bdf8'], jsx: [Atom, '#38bdf8'], ts: [FileCode2, '#6ea8ff'], js: [FileCode2, '#facc15'],
  json: [Braces, '#facc15'], md: [FileText, '#94a3b8'], txt: [FileText, '#94a3b8'], py: [Terminal, '#34d399'], sql: [Database, '#34d399'], svg: [FileType2, '#f472b6'] };

/** One changed file: its name and what was added and removed. Pressing it shows the change beside the chat. */
function Row({ name, before, now, onOpen, locked, onLock }: { name: string; before?: string; now: string; onOpen: () => void; locked?: boolean; onLock?: () => void }) {
  const change = useMemo(() => (before === undefined || before === now ? undefined : lineChanges(before, now)), [before, now]);
  const [Icon, color] = /\.test\.[a-z]+$/i.test(name) ? [FlaskConical, '#34d399'] as const : ICON[name.split('.').pop()!.toLowerCase()] ?? [FileCode2, '#6ea8ff'] as const;
  return <li className="flex items-center border-t border-black/10 dark:border-white/10">
    <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5">
      <Icon className="h-4 w-4 shrink-0" style={{ color }} />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{name}</span>
      {before === now ? null : <>
        <span className="font-mono text-[12px] text-emerald-500">+{change ? change.added : now.replace(/\n$/, '').split('\n').length}</span>
        <span className="font-mono text-[12px] text-rose-400">−{change?.removed ?? 0}</span>
      </>}
    </button>
    {onLock ? <button type="button" onClick={onLock} aria-pressed={Boolean(locked)} aria-label={`${locked ? 'Unlock' : 'Lock'} ${name}`} title={locked ? 'Locked: changes you ask for leave this file as it is' : 'Lock this file against changes'} className={`mr-1 rounded-md p-1.5 ${locked ? 'text-amber-400' : 'opacity-40 hover:opacity-100'}`}>{locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}</button> : null}
  </li>;
}

export interface FileAction { label: string; icon: LucideIcon | ComponentType<{ className?: string }>; disabled?: boolean; run: () => void }

/** Everything a build changed, in one card at the end of the answer, with what can be done with it in its corner. */
export default function BuildFilesCard({ names, base, files, onOpen, actions = [], locked, onLock }: { names: readonly string[]; base?: Record<string, string>; files: Record<string, string>; onOpen: (name: string) => void; actions?: readonly FileAction[]; locked?: readonly string[]; onLock?: (name: string) => void }) {
  const [all, setAll] = useState(false);
  if (!names.length) return null;
  // The files that changed are counted and listed first; the rest stay listed, so any file can still be opened or locked.
  const differs = base ? names.filter((name) => base[name] !== files[name]) : names;
  const listed = [...differs, ...names.filter((name) => !differs.includes(name))];
  return <div className="overflow-hidden rounded-xl border border-black/15 text-sm dark:border-white/15">
    <div className="flex items-center gap-1 px-3 py-1.5">
      <p className="min-w-0 flex-1 font-medium">{!base ? 'Created' : differs.length ? 'Edited' : 'Kept'} {differs.length || names.length} {(differs.length || names.length) === 1 ? 'file' : 'files'}</p>
      {actions.map(({ label, icon: Icon, disabled, run }) => <button key={label} type="button" title={label} aria-label={label} disabled={disabled} onClick={run} className="rounded-md p-1.5 opacity-70 hover:bg-black/5 hover:opacity-100 disabled:opacity-30 dark:hover:bg-white/10"><Icon className="h-4 w-4" /></button>)}
    </div>
    <ul>{(all ? listed : listed.slice(0, SHOWN)).map((name) => <Row key={name} name={name} before={base?.[name]} now={files[name]!} onOpen={() => onOpen(name)} locked={locked?.includes(name)} onLock={onLock && (() => onLock(name))} />)}</ul>
    {names.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} className="w-full border-t border-black/10 px-3 py-2 text-left text-xs opacity-70 hover:opacity-100 dark:border-white/10">{all ? 'Show less' : `Show ${names.length - SHOWN} more`}</button> : null}
  </div>;
}
