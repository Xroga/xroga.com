// Settings → About → Updates. A signed newer build can be installed with one click into the folder the person chose once.
import { useCallback, useEffect, useState } from 'react';
import { SettingsCard } from './SettingsCard';
import { checkForUpdate, readInstalledBuild } from '@src/update/check';
import { forgetFolder, loadFolder, saveFolder } from '@src/update/handle-store';
import { PENDING_KEY, UPDATE_BASE, installUpdate } from '@src/update/updater';
import { parseDescriptor, type ReleaseDescriptor } from '@src/update/release';
import type { FolderLike } from '@src/update/apply';

type Permissioned = FileSystemDirectoryHandle & {
  queryPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
};

export function UpdateCard() {
  const [build, setBuild] = useState(0);
  const [pending, setPending] = useState<ReleaseDescriptor | undefined>();
  const [folder, setFolder] = useState<Permissioned | undefined>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setBuild(await readInstalledBuild());
    setPending(parseDescriptor((await chrome.storage.local.get(PENDING_KEY))[PENDING_KEY]));
    setFolder((await loadFolder().catch(() => undefined)) as Permissioned | undefined);
  }, []);
  useEffect(() => void refresh(), [refresh]);

  async function choose() {
    try {
      const picked = (await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ id: 'xroga-extension', mode: 'readwrite' })) as Permissioned;
      // It must be this extension's own folder: its manifest carries the same public key.
      const manifest = JSON.parse(await (await (await picked.getFileHandle('manifest.json')).getFile()).text()) as { key?: string };
      if (!manifest.key || manifest.key !== (chrome.runtime.getManifest() as { key?: string }).key) throw new Error('This is not the folder Xroga was loaded from.');
      await saveFolder(picked);
      setFolder(picked);
      setMessage('Automatic updates are allowed for this folder.');
    } catch (e) {
      setMessage(e instanceof Error && e.name !== 'AbortError' ? e.message : '');
    }
  }

  async function update() {
    if (!folder || !pending) return;
    setBusy(true);
    try {
      // The click is the person's permission; it must be asked for before anything else is awaited.
      if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permission to write the folder was not given.');
      const count = await installUpdate(UPDATE_BASE, pending, folder as unknown as FolderLike, (done, total) => setMessage(`Writing files ${done} of ${total}`));
      setMessage(`Installed ${count} files. Reloading…`);
      await chrome.storage.local.remove(PENDING_KEY);
      await chrome.action.setBadgeText({ text: '' });
      setTimeout(() => chrome.runtime.reload(), 400);
    } catch (e) {
      setMessage(`The update was not installed: ${e instanceof Error ? e.message : 'unknown problem'}. The current version still works.`);
      setBusy(false);
    }
  }

  return (
    <SettingsCard title="Updates" description="New builds are signed by Xroga and installed into the folder you loaded the extension from.">
      <div className="flex flex-col gap-3 text-sm">
        <p>{build ? `Installed build ${build}.` : 'This build has no build number yet.'}</p>
        {!folder ? (
          <>
            <p className="text-nb-muted">One time: choose the folder you loaded unpacked (the one that holds manifest.json).</p>
            <button className="w-fit rounded-md border border-nb-border px-3 py-1.5" onClick={() => void choose()}>Allow automatic updates</button>
          </>
        ) : (
          <button className="w-fit rounded-md border border-nb-border px-3 py-1.5" onClick={() => void forgetFolder().then(refresh)}>Stop automatic updates</button>
        )}
        {pending ? (
          <button disabled={!folder || busy} className="w-fit rounded-md bg-nb-link px-3 py-1.5 text-white disabled:opacity-50" onClick={() => void update()}>
            {busy ? 'Updating…' : `Update now (build ${pending.build})`}
          </button>
        ) : (
          <button className="w-fit rounded-md border border-nb-border px-3 py-1.5" onClick={() => void checkForUpdate().then(refresh).then(() => setMessage('Checked.'))}>Check for updates</button>
        )}
        {message ? <p role="status" className="text-nb-muted">{message}</p> : null}
      </div>
    </SettingsCard>
  );
}
