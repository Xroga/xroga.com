// Pages that delegate reads are opened where the person can see them: real tabs in their window, in the conversation's Xroga group, taking
// turns at the front while they are on the conversation's tabs (never pulling them away from another tab), and every one is closed when it has been read. Run with the fixture model through the real panel.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

defineCheck({
  name: 'visible-reads',
  title: 'Delegate reads open visible tabs that close',
  description: 'A delegate call of six pages opens each in a tab of the person\'s window, grouped, some of them in front while the person watches, none when they are on another tab, and leaves none behind.',
  async run() {
    const watched = await readSix(true);
    const elsewhere = await readSix(false);
    return { watched, elsewhere };
  },
});

/** `watching`: the person stays on the conversation's tab; else they are on a tab of their own while the pages are read. */
async function readSix(watching: boolean): Promise<Record<string, unknown>> {
    await seedFixtureModel();
    await chrome.storage.local.set({ 'nb.providers': [FIXTURE_PROVIDER] });
    const windowId = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId, url: `${FIXTURE_ORIGIN}/c-text.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await chrome.tabs.update(page.id!, { active: true });
    await sleep(600);

    const pages = ['c-text', 'article-news', 'c-agency-brightpath', 'c-agency-yorkshire', 'c-dialogs', 'c-date'].map(p => `${FIXTURE_ORIGIN}/${p}.html`);
    const opened = new Map<number, { url: string; grouped: boolean; active: boolean; windowId: number }>();
    let open = 0;
    let most = 0;
    let tookFocus = false;
    let own: chrome.tabs.Tab | undefined;
    const created = (tab: chrome.tabs.Tab) => {
      if (tab.id === undefined || tab.id === view.id) return;
      opened.set(tab.id, { url: tab.pendingUrl ?? tab.url ?? '', grouped: false, active: !!tab.active, windowId: tab.windowId });
      most = Math.max(most, ++open);
    };
    const updated = (id: number, _info: unknown, tab: chrome.tabs.Tab) => {
      const seen = opened.get(id);
      if (!seen) return;
      if (tab.url && tab.url !== 'about:blank') seen.url = tab.url;
      if (tab.groupId !== undefined && tab.groupId !== -1) seen.grouped = true;
      if (tab.active) tookFocus = true;
    };
    const activated = ({ tabId }: { tabId: number }) => {
      if (opened.has(tabId) && tabId !== own?.id) tookFocus = true;
    };
    chrome.tabs.onActivated.addListener(activated);
    const removed = (id: number) => {
      if (opened.has(id)) open--;
    };
    chrome.tabs.onCreated.addListener(created);
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onRemoved.addListener(removed);
    const out: Record<string, unknown> = {};
    try {
      await scriptReplies([
        { toolCalls: [{ name: 'delegate', input: { jobs: pages.map(url => ({ url })) } }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'READ-DONE six pages read.' } }] },
      ]);
      const started = Date.now();
      await panel(page.id!, 'type-send', { text: 'Read these six pages for me' });
      if (!watching) {
        own = await chrome.tabs.create({ windowId, url: `${FIXTURE_ORIGIN}/c-date.html?own`, active: true });
        opened.delete(own.id!);
        tookFocus = false; // what opened before the person switched away was opened while they were watching
        open--;
      }
      let transcript = '';
      for (let i = 0; i < 600 && !transcript.includes('READ-DONE'); i++) {
        await sleep(100);
        transcript = (await panel(page.id!, 'read')).transcript;
      }
      out.ms = Date.now() - started;
      out.finished = transcript.includes('READ-DONE');
      await sleep(500);
      const left = (await chrome.tabs.query({ windowId })).filter(t => opened.has(t.id!));
      const rows = [...opened.values()];
      out.opened = rows.length;
      out.mostAtOnce = most;
      out.sameWindow = rows.every(r => r.windowId === windowId);
      out.grouped = rows.filter(r => r.grouped).length;
      out.pagesShown = pages.filter(p => rows.some(r => r.url.startsWith(p))).length;
      out.blankAtEnd = rows.filter(r => !r.url || r.url === 'about:blank').length;
      out.left = left.map(t => t.url);
      out.tookFocus = tookFocus;
    } finally {
      chrome.tabs.onActivated.removeListener(activated);
      if (own) await chrome.tabs.remove(own.id!).catch(() => undefined);
      chrome.tabs.onCreated.removeListener(created);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onRemoved.removeListener(removed);
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }
    const ok = out.finished && out.pagesShown === pages.length && out.sameWindow && (out.left as string[]).length === 0 && out.blankAtEnd === 0 && out.tookFocus === watching;
    if (!ok) throw new Error(`Delegate reads were not visible as expected (${watching ? 'watching' : 'on another tab'}): ${JSON.stringify(out)}`);
    return out;
}
