/**
 * What the browser extension is doing, step by step, for whoever shows the work. The extension sends each step to the
 * Workspace page; the answer that handed the job over shows them as rows, the same way Builder's and the computer's steps are.
 */
type Heard = { type?: unknown; runId?: unknown; tool?: unknown; status?: unknown; stepId?: unknown };
export type BrowserStep = { now: string } | { id: string; ok: boolean; did: string };

/** While it runs, and once it is done. */
const WORDS: Record<string, [now: string, did: string]> = {
  snapshot: ['Looking at the page', 'Looked at the page'], find: ['Finding the right place on the page', 'Found the place on the page'],
  read: ['Reading the page', 'Read the page'], screenshot: ['Looking at the screen', 'Looked at the screen'],
  wait: ['Waiting for the page', 'Waited for the page'], click: ['Clicking', 'Clicked'], set: ['Choosing a value', 'Chose a value'],
  type: ['Typing', 'Typed the text'], press: ['Using the keyboard', 'Used the keyboard'], navigate: ['Opening a page', 'Opened a page'],
  handle_dialog: ['Answering a message box', 'Answered a message box'], fill_form: ['Filling in the form', 'Filled in the form'],
  hover: ['Pointing at an item', 'Pointed at an item'], scroll: ['Scrolling the page', 'Scrolled the page'],
  tabs: ['Moving between tabs', 'Moved between tabs'], upload: ['Uploading the file', 'Uploaded the file'],
  read_attachment: ['Reading the attached file', 'Read the attached file'], save_file: ['Saving the file', 'Saved the file'],
};
const NOT_DONE = new Set(['failed', 'unmet', 'skipped']);

export function browserStep(message: Heard): BrowserStep | undefined {
  if (message.type !== 'activity' || typeof message.status !== 'string') return undefined;
  if (message.status === 'approval-required') return { now: 'Waiting for your approval in the Xroga side panel' };
  // A tool this page has no words for is still a step.
  const words = typeof message.tool === 'string' ? (Object.hasOwn(WORDS, message.tool) ? WORDS[message.tool]! : ['Working in the browser', 'Did a step in the browser']) : undefined;
  if (!words) return undefined;
  if (typeof message.stepId !== 'string') return message.status === 'running' ? { now: words[0]! } : undefined;
  const ok = !NOT_DONE.has(message.status);
  return { id: message.stepId, ok, did: ok ? words[1]! : `Did not work: ${words[0]!.toLowerCase()}` };
}

const listeners = new Set<(step: BrowserStep) => void>();
export function tellBrowserStep(message: Heard): void {
  const step = browserStep(message);
  if (step) for (const listener of listeners) listener(step);
}
export function onBrowserStep(listener: (step: BrowserStep) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * A run can end without its last message reaching this page, and whoever waits for it then waits for good. After a silence
 * the saved run is asked how it stands: an ended one is reported, a working one is left to work, however long it takes.
 */
export function watchForEnd(load: (runId: string) => Promise<{ status: string }>, ended: (runId: string) => void, silenceMs = 30_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (runId: string) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const asked = timer;
      void load(runId).then(run => run.status, () => '').then(status => {
        if (timer !== asked) return;
        if (['completed', 'failed', 'cancelled'].includes(status)) ended(runId); else wait(runId);
      });
    }, silenceMs);
  };
  const stop = () => { clearTimeout(timer); timer = undefined; };
  return {
    heard(message: Heard) {
      if (message.type === 'finished' || message.type === 'task-error') stop();
      else if ((message.type === 'run' || message.type === 'activity') && typeof message.runId === 'string') wait(message.runId);
    },
    stop,
  };
}
