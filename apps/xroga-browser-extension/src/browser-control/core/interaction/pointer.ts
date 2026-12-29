// Pointer dispatch: trusted mouse input on the tab's root session at top-level coordinates, with the dispatch-time
// guard armed in the target's frame and its ancestors, and each command raced against a JavaScript dialog. The page's
// handlers run on the layer's own input, so the target is checked again before each press and each release. Input is
// sent at most once; nothing here retries.
import { LayerError } from '../../protocol/errors';
import type { GuardReport } from '../../probe';
import type { ToolContext } from '../controller';
import { checkCancelled } from '../controller';
import type { CdpPort, FrameRecord } from '../ports';
import type { Point } from '../geometry';
import { assertAsShown } from './resolve';
import type { ResolvedTarget } from './resolve';
import { afterInput, assertJudged } from './gate';
import type { GateResult } from './gate';
import { preflightNavigation } from './preflight';
import { sendWithheld } from './withheld';
import { dialogDetail, quote } from '../text';

export interface DialogInfo {
  type: string;
  message: string;
  url: string;
  defaultPrompt?: string;
}

export interface PointerOutcome {
  dispatched: boolean | 'unknown';
  /** False when the guard saw no event in the target's frame; undefined when it could not be read. */
  reachedTarget?: boolean;
  dialog?: DialogInfo;
  guard?: GuardReport;
}

const MODIFIER_BITS: Record<string, number> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

export function modifierMask(modifiers: string[] | undefined): number {
  return (modifiers ?? []).reduce((mask, m) => mask | (MODIFIER_BITS[m] ?? 0), 0);
}

/** Resolves with the next JavaScript dialog on any session of the tab, until disposed. */
export function watchDialog(cdp: CdpPort) {
  let resolveDialog!: (d: DialogInfo) => void;
  const opened = new Promise<DialogInfo>(resolve => (resolveDialog = resolve));
  const off = cdp.on('Page.javascriptDialogOpening', params => resolveDialog(params as DialogInfo));
  return { opened, dispose: off };
}

/** Sends one input command, raced against a dialog. A dialog that opens first wins; the command stays outstanding. */
async function sendRaced(
  cdp: CdpPort,
  params: object,
  dialog: Promise<DialogInfo>,
): Promise<{ done: true } | { dialog: DialogInfo; pending: Promise<unknown> }> {
  const command = cdp.send(undefined, 'Input.dispatchMouseEvent', params, 5_000);
  command.catch(() => undefined);
  const winner = await Promise.race([command.then(() => ({ done: true as const })), dialog.then(d => ({ dialog: d }))]);
  return 'done' in winner ? winner : { dialog: winner.dialog, pending: command };
}

function ancestorFrames(target: ResolvedTarget): FrameRecord[] {
  const byId = new Map(target.frames.map(f => [f.frameId, f]));
  const out: FrameRecord[] = [];
  for (let f = target.frame.parentFrameId ? byId.get(target.frame.parentFrameId) : undefined; f;) {
    out.push(f);
    f = f.parentFrameId ? byId.get(f.parentFrameId) : undefined;
  }
  return out;
}

/**
 * Arms the pointer guard in the target's frame and the ancestor guard in every ancestor frame. Keys have their own
 * guard (key-guard.ts).
 */
async function armGuards(ctx: ToolContext, target: ResolvedTarget): Promise<FrameRecord[]> {
  const probe = ctx.tab().probe!;
  await probe.call(target.frame, target.objectId, 'armGuard', 'pointer');
  const ancestors = ancestorFrames(target);
  for (const frame of ancestors) await probe.callGlobal(frame, 'armAncestorGuard').catch(() => undefined);
  return ancestors;
}

async function readGuards(
  ctx: ToolContext,
  target: ResolvedTarget,
  ancestors: FrameRecord[],
): Promise<{ own: GuardReport; ancestor?: { frame: FrameRecord; report: GuardReport } }> {
  const probe = ctx.tab().probe!;
  const own = await probe.callGlobal<GuardReport>(target.frame, 'readGuard');
  await probe.callGlobal(target.frame, 'disarm').catch(() => undefined);
  let ancestor: { frame: FrameRecord; report: GuardReport } | undefined;
  for (const frame of ancestors) {
    const report = await probe.callGlobal<GuardReport>(frame, 'readGuard').catch(() => null);
    await probe.callGlobal(frame, 'disarm').catch(() => undefined);
    if (report && report.verdict === 'cancelled' && !ancestor) ancestor = { frame, report };
  }
  return { own, ancestor };
}

export interface ClickOptions {
  feedback?: 'click' | 'type';
  button?: 'left' | 'right' | 'middle';
  count?: number;
  /** Milliseconds to keep the button down before the release of the last click (press and hold). */
  holdMs?: number;
  modifiers?: string[];
  /**
   * The gate's result, for a click the gate judged: the click is then classified again before every press and release.
   * Without it only the target's identity is checked (a click that focuses a field or toggles a control).
   */
  gate?: GateResult;
}

/**
 * Before a press and before its release, once the page's handlers have run on the layer's own input (the pointer
 * moving over the target, the press): the target must still be what the session was shown, and, for a click the gate
 * judged, still do what the gate judged and go where policy layer 2 allows. A release is what activates, so what a
 * click does is decided when the release arrives, not when the target was resolved.
 */
async function stillJudged(ctx: ToolContext, target: ResolvedTarget, gate: GateResult | undefined): Promise<void> {
  // The record context too: a hover handler that makes the row show another record must not get the click that was
  // approved for the first one.
  await assertAsShown(ctx, target, { context: true });
  if (!gate) return;
  await assertJudged(
    ctx,
    {
      mode: 'activate',
      frame: target.frame,
      objectId: target.objectId,
      name: target.record.print.name,
      shown: target.record.print.shown,
      role: target.record.print.role,
      description: target.description,
      action: 'the click',
    },
    gate,
    'the click',
  );
  await preflightNavigation(ctx, target.frame, target.objectId, 'activate', target.description);
}

/** A check that reads the page, unless a dialog opens first: the page is then blocked and cannot answer. */
async function unlessDialog(check: Promise<void>, dialog: Promise<DialogInfo>): Promise<DialogInfo | undefined> {
  check.catch(() => undefined);
  return Promise.race([check.then(() => undefined), dialog]);
}

/**
 * The guard cancelled a press: `INTERCEPTED`. The guard checks every press event of a sequence, so a later one can
 * be cancelled after earlier ones it accepted were delivered.
 */
function intercepted(
  target: ResolvedTarget,
  guards: Awaited<ReturnType<typeof readGuards>>,
  count: number,
): LayerError | null {
  if (guards.own.verdict !== 'cancelled' && !guards.ancestor) return null;
  const hit =
    guards.own.verdict === 'cancelled'
      ? quote(guards.own.hit, 80)
      : `${quote(guards.ancestor!.report.hit, 80)} in ${quote(guards.ancestor!.frame.url)}`;
  // Press events the guard let through before it cancelled one (an earlier click of a double click, or the
  // pointerdown of the same press) reached the page's handlers.
  if ((guards.own.accepted ?? 0) > 0) {
    return new LayerError(
      'INTERCEPTED',
      `The click on ${target.description} was cancelled part way: ${hit} was at the click point of a later press${count > 1 ? ` (of ${count} clicks)` : ''}. The presses before it reached the target; no page handler ran for the rest.`,
      { delivered: true, details: guards },
    );
  }
  return new LayerError(
    'INTERCEPTED',
    `The click on ${target.description} was cancelled as it arrived: ${hit} was at the click point. No page handler ran.`,
    { delivered: false, details: guards },
  );
}

/**
 * The release of a press that opened a dialog, sent once the dialog closes. The page ran in between, so the release
 * completes the click only if the target is still what was shown and judged; otherwise it is withheld from the page,
 * and the note returned says why (`handle_dialog` reports it).
 */
async function releaseHeld(
  ctx: ToolContext,
  target: ResolvedTarget,
  gate: GateResult | undefined,
  release: () => Promise<unknown>,
): Promise<string | undefined> {
  const tab = ctx.tab();
  const probe = tab.probe;
  if (!probe) return undefined;
  let changed: string | undefined;
  let objectId: string | undefined;
  try {
    // The handle of the call that pressed was released when that call returned.
    objectId = await probe.resolve(target.frame, target.record.backendNodeId);
    await stillJudged(ctx, { ...target, objectId }, gate);
  } catch (error) {
    changed = (error instanceof Error ? error.message : String(error)).replace(/ Nothing was dispatched\.$/, '');
  } finally {
    if (objectId) await probe.release(target.frame, objectId);
  }
  if (changed === undefined) {
    await release();
    return undefined;
  }
  await sendWithheld(tab, 'pointer', release).catch(() => false);
  return `The click on ${target.description} that opened the dialog was not completed: ${changed} Its release was withheld from the page.`;
}

/**
 * Moves to the point and presses: the press and release of each click are raced against a dialog, and the target is
 * checked again before each of them (stillJudged).
 */
export async function dispatchClick(
  ctx: ToolContext,
  target: ResolvedTarget,
  point: Point,
  options: ClickOptions,
): Promise<PointerOutcome> {
  checkCancelled(ctx);
  const { cdp } = await ctx.attach();
  const tab = ctx.tab();
  const ancestors = await armGuards(ctx, target);
  const dialog = watchDialog(cdp);
  const base = { x: point.x, y: point.y, modifiers: modifierMask(options.modifiers), button: options.button ?? 'left' };
  const count = options.count ?? 1;
  tab.actionSeq++;
  let dispatched: boolean | 'unknown' = false;
  let guardsRead = false;
  try {
    await cdp.send(undefined, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x,
      y: point.y,
      modifiers: base.modifiers,
    });
    for (let clickCount = 1; clickCount <= count; clickCount++) {
      // The move ran the page's hover handlers, and an earlier click of the sequence ran its click handlers.
      const sent =
        clickCount === 1
          ? 'The pointer was moved over it; no press was sent.'
          : `${clickCount - 1} of ${count} clicks were sent; the rest was not.`;
      const before = await unlessDialog(stillJudged(ctx, target, options.gate), dialog.opened).catch(error => {
        throw afterInput(error, true, sent);
      });
      if (before) {
        throw new LayerError('MODAL_PENDING', `A dialog opened (${dialogDetail(before)}). ${sent}`, {
          delivered: true,
        });
      }
      const press = await sendRaced(cdp, { ...base, type: 'mousePressed', clickCount }, dialog.opened);
      dispatched = true;
      const release = () =>
        cdp.send(undefined, 'Input.dispatchMouseEvent', { ...base, type: 'mouseReleased', clickCount });
      // The release goes out after the dialog closes (handle_dialog), so the sequence is not left half done.
      const hold = (opened: DialogInfo): PointerOutcome => {
        tab.pendingRelease = () => releaseHeld(ctx, target, options.gate, release);
        return { dispatched, dialog: opened };
      };
      if ('dialog' in press) return hold(press.dialog);
      // The press ran the page's mousedown handlers, and the release is what clicks.
      let during: DialogInfo | undefined;
      try {
        during = await unlessDialog(stillJudged(ctx, target, options.gate), dialog.opened);
      } catch (error) {
        // The button is down: it is released, with the release withheld from the page, so nothing is clicked.
        const guards = await readGuards(ctx, target, ancestors).catch(() => null);
        guardsRead = true;
        await sendWithheld(tab, 'pointer', release).catch(() => false);
        // A press the guard cancelled reached no handler: that, not the change, is what happened.
        throw (
          (guards && intercepted(target, guards, count)) ??
          afterInput(
            error,
            true,
            'The press was sent; its release was withheld from the page, so the click did not complete.',
          )
        );
      }
      if (during) return hold(during);
      if (options.holdMs && clickCount === count) {
        // Press and hold: the button stays down, checked again at the end, then released.
        const end = Date.now() + Math.min(options.holdMs, 10_000);
        while (Date.now() < end) {
          checkCancelled(ctx);
          await new Promise(resolve => setTimeout(resolve, Math.min(200, Math.max(1, end - Date.now()))));
        }
        const after = await unlessDialog(stillJudged(ctx, target, options.gate), dialog.opened).catch(async error => {
          await sendWithheld(tab, 'pointer', release).catch(() => false);
          throw afterInput(error, true, 'The press was held; its release was withheld from the page.');
        });
        if (after) return hold(after);
      }
      const released = await sendRaced(cdp, { ...base, type: 'mouseReleased', clickCount }, dialog.opened);
      if ('dialog' in released) return { dispatched, dialog: released.dialog };
    }
  } catch (error) {
    // A command that timed out cannot be cancelled: its outcome is unknown, and it is not sent again.
    if (error instanceof Error && error.name === 'CdpTimeoutError') {
      return { dispatched: 'unknown' };
    }
    // A sequence stopped by a check leaves no guard behind to cancel a later press.
    if (!guardsRead && !tab.dialog) await readGuards(ctx, target, ancestors).catch(() => null);
    throw error;
  } finally {
    dialog.dispose();
  }
  const guards = await readGuards(ctx, target, ancestors).catch(() => null);
  const cancelled = guards && intercepted(target, guards, count);
  if (cancelled) throw cancelled;
  // Acknowledged input is distinct from reaching the intended target or changing page state.
  if (dispatched === true) actionPoint(ctx, point, options.feedback ?? 'click');
  return guards ? { dispatched, reachedTarget: guards.own.verdict === 'passed', guard: guards.own } : { dispatched };
}

export function actionPoint(ctx: ToolContext, point: Point, kind: 'click' | 'type' | 'scroll'): void {
  if (ctx.tabId !== null && ctx.session.hooks.onActionPoint) {
    void ctx.session.hooks.onActionPoint(ctx.tabId, point, kind).catch(() => undefined);
  }
}

export async function dispatchHover(ctx: ToolContext, point: Point): Promise<PointerOutcome> {
  const { cdp } = await ctx.attach();
  ctx.tab().actionSeq++;
  await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  return { dispatched: true };
}

/**
 * Picks up at one point and drops at another with real pointer events: a press, a steady move in steps, a release. A page that starts a
 * native HTML5 drag takes over the pointer, so drags are intercepted (Input.setInterceptDrags) and finished with drag events at the
 * drop point. The button is always released, even when a step fails.
 */
/** A steady pace that does not add up: each wait runs to a moment counted from the start, so a PC whose timers come late (8 ms taking 22, seen 2026-12-25)
 * catches up on the next step instead of making every step longer. */
function steady() {
  let due = performance.now();
  return async (ms: number) => {
    due = Math.max(due + ms, performance.now() - 60);
    const left = due - performance.now();
    if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
  };
}

/** Whether pressing here can start the browser's own drag: something draggable (links and pictures are), selected text, or a frame that cannot be looked into. */
const CAN_START_DRAG = (p: Point) => `(function(){var e=document.elementFromPoint(${p.x},${p.y});while(e&&e.shadowRoot){var i=e.shadowRoot.elementFromPoint(${p.x},${p.y});if(!i||i===e)break;e=i}
if(!e||/^(IFRAME|FRAME|OBJECT|EMBED)$/.test(e.tagName)||String(getSelection()||''))return true;for(;e;e=e.parentNode||e.host)if(e.draggable===true)return true;return false})()`;

export async function dispatchDrag(ctx: ToolContext, from: Point, to: Point): Promise<PointerOutcome> {
  checkCancelled(ctx);
  const { cdp } = await ctx.attach();
  ctx.tab().actionSeq++;
  const STEPS = 12;
  let data: unknown;
  const off = cdp.on('Input.dragIntercepted', (params: unknown) => {
    data = (params as { data?: unknown }).data;
  });
  const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', p: Point, pressed: boolean) =>
    cdp.send(undefined, 'Input.dispatchMouseEvent', {
      type,
      x: p.x,
      y: p.y,
      button: 'left',
      buttons: pressed ? 1 : 0,
      ...(type === 'mouseMoved' ? {} : { clickCount: 1 }),
    });
  // Chrome reports an intercepted native drag a moment after the move that started it: the first moves wait briefly for it.
  const awaitIntercept = async (ms: number) => {
    const started = performance.now();
    while (data === undefined && performance.now() - started < ms) await new Promise(resolve => setTimeout(resolve, 10));
  };
  let pressedDown = false;
  let entered = false;
  try {
    await cdp.send(undefined, 'Input.setInterceptDrags', { enabled: true });
    await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, buttons: 0 });
    // Painted editors hover-test on their next frame: the pointer is seen at the start point before the button goes down.
    await new Promise(resolve => setTimeout(resolve, 40));
    await mouse('mousePressed', from, true);
    pressedDown = true;
    await new Promise(resolve => setTimeout(resolve, 15));
    // Only something draggable makes Chrome report a drag; waiting for that report anywhere else held every ordinary drag up for 300 ms.
    const native = await cdp.send<{ result?: { value?: unknown } }>(undefined, 'Runtime.evaluate', { expression: CAN_START_DRAG(from), returnByValue: true }).then(r => r?.result?.value !== false, () => true);
    const pace = steady();
    for (let i = 1; i <= STEPS; i++) {
      checkCancelled(ctx);
      const p = { x: from.x + ((to.x - from.x) * i) / STEPS, y: from.y + ((to.y - from.y) * i) / STEPS };
      if (data !== undefined) {
        await cdp.send(undefined, 'Input.dispatchDragEvent', { type: entered ? 'dragOver' : 'dragEnter', x: p.x, y: p.y, data });
        entered = true;
      } else {
        await mouse('mouseMoved', p, true);
        if (i === 1 && native) await awaitIntercept(300);
        else await pace(8);
      }
    }
    if (data !== undefined) {
      await cdp.send(undefined, 'Input.dispatchDragEvent', { type: 'drop', x: to.x, y: to.y, data });
      pressedDown = false;
    } else {
      await new Promise(resolve => setTimeout(resolve, 20));
      await mouse('mouseReleased', to, false);
      pressedDown = false;
    }
  } catch (error) {
    if (pressedDown && data === undefined) await mouse('mouseReleased', to, false).catch(() => undefined);
    if (error instanceof Error && error.name === 'CdpTimeoutError') return { dispatched: 'unknown' };
    throw error;
  } finally {
    off();
    await cdp.send(undefined, 'Input.setInterceptDrags', { enabled: false }).catch(() => undefined);
  }
  actionPoint(ctx, to, 'click');
  return { dispatched: true };
}

/** A pointer path through several points with the button held: a freehand stroke, a polyline, a curve. Points are interpolated about every 8 px so the editor sees a smooth stroke, not jumps. */
export async function dispatchPath(ctx: ToolContext, points: readonly Point[]): Promise<PointerOutcome> {
  if (points.length < 2) return { dispatched: false } as PointerOutcome;
  checkCancelled(ctx);
  const { cdp } = await ctx.attach();
  ctx.tab().actionSeq++;
  const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', p: Point, pressed: boolean) =>
    cdp.send(undefined, 'Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: pressed ? 1 : 0, ...(type === 'mouseMoved' ? {} : { clickCount: 1 }) });
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let down = false;
  try {
    await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: first.x, y: first.y, buttons: 0 });
    await new Promise(resolve => setTimeout(resolve, 40));
    await mouse('mousePressed', first, true);
    down = true;
    await new Promise(resolve => setTimeout(resolve, 15));
    const pace = steady();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const steps = Math.min(60, Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8)));
      for (let k = 1; k <= steps; k++) {
        checkCancelled(ctx);
        await mouse('mouseMoved', { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps }, true);
        await pace(6);
      }
    }
    await new Promise(resolve => setTimeout(resolve, 20));
    await mouse('mouseReleased', last, false);
    down = false;
  } catch (error) {
    if (down) await mouse('mouseReleased', last, false).catch(() => undefined);
    throw error;
  }
  actionPoint(ctx, last, 'click');
  return { dispatched: true };
}

export async function dispatchWheel(
  ctx: ToolContext,
  point: Point,
  deltaX: number,
  deltaY: number,
  /** CDP modifier bits: 2 is Control, which most canvas editors read as zoom. */
  modifiers = 0,
): Promise<PointerOutcome> {
  const { cdp } = await ctx.attach();
  ctx.tab().actionSeq++;
  await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x: point.x, y: point.y, deltaX, deltaY, ...(modifiers ? { modifiers } : {}) });
  actionPoint(ctx, point, 'scroll');
  return { dispatched: true };
}

export { armGuards, readGuards };
