'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Download } from 'lucide-react';
import { api, apiFetch } from '@/lib/api';
import { filesWithSecrets } from '@/lib/browserBuilder/guards';
import { builds } from '@/lib/browserBuilder/runner';
import { repositoryName, withSupabase } from '@/lib/browserBuilder/services';
import { downloadProject } from '@/lib/projectZip';
import { openedProject } from '@/lib/uploadedProject';
import { withDockerfile } from '@/lib/browserBuilder/runPlan';
import { whileHolding } from '@/lib/computer/fileLock';
import { whileLeased } from '@/lib/work/leases';
import { ELSEWHERE, publishTargets } from '@/lib/browserBuilder/publishTargets';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { SourceLogo } from '@/components/terminal/SourceLogo';
import styles from '@/components/code/code.module.css';


/** The Deploy tab for a build made in the chat: save it to GitHub, publish it, or take the files. */
export default function BuildDelivery({ id }: { id: string }) {
  const session = builds.view(id).session;
  const files = useProjectWorkspaceStore((state) => state.projectFiles);
  const [saved, setSaved] = useState<{ note: string; link?: string; busy?: boolean; repo?: string }>();
  const [history, setHistory] = useState<Array<{ sha: string; url: string; title: string; by: string; at: string }>>();
  const [branches, setBranches] = useState<string[]>();
  useEffect(() => { setSaved(undefined); setHistory(undefined); setBranches(undefined); }, [id]);
  if (!session || !files.length) return <p className="text-xs opacity-70">This build has no files yet.</p>;
  const all = withSupabase(Object.fromEntries(files.map((file) => [file.path, file.content])), {});
  const failed = (error: unknown, fallback: string) => setSaved({ note: error instanceof Error ? error.message : fallback });

  // Every push goes through the same approval as any other write to the reader's GitHub account.
  // Another tab saving the same project waits its turn, so two saves never cross.
  const save = () => whileHolding(['github:' + (session.repo?.name ?? repositoryName(session.request))], new AbortController().signal,
    () => setSaved({ note: 'Another tab is saving this project. Waiting for it to finish…', busy: true }),
    () => whileLeased('github:' + (session.repo?.name ?? repositoryName(session.request)), 'Saving ' + (session.repo?.name ?? repositoryName(session.request)),
      () => setSaved({ note: 'Another of your devices is saving this project. Waiting for it to finish…', busy: true }), saveNow));
  const saveNow = async () => {
    const outgoing = session.repo ? Object.fromEntries(Object.entries(all).filter(([path, body]) => session.base?.[path] !== body)) : all;
    // An attached project is saved with the files the model never needed to see.
    const own = openedProject(session.upload?.id);
    if (session.upload?.outline && !own) return setSaved({ note: 'Attach the ZIP again before saving: only part of the project is still open here.' });
    if (own) for (const [path, body] of Object.entries(own.rest)) if (!session.removed?.includes(path)) outgoing[path] ??= body;
    const leaked = filesWithSecrets(outgoing);
    if (leaked.length) return setSaved({ note: `Not saved: a secret key is written in ${leaked.join(', ')}. Move it to your host’s settings, then save again.` });
    setSaved({ note: 'Saving…', busy: true });
    try {
      if (session.repo) {
        // What was pushed meanwhile, by another chat or person, is merged in before anything is sent.
        const got = await builds.pull(id);
        if (!got) return setSaved({ note: 'Wait for the build to finish, then save again.' });
        if (got.conflicts.length) return setSaved({ note: `Someone else changed ${got.conflicts.join(', ')} too. Yours is kept here; check it, then press Save again.` });
        const fresh = builds.view(id).session!;
        const all = withSupabase(fresh.files, {});
        const changed = Object.keys(all).filter((path) => fresh.base?.[path] !== all[path]);
        const deletePaths = (fresh.removed ?? []).filter((path) => all[path] === undefined);
        // A save has to carry a file. When the change only takes files away, one that stays goes along exactly as it is there.
        const same = !changed.length && deletePaths.length ? Object.keys(all).filter((path) => all[path]).sort((a, b) => all[a]!.length - all[b]!.length)[0] : undefined;
        const result = await api.github.pushBuild({ repoName: session.repo.name, branch: session.repo.branch, incremental: true, files: (same ? [same] : changed).map((path) => ({ path, content: all[path]! })), ...(deletePaths.length ? { deletePaths } : {}) });
        setSaved(result.needsConfirmation ? { note: 'Review and approve the change', link: result.reviewUrl }
          : { note: 'Saved to GitHub', link: result.pullRequestUrl ?? result.githubRepoUrl });
      } else {
        const result = await apiFetch<{ needsConfirmation: boolean; reviewUrl?: string; repoName: string; repoUrl: string }>('/api/browser-builder/repository',
          { method: 'POST', body: JSON.stringify({ name: repositoryName(session.request), files: Object.entries(outgoing).map(([path, content]) => ({ path, content })) }) });
        setSaved({ note: (result.needsConfirmation ? 'Approve creating ' + result.repoName : 'Saved to ' + result.repoName) + (own?.left ? '. Pictures and other files that are not source code are only in the ZIP.' : ''),
          link: result.needsConfirmation ? result.reviewUrl : result.repoUrl, repo: result.repoName });
      }
    } catch (error) { failed(error, 'The build could not be saved.'); }
  };

  const latest = async () => {
    setSaved({ note: 'Getting the latest…', busy: true });
    try {
      const got = await builds.pull(id);
      if (!got) return setSaved({ note: 'Wait for the build to finish, then try again.' });
      setSaved({ note: (got.changed.length ? `Updated ${got.changed.length} ${got.changed.length === 1 ? 'file' : 'files'}.` : 'Already up to date.')
        + (got.conflicts.length ? ` Changed both here and on GitHub, so yours was kept: ${got.conflicts.join(', ')}` : '') });
    } catch (error) { failed(error, 'The repository could not be read.'); }
  };

  const showBranches = async () => {
    if (!session.repo) return;
    try {
      setBranches((await apiFetch<{ branches: string[] }>('/api/browser-builder/branches?' + new URLSearchParams({ repo: session.repo.name }))).branches);
    } catch (error) { failed(error, 'The branches could not be read.'); }
  };

  /** Moves to another branch, carrying the person's unsent edits across. */
  const switchTo = async (branch: string) => {
    setSaved({ note: `Switching to ${branch}…`, busy: true });
    try {
      const got = await builds.pull(id, branch);
      if (!got) return setSaved({ note: 'Wait for the build to finish, then try again.' });
      setHistory(undefined);
      setSaved({ note: `Now on ${branch}.` + (got.conflicts.length ? ` Your edits were kept in: ${got.conflicts.join(', ')}` : '') });
    } catch (error) { failed(error, 'That branch could not be read.'); }
  };

  const showHistory = async () => {
    if (!session.repo) return;
    try {
      setHistory((await apiFetch<{ commits: NonNullable<typeof history> }>('/api/browser-builder/history?' + new URLSearchParams({ repo: session.repo.name, branch: session.repo.branch }))).commits);
    } catch (error) { failed(error, 'The history could not be read.'); }
  };

  const plan = publishTargets(all);
  return <div className={styles.deliver}>
    <h4 className={styles.section}>Keep the code</h4>
    <ul className={styles.rows}>
      <li className={styles.rowItem}>
        <SourceLogo domain="github.com" size={20} className={styles.logo} />
        <div><strong>GitHub</strong><span>{session.repo ? `Send your changes to ${session.repo.name}.` : 'Save to a new private repository.'} You approve it first. <Link href="/dashboard/integrations/">Connect</Link></span></div>
        <button type="button" className={styles.primary} disabled={saved?.busy} onClick={() => void save()}>{saved?.busy ? 'Saving…' : 'Save'}</button>
      </li>
      {session.repo ? <li className={styles.rowItem}>
        <SourceLogo domain="github.com" size={20} className={styles.logo} />
        <div><strong>{session.repo.name}</strong><span>Branch {branches ? <select aria-label="Branch" value={session.repo.branch} disabled={saved?.busy} onChange={(event) => void switchTo(event.target.value)}>{[...new Set([session.repo.branch, ...branches])].map((name) => <option key={name}>{name}</option>)}</select> : <button type="button" onClick={() => void showBranches()} style={{ textDecoration: 'underline' }}>{session.repo.branch}</button>}. <button type="button" onClick={() => void showHistory()} style={{ textDecoration: 'underline' }}>History</button></span></div>
        <button type="button" className={styles.secondary} disabled={saved?.busy} onClick={() => void latest()}>Get latest</button>
      </li> : null}
      {history?.map((commit) => <li key={commit.sha} className={styles.note}><a href={commit.url} target="_blank" rel="noreferrer">{commit.sha}</a> {commit.title} · {commit.by} · {commit.at.slice(0, 10)}</li>)}
      {saved && !saved.busy ? <li className={styles.note}>{saved.link ? <a href={saved.link} target="_blank" rel="noreferrer">{saved.note}</a> : saved.note}</li> : null}
      <li className={styles.rowItem}>
        <Download className={styles.glyph} aria-hidden="true" />
        <div><strong>ZIP</strong><span>{openedProject(session.upload?.id) ? 'Your own ZIP with the changes in it.' : session.upload ? 'Only the files shown here. Attach your ZIP again for all of it.' : `${files.length} ${files.length === 1 ? 'file' : 'files'}, ready to upload anywhere.`}</span></div>
        <button type="button" className={styles.secondary} onClick={() => void downloadProject(session.request, Object.entries((session.upload ? (own: Record<string, string>) => own : withDockerfile)(Object.fromEntries(files.map((file) => [file.path, file.content])))).map(([path, content]) => ({ path, content })), session.upload?.id, session.removed)}>Download</button>
      </li>
    </ul>
    <h4 className={styles.section}>Put it online <em>{plan.kind}</em></h4>
    <ul className={styles.rows}>{plan.targets.map((place) => <li key={place.name} className={styles.rowItem}>
      <SourceLogo domain={place.domain} size={20} className={styles.logo} />
      <div><strong>{place.name}</strong><span>{place.how}</span></div>
      <a className={styles.secondary} href={place.name === 'Vercel' && saved?.repo ? 'https://vercel.com/new/import?s=' + encodeURIComponent('https://github.com/' + saved.repo) : place.url} target="_blank" rel="noreferrer" aria-label={`Open ${place.name}`}>Open<ArrowUpRight aria-hidden="true" /></a>
    </li>)}</ul>
    <details>
      <summary className={styles.section} style={{ display: 'list-item', cursor: 'pointer' }}>Somewhere else</summary>
      <ul className={styles.rows}>{ELSEWHERE.filter((place) => !plan.targets.some((shown) => shown.name === place.name)).map((place) => <li key={place.name} className={styles.rowItem}>
        <SourceLogo domain={place.domain} size={20} className={styles.logo} />
        <div><strong>{place.name}</strong><span>{place.how}</span></div>
        <a className={styles.secondary} href={place.url} target="_blank" rel="noreferrer" aria-label={`Open ${place.name}`}>Open<ArrowUpRight aria-hidden="true" /></a>
      </li>)}</ul>
      <p className={styles.foot}>Any other host works too: download the ZIP and upload it there.</p>
    </details>
    <p className={styles.foot}>Publishing happens in your own account on the service you choose.</p>
  </div>;
}
