// The read-only tools: snapshot, find, read, screenshot. Observation is read-only.
import { grepContent } from '../perception/grep';
import { paintedLine, readPaintedTexts } from '../painted-text';
import { LayerError } from '../../protocol/errors';
import type { FindArgs, ReadArgs, ScreenshotArgs, SnapshotArgs } from '../../protocol/schemas';
import type { FindMatch, ScreenshotData, SnapshotData } from '../../protocol/results';
import type { ToolContext, ToolOutcome } from '../controller';
import { lookupRef } from '../refs';
import type { Shown } from '../refs';
import { findContainer, isRef } from '../interaction/resolve';
import { fieldCount, formNote, regionsNote } from '../perception/regions';
import { captureTier1 } from '../perception/capture';
import { buildObservation } from '../perception/observe';
import type { Observation } from '../perception/observe';
import type { ONode } from '../perception/outline';
import { renderLine } from '../perception/outline';
import { renderContent, sliceContent } from '../perception/read';
import { cleanText } from '../perception/ax';
import { quadBounds, scrollOffset, topLevelQuad } from '../geometry';
import { noteShotView } from '../shot-view';
import { blankBoxes, drawContactSheet, drawGrid, drawLabels, presentedBoxes } from './labels';
import { dispatchHover } from '../interaction/pointer';
import { checkCancelled } from '../controller';
import { drawMarks, rememberMarks, rememberShot } from './marks';
import { compactOps, diffLines, renderDiff } from '../perception/diff';
import type { FrameRecord } from '../ports';
import { rememberSecret } from '../redact';
import { quote } from '../text';
import { cleanSource, linkLine } from '../page-source';
import { formatImages, imagesExpression, type RawImages } from '../page-images';
import { articleExpression, pageDataExpression, formatArticle, formatPageData, type RawArticle, type RawPageData } from '../page-data';

/** A capture is reused by read-only helpers only right after it, with no action in between. */
const REUSE_MS = 2_000;

/** The refs with the print this observation showed for each. */
export function shownOf(observation: Observation, refs: string[]): Array<[string, Shown]> {
  return refs.flatMap(ref => {
    const what = observation.shown.get(ref);
    return what ? [[ref, what] as [string, Shown]] : [];
  });
}

/** Captures the tab and builds an observation. Does not change the session's known set. */
export async function observeTab(
  ctx: ToolContext,
  options: { mode?: 'interactive' | 'all'; scope?: { frameId: string; backendNodeId: number }; window?: 'viewport' | 'near' | 'page' } = {},
): Promise<Observation> {
  const attachment = await ctx.attach();
  const tab = ctx.tab();
  const capture = await captureTier1(tab.tabId, attachment.cdp, attachment.topology, tab.capture);
  ctx.controller.registry.reconcile(tab.tabId, capture.frames);
  if (capture.frames[0]?.status !== 'captured') {
    ctx.session.known.replace(tab.tabId, []);
    throw new LayerError(
      'CAPTURE_FAILED',
      `The page could not be captured: ${capture.frames[0]?.reason ?? 'no main frame'}`,
    );
  }
  const observation = buildObservation(capture, ctx.controller.registry, {
    mode: options.mode ?? 'all',
    window: options.window,
    scope: options.scope ? { frameId: options.scope.frameId, backendNodeId: options.scope.backendNodeId } : undefined,
    budget: ctx.session.config.budget,
  });
  for (const secret of observation.secrets) rememberSecret(tab.secrets, secret);
  if (!options.scope && (options.mode ?? 'all') === 'all') {
    tab.last = {
      observation,
      actionSeq: tab.actionSeq,
      at: Date.now(),
      loaders: capture.frames.map(f => [f.frameId, f.loaderId] as [string, string]),
    };
  }
  return observation;
}

const formNoted = new WeakMap<object, string>();

/** The last full observation if it may be reused, else a new one. */
export async function recentObservation(ctx: ToolContext): Promise<Observation> {
  const tab = ctx.tab();
  const last = tab.last;
  if (last && last.actionSeq === tab.actionSeq && Date.now() - last.at < REUSE_MS && tab.attachment) {
    // Reuse only if no frame has loaded a new document since (a reload by the page or the user is not an action).
    const frames = await tab.attachment.topology.frames();
    const loaders = new Map(frames.map(f => [f.frameId, f.loaderId]));
    if (last.loaders.every(([frameId, loaderId]) => loaders.get(frameId) === loaderId)) return last.observation;
  }
  return observeTab(ctx);
}

export async function snapshot(
  ctx: ToolContext,
  args: SnapshotArgs,
  as: 'full' | 'diff' = 'full',
): Promise<ToolOutcome<SnapshotData>> {
  const tab = ctx.tab();
  let scope: { frameId: string; backendNodeId: number } | undefined;
  if (args.scope && isRef(args.scope)) scope = lookupRef(ctx.controller.registry, ctx.session.known, args.scope, tab.tabId);
  else if (args.scope) {
    // `dialog "Link WhatsApp"`: the subtree of the one container with that role and name, without a snapshot first to find its ref.
    const whole = await observeTab(ctx, { mode: 'all' });
    const node = findContainer(whole.tree, args.scope, true);
    scope = { frameId: node.frameId, backendNodeId: node.backendNodeId! };
  }
  const observation = await observeTab(ctx, { mode: args.mode, scope, window: args.window });
  const previous = ctx.session.seen.get(tab.tabId);
  if (scope) ctx.session.known.add(tab.tabId, shownOf(observation, observation.refs));
  // A full outline, or a diff against it, leaves the known set equal to the fresh outline's refs: refs added by a
  // diff are accepted, refs it removed are not.
  else ctx.session.known.replace(tab.tabId, shownOf(observation, observation.refs));
  tab.rev++;
  ctx.controller.writeFence.observed(tab.tabId);
  const notices = [...observation.notices];
  // A dense page gets a map of its regions so the next call can be scoped to one of them (see perception/regions.ts).
  if (!scope) notices.push(...regionsNote(observation.tree, observation.refs.length));
  // Said once per address: a page with many fields is read with form_model and filled with one fill_form.
  if (!scope && formNoted.get(tab) !== observation.url) {
    const note = formNote(fieldCount(observation.tree));
    if (note.length) { notices.push(...note); formNoted.set(tab, observation.url); }
  }
  const snapshotText = `${observation.header}\n${observation.body}`;
  const lines = snapshotText.split('\n');
  const data: SnapshotData = {
    status: observation.status,
    refs: observation.refs.length,
    frames: observation.frames,
    notices,
    captureMs: observation.captureMs,
  };
  const page = { tabId: tab.tabId, url: observation.url, title: observation.title, rev: tab.rev };
  if (!scope) ctx.session.seen.set(tab.tabId, { rev: tab.rev, lines });
  if (as === 'diff' && !scope && previous) {
    const ops = diffLines(previous.lines, lines);
    const changedLines = ops ? ops.filter(o => o.op !== 'keep').length : Infinity;
    // A diff larger than half the outline is no saving: the full outline is returned instead.
    if (ops && changedLines <= Math.max(10, lines.length / 2)) {
      const diff = renderDiff(ops, previous.rev);
      return {
        page: { ...page, changed: 'diff', snapshot: diff.text, diff: { since: previous.rev, ops: compactOps(ops) } },
        data: {
          ...data,
          diff: { since: previous.rev, ops: compactOps(ops), added: diff.added, removed: diff.removed },
        },
        lines: [
          `diff · tab ${tab.tabId} · rev ${previous.rev} → ${tab.rev} · +${diff.added.length} −${diff.removed.length} ~${diff.changed} refs`,
        ],
        pageText: diff.text,
        notices,
      };
    }
    notices.push('The changes are larger than half the outline; the full outline is returned.');
  } else if (as === 'diff' && !scope) {
    notices.push('No earlier outline of this tab was seen; the full outline is returned.');
  }
  return {
    page: { ...page, changed: 'full', snapshot: snapshotText },
    data,
    lines: [`snapshot · tab ${tab.tabId} · rev ${tab.rev} · ${observation.refs.length} refs`],
    pageText: snapshotText,
    notices: notices.filter(Boolean),
  };
}

function findNode(nodes: ONode[], frameId: string, backendNodeId: number): ONode | undefined {
  for (const n of nodes) {
    if (n.frameId === frameId && n.backendNodeId === backendNodeId) return n;
    const inner = findNode(n.children, frameId, backendNodeId);
    if (inner) return inner;
  }
  return undefined;
}

function actionableNodes(nodes: ONode[], out: ONode[] = []): ONode[] {
  for (const n of nodes) {
    if (n.ref) out.push(n);
    actionableNodes(n.children, out);
  }
  return out;
}

/** Every node of the outline that is not a control (headings, text, images, regions), in document order. */
function passiveNodes(nodes: ONode[], out: ONode[] = []): ONode[] {
  for (const n of nodes) {
    if (!n.ref && n.name) out.push(n);
    passiveNodes(n.children, out);
  }
  return out;
}

/**
 * The elements a CSS selector or an XPath names in the top document, as backend node ids, so the controls among them can be given refs. Acting still goes through a ref and
 * its guards: a query finds, it never acts. Idea: the XPath and CSS locators of Ui.Vision RPA (AGPL, idea only), written fresh.
 */
async function elementsByQuery(ctx: ToolContext, query: { xpath?: string; css?: string }): Promise<{ ids: Set<number>; count: number }> {
  const { cdp } = await ctx.attach();
  const expression = query.xpath
    ? `(() => { const r = document.evaluate(${JSON.stringify(query.xpath)}, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null); const out = []; for (let i = 0; i < r.snapshotLength && out.length < 200; i++) { const n = r.snapshotItem(i); out.push(n && n.nodeType === 1 ? n : n && n.parentElement); } return out.filter(Boolean); })()`
    : `Array.from(document.querySelectorAll(${JSON.stringify(query.css)})).slice(0, 200)`;
  const evaluated = await cdp.send<{ result?: { objectId?: string }; exceptionDetails?: { exception?: { description?: string } } }>(undefined, 'Runtime.evaluate', { expression });
  if (evaluated.exceptionDetails || !evaluated.result?.objectId) {
    const why = (evaluated.exceptionDetails?.exception?.description ?? 'the query could not be run').split('\n')[0]!.slice(0, 160);
    throw new LayerError('INVALID_ARGUMENT', `The ${query.xpath ? 'XPath' : 'CSS selector'} is not valid: ${why}`);
  }
  const props = await cdp.send<{ result: Array<{ name: string; value?: { objectId?: string } }> }>(undefined, 'Runtime.getProperties', { objectId: evaluated.result.objectId, ownProperties: true });
  const ids = new Set<number>();
  let count = 0;
  for (const p of props.result) {
    if (!/^\d+$/.test(p.name) || !p.value?.objectId) continue;
    count++;
    try {
      const described = await cdp.send<{ node: { backendNodeId: number } }>(undefined, 'DOM.describeNode', { objectId: p.value.objectId });
      ids.add(described.node.backendNodeId);
    } catch {
      /* an element that left the page meanwhile */
    }
  }
  return { ids, count };
}

/** The words of the nth node with this role and name, ref or not; undefined when there is none. */
export function containerText(roots: ONode[], target: { role: string; name?: string; nth?: number }): string | undefined {
  const role = target.role.toLowerCase();
  const name = target.name === undefined ? undefined : cleanText(target.name);
  const found: ONode[] = [];
  const find = (n: ONode) => {
    if (!n.ref && (n.role.toLowerCase() === role || n.rawRole.toLowerCase() === role) && (name === undefined || n.name === name)) found.push(n);
    n.children.forEach(find);
  };
  roots.forEach(find);
  const node = found[target.nth ?? 0];
  if (!node) return undefined;
  const words: string[] = [];
  const read = (n: ONode) => {
    if (!n.children.length) words.push(n.name);
    n.children.forEach(read);
  };
  read(node);
  return cleanText(words.join(' '));
}

export async function find(ctx: ToolContext, args: FindArgs): Promise<ToolOutcome<FindMatch[]>> {
  if (!args.role && !args.name && !args.text && !args.xpath && !args.css) {
    throw new LayerError('INVALID_ARGUMENT', 'find needs at least one of role, name, text, xpath or css');
  }
  const tab = ctx.tab();
  const observation = await recentObservation(ctx);
  let roots = observation.tree;
  if (args.within) {
    const within = lookupRef(ctx.controller.registry, ctx.session.known, args.within, tab.tabId);
    const node = findNode(roots, within.frameId, within.backendNodeId);
    if (!node) throw new LayerError('NODE_DETACHED', `Ref ${args.within} is no longer in the page`);
    roots = node.children;
  }
  const role = args.role?.toLowerCase();
  const name = args.name ? cleanText(args.name).toLowerCase() : undefined;
  const text = args.text ? cleanText(args.text).toLowerCase() : undefined;
  const byQuery = args.xpath || args.css ? await elementsByQuery(ctx, args.xpath ? { xpath: args.xpath } : { css: args.css! }) : undefined;
  const matches = actionableNodes(roots).filter(
    n =>
      (!byQuery || (n.backendNodeId !== undefined && byQuery.ids.has(n.backendNodeId))) &&
      (!role || n.role.toLowerCase() === role || n.rawRole.toLowerCase() === role) &&
      (!name || n.name.toLowerCase().includes(name)) &&
      (!text || n.name.toLowerCase().includes(text) || (!n.masked && (n.value ?? '').toLowerCase().includes(text))),
  );
  const limit = args.limit ?? 20;
  const shown = matches.slice(0, limit);
  // The baseline is what this observation shows, even when it is a reused one.
  ctx.session.known.add(
    tab.tabId,
    shownOf(
      observation,
      shown.map(n => n.ref!),
    ),
  );
  const data = shown.map(n => ({ ref: n.ref!, line: renderLine(n), tabId: tab.tabId }));
  // Nothing that can be acted on matches: say what the page DOES show that matches (a heading, a paragraph, a picture), so "0 matches" is not read as "not on the
  // page". These lines carry no ref: they are not controls; act on the nearest control, or read them.
  const passive = matches.length
    ? []
    : passiveNodes(roots)
        .filter(n => (!role || n.role.toLowerCase() === role || n.rawRole.toLowerCase() === role) && (!name || n.name.toLowerCase().includes(name)) && (!text || n.name.toLowerCase().includes(text)))
        .slice(0, 10);
  const notices =
    matches.length > limit ? [`… ${matches.length - limit} more matches; raise limit or narrow the query.`] : [];
  // A list, table or region is not a control, so it is never a match: when one was asked for by its role, give its words rather than "0 matches".
  const container = !matches.length && !passive.length && role && !text ? containerText(observation.tree, { role, ...(args.name ? { name: args.name } : {}) }) : undefined;
  if (container !== undefined) notices.push(`The ${role}${args.name ? ` «${args.name}»` : ''} is on the page. It is not a control, so it has no ref; it reads: ${container.slice(0, 2000) || '(nothing yet)'}`);
  if (byQuery && !matches.length) {
    notices.push(`The query matched ${byQuery.count} element${byQuery.count === 1 ? '' : 's'} in the top document${byQuery.count ? ', but none is a control with a ref (a wrapper, a text node or a hidden element): query the button, link or field itself, or find by name' : ''}.`);
  }
  if (passive.length) notices.push(`No control matches, but the page shows ${passive.length} matching item${passive.length === 1 ? '' : 's'} that ${passive.length === 1 ? 'is' : 'are'} not a control (listed without a ref): ${passive.length === 1 ? 'it is' : 'they are'} content, not something to click.`);
  return {
    data,
    lines: [`find · tab ${tab.tabId} · ${matches.length} match${matches.length === 1 ? '' : 'es'}`],
    pageText: data.length ? data.map(d => d.line).join('\n') : passive.length ? passive.map(n => renderLine(n)).join('\n') : undefined,
    notices,
  };
}

/** The words inside the page's closed <details> sections, which are not in the outline. */
const COLLAPSED = `Array.from(document.querySelectorAll('details:not([open])'), d => Array.from(d.childNodes).filter(n => n.nodeName !== 'SUMMARY').map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim() && ((d.querySelector('summary')?.textContent || 'Section').replace(/\\s+/g, ' ').trim() + ': ' + Array.from(d.childNodes).filter(n => n.nodeName !== 'SUMMARY').map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim())).filter(Boolean).join('\\n').slice(0, 30000)`;

async function collapsedText(ctx: ToolContext): Promise<string> {
  const { cdp } = await ctx.attach();
  const res = await cdp.send<{ result?: { value?: unknown } }>(undefined, 'Runtime.evaluate', { expression: COLLAPSED, returnByValue: true }).catch(() => undefined);
  const text = res?.result?.value;
  return typeof text === 'string' && text ? `\n\nSections closed on screen:\n${text}` : '';
}

export async function read(
  ctx: ToolContext,
  args: ReadArgs,
): Promise<ToolOutcome<{ content: string; offset: number; remaining: number }>> {
  const tab = ctx.tab();
  const observation = await recentObservation(ctx);
  let roots = observation.tree;
  if (args.ref) {
    const record = lookupRef(ctx.controller.registry, ctx.session.known, args.ref, tab.tabId);
    const node = findNode(roots, record.frameId, record.backendNodeId);
    if (!node) throw new LayerError('NODE_DETACHED', `Ref ${args.ref} is no longer in the page`);
    roots = [node];
  }
  if (args.styles && args.ref) {
    const record = lookupRef(ctx.controller.registry, ctx.session.known, args.ref, tab.tabId);
    const attachment = await ctx.attach();
    const frame = (await attachment.topology.frames()).find(f => f.frameId === record.frameId);
    if (!frame) throw new LayerError('FRAME_DETACHED', `The frame of ${args.ref} is gone`);
    const objectId = await tab.probe!.resolve(frame, record.backendNodeId);
    const lines = await tab.probe!.call<string[]>(frame, objectId, 'styles');
    return { data: { content: lines.join('\n'), offset: 0, remaining: 0 }, lines: [`read · ${args.ref} · computed styles`], pageText: lines.join('\n'), notices: [] };
  }
  let content: string;
  if (args.format === 'links') {
    const { cdp } = await ctx.attach();
    const res = await cdp.send<{ result?: { value?: Array<[string, string]> } }>(undefined, 'Runtime.evaluate', {
      expression: "Array.from(document.querySelectorAll('a[href]')).map(a => [a.innerText || a.getAttribute('aria-label') || a.title || (a.querySelector('img') && a.querySelector('img').alt) || '', a.href]).slice(0, 2000)",
      returnByValue: true,
    });
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const [text, href] of res.result?.value ?? []) {
      const line = linkLine(String(text), String(href));
      if (line && !seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
    }
    content = lines.length ? `${lines.length} links on this page:\n${lines.join('\n')}` : 'This page has no links with an address.';
  } else if (args.format === 'images') {
    const { cdp } = await ctx.attach();
    const res = await cdp.send<{ result?: { value?: unknown }; exceptionDetails?: { text?: string } }>(undefined, 'Runtime.evaluate', { expression: imagesExpression(), returnByValue: true });
    const value = res.result?.value;
    if (!value || typeof value !== 'object') throw new LayerError('INTERNAL', `The page did not return its images${res.exceptionDetails?.text ? ` (${res.exceptionDetails.text})` : ''}.`);
    content = formatImages(value as RawImages);
  } else if (args.format === 'article' || args.format === 'data') {
    const { cdp } = await ctx.attach();
    const res = await cdp.send<{ result?: { value?: unknown }; exceptionDetails?: { text?: string } }>(undefined, 'Runtime.evaluate', {
      expression: args.format === 'article' ? articleExpression() : pageDataExpression(),
      returnByValue: true,
    });
    const value = res.result?.value;
    if (!value || typeof value !== 'object') {
      throw new LayerError('INTERNAL', `The page did not return its ${args.format}${res.exceptionDetails?.text ? ` (${res.exceptionDetails.text})` : ''}.`);
    }
    if (args.format === 'data') content = formatPageData(value as RawPageData);
    else {
      const article = formatArticle(value as RawArticle, observation.title);
      content = article.usable ? article.text : `${article.text}

${renderContent(roots, 'markdown')}`;
    }
  } else if (args.format === 'html') {
    const { cdp } = await ctx.attach();
    let objectId: string | undefined;
    if (args.ref) {
      const record = lookupRef(ctx.controller.registry, ctx.session.known, args.ref, tab.tabId);
      const frame = (await (await ctx.attach()).topology.frames()).find(f => f.frameId === record.frameId);
      if (!frame) throw new LayerError('FRAME_DETACHED', `The frame of ${args.ref} is gone`);
      objectId = await tab.probe!.resolve(frame, record.backendNodeId);
    }
    const res = objectId
      ? await cdp.send<{ result?: { value?: string } }>(undefined, 'Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { return this.outerHTML; }', returnByValue: true })
      : await cdp.send<{ result?: { value?: string } }>(undefined, 'Runtime.evaluate', { expression: 'document.documentElement.outerHTML', returnByValue: true });
    content = cleanSource(String(res.result?.value ?? ''));
  } else content = renderContent(roots, args.format ?? 'markdown');
  // A closed section is not on screen, so the outline leaves it out; a person who says to read the page means it too.
  if (!args.ref && (args.format === undefined || args.format === 'markdown' || args.format === 'article')) content += await collapsedText(ctx);
  if (args.match) {
    const g = grepContent(content, args.match, args.context ?? 2);
    return { data: { content: g.text, offset: 0, remaining: 0 }, lines: [`read · tab ${tab.tabId} · ${quote(observation.title)} · ${g.matches} matching lines of ${g.lines}`], pageText: g.text, notices: [] };
  }
  const offset = args.offset ?? 0;
  const { text, remaining } = sliceContent(content, offset, args.maxChars ?? 20_000);
  const notices = remaining ? [`… ${remaining} more characters; continue with offset ${offset + text.length}.`] : [];
  return {
    data: { content: text, offset, remaining },
    lines: [`read · tab ${tab.tabId} · ${quote(observation.title)} · ${text.length} characters`],
    pageText: text,
    notices,
  };
}

export async function screenshot(ctx: ToolContext, args: ScreenshotArgs): Promise<ToolOutcome<ScreenshotData>> {
  const attachment = await ctx.attach();
  const tab = ctx.tab();
  const { cdp } = attachment;
  if (args.width) {
    // The page laid out as a screen of that width would show it, then put back.
    const { width, ...rest } = args;
    const phone = width <= 500;
    await cdp.send(undefined, 'Emulation.setDeviceMetricsOverride', { width, height: phone ? 844 : width <= 1024 ? 1180 : 900, deviceScaleFactor: 1, mobile: phone });
    try {
      await new Promise(resolve => setTimeout(resolve, 500));
      tab.last = undefined;
      return await screenshot(ctx, rest);
    } finally {
      await cdp.send(undefined, 'Emulation.clearDeviceMetricsOverride').catch(() => undefined);
      tab.last = undefined;
    }
  }
  const frames = await attachment.topology.frames();
  const scroll = await scrollOffset(cdp, undefined);
  if (args.tooltips) {
    // A tooltip sheet: hover each icon of a strip, crop the icon with the tooltip it shows, stack the crops into one picture.
    const vp0 = await tab.probe!.callGlobal<{ width: number; height: number }>(frames[0], 'viewport');
    const [tx0, ty0, tx1, ty1] = args.tooltips;
    const a = { x: tx0 * vp0.width, y: ty0 * vp0.height };
    const b = { x: tx1 * vp0.width, y: ty1 * vp0.height };
    const count = Math.min(30, Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 28) + 1));
    const crops: string[] = [];
    const captions: string[] = [];
    for (let i = 0; i < count; i++) {
      checkCancelled(ctx);
      const f = i / (count - 1);
      const p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      await dispatchHover(ctx, p);
      await new Promise(resolve => setTimeout(resolve, 600));
      const crop = await attachment.page.screenshot({ clip: { x: Math.max(0, p.x - 14) + scroll.x, y: Math.max(0, p.y - 14) + scroll.y, width: 300, height: 64 } });
      crops.push(crop.base64);
      captions.push(i + 1 + ': [' + (p.x / vp0.width).toFixed(3) + ', ' + (p.y / vp0.height).toFixed(3) + ']');
    }
    await dispatchHover(ctx, { x: Math.min(vp0.width - 2, a.x + 400), y: Math.max(2, a.y - 5) }).catch(() => undefined);
    const sheet = await drawContactSheet(crops, captions, 64);
    return {
      data: { mimeType: 'image/png', base64: sheet.base64, width: sheet.width, height: sheet.height, scale: 1, origin: { x: 0, y: 0 } },
      lines: ['tooltip sheet · ' + count + ' rows: each row is one icon of the strip with the tooltip it showed (name, shortcut key in brackets); the yellow text on the left is the place of that icon as [x, y] fractions: click it with canvas at, or press its key'],
    };
  }
  let clip: { x: number; y: number; width: number; height: number } | undefined;
  let origin = { x: scroll.x, y: scroll.y };
  // What the window looked like when this picture was taken, so a place read off it can be refused after a scroll or resize (shot-view.ts).
  if (!args.ref) {
    const vp = await tab.probe!.callGlobal<{ width: number; height: number }>(frames[0], 'viewport').catch(() => undefined);
    if (vp?.width && vp?.height) noteShotView(tab, { sx: scroll.x, sy: scroll.y, w: vp.width, h: vp.height });
  }
  if (args.ref) {
    const record = lookupRef(ctx.controller.registry, ctx.session.known, args.ref, tab.tabId);
    const frame = frames.find(f => f.frameId === record.frameId);
    if (!frame) throw new LayerError('FRAME_DETACHED', `The frame of ${args.ref} is gone`);
    const quad = await topLevelQuad(cdp, frames, frame, record.backendNodeId, root =>
      tab.probe!.callGlobal(root, 'viewport'),
    );
    if (!quad) throw new LayerError('NOT_VISIBLE', `${args.ref} has no box to capture`);
    const b = quadBounds(quad);
    // Page.captureScreenshot clips in document coordinates; quads are viewport coordinates.
    clip = { x: b.x + scroll.x, y: b.y + scroll.y, width: Math.max(1, b.width), height: Math.max(1, b.height) };
    origin = { x: clip.x, y: clip.y };
  } else if (args.region) {
    const [rx0, ry0, rx1, ry1] = args.region;
    if (!(rx1 > rx0 && ry1 > ry0)) throw new LayerError('INVALID_ARGUMENT', 'region is [x0, y0, x1, y1] with x1 > x0 and y1 > y0');
    const vp = await tab.probe!.callGlobal<{ width: number; height: number }>(frames[0], 'viewport');
    clip = { x: rx0 * vp.width + scroll.x, y: ry0 * vp.height + scroll.y, width: Math.max(1, (rx1 - rx0) * vp.width), height: Math.max(1, (ry1 - ry0) * vp.height) };
    origin = { x: clip.x, y: clip.y };
  } else if (args.fullPage) {
    origin = { x: 0, y: 0 };
  }
  // The outline says which field values are masked; the image hides the same ones.
  const observation = await recentObservation(ctx);
  // An enlarged region gives small painted labels enough pixels to be read and aimed at (at most 1600 px wide).
  const zoom = args.region && clip ? Math.max(1, Math.min(4, 1600 / clip.width)) : 1;
  // A full-page picture of a page that loads as it scrolls would show blank images and missing rows: scroll through once first (bounded).
  if (args.fullPage && !args.ref && !args.region) await tab.probe!.callGlobal(frames[0], 'settleForCapture').catch(() => undefined);
  const shot = await attachment.page.screenshot({ fullPage: !args.ref && !args.region && args.fullPage, clip, ...(zoom > 1 ? { scale: zoom } : {}) });
  // A clipped image is as wide as its clip. A viewport image is as wide as the viewport with its scrollbar, which
  // the layout viewport of Page.getLayoutMetrics leaves out, so that width is read in the page (the probe).
  let cssWidth = clip?.width;
  if (cssWidth === undefined) {
    cssWidth = args.fullPage
      ? (await cdp.send<{ cssContentSize: { width: number } }>(undefined, 'Page.getLayoutMetrics')).cssContentSize.width
      : (await tab.probe!.callGlobal<{ width: number }>(frames[0], 'viewport')).width;
  }
  const scale = shot.width / Math.max(1, cssWidth);
  let base64 = shot.base64;
  try {
    const hidden = [...hiddenNodes(observation.tree), ...observation.unplaced];
    base64 = await blankBoxes(base64, await boxesOf(ctx, hidden, frames, origin, true), scale);
  } catch (error) {
    // The next screenshot captures afresh rather than reuse an observation the page has moved on from.
    tab.last = undefined;
    throw new LayerError(
      'CAPTURE_FAILED',
      `The screenshot could not be returned with its sensitive values masked: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let labelled = 0;
  let markCount = 0;
  let markBoxes: Array<{ n: number; box: [number, number, number, number]; color?: string }> | undefined;
  let swatchLine = '';
  if (args.marks && !args.ref && !args.fullPage) {
    // Number what the picture shows. The picture is taken before the grid so the lines do not become marks; the marks' centres are remembered as
    // whole-page fractions for `canvas mark N`.
    const found = await drawMarks(base64, scale);
    base64 = found.image;
    markCount = found.marks.length;
    markBoxes = found.marks.map(m => ({ n: m.n, box: [m.x / found.width, m.y / found.height, (m.x + m.w) / found.width, (m.y + m.h) / found.height] as [number, number, number, number], ...(m.color ? { color: m.color } : {}) }));
    swatchLine = found.marks.filter(m => m.color).map(m => `${m.n}=${m.color}`).join(' ');
    const url = (await ctx.controller.host.tabs.get(tab.tabId))?.url ?? '';
    rememberMarks(tab, url, found.marks, found.width, found.height, args.region ?? [0, 0, 1, 1]);
  }
  // grid: false keeps the picture clean for text recognition (parse_screen): a drawn grid and its fraction labels cut through small words and are read as text themselves.
  if ((args.grid !== false || args.mark) && (args.grid || args.region || args.mark)) base64 = await drawGrid(base64, args.region ?? [0, 0, 1, 1], args.mark);
  if (args.labels) {
    // Only what the image shows is presented: a ref outside a cropped image keeps the baseline it had.
    const image = clip ?? { width: shot.width / scale, height: shot.height / scale };
    const boxes = presentedBoxes(await boxesOf(ctx, observation.entries.slice(0, 300), frames, origin), image);
    labelled = boxes.length;
    base64 = await drawLabels(base64, boxes, scale);
    ctx.session.known.add(
      tab.tabId,
      shownOf(
        observation,
        boxes.map(b => b.ref),
      ),
    );
  }
  // The same picture again costs tokens and says nothing new (agent-browser's --if-changed, Apache-2.0): with ifChanged it is answered in words.
  rememberShot(tab, shot.width, shot.height, args.region ?? [0, 0, 1, 1]);
  const fingerprint = pictureFingerprint(base64);
  const same = lastPicture.get(tab.tabId) === fingerprint;
  lastPicture.set(tab.tabId, fingerprint);
  if (args.ifChanged && same) {
    return { data: { mimeType: 'image/png', base64: '', width: shot.width, height: shot.height, scale, origin, unchanged: true }, lines: [`screenshot · tab ${tab.tabId} · unchanged since the last screenshot: no new image`] };
  }
  // What the page painted in this view, word for word: the model aims at a label instead of reading it off the picture.
  let painted: string | undefined;
  if (!args.ref && !args.fullPage) painted = paintedLine(await readPaintedTexts(cdp), args.region ?? [0, 0, 1, 1]);
  return {
    data: { mimeType: 'image/png', base64, width: shot.width, height: shot.height, scale, origin, ...(markBoxes ? { marks: markBoxes } : {}) },
    ...(painted ? { notices: [painted] } : {}),
    lines: [
      `screenshot · tab ${tab.tabId} · ${shot.width}×${shot.height} px · scale ${scale.toFixed(2)}${args.labels ? ` · ${labelled} labels` : ''}${args.marks ? ` · ${markCount} marks numbered (use canvas mark N)` : ''}${args.region ? ` · region [${args.region.map(n => n.toFixed(3)).join(', ')}] enlarged ${zoom.toFixed(1)}x, ruler labelled in pixels of this picture (px)` : args.grid ? ' · pixel ruler drawn (labels are px of this picture)' : ''}`,
      ...(swatchLine ? [`colour chips by mark (pick one by its colour): ${swatchLine}`] : []),
    ],
  };
}

const lastPicture = new Map<number, string>();
/** A cheap fingerprint of an image: its length and a sample of its bytes (the same picture gives the same value; a changed page almost never does). */
export function pictureFingerprint(base64: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(base64.length / 4096));
  for (let i = 0; i < base64.length; i += step) h = Math.imul(h ^ base64.charCodeAt(i), 16777619) >>> 0;
  return `${base64.length}:${h}`;
}

/** Nodes a screenshot paints over: masked values and options, and frames whose content was not captured or placed. */
function hiddenNodes(roots: ONode[]): Array<{ frameId: string; backendNodeId: number }> {
  const out: Array<{ frameId: string; backendNodeId: number }> = [];
  const walk = (n: ONode) => {
    if ((n.masked || n.unseen) && n.backendNodeId !== undefined)
      out.push({ frameId: n.frameId, backendNodeId: n.backendNodeId });
    n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

/**
 * The boxes of the given nodes in CSS pixels relative to the image's top-left. With `required` (the nodes a
 * screenshot paints over), a node without a box must still be in its document, where it is not shown; one that has
 * left it was re-rendered after the capture, and its replacement may show the value, so the image fails.
 */
async function boxesOf<T extends { frameId: string; backendNodeId: number; ref?: string }>(
  ctx: ToolContext,
  nodes: T[],
  frames: FrameRecord[],
  origin: { x: number; y: number },
  required = false,
): Promise<Array<{ ref: string; x: number; y: number; width: number; height: number }>> {
  const attachment = await ctx.attach();
  const scroll = await scrollOffset(attachment.cdp, undefined);
  const boxes = await Promise.all(
    nodes.map(async e => {
      const frame = frames.find(f => f.frameId === e.frameId);
      if (!frame) return null;
      const quad = await topLevelQuad(attachment.cdp, frames, frame, e.backendNodeId, root =>
        ctx.tab().probe!.callGlobal(root, 'viewport'),
      ).catch(() => null);
      if (!quad && required && !(await inDocument(ctx, frame, e.backendNodeId))) {
        throw new Error('a masked element left the page after the capture; take the screenshot again');
      }
      if (!quad) return null;
      const b = quadBounds(quad);
      return {
        ref: e.ref ?? '',
        x: b.x + scroll.x - origin.x,
        y: b.y + scroll.y - origin.y,
        width: b.width,
        height: b.height,
      };
    }),
  );
  return boxes.filter((b): b is NonNullable<typeof b> => b !== null && b.width > 0 && b.height > 0);
}

/** Whether a node is still in its frame's document (read in the probe's world, which the page cannot change). */
async function inDocument(ctx: ToolContext, frame: FrameRecord, backendNodeId: number): Promise<boolean> {
  const probe = ctx.tab().probe;
  if (!probe) return false;
  let objectId: string;
  try {
    objectId = await probe.resolve(frame, backendNodeId);
  } catch {
    return false;
  }
  try {
    const { result } = await (
      await ctx.attach()
    ).cdp.send<{ result: { value?: unknown } }>(frame.sessionId, 'Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: 'function () { return this.isConnected; }',
      returnByValue: true,
    });
    return result.value === true;
  } catch {
    return false;
  } finally {
    await probe.release(frame, objectId);
  }
}
