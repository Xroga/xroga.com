'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { api, apiFetch } from '@/lib/api';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import { buildInlinePreviewDocument } from '@/lib/landingPreview';
import { downloadProject } from '@/lib/projectZip';
import { pageFromFiles } from '@/lib/browserBuilder/browserCheck';
import type { BuildStatus } from '@/lib/browserBuilder/loop';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { repositoryName, usesSupabase, withSupabase, type SupabasePublic } from '@/lib/browserBuilder/services';
import { builds, type BuildView } from '@/lib/browserBuilder/runner';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';

const STATUS: Record<BuildStatus, string> = {
  planning: 'Planning', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed',
  done: 'Done', needs_reader: 'Needs you', cancelled: 'Stopped',
};
const NONE: BuildView = { running: false };
const button = 'rounded-lg border border-[var(--border,#8884)] px-4 py-2 text-sm';

/** One file of the build. A file that existed before shows what was removed and added; a new one shows itself. */
function FileView({ name, before, now }: { name: string; before?: string; now: string }) {
  const change = useMemo(() => (before === undefined || before === now ? undefined : lineChanges(before, now)), [before, now]);
  return <details>
    <summary>{name}{change ? ` · +${change.added} −${change.removed}` : ''}</summary>
    <pre style={{ overflow: 'auto', maxHeight: 360 }}><code>{change
      ? change.lines.map((line, index) => <span key={index} style={{ display: 'block', background: line.mark === '+' ? '#16a34a33' : line.mark === '-' ? '#dc262633' : undefined }}>{line.mark + ' ' + line.text}</span>)
      : now}</code></pre>
  </details>;
}

/** One build inside the chat answer. It is run and checked in the reader's own browser (RFC-001). */
export function BrowserBuild({ id }: { id: string }) {
  const { session, running, problem } = useSyncExternalStore(builds.subscribe, () => builds.view(id), () => NONE);
  const [saved, setSaved] = useState<{ note: string; link?: string; busy?: boolean; publish?: string }>();
  const [project, setProject] = useState<SupabasePublic>({});
  const needsSupabase = Boolean(session && usesSupabase(session.files));
  useEffect(() => {
    if (needsSupabase) void apiFetch<SupabasePublic>('/api/browser-builder/supabase').then(setProject).catch(() => undefined);
  }, [needsSupabase]);
  const files = useMemo(() => withSupabase(session?.files ?? {}, project), [session, project]);
  const preview = useMemo(() => {
    const page = session && pageFromFiles(files);
    return page ? withMemoryStorage(buildInlinePreviewDocument(page.html, page.css, page.js)) : '';
  }, [session, files]);
  const program = useMemo(() => (session ? programDocument(files, 'preview') : undefined), [session, files]);
  if (!session) return <p>This build was made in another browser, so its files are not here.</p>;
  const names = Object.keys(session.files).sort();
  const open = !['done', 'needs_reader', 'cancelled'].includes(session.status);

  const changed = session.repo ? names.filter((name) => session.base?.[name] !== session.files[name]) : [];
  // The push goes through the same approval as any other write to the reader's repository.
  const save = async () => {
    setSaved({ note: 'Saving…', busy: true });
    try {
      const result = await api.github.pushBuild({ repoName: session.repo!.name, branch: session.repo!.branch, incremental: true, files: changed.map((path) => ({ path, content: files[path]! })) });
      setSaved(result.needsConfirmation ? { note: 'Review and approve the change', link: result.reviewUrl }
        : { note: 'Saved to GitHub', link: result.pullRequestUrl ?? result.githubRepoUrl });
    } catch (error) {
      setSaved({ note: error instanceof Error ? error.message : 'The change could not be saved.' });
    }
  };

  // A new build gets its own private repository; Vercel then publishes it from the reader's own account.
  const saveNew = async () => {
    setSaved({ note: 'Preparing…', busy: true });
    try {
      const result = await apiFetch<{ needsConfirmation: boolean; reviewUrl?: string; repoName: string; repoUrl: string }>('/api/browser-builder/repository',
        { method: 'POST', body: JSON.stringify({ name: repositoryName(session.request), files: names.map((path) => ({ path, content: files[path]! })) }) });
      setSaved({ note: result.needsConfirmation ? 'Approve creating ' + result.repoName : 'Saved to ' + result.repoName,
        link: result.needsConfirmation ? result.reviewUrl : result.repoUrl,
        publish: 'https://vercel.com/new/import?s=' + encodeURIComponent('https://github.com/' + result.repoName) });
    } catch (error) {
      setSaved({ note: error instanceof Error ? error.message : 'The build could not be saved.' });
    }
  };

  return <section aria-live="polite" style={{ display: 'grid', gap: 12 }}>
    <strong>{!running && open ? 'Paused' : STATUS[session.status]}</strong>
    {session.question ? <p>{session.question}</p> : null}
    {problem ? <p role="alert">{problem}</p> : null}
    <ol>{session.plan.map((step) => <li key={step.id}>{step.status === 'done' ? '✓ ' : step.status === 'failed' ? '✕ ' : step.status === 'active' ? '● ' : '○ '}{step.title}</li>)}</ol>
    {program && !running ? <iframe key={program} title="The build running" sandbox="allow-scripts" src={RUN_FRAME}
      onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: program }, '*')} style={{ width: '100%', height: 480, border: '1px solid #8884', borderRadius: 12, background: '#fff' }} /> : null}
    {preview && !program ? <iframe title="Preview of the build" sandbox="allow-scripts allow-forms" srcDoc={preview} style={{ width: '100%', height: 480, border: '1px solid #8884', borderRadius: 12, background: '#fff' }} /> : null}
    {session.check && !running ? <details>
      <summary>What was checked</summary>
      <ul>{[...session.check.failures, ...session.check.checked].map((item) => <li key={item}>{item}</li>)}</ul>
      <p>Not checked</p>
      <ul>{session.check.unchecked.map((item) => <li key={item}>{item}</li>)}</ul>
    </details> : null}
    <div className="flex flex-wrap gap-2">
      {running ? <button type="button" className={button} onClick={() => builds.stop(id)}>Stop</button> : null}
      {!running && session.status !== 'done' ? <button type="button" className={button} onClick={() => void builds.resume(id)}>Continue</button> : null}
      {!running && names.length ? <button type="button" className={button} aria-pressed={builds.picked() === id} onClick={() => builds.pick(id)}>{builds.picked() === id ? 'Your next message changes this version' : 'Change this version'}</button> : null}
      {names.length ? <button type="button" className={button} onClick={() => void downloadProject(session.request, names.map((path) => ({ path, content: files[path]! })))}>Download the files</button> : null}
      {!running && session.status === 'done' && !session.repo ? <button type="button" className={button} disabled={saved?.busy} onClick={() => void saveNew()}>Save to GitHub</button> : null}
      {!running && session.status === 'done' && changed.length ? <button type="button" className={button} disabled={saved?.busy} onClick={() => void save()}>Save to {session.repo!.name}</button> : null}
    </div>
    {saved ? <p>{saved.link ? <a href={saved.link} target="_blank" rel="noreferrer">{saved.note}</a> : saved.note}
      {saved.publish ? <> · <a href={saved.publish} target="_blank" rel="noreferrer">Then publish on Vercel</a></> : null}</p> : null}
    {needsSupabase && !project.url ? <p>This build saves data in Supabase. <Link href="/dashboard/integrations/">Connect your Supabase project</Link>, then run supabase.sql there.</p> : null}
    {(session.repo ? changed : names).map((name) => <FileView key={name} name={name} before={session.base?.[name]} now={session.files[name]!} />)}
  </section>;
}
