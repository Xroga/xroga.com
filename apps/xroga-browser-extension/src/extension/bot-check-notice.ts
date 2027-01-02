// A page asked for a person (a bot check) while the run carries on elsewhere: one notification tells the person, once per site and run, in the extension's own words.
// A click brings that page's tab to the front. The run is not stopped and nothing here touches the check; the person passes it when free and the run reads the tab again later.
import { XROGA_PRODUCT } from '@src/xroga/product';

const told = new Set<string>();

export function registerBotCheckNotice(): void {
  globalThis.addEventListener?.('xroga:bot-check', event => {
    const detail = (event as CustomEvent<{ url?: string; conversationId?: string }>).detail;
    void tell(detail?.url, detail?.conversationId);
  });
}

async function tell(url: string | undefined, conversationId: string | undefined): Promise<void> {
  if (!url || !globalThis.chrome?.notifications) return;
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return;
  }
  const key = `${conversationId ?? ''}|${host}`;
  if (told.has(key)) return;
  told.add(key);
  const id = `botcheck-${key}`;
  await chrome.notifications
    .create(id, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('/icon-128.png'),
      title: XROGA_PRODUCT ? 'Xroga' : 'Nanobrowser',
      message: `${host} needs you to prove you are human. Do it when you are free and the task continues from there. Other work goes on meanwhile.`,
    })
    .catch(() => undefined);
  const onClick = (clicked: string): void => {
    if (clicked !== id) return;
    chrome.notifications.onClicked.removeListener(onClick);
    void chrome.notifications.clear(id);
    void chrome.tabs.query({ url: `${new URL(url).origin}/*` }).then(tabs => {
      const tab = tabs[0];
      if (tab?.id === undefined) return;
      void chrome.tabs.update(tab.id, { active: true }).catch(() => undefined);
      if (tab.windowId !== undefined) void chrome.windows.update(tab.windowId, { focused: true });
    });
  };
  chrome.notifications.onClicked.addListener(onClick);
}
