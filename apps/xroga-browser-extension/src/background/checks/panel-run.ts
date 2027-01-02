// The user during a run, in the panel: a message typed while the agent works is queued and delivered as steering; Stop
// gives queued messages back to the composer; there is no Take over, and a message after Stop carries the task on;
// Continue after the turn cap.
import { getRun } from '@src/store/conversations';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

async function until(read: () => Promise<string>, ok: (v: string) => boolean, what: string): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const v = await read();
    if (ok(v)) return v;
    await sleep(150);
  }
  throw new Error(`${what}: ${await read()}`);
}

/** The run's own requests: the loop's short side questions offer no tools. */
const ofTheRun = async () => ((await (await fetch('http://localhost:8787/__llm/requests')).json()) as Array<{ tools?: unknown[] }>).filter(r => r.tools?.length);

defineCheck({
  name: 'panel-run',
  title: 'The user during a run',
  description:
    'Queue and steering, Stop with returned messages, no Take over and a message after Stop, Continue after the cap.',
  async run() {
    await seedFixtureModel(64000);
    const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-text.html`, active: false });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({
      url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`),
      active: true,
    });
    await waitForLoad(view.id!);
    await sleep(600);
    const id = page.id!;
    const body = async () => (await panel(id, 'read')).body;
    const report: Record<string, unknown> = {};
    try {
      // 1. Queue and steering: the second message waits while the first turn works, then reaches the model.
      await scriptReplies([
        { toolCalls: [{ name: 'read', input: {} }], delayMs: 5000 },
        { text: 'Answered with the steering.', run: true },
      ]);
      await panel(id, 'type-send', { text: 'Read the page' });
      await sleep(300);
      await panel(id, 'fill', { label: 'Ask anything…', text: 'Also count the words' });
      await panel(id, 'click', { label: 'Add to task' });
      report.queued = (await until(body, b => b.includes('Added to this task: read at the next step'), 'queued')).includes(
        'Also count the words',
      );
      // The queue is in the run record too, so a worker restart would hand it back.
      report.queueStored = !!(await until(async () => {
        const scope = (await chrome.storage.session.get('nb.scope'))['nb.scope'] as { tabs: Record<string, { conversationId: string }> } | undefined;
        const stored = await getRun(scope?.tabs[id]?.conversationId ?? '');
        return stored?.steering.some(q => q.text === 'Also count the words') ? 'yes' : '';
      }, Boolean, 'stored'));
      await waitForText(id, 'Answered with the steering.', 20_000);
      const requests = await ofTheRun();
      report.steeringDelivered = JSON.stringify(requests.at(-1)).includes('Also count the words');
      await until(
        async () => (await panel(id, 'read')).status,
        s => s === 'Done',
        'done 1',
      );

      // 2. Stop never loses the queued message: it comes back to the composer, or it already reached the silent turn and stands in the chat.
      await scriptReplies([{ text: 'Slow', delayMs: 4000, run: true }]);
      await panel(id, 'type-send', { text: 'Take your time' });
      await sleep(300);
      await panel(id, 'type-send', { text: 'Then do this' });
      await sleep(300);
      await panel(id, 'click', { label: 'Stop' });
      report.returnedToComposer = await until(
        async () => { const p = await panel(id, 'read'); return p.input || p.transcript; },
        v => v.includes('Then do this'),
        'returned',
      );
      await until(
        async () => (await panel(id, 'read')).status,
        s => s === 'Stopped',
        'stopped',
      );
      await panel(id, 'fill', { label: 'Ask anything…', text: '' });

      // 3. There is no Take over: while a run works the panel offers Stop, not Take over. Stop
      // gives the page back, Recent tasks opens again, and a message afterwards carries the task on.
      const status = async () => (await panel(id, 'read')).status;
      await scriptReplies([{ text: 'Slow again', delayMs: 4000, run: true }, { text: 'Carried on after Stop.', run: true }]);
      await panel(id, 'type-send', { text: 'Work on it' });
      await sleep(400);
      const working = await panel(id, 'read');
      report.noTakeOver =
        (working.disabled?.includes('History') ?? false) &&
        !working.body.includes('Take over') &&
        !(working.buttons ?? []).includes('Take over');
      await panel(id, 'click', { label: 'Stop' });
      await until(status, s => s === 'Stopped', 'stopped');
      report.historyOpenAfterStop = !(await panel(id, 'read')).disabled?.includes('History');
      // Stop says so in the transcript, and the next run's model is told the last one was stopped.
      report.stopNotice = (await panel(id, 'read')).body.includes('What should Nanobrowser do instead?');
      await panel(id, 'type-send', { text: 'Carry on' });
      await waitForText(id, 'Carried on after Stop.');
      const afterStop = await ofTheRun();
      report.stopNoteSent = JSON.stringify(afterStop.at(-1)).includes('the user stopped the run');
      await until(status, s => s === 'Done', 'done 3');

      // A new command after Stop does not carry the stopped one along.
      await scriptReplies([{ text: 'Slow third', delayMs: 4000, run: true }, { text: 'Did the new one.', run: true }]);
      await panel(id, 'type-send', { text: 'Fill the whole form' });
      await sleep(400);
      await panel(id, 'click', { label: 'Stop' });
      await until(status, s => s === 'Stopped', 'stopped again');
      await panel(id, 'type-send', { text: 'Tell me the page title' });
      await waitForText(id, 'Did the new one.');
      report.stoppedNotCarried = JSON.stringify((await ofTheRun()).at(-1)).includes('Do not continue it or any part of it');
      await until(status, s => s === 'Done', 'done 4');

      // 4. The turn cap and Continue.
      const settings = (await chrome.storage.local.get('nb.settings'))['nb.settings'] ?? {};
      await chrome.storage.local.set({ 'nb.settings': { ...settings, turnCap: 1 } });
      await scriptReplies([
        { toolCalls: [{ name: 'read', input: {} }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'partial', summary: 'Stopped at the limit.' } }] },
        { text: 'Continued.', run: true },
      ]);
      await panel(id, 'type-send', { text: 'A long task' });
      report.capped = (await until(body, b => b.includes('stopped at its turn limit'), 'capped')).includes('Continue');
      await chrome.storage.local.set({ 'nb.settings': { ...settings, turnCap: 100 } });
      await panel(id, 'click', { label: 'Continue' });
      await waitForText(id, 'Continued.');
      report.image = await chrome.tabs.captureVisibleTab(view.windowId, { format: 'png' });
      const failed = Object.entries(report).filter(([k, v]) => k !== 'image' && !v);
      if (failed.length) throw new Error(`failed: ${JSON.stringify(report)}`);
      return report;
    } finally {
      await chrome.tabs.remove(view.id!).catch(() => undefined);
      await chrome.tabs.remove(page.id!).catch(() => undefined);
    }
  },
});
