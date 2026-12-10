'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, GitBranch, Rocket } from 'lucide-react';
import { api, apiFetch } from '@/lib/api';
import { builds } from '@/lib/browserBuilder/runner';
import { repositoryName, withSupabase } from '@/lib/browserBuilder/services';
import { downloadProject } from '@/lib/projectZip';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { SourceLogo } from '@/components/terminal/SourceLogo';
import styles from '@/components/code/code.module.css';


/** The Deploy tab for a build made in the chat: save it to GitHub, publish it, or take the files. */
export default function BuildDelivery({ id }: { id: string }) {
  const session = builds.view(id).session;
  const files = useProjectWorkspaceStore((state) => state.projectFiles);
  const [saved, setSaved] = useState<{ note: string; link?: string; busy?: boolean; repo?: string }>();
  useEffect(() => setSaved(undefined), [id]);
  if (!session || !files.length) return <p className="text-xs opacity-70">This build has no files yet.</p>;
  const all = withSupabase(Object.fromEntries(files.map((file) => [file.path, file.content])), {});
  const failed = (error: unknown, fallback: string) => setSaved({ note: error instanceof Error ? error.message : fallback });

  // Every push goes through the same approval as any other write to the reader's GitHub account.
  const save = async () => {
    setSaved({ note: 'Saving…', busy: true });
    try {
      if (session.repo) {
        const changed = Object.keys(all).filter((path) => session.base?.[path] !== all[path]);
        const result = await api.github.pushBuild({ repoName: session.repo.name, branch: session.repo.branch, incremental: true, files: changed.map((path) => ({ path, content: all[path]! })) });
        setSaved(result.needsConfirmation ? { note: 'Review and approve the change', link: result.reviewUrl }
          : { note: 'Saved to GitHub', link: result.pullRequestUrl ?? result.githubRepoUrl });
      } else {
        const result = await apiFetch<{ needsConfirmation: boolean; reviewUrl?: string; repoName: string; repoUrl: string }>('/api/browser-builder/repository',
          { method: 'POST', body: JSON.stringify({ name: repositoryName(session.request), files: Object.entries(all).map(([path, content]) => ({ path, content })) }) });
        setSaved({ note: result.needsConfirmation ? 'Approve creating ' + result.repoName : 'Saved to ' + result.repoName,
          link: result.needsConfirmation ? result.reviewUrl : result.repoUrl, repo: result.repoName });
      }
    } catch (error) { failed(error, 'The build could not be saved.'); }
  };

  return <div className={styles.cards}>
    <section className={styles.card}>
      <h3><span className={styles.step}>1</span><SourceLogo domain="github.com" size={18} className={styles.logo} />Save to GitHub</h3>
      <p>{session.repo ? `Sends your changes to ${session.repo.name}.` : 'Creates a new private repository in your GitHub account.'} You approve it before anything is written. <Link className="underline" href="/dashboard/integrations/">Connect GitHub</Link> first if you have not.</p>
      <button type="button" className={styles.primary} disabled={saved?.busy} onClick={() => void save()}><GitBranch className="h-4 w-4" />{saved?.busy ? 'Saving…' : 'Save to GitHub'}</button>
      {saved && !saved.busy ? <p className={styles.note}>{saved.link ? <a className="underline" href={saved.link} target="_blank" rel="noreferrer">{saved.note}</a> : saved.note}</p> : null}
    </section>
    <section className={styles.card}>
      <h3><span className={styles.step}>2</span><SourceLogo domain="vercel.com" size={18} className={styles.logo} />Publish it online</h3>
      <p>After saving, import the repository into your own Vercel account to get a live address.</p>
      <a className={styles.secondary} href={saved?.repo ? 'https://vercel.com/new/import?s=' + encodeURIComponent('https://github.com/' + saved.repo) : 'https://vercel.com/new'} target="_blank" rel="noreferrer"><Rocket className="h-4 w-4" />Open Vercel</a>
    </section>
    <section className={styles.card}>
      <h3>Or take the files</h3>
      <p>{files.length} {files.length === 1 ? 'file' : 'files'} in one ZIP.</p>
      <button type="button" className={styles.secondary} onClick={() => void downloadProject(session.request, files)}><Download className="h-4 w-4" />Download ZIP</button>
    </section>
  </div>;
}
