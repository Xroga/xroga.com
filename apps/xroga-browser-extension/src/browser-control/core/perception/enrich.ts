// Joins tier 2 into one frame's outline: nodes found only by layout signals are spliced in under their nearest
// accessibility ancestor, with a role from the tag and a name from their text; a pointer-styled child inside an
// actionable ancestor is dropped unless it is a form control; a native checkbox or radio that is not rendered is
// promoted onto its visible label.
import type { LayoutDocument, LayoutNode } from './layout';
import { isNativeControl, isRendered, labelsOf, layoutHint, layoutRole, layoutSignal, nameSources } from './layout';
import type { ONode } from './outline';

export interface EnrichStats {
  added: number;
  promoted: number;
}

function index(
  nodes: ONode[],
  into: Map<number, ONode>,
  parentOf: Map<ONode, ONode | null>,
  parent: ONode | null,
): void {
  for (const n of nodes) {
    if (n.backendNodeId !== undefined && !into.has(n.backendNodeId)) into.set(n.backendNodeId, n);
    parentOf.set(n, parent);
    index(n.children, into, parentOf, n);
  }
}

/** Whether the layout node `inner` is `outer` or inside it, in the light DOM of one document. */
function within(doc: LayoutDocument, inner: number, outer: number): boolean {
  for (let i = inner; i >= 0; i = doc.byIndex[i]?.parent ?? -1) if (i === outer) return true;
  return false;
}

/** Class names that mean "this element shows a rating, score or level" (checked on elements with no text). */
const STATE_CLASS = /rating|stars?|score|level|grade|rank|progress|status|badge|state|variant|severity|priority/i;
/** The most class-carried values added to one frame, so a page full of styled boxes stays readable. */
const STATE_CLASS_LIMIT = 300;

const NO_VALUE_TYPES =new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image']);

/** A form control whose value the page shows: a text-like input, a textarea or a select. */
function holdsValue(node: LayoutNode): boolean {
  if (node.tag === 'textarea' || node.tag === 'select') return true;
  return node.tag === 'input' && !NO_VALUE_TYPES.has((node.attrs.type ?? '').toLowerCase());
}

/**
 * The exact time an element carries in its markup while it shows only "3d" or "Mar 6": the datetime of <time> and of the relative-time elements sites build
 * themselves, a ts or epoch attribute, or a full date in the title or label of a short text. Undefined when it carries none.
 */
export function exactTime(attrs: Record<string, string>, text: string): string | undefined {
  const at = (raw: string | undefined): number => {
    const v = raw?.trim() ?? '';
    if (/^\d{10}(?:\d{3})?$/.test(v)) return Number(v) * (v.length === 10 ? 1000 : 1);
    return /\b(?:19|20)\d\d\b/.test(v) ? Date.parse(/^\d{4}-\d\d-\d\dT\S+/.exec(v)?.[0] ?? v.replace(/\s+at\s+/i, ' ').replace(/\u202f/g, ' ')) : NaN;
  };
  const short = text.trim().length > 0 && text.trim().length <= 24;
  const t = [attrs.datetime, attrs.ts, attrs['data-utime'], attrs['data-timestamp'], ...(short ? [attrs.title, attrs['aria-label']] : [])].map(at).find(n => n > 0 && n < Date.now() + 366 * 86_400_000);
  return t === undefined ? undefined : new Date(t).toISOString().slice(0, 16).replace('T', ' ');
}

export function enrichFrame(
  roots: ONode[],
  doc: LayoutDocument,
  base: Pick<ONode, 'frameId' | 'sessionId' | 'loaderId'>,
): { roots: ONode[]; stats: EnrichStats } {
  const stats: EnrichStats = { added: 0, promoted: 0 };
  const byBackend = new Map<number, ONode>();
  const parentOf = new Map<ONode, ONode | null>();
  index(roots, byBackend, parentOf, null);
  const top: ONode = {
    kind: 'element',
    rawRole: 'RootWebArea',
    role: 'document',
    name: '',
    states: [],
    actionable: false,
    children: roots,
    ...base,
  };
  for (const r of roots) parentOf.set(r, top);

  // Document order of outline nodes, for placing new nodes among their siblings.
  const orderOf = (n: ONode): number =>
    n.backendNodeId !== undefined ? (doc.byBackendId.get(n.backendNodeId)?.index ?? -1) : -1;

  // Whether an element (or an ancestor) is already actionable: AX refs first, then layout refs as they are added.
  const actionable = new Set<number>();
  for (const [backendId, n] of byBackend)
    if (n.actionable) {
      const node = doc.byBackendId.get(backendId);
      if (node) actionable.add(node.index);
    }
  const insideActionable = (node: LayoutNode): boolean => {
    for (let p = doc.byIndex[node.parent]; p; p = doc.byIndex[p.parent]) if (actionable.has(p.index)) return true;
    return false;
  };
  const nearestOutlineAncestor = (node: LayoutNode): ONode => {
    for (let p = doc.byIndex[node.parent]; p; p = doc.byIndex[p.parent]) {
      const o = byBackend.get(p.backendNodeId);
      if (o && o.kind === 'element') return o;
    }
    return top;
  };

  const splice = (node: LayoutNode, created: ONode) => {
    const parent = nearestOutlineAncestor(node);
    // Outline nodes that are inside the new element in the DOM move under it.
    const moved: ONode[] = [];
    const kept: ONode[] = [];
    for (const child of parent.children) {
      const childNode = child.backendNodeId !== undefined ? doc.byBackendId.get(child.backendNodeId) : undefined;
      (childNode && within(doc, childNode.index, node.index) ? moved : kept).push(child);
    }
    // Text that only repeats the new node's name is dropped, as for nodes from the accessibility tree.
    const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();
    // A paragraph printed as one text line that contains the new node: drop it when it only repeats the name.
    for (let i = kept.length - 1; i >= 0; i--) {
      const c = kept[i];
      const cNode =
        c.kind === 'text' && c.backendNodeId !== undefined ? doc.byBackendId.get(c.backendNodeId) : undefined;
      if (
        cNode &&
        cNode.tag !== '#text' &&
        within(doc, node.index, cNode.index) &&
        norm(created.name).includes(norm(c.name))
      ) {
        kept.splice(i, 1);
      }
    }
    created.children = moved.filter(
      c => !(c.kind === 'text' && created.name && norm(created.name).includes(norm(c.name))),
    );
    for (const c of created.children) parentOf.set(c, created);
    const position = node.index;
    const at = kept.findIndex(c => orderOf(c) > position);
    kept.splice(at === -1 ? kept.length : at, 0, created);
    parent.children = kept;
    parentOf.set(created, parent);
    byBackend.set(node.backendNodeId, created);
  };

  // The time an element's markup holds goes to the outline line that shows it: the element itself, its text, or the link around it.
  const TIMED = ['datetime', 'ts', 'data-utime', 'data-timestamp', 'title', 'aria-label'];
  for (const node of doc.byIndex) {
    if (!node || node.tag === '#text' || !TIMED.some(k => node.attrs[k]) || !isRendered(node)) continue;
    const when = exactTime(node.attrs, doc.text(node.index));
    if (!when) continue;
    let shown: ONode | undefined;
    for (let up: LayoutNode | undefined = node, i = 0; up && i < 4; up = doc.byIndex[up.parent] ?? undefined, i++) {
      const line = byBackend.get(up.backendNodeId);
      if (line?.role === 'link' || (i === 0 && line?.name && !line.children.length)) { shown = line; break; }
    }
    // Not in a link: its own first text.
    for (let i = node.index + 1; !shown && i < doc.byIndex.length && i < node.index + 6; i++) {
      const inner = doc.byIndex[i];
      if (inner?.tag !== '#text') continue;
      let p = inner.parent;
      while (p > node.index) p = doc.byIndex[p]?.parent ?? -1;
      if (p === node.index) shown = byBackend.get(inner.backendNodeId);
    }
    if (shown) shown.when ??= when;
  }

  let stateNodes = 0;
  for (const node of doc.byIndex) {
    if (!node || node.tag === '#text') continue;
    // A native checkbox or radio that is not rendered (display: none): promoted onto its visible label.
    if (
      node.tag === 'input' &&
      (node.attrs.type === 'checkbox' || node.attrs.type === 'radio') &&
      !node.bounds &&
      !byBackend.has(node.backendNodeId)
    ) {
      const label = labelsOf(doc, node).find(isRendered);
      if (!label) continue;
      const name = doc.text(label.index);
      const created: ONode = {
        kind: 'element',
        rawRole: node.attrs.type,
        role: node.attrs.type,
        name,
        states: [node.checked ? 'checked' : 'unchecked'],
        actionable: true,
        backendNodeId: node.backendNodeId,
        layout: { tag: node.tag, digest: '', names: nameSources(doc, node) },
        note: 'hidden input, acted on through its label',
        children: [],
        ...base,
      };
      splice(label, created);
      // The label's own outline lines are now this node's name.
      created.children = [];
      actionable.add(node.index);
      actionable.add(label.index);
      stats.promoted++;
      continue;
    }
    // A value the page carries only in a class (a rating drawn with icons: `star-rating Five`) has no text and no
    // accessible name, so the model could not read it. A rendered, textless element whose class names a rating or
    // score is added as plain text with its classes, so "Five" is visible. Nothing here is actionable.
    if (isRendered(node) && !byBackend.has(node.backendNodeId) && !doc.text(node.index) && !node.attrs['aria-label']) {
      const classes = (node.attrs.class ?? '').trim().split(/\s+/).filter(Boolean);
      if (classes.length > 1 && stateNodes < STATE_CLASS_LIMIT && classes.some(c => STATE_CLASS.test(c))) {
        stateNodes++;
        splice(node, {
          kind: 'text',
          rawRole: `layout:${node.tag}`,
          role: 'text',
          name: `[${classes.slice(0, 4).join(' ')}]`,
          states: [],
          actionable: false,
          backendNodeId: node.backendNodeId,
          children: [],
          ...base,
        });
        stats.added++;
        continue;
      }
    }
    const existing = byBackend.get(node.backendNodeId);
    if (existing?.actionable) continue;
    if (!isRendered(node)) continue;
    const parent = doc.byIndex[node.parent];
    const signal = layoutSignal(node, parent);
    if (!signal) continue;
    if (insideActionable(node) && !isNativeControl(node) && !existing?.name) continue;
    const digest = doc.digest(node.index);
    // A field is named by its aria-label, labels or title (the sources revalidation checks), never by what it holds:
    // a textarea's text or a select's options can be secrets.
    const name = holdsValue(node)
      ? node.attrs['aria-label'] ||
        labelsOf(doc, node)
          .map(l => doc.text(l.index))
          .join(' ')
          .trim() ||
        node.attrs.title ||
        ''
      : doc.text(node.index) || node.attrs['aria-label'] || node.attrs.title || '';
    if (existing && existing.kind === 'element') {
      // An outline node without a ref (for example a named group) becomes actionable in place.
      existing.actionable = true;
      existing.layout = { tag: node.tag, digest, names: nameSources(doc, node) };
      if (!existing.name) existing.name = name;
    } else {
      splice(node, {
        kind: 'element',
        rawRole: `layout:${node.tag}`,
        role: layoutRole(node, signal),
        name,
        states: [],
        actionable: true,
        backendNodeId: node.backendNodeId,
        layout: { tag: node.tag, digest, names: nameSources(doc, node) },
        note: name ? undefined : layoutHint(node),
        // Its value is not read (the accessibility tree has no node for it): a screenshot blanks it.
        masked: holdsValue(node) || undefined,
        children: [],
        ...base,
      });
    }
    actionable.add(node.index);
    stats.added++;
  }
  return { roots: top.children, stats };
}
