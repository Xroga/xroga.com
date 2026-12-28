// `canvas`: pointer actions at a place on a canvas the page paints itself (vector, video and design editors, games, maps), where there is
// no element to target. The place is given as fractions of the page as the last screenshot shows it. Safety is kept by construction:
//   - the point must be ON a <canvas> (a hit test before any event), so a real control (a button, a link, a field) can never be
//     reached this way and keeps its guarded `click`, with the payment, destructive and sending checks;
//   - the model's stated intent is screened for consequential words, which need the user;
//   - a dialog on the tab stops it, as for every other action.
import { colorCentre, markCentre, pixelPlace, snapToMark } from './marks';
import { matchPainted, readPaintedTexts } from '../painted-text';
import { LayerError } from '../../protocol/errors';
import type { CanvasArgs } from '../../protocol/schemas';
import type { ActionReceipt } from '../../protocol/results';
import type { ToolContext, ToolOutcome } from '../controller';
import { checkCancelled } from '../controller';
import { dispatchDrag, dispatchHover } from '../interaction/pointer';
import { keyName } from '../interaction/keys';
import { withPageState } from './navigate';
import { checkExpectation } from '../interaction/evidence';
import { quote } from '../text';
import { shotOf, staleReason } from '../shot-view';
import { scrollOffset } from '../geometry';
import { planView } from './canvas-view';
import { fitDrawDrag } from './canvas-fit';
import { dispatchPath, dispatchWheel } from '../interaction/pointer';
import { describeSurfaces, probeSurfaces, type SurfaceReport } from './canvas-surfaces';

const CONSEQUENTIAL = /\b(?:pay|payment|purchase|buy|checkout|place (?:the )?order|delete|remove|erase|send|publish|post|submit|transfer|subscribe|password|passcode|card number|cvv|one-time code|otp)\b/i;

/** Text that is a secret whatever the page: typing it is the person's own step. The verbs above (remove, send, post…) are about what a step DOES and are checked on its stated purpose; the same word inside typed text (a script saying remove or post) is content and does nothing by being typed. */
const SECRET_TEXT = /\b(?:password|passcode|card number|cvv|one-time code|otp)\b/i;

interface Viewport {
  width: number;
  height: number;
}

async function viewportOf(ctx: ToolContext): Promise<Viewport> {
  const attachment = await ctx.attach();
  const frames = await attachment.topology.frames();
  const viewport = await ctx.tab().probe!.callGlobal<Viewport>(frames[0], 'viewport');
  if (!viewport?.width || !viewport?.height) throw new LayerError('CAPTURE_FAILED', 'The page has no measurable viewport, so a point on it cannot be placed.');
  return viewport;
}

/** The node under a point must be a canvas. Throws with the real element's name so the model uses the guarded tool for it. */
async function assertCanvasAt(ctx: ToolContext, x: number, y: number): Promise<void> {
  const { cdp } = await ctx.attach();
  let name = '';
  try {
    const hit = await cdp.send<{ backendNodeId: number }>(undefined, 'DOM.getNodeForLocation', { x: Math.round(x), y: Math.round(y), includeUserAgentShadowDOM: false });
    const described = await cdp.send<{ node: { nodeName: string } }>(undefined, 'DOM.describeNode', { backendNodeId: hit.backendNodeId });
    name = described.node.nodeName;
  } catch (error) {
    throw new LayerError('NOT_VISIBLE', `Nothing could be found at that point (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (name.toUpperCase() !== 'CANVAS') {
    throw new LayerError(
      'TARGET_CHANGED',
      `That point is on <${name.toLowerCase()}>, a page element, not on a canvas. Nothing was dispatched. Use click, hover or drag with a ref or a role and name for page elements.`,
    );
  }
}

async function rawClick(ctx: ToolContext, x: number, y: number, button: 'left' | 'right', count: number): Promise<void> {
  const { cdp } = await ctx.attach();
  ctx.tab().actionSeq++;
  // The pointer arrives first and is given a frame to be seen (painted editors hover-test on their next frame), then the press carries its button bitmask like a real mouse does.
  const mask = button === 'left' ? 1 : 2;
  await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
  await new Promise(resolve => setTimeout(resolve, 30));
  for (let n = 1; n <= count; n++) {
    await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: mask, clickCount: n });
    await new Promise(resolve => setTimeout(resolve, 12));
    await cdp.send(undefined, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: n });
  }
}

const KEYS: Record<string, { code: string; vk: number; text?: string }> = {
  Enter: { code: 'Enter', vk: 13, text: '\r' }, Tab: { code: 'Tab', vk: 9 }, Escape: { code: 'Escape', vk: 27 }, Backspace: { code: 'Backspace', vk: 8 },
  Delete: { code: 'Delete', vk: 46 }, ArrowLeft: { code: 'ArrowLeft', vk: 37 }, ArrowUp: { code: 'ArrowUp', vk: 38 }, ArrowRight: { code: 'ArrowRight', vk: 39 },
  ArrowDown: { code: 'ArrowDown', vk: 40 }, Home: { code: 'Home', vk: 36 }, End: { code: 'End', vk: 35 }, ' ': { code: 'Space', vk: 32, text: ' ' },
};
for (let n = 1; n <= 12; n++) KEYS[`F${n}`] = { code: `F${n}`, vk: 111 + n };

function keyInfo(raw: string): { key: string; code: string; vk: number; text?: string } {
  const name = keyName(raw);
  if (KEYS[name]) return { key: name, ...KEYS[name] };
  if (/^[a-z]$/i.test(name)) return { key: name.toLowerCase(), code: `Key${name.toUpperCase()}`, vk: name.toUpperCase().charCodeAt(0) };
  if (/^[0-9]$/.test(name)) return { key: name, code: `Digit${name}`, vk: name.charCodeAt(0) };
  throw new LayerError('INVALID_ARGUMENT', `Unknown key ${quote(name, 20)}. Use Enter, Tab, Escape, Backspace, Delete, an arrow, F1 to F12, a letter or a digit, with Control, Shift or Alt.`);
}

/**
 * Where keyboard input may go. A painted editor takes text either on its canvas or through a hidden text box it keeps focused for the
 * keyboard (zero-size, transparent or off-screen); both are the application's own input path. A visible field, a password field, a
 * link or a button is a page element: it keeps the guarded type and press, with their checks.
 */
export function focusAcceptsPaintedInput(f: { tag: string; type?: string; w: number; h: number; opacity: number; offscreen: boolean; editable: boolean; bigCanvas: boolean }, mode: 'key' | 'type' = 'type'): boolean {
  const tag = f.tag.toUpperCase();
  if (tag === 'CANVAS') return true;
  // Editors such as timelines handle shortcuts on the document, so focus is the body after a canvas click. A key press to the body cannot enter text into a field, so it is allowed on a big-canvas page; typed text is not.
  if (mode === 'key' && f.bigCanvas && (tag === 'BODY' || tag === 'HTML')) return true;
  if (!f.bigCanvas || f.type === 'password') return false;
  const textTarget = tag === 'TEXTAREA' || tag === 'INPUT' || f.editable;
  const hidden = f.w * f.h < 16 || f.opacity < 0.1 || f.offscreen;
  return textTarget && hidden;
}

async function assertCanvasFocused(ctx: ToolContext, mode: 'key' | 'type' = 'type'): Promise<void> {
  const { cdp } = await ctx.attach();
  const expression = `(() => { const e = document.activeElement; if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const big = [...document.querySelectorAll('canvas')].some(c => { const q = c.getBoundingClientRect(); return q.width * q.height > 0.25 * innerWidth * innerHeight; });
    return { tag: e.tagName, type: e.type || '', w: r.width, h: r.height, opacity: parseFloat(cs.opacity), offscreen: r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight, editable: !!e.isContentEditable, bigCanvas: big }; })()`;
  const result = await cdp.send<{ result: { value?: Parameters<typeof focusAcceptsPaintedInput>[0] | null } }>(undefined, 'Runtime.evaluate', { expression, returnByValue: true });
  const focus = result.result?.value;
  if (!focus || !focusAcceptsPaintedInput(focus, mode)) {
    const name = focus?.tag ? `<${focus.tag.toLowerCase()}>` : 'nothing';
    throw new LayerError('TARGET_CHANGED', `Keyboard focus is on ${name}, which is a page element or nothing, not the painted editor's own input. Nothing was sent. Click inside the editor first (canvas click), then retry; use type or press for page fields.`);
  }
}

async function sendKey(ctx: ToolContext, chord: string): Promise<void> {
  const { cdp } = await ctx.attach();
  const parts = chord.split('+').map(p => p.trim()).filter(Boolean);
  const name = parts.pop() ?? '';
  let modifiers = 0;
  for (const m of parts) {
    if (/^alt$/i.test(m)) modifiers |= 1;
    else if (/^(control|ctrl)$/i.test(m)) modifiers |= 2;
    else if (/^(meta|cmd)$/i.test(m)) modifiers |= 4;
    else if (/^shift$/i.test(m)) modifiers |= 8;
    else throw new LayerError('INVALID_ARGUMENT', `Unknown modifier ${quote(m, 20)}`);
  }
  const info = keyInfo(name);
  ctx.tab().actionSeq++;
  const base = { modifiers, key: info.key, code: info.code, windowsVirtualKeyCode: info.vk, nativeVirtualKeyCode: info.vk };
  await cdp.send(undefined, 'Input.dispatchKeyEvent', { type: info.text && !modifiers ? 'keyDown' : 'rawKeyDown', ...base, ...(info.text && !modifiers ? { text: info.text } : {}) });
  await cdp.send(undefined, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** A painted app opens its menus a moment after the click: the expectation is rechecked briefly before it is called unmet. Without this a wrong menu looks like a success. */
async function settledExpectation(ctx: ToolContext, expect: NonNullable<CanvasArgs['expect']>): Promise<ActionReceipt['postcondition']> {
  const deadline = Date.now() + 1500;
  for (;;) {
    const result = await checkExpectation(ctx, null, expect);
    if (result?.status === 'met' || Date.now() >= deadline) return result;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}

export async function canvas(ctx: ToolContext, args: CanvasArgs): Promise<ToolOutcome> {
  checkCancelled(ctx);
  if (ctx.tab().pending.length) {
    throw new LayerError('MODAL_PENDING', `A ${ctx.tab().pending[0].kind} is open on this tab: ${ctx.tab().pending[0].detail}`);
  }
  if (CONSEQUENTIAL.test(args.intent)) {
    throw new LayerError('USER_STEP', `The stated purpose (${quote(args.intent, 80)}) names a consequential step. Ask the user to do it, or use the guarded click on the real control.`);
  }
  if (args.action === 'path') {
    // A freehand stroke or polyline: one press, the pointer through every point, one release. Points are pixels of the last screenshot.
    if (!args.points || args.points.length < 2) throw new LayerError('INVALID_ARGUMENT', 'canvas path needs points: at least two [x, y] pixel positions of the last screenshot.');
    const viewport = await viewportOf(ctx);
    const pts: Array<{ x: number; y: number }> = [];
    for (const px of args.points) {
      const found = pixelPlace(ctx.tab(), px);
      if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', 'Nothing was dispatched: ' + found.reason + '.');
      pts.push({ x: found.at[0] * viewport.width, y: found.at[1] * viewport.height });
    }
    await assertCanvasAt(ctx, pts[0]!.x, pts[0]!.y);
    if (args.tool) await sendKey(ctx, args.tool);
    await dispatchPath(ctx, pts);
    const stroked: ActionReceipt = {
      action: 'canvas path',
      target: 'canvas ' + quote(args.intent, 80) + ': stroke through ' + pts.length + ' points',
      mechanism: 'pointer',
      dispatched: true,
      effect: { verdict: 'unattributable', signals: ['A canvas paints its own result; take a screenshot or canvas map to see the stroke.'] },
    };
    return withPageState(ctx, args.observe, { receipt: stroked, data: { points: pts.length } });
  }
  if (args.action === 'map') {
    // Discovery by the page's own structure: which canvases, SVGs and frames are working surfaces, where they are, and how to verify work in each.
    const { cdp } = await ctx.attach();
    const out = await cdp.send<{ result: { value?: SurfaceReport } }>(undefined, 'Runtime.evaluate', { expression: 'var __name = function (f) { return f; };(' + probeSurfaces.toString() + ')(window)', returnByValue: true });
    const report = out.result?.value ?? { viewport: { w: 0, h: 0 }, surfaces: [], primary: 0 };
    // The editor's own words, from its drawing calls and its DOM: object names, the status bar, the active tool. A person reads these off the screen; code can read them without a picture.
    const words = (await readPaintedTexts(cdp).catch(() => [])).filter(t => t.text.length >= 2 && t.text.length <= 60).slice(0, 80);
    const pressed = await cdp.send<{ result: { value?: string[] } }>(undefined, 'Runtime.evaluate', { expression: 'Array.from(document.querySelectorAll("[aria-pressed=true],[aria-checked=true],[aria-selected=true],[data-state=on],[data-state=active]")).map(e => (e.getAttribute("aria-label") || e.getAttribute("title") || e.textContent || "").trim().slice(0, 40)).filter(Boolean).slice(0, 12)', returnByValue: true }).then(r => r.result?.value ?? []).catch(() => [] as string[]);
    const stateLines: string[] = [];
    if (pressed.length) stateLines.push('Active controls (pressed, checked or selected in the page): ' + pressed.join(' · '));
    if (words.length) stateLines.push('Painted words (the editor drew these: object names, status bar, tool names; read the Objects panel here to verify what exists): ' + words.map(t => '«' + t.text + '» [' + t.fx.toFixed(2) + ',' + t.fy.toFixed(2) + ']').join(' '));
    const mapped: ActionReceipt = {
      action: 'canvas map',
      target: 'canvas ' + quote(args.intent, 80) + ': ' + report.surfaces.length + ' surfaces',
      mechanism: 'pointer',
      dispatched: true,
      effect: { verdict: 'unattributable', signals: [...describeSurfaces(report), ...stateLines] },
    };
    return withPageState(ctx, args.observe, { receipt: mapped, data: { surfaces: report.surfaces, viewport: report.viewport, active: pressed, words: words.map(t => t.text) } });
  }
  if (args.action === 'type' || args.action === 'key') {
    if (args.action === 'type' && !args.text) throw new LayerError('INVALID_ARGUMENT', 'canvas type needs text.');
    if (args.action === 'key' && !args.key) throw new LayerError('INVALID_ARGUMENT', 'canvas key needs key.');
    if (args.action === 'type' && SECRET_TEXT.test(args.text!)) throw new LayerError('USER_STEP', 'That text looks like a secret or a consequential step; the user types it themselves.');
    await assertCanvasFocused(ctx, args.action === 'key' ? 'key' : 'type');
    if (args.action === 'type') {
      // An editor opens with example text and a click puts the caret inside it: without a select-all the new text is spliced into the old and the program breaks.
      if (args.replace) await sendKey(ctx, 'Control+A');
      ctx.tab().actionSeq++;
      await (await ctx.attach()).cdp.send(undefined, 'Input.insertText', { text: args.text });
    } else await sendKey(ctx, args.key!);
    const typed: ActionReceipt = {
      action: `canvas ${args.action}`,
      target: `canvas ${quote(args.intent, 80)}: ${args.action === 'type' ? `${args.text!.length} characters` : args.key}`,
      mechanism: 'keyboard',
      dispatched: true,
      effect: { verdict: 'unattributable', signals: ['A canvas paints its own result; take a screenshot to see whether the input was taken.'] },
    };
    if (args.expect) {
      typed.postcondition = await settledExpectation(ctx, args.expect);
      if (typed.postcondition?.status === 'unmet') typed.effect.signals.push(`Expected state not reached: ${typed.postcondition.detail}`);
    }
    return withPageState(ctx, args.observe, { receipt: typed, data: {} });
  }
  // A mark number stands for the centre of a numbered region of the last marked screenshot.
  const url = args.mark !== undefined || args.toMark !== undefined ? ((await ctx.controller.host.tabs.get(ctx.tab().tabId))?.url ?? '') : '';
  if (args.mark !== undefined) {
    const found = markCentre(ctx.tab(), url, args.mark);
    if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${found.reason}.`);
    args = { ...args, at: found.at };
  }
  if (args.color !== undefined && !args.at) {
    const pageUrl = (await ctx.controller.host.tabs.get(ctx.tab().tabId))?.url ?? '';
    const found = colorCentre(ctx.tab(), pageUrl, args.color);
    if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${found.reason}.`);
    args = { ...args, at: found.at };
  }
  if (args.toMark !== undefined) {
    const found = markCentre(ctx.tab(), url, args.toMark);
    if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${found.reason}.`);
    args = { ...args, to: found.at };
  }
  if (args.from !== undefined && args.px === undefined && !args.at) args = { ...args, px: args.from };
  // Pixels of the last screenshot, the way a person reads a spot off the picture.
  if (args.px !== undefined && !args.at) {
    const found = pixelPlace(ctx.tab(), args.px);
    if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${found.reason}.`);
    let place = found.at;
    if (args.action === 'click' || args.action === 'double_click' || args.action === 'right_click') {
      const snapped = snapToMark(ctx.tab(), (await ctx.controller.host.tabs.get(ctx.tab().tabId))?.url ?? '', place);
      if (snapped) place = snapped.at;
    }
    args = { ...args, at: place };
  }
  if (args.toPx !== undefined && !args.to) {
    const found = pixelPlace(ctx.tab(), args.toPx);
    if ('reason' in found) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${found.reason}.`);
    args = { ...args, to: found.at };
  }
  // A label stands for the centre of a text the page painted: exact words and position from the page's own drawing calls, not a guess from a picture.
  if (args.label !== undefined && !args.at) {
    const texts = await readPaintedTexts((await ctx.attach()).cdp);
    const found = matchPainted(texts, args.label);
    if (found.length === 1) args = { ...args, at: [found[0]!.fx, found[0]!.fy] };
    else if (found.length > 1) {
      throw new LayerError('AMBIGUOUS_TARGET', `${found.length} painted texts match ${quote(args.label, 40)}: ${found.slice(0, 8).map(t => `«${t.text}» [${t.fx.toFixed(3)}, ${t.fy.toFixed(3)}]`).join(', ')}. Nothing was dispatched: use at with the one you mean.`);
    } else {
      const near = texts.slice(0, 20).map(t => `«${t.text}» [${t.fx.toFixed(3)}, ${t.fy.toFixed(3)}]`);
      throw new LayerError('NO_MATCH', `Nothing painted on this page reads ${quote(args.label, 40)}.${near.length ? ` The page painted: ${near.join(' · ')}${texts.length > 20 ? ` · … ${texts.length - 20} more` : ''}.` : ' No painted text was recorded here (text drawn by WebGL, or drawn before the page was opened, is not): take a screenshot with marks and aim from it.'} Nothing was dispatched.`);
    }
  }
  if (!args.at) throw new LayerError('INVALID_ARGUMENT', `canvas ${args.action} needs at, px, mark, color or label.`);
  if ((args.action === 'drag' || args.action === 'move' || args.action === 'scan' || args.action === 'pan') && !args.to) throw new LayerError('INVALID_ARGUMENT', `canvas ${args.action} needs \`to\`, the place where it ends.`);
  const viewport = await viewportOf(ctx);
  // A place read off a screenshot is only good while the page still looks like it: refuse one taken before a scroll or resize, and say so.
  const was = shotOf(ctx.tab());
  if (was) {
    const { cdp } = await ctx.attach();
    const sc = await scrollOffset(cdp, undefined).catch(() => undefined);
    const why = sc ? staleReason(was, { sx: sc.x, sy: sc.y, w: viewport.width, h: viewport.height }) : '';
    if (why) throw new LayerError('STALE_VIEW', `${why}. Take a new screenshot, then place the action on it.`);
  }
  const at = { x: args.at[0] * viewport.width, y: args.at[1] * viewport.height };
  await assertCanvasAt(ctx, at.x, at.y);
  const tabsBefore = new Set((await ctx.controller.host.tabs.list().catch(() => [])).map(t => t.tabId));
  const end = args.to ? { x: args.to[0] * viewport.width, y: args.to[1] * viewport.height } : undefined;
  if (end) await assertCanvasAt(ctx, end.x, end.y);
  if (args.action === 'zoom' || args.action === 'pan') {
    // View control of an infinite canvas: Control+wheel at a point zooms around it, a plain wheel scrolls the view from `at` towards `to` (the content follows the pointer).
    const plan = planView(args.action, at, end, args.amount ?? 3);
    for (const step of plan) {
      checkCancelled(ctx);
      await dispatchWheel(ctx, step.point, step.dx, step.dy, step.ctrl ? 2 : 0);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    const viewed: ActionReceipt = {
      action: 'canvas ' + args.action,
      target: 'canvas ' + quote(args.intent, 80) + ': ' + (args.action === 'zoom' ? 'zoom ' + ((args.amount ?? 3) >= 0 ? 'in' : 'out') + ' ' + Math.abs(args.amount ?? 3) + ' clicks' : 'pan'),
      mechanism: 'pointer',
      dispatched: true,
      effect: { verdict: 'unattributable', signals: ['The view changed on the canvas; take a screenshot to see the new zoom or position. Map pixels again after a zoom or pan: earlier coordinates no longer apply.'] },
    };
    return withPageState(ctx, args.observe, { receipt: viewed, data: { steps: plan.length } });
  }
  if (args.action === 'scan') {
    // Reads a strip of painted icons (a toolbar) the way a person does: hover each icon and read the tooltip the editor paints, which names the tool and its shortcut key.
    const { cdp } = await ctx.attach();
    const seen = new Set((await readPaintedTexts(cdp)).map(t => t.text));
    const dist = Math.hypot((end!.x - at.x), (end!.y - at.y));
    const count = Math.min(40, Math.max(2, Math.ceil(dist / (args.step ?? 30)) + 1));
    const found: string[] = [];
    for (let i = 0; i < count; i++) {
      checkCancelled(ctx);
      const f = count === 1 ? 0 : i / (count - 1);
      const p = { x: at.x + (end!.x - at.x) * f, y: at.y + (end!.y - at.y) * f };
      await dispatchHover(ctx, p);
      await new Promise(resolve => setTimeout(resolve, 650));
      for (const t of await readPaintedTexts(cdp)) {
        if (seen.has(t.text)) continue;
        seen.add(t.text);
        if (t.text.length <= 60 && /[(][^)]{1,12}[)]|[ ]tool([ ]|$)/i.test(t.text)) found.push(`«${t.text}» at [${(p.x / viewport.width).toFixed(3)}, ${(p.y / viewport.height).toFixed(3)}]`);
      }
    }
    await dispatchHover(ctx, { x: at.x, y: Math.max(0, at.y - 400) }).catch(() => undefined);
    const scanned: ActionReceipt = {
      action: 'canvas scan',
      target: `canvas ${quote(args.intent, 80)}: ${count} icons hovered`,
      mechanism: 'pointer',
      dispatched: true,
      effect: { verdict: found.length ? 'changed' : 'unattributable', signals: found.length ? [`Tools read from their tooltips (name, shortcut key in brackets; click with at, or press the key): ${found.join(' · ')}`] : ['No tooltip text was painted for these icons: take a screenshot and read them from the picture.'] },
    };
    return withPageState(ctx, args.observe, { receipt: scanned, data: { tools: found } });
  }
  // The compound steps of a hand-driven session: pick a tool and draw in one step, select-then-drag to move or resize, and set a painted field.
  if (args.tool && (args.action === 'drag' || args.action === 'move')) await sendKey(ctx, args.tool);
  // A shape drawn with a tool stays on the page and a requested square is square, whatever the model's arithmetic.
  let fitted = '';
  if (args.action === 'drag' && end && (args.tool || args.square || args.within)) {
    const w = args.within;
    const fit = fitDrawDrag(at, end, w ? { x0: w[0] * viewport.width, y0: w[1] * viewport.height, x1: w[2] * viewport.width, y1: w[3] * viewport.height } : { x0: 0, y0: 0, x1: viewport.width, y1: viewport.height }, { square: args.square });
    at.x = fit.start.x; at.y = fit.start.y; end.x = fit.end.x; end.y = fit.end.y;
    if (fit.notes.length) fitted = ` (${fit.notes.join(', ')})`;
  }
  let fillAt: { x: number; y: number } | undefined;
  if (args.fill) {
    const pageUrl2 = (await ctx.controller.host.tabs.get(ctx.tab().tabId))?.url ?? '';
    const chip = colorCentre(ctx.tab(), pageUrl2, args.fill);
    if ('reason' in chip) throw new LayerError('INVALID_ARGUMENT', `Nothing was dispatched: ${chip.reason}.`);
    fillAt = { x: chip.at[0] * viewport.width, y: chip.at[1] * viewport.height };
  }
  if (args.action === 'field') {
    if (!args.text) throw new LayerError('INVALID_ARGUMENT', 'canvas field needs text: the value to put in the painted field.');
    if (SECRET_TEXT.test(args.text)) throw new LayerError('USER_STEP', 'That text looks like a secret or a consequential step; the user types it themselves.');
    await rawClick(ctx, at.x, at.y, 'left', 3);
    await assertCanvasFocused(ctx, 'type');
    ctx.tab().actionSeq++;
    await (await ctx.attach()).cdp.send(undefined, 'Input.insertText', { text: args.text });
    await sendKey(ctx, 'Enter');
  } else if (args.action === 'move') {
    // A drag that starts on an object that is not selected yet does nothing in most editors: select it first, then drag.
    await rawClick(ctx, at.x, at.y, 'left', 1);
    await new Promise(resolve => setTimeout(resolve, 120));
    await dispatchDrag(ctx, at, end!);
  } else if (args.action === 'click') await rawClick(ctx, at.x, at.y, 'left', 1);
  else if (args.action === 'double_click') await rawClick(ctx, at.x, at.y, 'left', 2);
  else if (args.action === 'right_click') await rawClick(ctx, at.x, at.y, 'right', 1);
  else if (args.action === 'hover') await dispatchHover(ctx, at);
  else await dispatchDrag(ctx, at, end!);
  if (fillAt) { await new Promise(resolve => setTimeout(resolve, 80)); await rawClick(ctx, fillAt.x, fillAt.y, 'left', 1); }
  // A mis-aimed click on a painted button can open a store or help page. A tab that this action opened is the run's own and is closed at once,
  // so the run never wanders off to a site nobody asked for; the receipt says so.
  const stray: string[] = [];
  await new Promise(resolve => setTimeout(resolve, 350));
  for (const t of await ctx.controller.host.tabs.list().catch(() => [])) {
    if (tabsBefore.has(t.tabId)) continue;
    await ctx.controller.host.tabs.close(t.tabId).catch(() => undefined);
    ctx.session.forgetTab(t.tabId);
    stray.push(t.url);
  }
  const receipt: ActionReceipt = {
    action: `canvas ${args.action}`,
    target: `canvas ${quote(args.intent, 80)}${fitted} at [${args.at!.map(n => n.toFixed(3)).join(', ')}]${args.to ? ` to [${args.to.map(n => n.toFixed(3)).join(', ')}]` : ''}`,
    mechanism: 'pointer',
    dispatched: true,
    effect: { verdict: 'unattributable', signals: stray.length ? [`The click opened another page (${stray[0].slice(0, 60)}), which was closed again: aim at the control you meant.`] : ['A canvas paints its own result; take a screenshot to see whether the action did what was meant.'] },
  };
  if (args.expect) {
    receipt.postcondition = await settledExpectation(ctx, args.expect);
    if (receipt.postcondition?.status === 'unmet') receipt.effect.signals.push(`Expected state not reached: ${receipt.postcondition.detail}. The click may have hit another control or menu: look again before going on.`);
  }
  return withPageState(ctx, args.observe, { receipt, data: { point: at, fraction: args.at, viewport: { w: viewport.width, h: viewport.height }, ...(end ? { to: end } : {}) } });
}
