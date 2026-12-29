// A download that Chrome's own Safe Browsing calls dangerous is stopped while Xroga works, and the person is told. Chrome would hold it and ask; nobody may be looking,
// and Xroga never answers that question for them. Files the person downloads while no task runs are left to Chrome and to them.
type Danger = `${chrome.downloads.DangerType}`;
const HARMFUL = new Set<string>(['url', 'content', 'host', 'unwanted', 'accountCompromise', 'deepScannedOpenedDangerous', 'deepScannedFailed', 'sensitiveContentBlock']);

export const isHarmful = (danger: string | undefined): boolean => HARMFUL.has(danger ?? '');

export function installDownloadGuard(working: () => boolean, tell: (name: string) => void): () => void {
  const stopped = new Set<number>();
  const judge = (id: number, danger: Danger | string | undefined, own: boolean) => {
    if (own || stopped.has(id) || !isHarmful(danger) || !working()) return;
    stopped.add(id);
    void (async () => {
      const [item] = await chrome.downloads.search({ id }).catch(() => []);
      if (item?.byExtensionId === chrome.runtime.id) return;
      await chrome.downloads.cancel(id).catch(() => undefined);
      tell((item?.filename || item?.finalUrl || item?.url || 'a file').split(/[/\\]/).pop()!.slice(0, 120));
    })();
  };
  const onCreated = (item: chrome.downloads.DownloadItem) => judge(item.id, item.danger, item.byExtensionId === chrome.runtime.id);
  const onChanged = (delta: chrome.downloads.DownloadDelta) => { if (delta.danger) judge(delta.id, delta.danger.current, false); };
  chrome.downloads.onCreated.addListener(onCreated);
  chrome.downloads.onChanged.addListener(onChanged);
  return () => {
    chrome.downloads.onCreated.removeListener(onCreated);
    chrome.downloads.onChanged.removeListener(onChanged);
  };
}
