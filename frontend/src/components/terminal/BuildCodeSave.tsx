'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { builds } from '@/lib/browserBuilder/runner';
import { panelBuild } from '@/lib/browserBuilder/panelBuild';

/** Applies a change of files to the build the panel is showing. False when it shows no build of its own. */
export function editBuild(change: (files: Record<string, string>) => Record<string, string>): boolean {
  const id = panelBuild.get();
  const session = id ? builds.view(id).session : undefined;
  if (!id || !session || session.repo) return false;
  builds.edit(id, change(session.files));
  return true;
}

/** Edits made in the Code tab go back into the build, so its preview, changes, ZIP and GitHub save all carry them. */
export function BuildCodeSave({ path, content }: { path: string; content: string }) {
  const id = useSyncExternalStore(panelBuild.subscribe, panelBuild.get, panelBuild.get);
  const session = useSyncExternalStore(builds.subscribe, () => (id ? builds.view(id).session : undefined), () => undefined);
  const original = session?.files[path];
  // Files carrying the reader's own database address are shown filled in; only a change they made counts.
  const filled = original?.split(/__SUPABASE_(?:URL|ANON_KEY)__/).map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^\\s\'"`]*');
  const changed = filled !== undefined && original !== content && !new RegExp(`^${filled}$`).test(content);
  const save = () => { if (id && session && changed) builds.edit(id, { ...session.files, [path]: content }); };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  if (!changed) return null;
  return <div className="xv-code-save"><span>Unsaved edit</span><button type="button" onClick={save}>Save <kbd>Ctrl S</kbd></button></div>;
}
