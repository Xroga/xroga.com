'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { api } from '@/lib/api';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import { buildInlinePreviewDocument } from '@/lib/landingPreview';
import { downloadProject } from '@/lib/projectZip';
import { pageFromFiles } from '@/lib/browserBuilder/browserCheck';
import type { BuildStatus } from '@/lib/browserBuilder/loop';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { builds, type BuildView } from '@/lib/browserBuilder/runner';

const STATUS: Record<BuildStatus, string> = {
  planning: 'Planning', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed',
  done: 'Done', needs_reader: 'Needs you', cancelled: 'Stopped',
};
const NONE: BuildView = { running: false };
const button = 'rounded-lg border border-[var(--border,#8884)] px-4 py-2 text-sm';

/** One build inside the chat answer. It is run and checked in the reader's own browser (RFC-001). */
export function BrowserBuild({ id }: { id: string }) {
  const { session, running, problem } = useSyncExternalStore(builds.subscribe, () => builds.view(id), () => NONE);
  const [saved, setSaved] = useState<{ note: string; link?: string; busy?: boolean }>();
  const preview = useMemo(() => {
    const page = session && pageFromFiles(session.files);
    return page ? withMemoryStorage(buildInlinePreviewDocument(page.html, page.css, page.js)) : '';
  }, [session]);
  const program = useMemo(() => (session ? programDocument(session.files, 'preview') : undefined), [session]);
  if (!session) return <p>This build was made in another browser, so its files are not here.</p>;
  const names = Object.keys(session.files).sort();
  const open = !['done', 'needs_reader', 'cancelled'].includes(session.status);

  const changed = session.repo ? names.filter((name) => session.base?.[name] !== session.files[name]) : [];
  // The push goes through the same approval as any other write to the reader's repository.
  const save = async () => {
    setSaved({ note: 'Saving…', busy: true });
    try {
      const result = await api.github.pushBuild({ repoName: session.repo!.name, branch: session.repo!.branch, incremental: true, files: changed.map((path) => ({ path, content: session.files[path]! })) });
      setSaved(result.needsConfirmation ? { note: 'Review and approve the change', link: result.reviewUrl }
        : { note: 'Saved to GitHub', link: result.pullRequestUrl ?? result.githubRepoUrl });
    } catch (error) {
      setSaved({ note: error instanceof Error ? error.message : 'The change could not be saved.' });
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
      {names.length ? <button type="button" className={button} onClick={() => void downloadProject(session.request, names.map((path) => ({ path, content: session.files[path]! })))}>Download the files</button> : null}
      {!running && session.status === 'done' && changed.length ? <button type="button" className={button} disabled={saved?.busy} onClick={() => void save()}>Save to {session.repo!.name}</button> : null}
    </div>
    {saved ? <p>{saved.link ? <a href={saved.link} target="_blank" rel="noreferrer">{saved.note}</a> : saved.note}</p> : null}
    {(session.repo ? changed : names).map((name) => <details key={name}><summary>{name}</summary><pre style={{ overflow: 'auto', maxHeight: 360 }}><code>{session.files[name]}</code></pre></details>)}
  </section>;
}
