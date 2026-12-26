// `wait`: for text to appear or go, a URL, an element state, or a fixed time. Read-only.
import { isLayerError, LayerError } from '../../protocol/errors';
import type { WaitArgs } from '../../protocol/schemas';
import type { ProbeState } from '../../probe';
import type { ToolContext, ToolOutcome } from '../controller';
import { checkCancelled } from '../controller';
import { resolveTarget } from '../interaction/resolve';
import { withPageState } from './navigate';
import { quote } from '../text';
import { unmetReading } from '../reading';
import { containerText, observeTab, screenshot } from './observe';

const POLL_MS = 100;
const DEFAULT_TIMEOUT_MS = 5_000;
/** A long wait on a page that has stopped loading and changing is not worth finishing: after this long idle the call returns, saying so. */
export const IDLE_GIVE_UP_MS = 10_000;
const IDLE_CHECK_MS = 1_000;
/** A target that cannot be resolved is not in the page: the page has not rendered it yet, or has removed it. */
const ABSENT = new Set(['NO_MATCH', 'NODE_DETACHED', 'STALE_DOCUMENT', 'FRAME_DETACHED']);

/** A page whose document is complete after this long counts as loaded for networkIdle, even if it never goes quiet. */
const LOADED_ENOUGH_MS = 1_500;

async function documentComplete(ctx: ToolContext): Promise<boolean> {
  try {
    const { cdp } = await ctx.attach();
    const r = await cdp.send<{ result: { value?: string } }>(undefined, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
    return r.result?.value === 'complete';
  } catch {
    return false;
  }
}

/** Resolves after `ms`, or as soon as the call is cancelled: a cancelled wait lets go of the tab at once. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}

/** Checks every condition once; returns the unmet ones with what was seen. */
async function unmet(ctx: ToolContext, args: WaitArgs, previous: { reading?: string }, elapsedMs = 0): Promise<string[]> {
  const out: string[] = [];
  const attachment = await ctx.attach();
  const probe = ctx.tab().probe!;
  const main = (await attachment.topology.frames())[0];
  if (args.url !== undefined) {
    const url = (await ctx.controller.host.tabs.get(ctx.tab().tabId))?.url ?? '';
    if (!url.includes(args.url)) out.push(`URL is ${url}`);
  }
  if (args.networkIdle && !(await probe.callGlobal<boolean>(main, 'networkIdle', 500))) {
    // An app that keeps talking (a canvas editor, a poller, analytics) is never silent: a document that has finished loading is loaded enough to work with.
    const settled = elapsedMs >= LOADED_ENOUGH_MS && (await documentComplete(ctx));
    if (!settled) out.push('the page is still loading or still receiving');
  }
  if (args.text !== undefined && !(await probe.callGlobal<boolean>(main, 'hasText', args.text, true))) {
    out.push(`${quote(args.text)} is not on the page`);
  }
  if (args.textGone !== undefined && (await probe.callGlobal<boolean>(main, 'hasText', args.textGone))) {
    out.push(`${quote(args.textGone)} is still on the page`);
  }
  if (args.target) {
    const wanted = args.state ?? 'visible';
    let state: ProbeState | null = null;
    let gone = false;
    try {
      // A semantic target is looked up in a fresh capture on every poll: the page changes without an action here.
      const target = await resolveTarget(ctx, args.target, { fresh: true });
      try {
        state = await probe.call<ProbeState>(target.frame, target.objectId, 'state');
        if (args.reading && state?.connected) {
          const now = await probe.call<string>(target.frame, target.objectId, 'reading');
          if (previous.reading === undefined) previous.reading = now;
          for (const u of unmetReading(args.reading, now, previous.reading)) out.push(`the target: ${u}`);
        }
      } finally {
        await probe.release(target.frame, target.objectId);
      }
    } catch (error) {
      if (!isLayerError(error) || !ABSENT.has(error.code)) throw error;
      gone = true;
    }
    // A list, table or other container never gets a ref, so no action can target it; a wait only has to see it and read it.
    if (gone && 'role' in args.target && !args.target.within) {
      const text = containerText((await observeTab(ctx)).tree, args.target);
      if (text !== undefined) {
        gone = false;
        state = { connected: true, visible: true, enabled: true } as ProbeState;
        if (args.reading) {
          previous.reading ??= text;
          for (const u of unmetReading(args.reading, text, previous.reading)) out.push(`the target: ${u}`);
        }
      }
    }
    const attached = !gone && !!state?.connected;
    const ok =
      wanted === 'attached'
        ? attached
        : wanted === 'detached'
          ? !attached
          : wanted === 'hidden'
            ? !attached || !state!.visible
            : wanted === 'enabled'
              ? attached && state!.enabled
              : attached && state!.visible;
    if (!ok)
      out.push(
        `the target is ${!attached ? 'not in the page' : state!.visible ? (state!.enabled ? 'visible' : 'disabled') : 'hidden'}`,
      );
  }
  return out;
}

/** A fixed wait longer than this watches the page instead of sleeping through it. */
const WATCHED_WAIT_MS = 5_000;
/** The page changed and has been still for this long: what was waited for has very likely happened. */
const STILL_AFTER_CHANGE_MS = 2_000;
/** Nothing on the page changed for this long: the wait returns so the person sees progress and the agent looks, instead of minutes of silence. */
const NOTHING_CHANGED_MS = 30_000;
const LOOK_EVERY_MS = 500;

/** How the page reads now, small enough to compare twice a second. */
async function pageMark(ctx: ToolContext): Promise<string | undefined> {
  try {
    const { cdp } = await ctx.attach();
    const r = await cdp.send<{ result: { value?: string } }>(undefined, 'Runtime.evaluate', {
      expression: "(() => { const t = document.body ? document.body.innerText : ''; let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return location.href + ' ' + document.readyState + ' ' + t.length + ' ' + h; })()",
      returnByValue: true,
    });
    return r.result?.value;
  } catch {
    return undefined;
  }
}

/**
 * A long fixed wait: ends as soon as the page has changed and settled, or when nothing has changed for half a minute. One run sat through waits of 90 to 240 seconds,
 * one after another, on pages that had long finished (2026-12-25). Undefined when the full time passed.
 */
async function watchedWait(ctx: ToolContext, ms: number): Promise<string | undefined> {
  const from = performance.now();
  let mark = await pageMark(ctx);
  let changedAt: number | undefined;
  while (performance.now() - from < ms && !ctx.signal?.aborted) {
    await pause(Math.min(LOOK_EVERY_MS, Math.max(0, ms - (performance.now() - from))), ctx.signal);
    const now = await pageMark(ctx);
    if (now !== mark) {
      mark = now;
      changedAt = performance.now();
    } else if (changedAt !== undefined && performance.now() - changedAt >= STILL_AFTER_CHANGE_MS) return 'ended early: the page changed and is still again';
    else if (changedAt === undefined && performance.now() - from >= NOTHING_CHANGED_MS) return 'ended early: nothing on the page has changed; look at it before waiting again';
  }
  return undefined;
}

async function waitCore(ctx: ToolContext, args: WaitArgs): Promise<ToolOutcome> {
  // "Wait until the page reads this" with no element named means the text on the page: waited for, not refused at the price of a turn.
  if (args.reading && !args.target) {
    if (typeof args.reading.contains !== 'string') throw new LayerError('INVALID_ARGUMENT', 'wait with reading needs a target');
    args = { ...args, text: args.text ?? args.reading.contains, reading: undefined };
  }
  const conditions = [args.text, args.textGone, args.url, args.target, args.networkIdle ? true : undefined].filter(c => c !== undefined).length;
  const previous: { reading?: string } = {};
  const start = performance.now();
  if (!conditions) {
    if (args.ms === undefined) throw new LayerError('INVALID_ARGUMENT', 'wait needs a condition or ms');
    const ended = args.ms > WATCHED_WAIT_MS ? await watchedWait(ctx, args.ms) : await pause(args.ms, ctx.signal).then(() => undefined);
    checkCancelled(ctx);
    const waited = ended ? Math.round(performance.now() - start) : args.ms;
    return withPageState(ctx, args.observe, { data: { met: ended ?? 'time', ms: waited }, lines: [`wait · ${waited} ms${ended ? ` · ${ended}` : ''}`] });
  }
  const budget = args.timeoutMs ?? args.ms ?? DEFAULT_TIMEOUT_MS;
  let last: string[] = [];
  let lastIdleCheck = 0;
  let idleSince: number | undefined;
  for (;;) {
    checkCancelled(ctx);
    last = await unmet(ctx, args, previous, Math.round(performance.now() - start));
    const elapsed = Math.round(performance.now() - start);
    if (!last.length) {
      const what = [
        args.text !== undefined && `text ${quote(args.text)}`,
        args.textGone !== undefined && `text gone ${quote(args.textGone)}`,
        args.url !== undefined && `URL contains ${quote(args.url)}`,
        args.target && `target ${args.state ?? 'visible'}${args.reading ? ` and reading ${JSON.stringify(args.reading)}` : ''}`,
      ]
        .filter(Boolean)
        .join(', ');
      // What changed comes back with a met wait (as refs to act on), so the next call is the action, not a snapshot.
      return withPageState(ctx, args.observe ?? 'diff', {
        data: { met: what, ms: elapsed },
        lines: [`wait · met: ${what} after ${elapsed} ms`],
      });
    }
    if (elapsed + POLL_MS > budget) {
      throw new LayerError('TIMEOUT', `Not met within ${budget} ms: ${last.join('; ')}`, { delivered: false });
    }
    // A long wait on a page that is idle (nothing loading, nothing arriving) will not be answered by waiting longer.
    if (budget > IDLE_GIVE_UP_MS && !args.networkIdle && performance.now() - lastIdleCheck >= IDLE_CHECK_MS) {
      lastIdleCheck = performance.now();
      const quiet = await (async () => {
        try {
          const main = (await (await ctx.attach()).topology.frames())[0];
          return await ctx.tab().probe!.callGlobal<boolean>(main, 'networkIdle', 500);
        } catch {
          return false;
        }
      })();
      if (!quiet) idleSince = undefined;
      else if (idleSince === undefined) idleSince = performance.now();
      else if (performance.now() - idleSince >= IDLE_GIVE_UP_MS) {
        throw new LayerError(
          'TIMEOUT',
          `Not met after ${elapsed} ms, and the page has been idle for ${Math.round((performance.now() - idleSince) / 1000)} s (nothing loading): ${last.join('; ')}. Waiting longer will not help; look at the page (snapshot or screenshot) and use what is there.`,
          { delivered: false },
        );
      }
    }
    await pause(POLL_MS, ctx.signal);
  }
}

/** wait, and with look: true the picture of the page as it is when the wait ends (met or not), in the same result: one model turn instead of a wait turn and a look turn. */
export async function wait(ctx: ToolContext, args: WaitArgs): Promise<ToolOutcome> {
  if (!args.look) return waitCore(ctx, args);
  let note: string;
  try {
    const blind = [args.text, args.textGone, args.url, args.target, args.networkIdle ? true : undefined].every(c => c === undefined);
    const done = await waitCore(ctx, { ...args, look: undefined, ...(blind && args.ms === undefined ? { ms: 300 } : {}) });
    note = (done.lines ?? []).join(' ') || 'wait · met';
  } catch (error) {
    if (!isLayerError(error) || error.code !== 'TIMEOUT') throw error;
    note = `wait · not met: ${error.message}`;
  }
  const shot = await screenshot(ctx, { marks: true });
  return { ...shot, lines: [note, ...(shot.lines ?? [])] } as ToolOutcome;
}
