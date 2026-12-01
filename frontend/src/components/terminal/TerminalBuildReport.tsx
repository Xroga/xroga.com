'use client';

import { useState } from 'react';
import { ChevronDown, ExternalLink, FileCode2, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';
import { PreviewCheck } from './PreviewCheck';
import type { FileTrailItem } from '@/store/useProjectWorkspaceStore';

export interface TerminalBuildReportData {
  headline: string;
  projectName?: string;
  userPrompt?: string;
  changes?: string[];
  files?: FileTrailItem[];
  statusLines?: string[];
  githubUrl?: string | null;
  githubLabel?: string;
  deployUrl?: string | null;
  deployLabel?: string;
  completionNote?: string;
  qaIssues?: string[];
  isUpdate?: boolean;
  onRollback?: () => void;
  rollingBack?: boolean;
  /** The built page itself, when this browser still has it, so its controls can be tried. */
  site?: { html: string; css: string; js: string };
}

function DiffBlock({ item }: { item: FileTrailItem }) {
  const [open, setOpen] = useState(false);
  const beforeLines = String(item.before ?? '').split('\n').slice(0, 60);
  const afterLines = String(item.after ?? '').split('\n').slice(0, 60);

  return (
    <div className="font-mono text-[11px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!item.before && !item.after}
        className="w-full flex items-center gap-2 py-1 text-left hover:text-[var(--accent)]"
      >
        <FileCode2 className="h-3 w-3 text-[var(--accent)] shrink-0" />
        <span className="truncate flex-1">{item.path}</span>
        <span className="text-emerald-500 tabular-nums shrink-0">+{item.added ?? 0}</span>
        <span className="text-rose-400 tabular-nums shrink-0">−{item.removed ?? 0}</span>
        {item.before || item.after ? <ChevronDown className={cn('h-3 w-3 text-[var(--muted)]', open && 'rotate-180')} /> : null}
      </button>
      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-5 pb-2 text-[10px]">
          <pre className="text-[var(--muted)] whitespace-pre-wrap break-all max-h-40 overflow-auto">
            {beforeLines.join('\n') || '(empty)'}
          </pre>
          <pre className="text-[var(--foreground)]/85 whitespace-pre-wrap break-all max-h-40 overflow-auto">
            {afterLines.join('\n') || '(empty)'}
          </pre>
        </div>
      )}
    </div>
  );
}

/** A review note is a sentence from a checker; it is shown as plain text, one point each. */
function reviewPoints(issues: string[]): string {
  return issues.flatMap((issue) => issue.split(/\s*;\s+(?=[A-Z])/)).slice(0, 6).map((point) => '- ' + point.replace(/[<>*_`#|]/g, ' ').trim()).join('\n');
}

/** A finished build reads like any other Xroga answer: what happened, the files, what is still open, then details. */
export function TerminalBuildReport({
  headline,
  changes,
  files,
  statusLines,
  githubUrl,
  githubLabel,
  deployUrl,
  deployLabel,
  completionNote,
  qaIssues,
  isUpdate,
  onRollback,
  rollingBack,
  site,
}: TerminalBuildReportData) {
  const note = completionNote || (deployUrl ? 'A deployment URL is available below.' : 'No verified live deployment was recorded.');
  const details = [...new Set([...(statusLines ?? []), ...(changes ?? []).filter((line) => !line.startsWith('QA notes:'))])];
  return (
    <div className="xv-build-report xroga-native-openui my-2 space-y-3 text-left" dir="auto">
      <div className="iui-markdown">
        <MarkdownBlocks text={'## ' + headline + '\n\n' + note} />
      </div>
      {files && files.length > 0 ? (
        <div className="rounded-xl border border-[var(--foreground)]/10 px-3 py-2">
          <p className="pb-1 text-[13px] font-medium text-[var(--foreground)]">
            {files.length} {files.length === 1 ? 'file' : 'files'} {isUpdate ? 'changed' : 'created'}
          </p>
          {files.map((f) => (
            <DiffBlock key={f.path} item={f} />
          ))}
        </div>
      ) : null}
      {site ? <PreviewCheck html={site.html} css={site.css} js={site.js} /> : null}
      {qaIssues && qaIssues.length > 0 ? (
        <div className="iui-markdown">
          <MarkdownBlocks text={'### Still open after review\n\n' + reviewPoints(qaIssues)} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {deployUrl ? (
          <a href={deployUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--foreground)]/15 px-3 py-1.5 font-medium text-[var(--foreground)] hover:border-[var(--foreground)]/40">
            {deployLabel || 'Open deployment'} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
        {githubUrl ? (
          <a href={githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--foreground)]/15 px-3 py-1.5 font-medium text-[var(--foreground)] hover:border-[var(--foreground)]/40">
            {githubLabel || 'GitHub'} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
        {onRollback ? (
          <button type="button" disabled={rollingBack} onClick={onRollback} className="inline-flex items-center gap-1 text-[var(--foreground)]/70 hover:text-[var(--foreground)] disabled:opacity-50">
            <RotateCcw className="h-3.5 w-3.5" />
            {rollingBack ? 'Rolling back…' : 'Undo last update'}
          </button>
        ) : null}
      </div>
      {details.length ? (
        <details className="text-[12px] text-[var(--muted)]">
          <summary className="cursor-pointer select-none">Build details</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {details.map((line) => (
              <li key={line} className="break-words">{line}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
