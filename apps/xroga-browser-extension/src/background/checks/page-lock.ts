// The page a task works in ignores the person's input while the agent's own still works, stays so after the page navigates, can be
// unlocked from the panel, and stops the task the third time it is unlocked and used. The person's input is sent through chrome.debugger
// directly, so it is not in the agent's input log, as a real person's would not be.
import { forcePageLocks, WARNINGS } from '@src/extension/page-hold';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

defineCheck({
  name: 'page-lock',
  title: 'The working page is locked',
  description: 'Person input is ignored while the agent works; Unlock opens it; repeated use stops the task.',
  async run() {
    await seedFixtureModel(64000);
    const stored = (await chrome.storage.local.get('nb.settings'))['nb.settings'] ?? {};
    await chrome.storage.local.set({ 'nb.providers': [FIXTURE_PROVIDER], 'nb.settings': { ...stored, defaultMode: 'auto' } });
    const window = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    for (let i = 0; i < 100 && !(await panel(page.id!, 'read').then(() => true, () => false)); i++) await sleep(200);
    await sleep(600);
    const tag = 'LOCK-1';
    await scriptReplies([
      { when: tag, toolCalls: [{ name: 'click', input: { target: { role: 'button', name: 'Add a row' } } }] },
      { when: tag, toolCalls: [{ name: 'click', input: { target: { role: 'button', name: 'Add a row' } } }] },
      { when: tag, delayMs: 60_000, toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Added rows.' } }] },
    ]);
    const report: Record<string, unknown> = {};
    const count = () =>
      chrome.scripting.executeScript({ target: { tabId: page.id! }, func: () => (globalThis as unknown as { keys?: number }).keys ?? -1 }).then(r => r[0]!.result as number);
    const listen = () =>
      chrome.scripting.executeScript({
        target: { tabId: page.id! },
        func: () => {
          const w = globalThis as unknown as { keys?: number };
          w.keys = 0;
          addEventListener('keydown', () => w.keys!++, true);
        },
      });
    const person = async () => {
      for (const type of ['keyDown', 'keyUp']) await chrome.debugger.sendCommand({ tabId: page.id! }, 'Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
      await sleep(700);
    };
    /** Whether one press by the person gets to the page. */
    const reaches = async () => {
      const before = await count();
      await person();
      return (await count()) > before;
    };
    const read = () => panel(page.id!, 'read');
    const press = async (label: string) => {
      const done = await panel(page.id!, 'click', { label });
      await sleep(400);
      return done.ok;
    };
    forcePageLocks(true);
    try {
     try {
      await panel(page.id!, 'type-send', { text: `${tag}: add two rows` });
      // Locked from the first action on.
      for (let i = 0; i < 75 && !(await read()).body.includes('Page locked'); i++) await sleep(200);
      await sleep(1500);
      await listen();
      report.panelSaysLocked = (await read()).body.includes('Page locked');
      report.lockedIgnores = !(await reaches());
      // The agent's own two clicks landed on the locked page: two rows.
      report.agentClicked = await chrome.scripting.executeScript({ target: { tabId: page.id! }, func: () => document.querySelectorAll('#rows li').length }).then(r => r[0]!.result === 2);
      await chrome.tabs.update(page.id!, { url: `${FIXTURE_ORIGIN.replace('localhost', '127.0.0.1')}/c-text.html` });
      await sleep(1500);
      await listen();
      report.stillLockedAfterNavigating = !(await reaches());
      report.unlock = await press('Unlock page');
      report.unlockedAccepts = await reaches();
      await sleep(500);
      report.firstWarning = (await read()).body.includes(WARNINGS[0]);
      report.lockAgain = await press('Lock page');
      report.lockedAgainIgnores = !(await reaches());
      await press('Unlock page');
      await person();
      await sleep(500);
      report.secondWarning = (await read()).body.includes(WARNINGS[1]);
      await press('Lock page');
      await press('Unlock page');
      await person();
      await sleep(1500);
      const end = await read();
      report.stopped = end.body.includes(WARNINGS[2]) && !end.body.includes('Page locked');
      // The stopped task has let the debugger go; attached again, the page takes input as usual.
      await chrome.debugger.attach({ tabId: page.id! }, '1.3').catch(() => undefined);
      report.releasedAfterStop = await reaches();
      if (Object.values(report).some(v => !v)) throw new Error(JSON.stringify({ ...report, body: end.body.slice(-900) }));
      return report;
     } catch (error) {
       throw new Error(`${(error as Error).message.slice(0, 900)} after ${JSON.stringify(report)}; panel ${JSON.stringify((await chrome.tabs.get(view.id!).catch(() => null))?.url)}`);
     }
    } finally {
      forcePageLocks(false);
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }
  },
});
