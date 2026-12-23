// Pointer actions: click, hover, scroll.
// Pipeline: resolve and revalidate → actionability (all retries here) → dispatch once → receipt and page state.
import { LayerError } from '../../protocol/errors';
import type { ClickArgs, DragArgs, HoverArgs, ScrollArgs, Target } from '../../protocol/schemas';
import type { ActionReceipt } from '../../protocol/results';
import type { ScrollInfo } from '../../probe';
import type { ToolContext, ToolOutcome } from '../controller';
import { resolveTarget, withReplacements } from '../interaction/resolve';
import type { ResolvedTarget } from '../interaction/resolve';
import { revealedControlAt, waitForActionable } from '../interaction/actionability';
import type { Actionable } from '../interaction/actionability';
import { dispatchClick, dispatchDrag, dispatchHover, dispatchWheel } from '../interaction/pointer';
import { withEvidence } from '../interaction/evidence';
import { preflightNavigation } from '../interaction/preflight';
import { classifyOn, gateTarget } from '../interaction/gate';
import type { GateResult } from '../interaction/gate';
import { checkCancelled } from '../controller';
import type { DialogInfo } from '../interaction/pointer';
import { withPageState } from './navigate';
import { dialogDetail } from '../text';

/** Runs fn with a resolved target and always releases the probe's handle on it. */
export async function withTarget<T>(
  ctx: ToolContext,
  target: Target,
  fn: (t: ResolvedTarget) => Promise<T>,
): Promise<T> {
  const resolved = await resolveTarget(ctx, target);
  if (ctx.signal?.aborted) {
    await ctx.tab().probe?.release(resolved.frame, resolved.objectId);
    checkCancelled(ctx);
  }
  try {
    return await fn(resolved);
  } catch (error) {
    // A node that left the page between the lookup and the action (a re-render) is reported with the matching controls now in the page.
    throw resolved.via === 'ref' ? await withReplacements(ctx, resolved.record, error) : error;
  } finally {
    await releaseTarget(ctx, resolved);
  }
}

/**
 * Releases the probe's handle on a target. A dialog the action opened blocks the renderer, and the command would
 * only be answered when the dialog closes: it is sent and not waited for, so the result is not held back.
 */
export async function releaseTarget(ctx: ToolContext, target: ResolvedTarget): Promise<void> {
  const released = ctx.tab().probe?.release(target.frame, target.objectId);
  if (!ctx.tab().dialog) await released;
}

/** Blocks every action while a modal is open on the tab. */
export function assertNoModal(ctx: ToolContext): void {
  const pending = ctx.tab().pending;
  if (pending.length) {
    throw new LayerError('MODAL_PENDING', `A ${pending[0].kind} is open on this tab: ${pending[0].detail}`);
  }
}

export function recordDialog(ctx: ToolContext, dialog: DialogInfo): string {
  const detail = dialogDetail(dialog);
  ctx.tab().pending.push({ kind: 'dialog', detail });
  return detail;
}

const FRAME_TAGS = ['iframe', 'frame', 'object', 'embed'];

/** Roles that often show their own action buttons (Delete, Archive, Mark read) once the pointer is over them: a list row, a card, a clickable block. */
const REVEALS_CONTROLS = new Set(['row', 'listitem', 'article', 'gridcell', 'cell', 'generic', 'clickable', 'group', 'region', 'text']);
/** Other points inside a target to try, away from the right-hand edge where hover actions usually appear. */
const AWAY_FROM_CONTROLS: Array<[number, number]> = [[0.25, 0.5], [0.1, 0.5], [0.5, 0.2], [0.5, 0.8], [0.35, 0.5]];

/** The points inside the target to try when a revealed control covers its centre: the first one where, with the pointer there, the target itself takes the click. */
async function pointClearOf(ctx: ToolContext, target: ResolvedTarget): Promise<{ actionable: Actionable; at: [number, number] } | null> {
  for (const [fx, fy] of AWAY_FROM_CONTROLS) {
    let alt: Actionable;
    try {
      alt = await waitForActionable(ctx, target, { pointer: true, budgetMs: 1500, at: { fx, fy } });
    } catch {
      continue;
    }
    await dispatchHover(ctx, alt.point);
    if (!(await revealedControlAt(ctx, target, alt.localPoint))) return { actionable: alt, at: [fx, fy] };
  }
  return null;
}

/**
 * Hover first, then look again: a row that reveals a Delete button under the pointer would take the click on that button, which nothing checked before the
 * hover. When a separate control now covers the click point, the click moves to another point inside the target that stays clear of it. Nothing is pressed here.
 */
async function clearOfRevealedControls(
  ctx: ToolContext,
  target: ResolvedTarget,
  actionable: Actionable,
): Promise<{ actionable: Actionable; moved?: { at: [number, number]; covering: string } }> {
  if (!REVEALS_CONTROLS.has(target.record.print.role)) return { actionable };
  try {
    await dispatchHover(ctx, actionable.point);
    const covering = await revealedControlAt(ctx, target, actionable.localPoint);
    if (!covering) return { actionable };
    const clear = await pointClearOf(ctx, target);
    if (clear) return { actionable: clear.actionable, moved: { at: clear.at, covering } };
  } catch {
    // The look is an extra safety, never a reason to fail the click; the normal checks and press guards still apply.
  }
  return { actionable };
}

export async function click(ctx: ToolContext, args: ClickArgs): Promise<ToolOutcome> {
  assertNoModal(ctx);
  let movedFrom: { at: [number, number]; covering: string } | undefined;
  return withTarget(ctx, args.target, async first => {
    const prepare = async (target: ResolvedTarget) => {
      let actionable: Actionable;
      try {
        actionable = await waitForActionable(ctx, target, { pointer: true, budgetMs: args.timeoutMs, at: args.at ? { fx: args.at[0], fy: args.at[1] } : undefined });
        if (!args.at) {
          const cleared = await clearOfRevealedControls(ctx, target, actionable);
          actionable = cleared.actionable;
          if (cleared.moved) movedFrom = cleared.moved;
        }
      } catch (error) {
        // The pointer already rests on the row and its own Delete button is showing at the centre: another point of the row is tried before the click is refused.
        const covering = error instanceof LayerError && error.code === 'OBSCURED' && (error.details as { kind?: string } | undefined)?.kind === 'nested' ? String((error.details as { covering?: string }).covering ?? 'a control') : null;
        if (args.at || !covering || !REVEALS_CONTROLS.has(target.record.print.role)) throw error;
        const clear = await pointClearOf(ctx, target);
        if (!clear) throw error;
        actionable = clear.actionable;
        movedFrom = { at: clear.at, covering };
      }
      // A click on a frame element lands on whatever the frame shows at that point, which nobody classified.
      if (FRAME_TAGS.includes(actionable.state.tag)) {
        throw new LayerError(
          'NOT_INTERACTABLE',
          `${target.description} is a frame: a click on it would land on its content. Click an element inside it by its own ref.`,
        );
      }
      // Policy layer 2: a link or submit button whose destination is not allowed is refused before dispatch.
      await preflightNavigation(ctx, target.frame, target.objectId, 'activate', target.description);
      return { target, actionable };
    };
    const prepared = await prepare(first);
    // One approval is for one activation: a double or triple click on a sensitive target is refused before
    // the user is asked, since the prompt would describe one click.
    if ((args.count ?? 1) > 1 && ctx.session.confirmPolicy !== 'never') {
      const judged = await classifyOn(ctx, {
        mode: 'activate',
        frame: first.frame,
        objectId: first.objectId,
        name: first.record.print.name,
        shown: first.record.print.shown,
        role: first.record.print.role,
      });
      if (judged.category) {
        throw new LayerError(
          'INVALID_ARGUMENT',
          `${first.description} is a ${judged.category} action (${judged.reason}); it can be clicked once per call, not ${args.count} times. Nothing was dispatched. Send the same click again WITHOUT count: one click already selects or opens it, and a second click would only activate it twice or start renaming it.`,
        );
      }
    }
    // The confirmation gate runs after actionability; an approval revalidates and re-checks the target.
    const { state, gate } = await gateTarget(
      ctx,
      prepared,
      { action: 'click', mode: 'activate', intent: args.intent },
      prepare,
    );
    const { target, actionable } = state;
    try {
      checkCancelled(ctx);
      // The page may have changed what the target does between the check above and the gate's own classification.
      if ((args.count ?? 1) > 1 && gate.category) {
        throw new LayerError(
          'INVALID_ARGUMENT',
          `${target.description} is a ${gate.category} action (${gate.reason}); it can be clicked once per call, not ${args.count} times. Nothing was dispatched. Send the same click again WITHOUT count: one click already selects or opens it, and a second click would only activate it twice or start renaming it.`,
        );
      }
      const { outcome, evidence } = await withEvidence(ctx, target, args.expect, {}, () =>
        dispatchClick(ctx, target, actionable.point, {
          button: args.button,
          count: args.count,
          holdMs: args.holdMs,
          modifiers: args.modifiers,
          gate,
        }),
      );
      const receipt: ActionReceipt = {
        action: 'click',
        target: `[${target.record.ref}] ${target.description}`,
        mechanism: 'pointer',
        dispatched: outcome.dispatched,
        reachedTarget: outcome.reachedTarget,
        effect: evidence.effect,
        postcondition: evidence.postcondition,
        navigation: evidence.navigation,
        newTab: evidence.newTab,
        ...(evidence.downloads ? { downloads: evidence.downloads } : {}),
        ...sensitivity(gate),
      };
      return withPageState(ctx, args.observe, {
        receipt,
        data: { point: actionable.point },
        ...(movedFrom ? { notices: [`The centre of ${target.description} showed ${movedFrom.covering} on hover, so the click went to ${movedFrom.at[0]},${movedFrom.at[1]} of the element, clear of it.`] } : {}),
      });
    } finally {
      if (target !== first) await releaseTarget(ctx, target);
    }
  });
}

/** The receipt's record of the gate. */
export function sensitivity(gate: GateResult): Pick<ActionReceipt, 'sensitive' | 'confirmedByUser' | 'allowedBy'> {
  const allowedBy = gate.allowedBy ? { allowedBy: gate.allowedBy } : {};
  return gate.category
    ? { sensitive: gate.category, confirmedByUser: gate.confirmedByUser, ...allowedBy }
    : gate.confirmedByUser
      ? { confirmedByUser: true, ...allowedBy }
      : {};
}

export async function hover(ctx: ToolContext, args: HoverArgs): Promise<ToolOutcome> {
  assertNoModal(ctx);
  return withTarget(ctx, args.target, async target => {
    const actionable = await waitForActionable(ctx, target, {
      pointer: true,
      overControls: true,
      budgetMs: args.timeoutMs,
    });
    const { outcome, evidence } = await withEvidence(ctx, target, args.expect, {}, () =>
      dispatchHover(ctx, actionable.point),
    );
    const receipt: ActionReceipt = {
      action: 'hover',
      target: `[${target.record.ref}] ${target.description}`,
      mechanism: 'pointer',
      dispatched: outcome.dispatched,
      effect: evidence.effect,
      postcondition: evidence.postcondition,
    };
    return withPageState(ctx, args.observe, { receipt, data: { point: actionable.point } });
  });
}

export async function drag(ctx: ToolContext, args: DragArgs): Promise<ToolOutcome> {
  assertNoModal(ctx);
  return withTarget(ctx, args.from, async from => {
    const start = await waitForActionable(ctx, from, { pointer: true, overControls: true, budgetMs: args.timeoutMs, at: args.fromAt ? { fx: args.fromAt[0], fy: args.fromAt[1] } : undefined });
    return withTarget(ctx, args.to, async to => {
      const end = await waitForActionable(ctx, to, { pointer: true, overControls: true, budgetMs: args.timeoutMs, at: args.toAt ? { fx: args.toAt[0], fy: args.toAt[1] } : undefined });
      const { outcome, evidence } = await withEvidence(ctx, to, args.expect, {}, () =>
        dispatchDrag(ctx, start.point, end.point),
      );
      const receipt: ActionReceipt = {
        action: 'drag',
        target: `[${from.record.ref}] ${from.description} to [${to.record.ref}] ${to.description}`,
        mechanism: 'pointer',
        dispatched: outcome.dispatched,
        effect: evidence.effect,
        postcondition: evidence.postcondition,
      };
      return withPageState(ctx, args.observe, { receipt, data: { from: start.point, to: end.point } });
    });
  });
}

const SCROLL_SETTLE_MS = 1_000;

async function scrollState(ctx: ToolContext, target: ResolvedTarget | null): Promise<ScrollInfo> {
  const probe = ctx.tab().probe!;
  if (target) return probe.call<ScrollInfo>(target.frame, target.objectId, 'scrollInfo');
  const frames = await (await ctx.attach()).topology.frames();
  return probe.callGlobal<ScrollInfo>(frames[0], 'scrollInfo', null);
}

/** Polls the offset until it stops changing (smooth scrolling animates), within a budget. */
async function settleScroll(ctx: ToolContext, target: ResolvedTarget | null, before: ScrollInfo): Promise<ScrollInfo> {
  const start = performance.now();
  let last = before;
  let still = 0;
  while (performance.now() - start < SCROLL_SETTLE_MS) {
    await new Promise(resolve => setTimeout(resolve, 50));
    const now = await scrollState(ctx, target);
    still = now.top === last.top && now.left === last.left ? still + 1 : 0;
    last = now;
    if (still >= 2 && (now.top !== before.top || now.left !== before.left || performance.now() - start > 300)) break;
  }
  return last;
}

export async function scroll(ctx: ToolContext, args: ScrollArgs): Promise<ToolOutcome> {
  assertNoModal(ctx);
  // Scrolling to an element: bring it into view.
  if (args.to && typeof args.to === 'object') {
    return withTarget(ctx, args.to, async target => {
      const { cdp } = await ctx.attach();
      ctx.tab().actionSeq++;
      await cdp.send(target.frame.sessionId, 'DOM.scrollIntoViewIfNeeded', {
        backendNodeId: target.record.backendNodeId,
      });
      const receipt: ActionReceipt = {
        action: 'scroll',
        target: `to [${target.record.ref}] ${target.description}`,
        mechanism: 'pointer',
        dispatched: true,
        effect: { verdict: 'changed', signals: ['scrolled into view'] },
      };
      return withPageState(ctx, args.observe, { receipt });
    });
  }
  const run = async (container: ResolvedTarget | null, missing?: string): Promise<ToolOutcome> => {
    let point;
    if (container) {
      const needs = { pointer: true, overControls: true, budgetMs: args.timeoutMs };
      point = (await waitForActionable(ctx, container, needs)).point;
    } else {
      const { cdp } = await ctx.attach();
      const m = await cdp.send<{ cssLayoutViewport: { clientWidth: number; clientHeight: number } }>(
        undefined,
        'Page.getLayoutMetrics',
      );
      point = { x: m.cssLayoutViewport.clientWidth / 2, y: m.cssLayoutViewport.clientHeight / 2 };
    }
    const before = await scrollState(ctx, container);
    let deltaY: number;
    let deltaX = 0;
    if (args.to === 'top') deltaY = -before.top - 1;
    else if (args.to === 'bottom') deltaY = before.height - before.top;
    else if (args.by?.px !== undefined) deltaY = args.by.px;
    else if (args.by?.x !== undefined && args.by.pages === undefined) deltaY = 0;
    else deltaY = Math.round((args.by?.pages ?? 1) * before.clientHeight * 0.9);
    if (args.to === undefined && args.by?.x !== undefined) deltaX = args.by.x;
    if (args.to === 'top') deltaX = 0;
    let outcome = await dispatchWheel(ctx, point, deltaX, deltaY);
    let after = await settleScroll(ctx, container, before);
    // Chrome limits how far one wheel event travels. "To the top" and "to the bottom" are one action made of up to
    // five wheel events, sent until the edge is reached; this is the mechanism, not a retry after a failure.
    for (let i = 1; i < 5 && (args.to === 'top' || args.to === 'bottom'); i++) {
      const done = args.to === 'top' ? after.top <= 0 : after.top + after.clientHeight >= after.height - 1;
      if (done) break;
      const previous = after;
      outcome = await dispatchWheel(ctx, point, 0, args.to === 'top' ? -after.top - 1 : after.height - after.top);
      after = await settleScroll(ctx, container, previous);
      if (after.top === previous.top) break;
    }
    // Infinite scroll (the idea of Crawlee's infiniteScroll): at the bottom, wait for the page to load more and scroll
    // again, until the height stops growing twice in a row, the round limit or one minute. Each round is a wheel scroll.
    let rounds = 0;
    const grew = { from: after.height, to: after.height };
    if (args.untilEnd && args.to === 'bottom') {
      const limit = args.maxRounds ?? 30;
      let stable = 0;
      // No clock on the whole: it ends when the page stops growing, at the rounds asked, or on Stop. Each round moves on as soon as new items load
      // (checked every 100 ms) and gives a slow feed up to 700 ms before counting a round with no growth.
      while (rounds < limit && stable < 2) {
        checkCancelled(ctx);
        rounds++;
        let current = await scrollState(ctx, container);
        for (let t = 0; t < 7 && current.height <= after.height + 1; t++) {
          await new Promise(resolve => setTimeout(resolve, 100));
          checkCancelled(ctx);
          current = await scrollState(ctx, container);
        }
        if (current.height > after.height + 1) stable = 0;
        else stable++;
        grew.to = Math.max(grew.to, current.height);
        if (stable >= 2) {
          after = current;
          break;
        }
        outcome = await dispatchWheel(ctx, point, 0, Math.max(current.height - current.top, 1));
        after = await settleScroll(ctx, container, current);
      }
    }
    let moved = after.top - before.top || after.left - before.left;
    // An app whose page itself does not scroll (a mail list, a side panel): the wheel at the middle found nothing to move, so the panel that can move is found and
    // scrolled here, instead of costing the model turns to find it (the direction-aware container choice seen in OpenBUA, written here).
    let panel: string | null = null;
    let panelMove = 0;
    if (moved === 0 && !container && args.to === undefined && deltaY !== 0) {
      const probe = ctx.tab().probe!;
      const frames = await (await ctx.attach()).topology.frames();
      const found = await probe.callGlobal<{ x: number; y: number; label: string; top: number } | null>(frames[0], 'largestScroller', deltaY > 0);
      if (found) {
        outcome = await dispatchWheel(ctx, { x: found.x, y: found.y }, 0, deltaY);
        await new Promise(resolve => setTimeout(resolve, 300));
        const top = await probe.callGlobal<number>(frames[0], 'scrollerTop');
        panelMove = top - found.top;
        if (panelMove !== 0) {
          panel = found.label;
          moved = panelMove;
        }
      }
    }
    const atEnd = panel === null && after.top + after.clientHeight >= after.height - 1;
    const atStart = panel === null && after.top <= 0;
    const signals = panel === null
      ? [`offset ${Math.round(before.top)} → ${Math.round(after.top)} px${deltaX ? `, sideways ${Math.round(before.left)} → ${Math.round(after.left)} px` : ''}`]
      : [`the page itself does not scroll, so the panel${panel ? ` «${panel}»` : ''} was scrolled ${Math.round(panelMove)} px`];
    if (rounds) signals.push(`${rounds} more rounds, page height ${Math.round(grew.from)} → ${Math.round(grew.to)} px${atEnd ? ', no more content appeared' : ''}`);
    if (missing) signals.unshift(`no element matched ${missing}, so the page was scrolled where it is shown`);
    if (deltaY > 0 && atEnd) signals.push('end reached');
    if (deltaY < 0 && atStart) signals.push('top reached');
    const receipt: ActionReceipt = {
      action: 'scroll',
      target: container ? `[${container.record.ref}] ${container.description}` : 'page',
      mechanism: 'pointer',
      dispatched: outcome.dispatched,
      effect: { verdict: moved !== 0 ? 'changed' : 'none', signals },
    };
    return withPageState(ctx, args.observe, {
      receipt,
      data: {
        before: { top: before.top, left: before.left },
        after: { top: after.top, left: after.left },
        atEnd,
        atStart,
      },
    });
  };
  // A container that is not found (a sheet's grid has no element for "application") is not a reason to fail a scroll: the wheel goes to the page where it is shown,
  // which is what a person's wheel does, and the receipt says so (live run 2026-12-22, Google Sheets: scroll {target: {role: application}} failed NO_MATCH).
  if (!args.target) return run(null);
  return withTarget(ctx, args.target, run).catch(error => {
    if (error instanceof LayerError && error.code === 'NO_MATCH') return run(null, JSON.stringify(args.target).slice(0, 80));
    throw error;
  });
}
