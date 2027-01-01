// The person touches a page while a run works in it: the page warns in red, the run goes on and is told to look again. The person's key is
// sent through chrome.debugger directly, so it is not in the agent's own input log, as a real person's would not be.
import { activeBranch, listConversations } from '@src/store/conversations';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

defineCheck({
  name: 'interference',
  title: 'The person touches a page during a run',
  description: 'A red warning on the page, the task goes on, and the next result says to look again.',
  async run() {
    await seedFixtureModel();
    const stored = (await chrome.storage.local.get('nb.settings'))['nb.settings'] ?? {};
    await chrome.storage.local.set({ 'nb.providers': [FIXTURE_PROVIDER], 'nb.settings': { ...stored, defaultMode: 'auto' } });
    const window = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    const tag = 'TOUCH-1';
    await scriptReplies([
      { when: tag, toolCalls: [{ name: 'click', input: { target: { role: 'button', name: 'Add a row' } } }] },
      { when: tag, delayMs: 4000, toolCalls: [{ name: 'snapshot', input: {} }] },
      { when: tag, toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Added a row.' } }] },
    ]);
    try {
      await panel(page.id!, 'type-send', { text: `${tag}: add a row` });
      await sleep(2500);
      await chrome.tabs.update(page.id!, { active: true });
      // A frame of the page takes the focus, as a Docs or Sheets editor does, and the key lands inside it.
      await chrome.scripting.executeScript({
        target: { tabId: page.id! },
        func: () => {
          const frame = document.createElement('iframe');
          frame.srcdoc = '<input>';
          document.body.appendChild(frame);
          frame.onload = () => frame.contentDocument!.querySelector('input')!.focus();
        },
      });
      await sleep(600);
      for (const type of ['keyDown', 'keyUp']) await chrome.debugger.sendCommand({ tabId: page.id! }, 'Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
      await sleep(900);
      const [warning] = await chrome.scripting.executeScript({
        target: { tabId: page.id! },
        func: () => {
          const border = (globalThis as unknown as { __nanobrowserBorder?: { ptr: HTMLElement } }).__nanobrowserBorder;
          const box = (border?.ptr.getRootNode() as ShadowRoot | undefined)?.querySelector<HTMLElement>('.warn');
          return box && box.style.display !== 'none' ? box.textContent : null;
        },
      });
      const png = await chrome.tabs.captureVisibleTab(window, { format: 'png' }).catch(() => '');
      let done = false;
      for (let i = 0; i < 100 && !done; i++) {
        await sleep(200);
        done = (await panel(page.id!, 'read')).status === 'Done';
      }
      const conversation = (await listConversations()).find(c => c.title.startsWith(tag));
      const texts = conversation ? (await activeBranch(conversation.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' ? [p.text] : [])) : [])) : [];
      const report = { done, warning: warning?.result ?? null, toldToLook: texts.some(t => t.includes('The person used this tab')) };
      if (!done || !report.warning || !report.toldToLook) throw new Error(JSON.stringify({ ...report, texts: texts.map(t => t.slice(-200)) }));
      return { ...report, png };
    } finally {
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }
  },
});
