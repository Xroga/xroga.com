import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/**
 * Request-scoped live steps for work done while one answer is prepared.
 *
 * The transport that is streaming to the user sets a sink; code doing real work reports when a step
 * starts and how it ended. With no sink (every non-streaming caller) reporting does nothing. This is
 * display only: it grants nothing, meters nothing and must never change or fail the work itself.
 */

export interface ProgressStepFrame {
  agent: 'session';
  status: 'step';
  activityId: string;
  activityStatus: 'running' | 'completed' | 'failed';
  message: string;
  swarmActivity: string;
  /** Public pages the step actually used. */
  sources?: ProgressSource[];
}

export interface ProgressSource { title: string; url: string }

const MAX_SOURCES = 8;

type Sink = (frame: ProgressStepFrame) => void;

const channel = new AsyncLocalStorage<Sink>();

export function withProgressSink<T>(sink: Sink, run: () => T): T {
  return channel.run(sink, run);
}

export interface ProgressStep {
  done(message: string, sources?: readonly ProgressSource[]): void;
  fail(message: string): void;
}

export function startProgressStep(message: string): ProgressStep {
  const sink = channel.getStore();
  const activityId = `step-${randomUUID()}`;
  let settled = false;
  const report = (activityStatus: ProgressStepFrame['activityStatus'], text: string, sources?: readonly ProgressSource[]) => {
    try {
      const listed = (sources ?? []).filter(source => /^https?:\/\//i.test(source.url)).slice(0, MAX_SOURCES)
        .map(source => ({ title: String(source.title ?? '').slice(0, 160), url: source.url.slice(0, 600) }));
      sink?.({ agent: 'session', status: 'step', activityId, activityStatus, message: text, swarmActivity: text,
        ...(listed.length ? { sources: listed } : {}) });
    } catch {
      // Display only.
    }
  };
  report('running', message);
  const settle = (activityStatus: 'completed' | 'failed', text: string, sources?: readonly ProgressSource[]) => {
    if (settled) return;
    settled = true;
    report(activityStatus, text, sources);
  };
  return { done: (text, sources) => settle('completed', text, sources), fail: (text) => settle('failed', text) };
}

/**
 * Reports one real piece of work around the function that does it. The result and any error pass through
 * unchanged. This is how a kind of work reports itself: add it where the work happens.
 */
export async function trackProgress<T>(doing: string, done: (result: T) => string, work: () => Promise<T>): Promise<T> {
  const step = startProgressStep(doing);
  try {
    const result = await work();
    let text = doing;
    try { text = done(result); } catch { /* The label is display only. */ }
    step.done(text);
    return result;
  } catch (error) {
    step.fail(`${doing} failed`);
    throw error;
  }
}

/** `written` marks the whole finished text, as opposed to a reply still being written. */
type PartialSink = (text: string, written?: boolean) => void;
const partialChannel = new AsyncLocalStorage<PartialSink>();
const PARTIAL_EVERY_MS = 150;

/** A request that can show an answer while it is written listens here for the duration of its handler. */
export function withPartialSink<T>(sink: PartialSink, run: () => T): T {
  return partialChannel.run(sink, run);
}

/** Runs one of two raced attempts: its partial text reaches the reader only while `allow` says it is the one being shown. */
export function gatePartial<T>(allow: () => boolean, run: () => T): T {
  const shown = partialChannel.getStore();
  if (!shown) return run();
  return partialChannel.run((text, written) => { if (allow()) shown(text, written); }, run);
}

/** Shows only the pieces of text a person is meant to read, for a call that writes either an answer or an instruction to Xroga. */
export function filterPartial<T>(readable: (text: string) => boolean, run: () => T): T {
  const shown = partialChannel.getStore();
  return shown ? partialChannel.run((text, written) => { if (readable(text)) shown(text, written); }, run) : run();
}

/** Lets server work follow the answer while it is written, without changing what the reader is shown. */
export function observePartial<T>(observe: (text: string) => void, run: () => T): T {
  const shown = partialChannel.getStore();
  return partialChannel.run((text, written) => {
    try { observe(text); } catch { /* Looking ahead never affects the answer. */ }
    shown?.(text, written);
  }, run);
}

/** Shows only what `cut` leaves of the text being written, and nothing while that is empty. */
export function cutPartial<T>(cut: (text: string) => string, run: () => T): T {
  const shown = partialChannel.getStore();
  return shown ? partialChannel.run((text, written) => { const left = cut(text); if (left.trim()) shown(left, written); }, run) : run();
}

/**
 * For one streamed model call: takes each new piece and hands the listener the whole text so far, at a
 * steady pace. Display only. It changes nothing about verification, accounting or the delivered answer,
 * which arrives complete and checked afterwards and replaces what was shown.
 */
export function partialReporter(
  now: () => number = Date.now,
  later: (run: () => void, ms: number) => () => void = (run, ms) => {
    const timer = setTimeout(run, ms);
    timer.unref?.();
    return () => clearTimeout(timer);
  },
): ((piece: string) => void) | undefined {
  const sink = partialChannel.getStore();
  if (!sink) return undefined;
  let text = '';
  let sent = '';
  let last: number | undefined;
  let cancel: (() => void) | undefined;
  const send = () => {
    cancel = undefined;
    if (text === sent) return;
    sent = text;
    last = now();
    try { sink(text); } catch { /* Display only. */ }
  };
  // The first piece is shown at once. Later pieces are batched at most PARTIAL_EVERY_MS apart, and the
  // last batch is always flushed: text that arrives just before the provider pauses is never held back.
  return (piece) => {
    text += piece;
    const waited = last === undefined ? PARTIAL_EVERY_MS : now() - last;
    if (waited >= PARTIAL_EVERY_MS) { cancel?.(); send(); return; }
    cancel ??= later(send, PARTIAL_EVERY_MS - waited);
  };
}

/**
 * Puts a finished draft on screen at once. A reply that arrives in one piece sends nothing while it is written, and
 * the review, photos, links and videos that follow can take longer than the writing. Display only: the checked reply
 * replaces it.
 */
export function showDraft(text: string): void {
  if (!text.trim()) return;
  try { partialChannel.getStore()?.(text, true); } catch { /* Display only. */ }
}

/** "GMAIL_FETCH_EMAILS" becomes "Gmail: fetch emails". Built from the tool's own name, never from its data. */
export function connectedAppLabel(toolSlug: string): string {
  const [app = 'app', ...action] = toolSlug.toLowerCase().split('_').filter(Boolean);
  // The connector provider is never shown by name.
  const name = app === 'composio' ? 'Xroga Connect' : app.charAt(0).toUpperCase() + app.slice(1);
  return action.length ? `${name}: ${action.join(' ')}` : name;
}
