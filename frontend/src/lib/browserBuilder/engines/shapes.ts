/**
 * Shapes for a design editor: paths whose points can be moved, shapes joined or cut from one another, and boards that
 * become a prototype to click through. Studied in Batch 7 (Penpot); the code is Xroga's own.
 */
import { findLayer, toSvg, walk, type Design, type Layer } from './design';

export interface PathPoint { x: number; y: number; /** Handles, as places on the canvas. */ in?: [number, number]; out?: [number, number] }
export interface PathLine { points: PathPoint[]; closed: boolean }
type Spot = [number, number];
const round = (value: number) => Number(value.toFixed(3)) || 0;

/** Reads the text of an SVG path into points with handles. Arcs and quadratic curves become cubic ones. */
export function readPath(d: string): PathLine[] {
  const parts = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [], out: PathLine[] = [];
  let at = 0, x = 0, y = 0, line: PathLine | undefined, mark = '', cubic: Spot | undefined, quad: Spot | undefined;
  const isMark = (part: string | undefined) => part !== undefined && /^[a-z]$/i.test(part), next = () => { const part = parts[at]; if (part === undefined || isMark(part)) throw new Error('This path is not complete.'); at += 1; return Number(part); };
  const start = () => { if (!line) out.push(line = { points: [{ x, y }], closed: false }); return line; }, curve = (a: Spot, b: Spot, to: Spot) => { const here = start(); here.points.at(-1)!.out = a; here.points.push({ x: to[0], y: to[1], in: b }); [x, y] = to; };
  // The two flags of an arc may be written without a space, as in “a5 5 0 0110 10”.
  const flag = () => { const part = parts[at]; if (part === undefined || !/^[01]/.test(part)) throw new Error('This path is not complete.'); if (part.length > 1) parts[at] = part.slice(1); else at += 1; return part[0] === '1'; };
  while (at < parts.length) {
    if (isMark(parts[at])) { mark = parts[at]!; at += 1; } else if (!mark || /z/i.test(mark)) throw new Error('This path is not complete.');
    const small = mark === mark.toLowerCase(), ox = small ? x : 0, oy = small ? y : 0, kind = mark.toUpperCase(), spot = (): Spot => { const a = next(), b = next(); return [a + ox, b + oy]; };
    if (!'CS'.includes(kind)) cubic = undefined; if (!'QT'.includes(kind)) quad = undefined;
    if (kind === 'M') { [x, y] = spot(); out.push(line = { points: [{ x, y }], closed: false }); mark = small ? 'l' : 'L'; }
    else if (kind === 'L') { const here = start(); [x, y] = spot(); here.points.push({ x, y }); } else if (kind === 'H') { const here = start(); x = next() + ox; here.points.push({ x, y }); } else if (kind === 'V') { const here = start(); y = next() + oy; here.points.push({ x, y }); }
    else if (kind === 'C' || kind === 'S') { const a: Spot = kind === 'C' ? spot() : cubic ? [2 * x - cubic[0], 2 * y - cubic[1]] : [x, y], b = spot(), to = spot(); curve(a, b, to); cubic = b; }
    else if (kind === 'Q' || kind === 'T') { const middle: Spot = kind === 'Q' ? spot() : quad ? [2 * x - quad[0], 2 * y - quad[1]] : [x, y], to = spot(); curve([x + (middle[0] - x) * 2 / 3, y + (middle[1] - y) * 2 / 3], [to[0] + (middle[0] - to[0]) * 2 / 3, to[1] + (middle[1] - to[1]) * 2 / 3], to); quad = middle; }
    else if (kind === 'A') { const rx = Math.abs(next()), ry = Math.abs(next()), turn = next() * Math.PI / 180, large = flag(), sweep = flag(), to = spot(); if (!rx || !ry) { start().points.push({ x: to[0], y: to[1] }); [x, y] = to; } else for (const [a, b, end] of arc([x, y], rx, ry, turn, large, sweep, to)) curve(a, b, end); }
    else if (kind === 'Z') { if (line) { line.closed = true; const first = line.points[0]!, last = line.points.at(-1)!; if (line.points.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) { if (last.in) first.in = last.in; line.points.pop(); } x = first.x; y = first.y; } line = undefined; }
    else throw new Error(`“${mark}” is not a part of a path.`);
  }
  return out.filter((one) => one.points.length > 1);
}
function arc(from: Spot, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, to: Spot): Array<[Spot, Spot, Spot]> {
  const cos = Math.cos(turn), sin = Math.sin(turn), dx = (from[0] - to[0]) / 2, dy = (from[1] - to[1]) / 2, px = cos * dx + sin * dy, py = -sin * dx + cos * dy;
  if (!dx && !dy) return [];
  const grow = Math.sqrt(Math.max(px ** 2 / rx ** 2 + py ** 2 / ry ** 2, 1)); rx *= grow; ry *= grow;
  const pull = (large === sweep ? -1 : 1) * Math.sqrt(Math.max((rx ** 2 * ry ** 2 - rx ** 2 * py ** 2 - ry ** 2 * px ** 2) / (rx ** 2 * py ** 2 + ry ** 2 * px ** 2), 0)), cx = pull * rx * py / ry, cy = -pull * ry * px / rx, mx = cos * cx - sin * cy + (from[0] + to[0]) / 2, my = sin * cx + cos * cy + (from[1] + to[1]) / 2;
  const a = Math.atan2((py - cy) / ry, (px - cx) / rx); let whole = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - a; if (sweep && whole < 0) whole += 2 * Math.PI; if (!sweep && whole > 0) whole -= 2 * Math.PI;
  const count = Math.max(Math.ceil(Math.abs(whole) / (Math.PI / 2) - 1e-9), 1), step = whole / count, reach = 4 / 3 * Math.tan(step / 4), put = (u: number, v: number): Spot => [mx + cos * rx * u - sin * ry * v, my + sin * rx * u + cos * ry * v];
  return Array.from({ length: count }, (_, index) => { const p = a + step * index, q = p + step; return [put(Math.cos(p) - reach * Math.sin(p), Math.sin(p) + reach * Math.cos(p)), put(Math.cos(q) + reach * Math.sin(q), Math.sin(q) - reach * Math.cos(q)), index === count - 1 ? to : put(Math.cos(q), Math.sin(q))]; });
}
export function writePath(lines: readonly PathLine[]): string {
  const n = (...values: number[]) => values.map(round).join(' '), join = (a: PathPoint, b: PathPoint) => (a.out || b.in ? `C${n(...(a.out ?? [a.x, a.y]), ...(b.in ?? [b.x, b.y]), b.x, b.y)}` : `L${n(b.x, b.y)}`);
  return lines.filter((line) => line.points.length > 1).map((line) => { const [first] = line.points as [PathPoint]; return `M${n(first.x, first.y)}${line.points.slice(1).map((point, index) => join(line.points[index]!, point)).join('')}${line.closed ? `${line.points.at(-1)!.out || first.in ? join(line.points.at(-1)!, first) : ''}Z` : ''}`; }).join('');
}
/** Moves a point with its handles, or one handle. With `smooth` the other handle turns along with it. */
export function movePoint(lines: readonly PathLine[], line: number, point: number, to: { x: number; y: number }, what: 'point' | 'in' | 'out' = 'point', smooth = false): PathLine[] {
  return lines.map((one, a) => (a !== line ? one : { ...one, points: one.points.map((old, b) => {
    if (b !== point) return old;
    if (what === 'point') { const dx = to.x - old.x, dy = to.y - old.y; return { x: to.x, y: to.y, ...(old.in ? { in: [old.in[0] + dx, old.in[1] + dy] as Spot } : {}), ...(old.out ? { out: [old.out[0] + dx, old.out[1] + dy] as Spot } : {}) }; }
    const other = what === 'in' ? 'out' : 'in', next: PathPoint = { ...old, [what]: [to.x, to.y] }, opposite = old[other];
    if (smooth && opposite) { const long = Math.hypot(opposite[0] - old.x, opposite[1] - old.y), way = Math.hypot(to.x - old.x, to.y - old.y); if (way) next[other] = [old.x - (to.x - old.x) / way * long, old.y - (to.y - old.y) / way * long]; }
    return next;
  }) }));
}
/** Adds a point on the piece after `point` without changing its look, at a share of 0 to 1. */
export function addPoint(lines: readonly PathLine[], line: number, point: number, share = 0.5): PathLine[] {
  return lines.map((one, index) => {
    const a = one.points[point], b = one.points[point + 1] ?? (one.closed ? one.points[0] : undefined);
    if (index !== line || !a || !b) return one;
    const mix = (p: Spot, q: Spot): Spot => [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share], points = one.points.map((old) => ({ ...old }));
    if (!a.out && !b.in) { const [x, y] = mix([a.x, a.y], [b.x, b.y]); points.splice(point + 1, 0, { x, y }); return { ...one, points }; }
    const p1 = a.out ?? [a.x, a.y], p2 = b.in ?? [b.x, b.y], q0 = mix([a.x, a.y], p1), q1 = mix(p1, p2), q2 = mix(p2, [b.x, b.y]), r0 = mix(q0, q1), r1 = mix(q1, q2), [x, y] = mix(r0, r1);
    points[point]!.out = q0; points[(point + 1) % points.length]!.in = q2; points.splice(point + 1, 0, { x, y, in: r0, out: r1 });
    return { ...one, points };
  });
}
export const removePoint = (lines: readonly PathLine[], line: number, point: number): PathLine[] => lines.map((one, index) => (index === line ? { ...one, points: one.points.filter((_, at) => at !== point) } : one)).filter((one) => one.points.length > 1);

/** The outline of a layer as a path, in the measures of the layer itself. */
export function layerPath(layer: Layer): string {
  const { w, h } = layer;
  if (layer.kind === 'path') return layer.d ?? '';
  if (layer.kind === 'ellipse') return `M0 ${h / 2}A${w / 2} ${h / 2} 0 0 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 0 1 0 ${h / 2}Z`;
  const r = Math.min(Number(layer.radius ?? 0) || 0, w / 2, h / 2);
  return r ? `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : `M0 0H${w}V${h}H0Z`;
}
/** A path as straight pieces, close enough that the eye sees the curve. */
export function flattenPath(lines: readonly PathLine[], close = 0.1): Spot[][] {
  return lines.map((line) => { const out: Spot[] = [], points = line.closed ? [...line.points, line.points[0]!] : line.points; points.forEach((b, index) => { const a = points[index - 1]; if (!a) { out.push([b.x, b.y]); return; } if (!a.out && !b.in) { out.push([b.x, b.y]); return; } const p1 = a.out ?? [a.x, a.y], p2 = b.in ?? [b.x, b.y], bend = Math.max(Math.hypot(a.x - 2 * p1[0] + p2[0], a.y - 2 * p1[1] + p2[1]), Math.hypot(p1[0] - 2 * p2[0] + b.x, p1[1] - 2 * p2[1] + b.y)), count = Math.min(Math.max(Math.ceil(Math.sqrt(0.75 * bend / close)), 1), 64); for (let step = 1; step <= count; step += 1) { const t = step / count, u = 1 - t; out.push([u ** 3 * a.x + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * b.x, u ** 3 * a.y + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * b.y]); } }); if (line.closed) out.pop(); return out; });
}
/**
 * Joins two shapes: both together, only what they share, the first without the second, or all but what they share.
 * Curves come back as many short lines. Every edge is cut where it meets another, and kept when just one side of it
 * lies in the result, so shared edges and corners that touch need no special care.
 */
export function joinShapes(first: string, second: string, how: 'union' | 'intersect' | 'subtract' | 'exclude'): string {
  const shapes = [first, second].map((d) => flattenPath(readPath(d)).filter((ring) => ring.length > 2)), snap = (value: number) => Math.round(value * 1e4) / 1e4, key = (p: Spot) => `${p[0]},${p[1]}`;
  const edges = shapes.flatMap((rings) => rings.flatMap((ring) => ring.map((p, index): [Spot, Spot] => [[snap(p[0]), snap(p[1])], [snap(ring[(index + 1) % ring.length]![0]), snap(ring[(index + 1) % ring.length]![1])]]))).filter(([a, b]) => key(a) !== key(b));
  if (edges.length > 6_000) throw new Error('These shapes have too many points to be joined.');
  const cuts = edges.map(() => [] as Spot[]), order = edges.map((_, index) => index).sort((a, b) => Math.min(edges[a]![0][0], edges[a]![1][0]) - Math.min(edges[b]![0][0], edges[b]![1][0]));
  const on = (p: Spot, [a, b]: [Spot, Spot]) => { const dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy), along = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long; return along > 0 && along < long && Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / long < 5e-4; };
  for (let i = 0; i < order.length; i += 1) { const m = order[i]!, e = edges[m]!, right = Math.max(e[0][0], e[1][0]); for (let j = i + 1; j < order.length; j += 1) {
    const n = order[j]!, f = edges[n]!; if (Math.min(f[0][0], f[1][0]) > right + 1e-3) break; if (Math.max(f[0][1], f[1][1]) < Math.min(e[0][1], e[1][1]) - 1e-3 || Math.min(f[0][1], f[1][1]) > Math.max(e[0][1], e[1][1]) + 1e-3) continue;
    let touched = false; for (const p of f) if (on(p, e)) { cuts[m]!.push(p); touched = true; } for (const p of e) if (on(p, f)) { cuts[n]!.push(p); touched = true; }
    if (touched) continue;
    const [[ax, ay], [bx, by]] = e, [[cx, cy], [dx, dy]] = f, area = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (!area) continue;
    const s = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / area, t = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / area; if (s > 0 && s < 1 && t > 0 && t < 1) { const p: Spot = [snap(ax + s * (bx - ax)), snap(ay + s * (by - ay))]; cuts[m]!.push(p); cuts[n]!.push(p); }
  } }
  const inside = (rings: Spot[][], x: number, y: number) => { let odd = false; for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) { const [ax, ay] = ring[i]!, [bx, by] = ring[j]!; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd; } return odd; };
  const kept = (x: number, y: number) => { const a = inside(shapes[0]!, x, y), b = inside(shapes[1]!, x, y); return how === 'union' ? a || b : how === 'intersect' ? a && b : how === 'subtract' ? a && !b : a !== b; };
  const seen = new Set<string>(), from = new Map<string, Spot[]>(); let left = 0;
  edges.forEach(([a, b], index) => { const line = [a, ...cuts[index]!.sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1])), b]; for (let at = 0; at + 1 < line.length; at += 1) { const p = line[at]!, q = line[at + 1]!, one = key(p), two = key(q); if (one === two) continue; const name = one < two ? `${one} ${two}` : `${two} ${one}`; if (seen.has(name)) continue; seen.add(name); const long = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / long * 2e-3, ny = (q[0] - p[0]) / long * 2e-3, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, here = kept(mx + nx, my + ny); if (here === kept(mx - nx, my - ny)) continue; const [s, e] = here ? [p, q] : [q, p]; from.set(key(s), [...(from.get(key(s)) ?? []), e]); left += 1; } });
  const rings: PathLine[] = [];
  for (const start of from.keys()) while (from.get(start)?.length) { const ring: Spot[] = [], first = start.split(',').map(Number) as Spot; let at = first; for (; left >= 0; ) { ring.push(at); const ways = from.get(key(at)); if (!ways?.length) break; at = ways.pop()!; left -= 1; if (key(at) === start) break; } const clean = ring.filter((p, index) => { const a = ring[(index + ring.length - 1) % ring.length]!, b = ring[(index + 1) % ring.length]!; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6; }); if (clean.length > 2) rings.push({ closed: true, points: clean.map(([x, y]) => ({ x, y })) }); }
  return writePath(rings);
}
/** Joins layers of one board into a new path layer, which keeps the look of the first. */
export function joinLayers(layers: readonly Layer[], how: 'union' | 'intersect' | 'subtract' | 'exclude', id: string): Layer {
  if (layers.length < 2) throw new Error('Choose at least two shapes.');
  // Turned around its middle, as it is drawn, and then put in its place.
  const placed = (layer: Layer) => { const angle = (layer.turn ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), cx = layer.w / 2, cy = layer.h / 2, put = (x: number, y: number): Spot => [layer.x + cx + (x - cx) * cos - (y - cy) * sin, layer.y + cy + (x - cx) * sin + (y - cy) * cos]; return writePath(readPath(layerPath(layer)).map((line) => ({ ...line, points: line.points.map((point) => { const [x, y] = put(point.x, point.y); return { x, y, ...(point.in ? { in: put(...point.in) } : {}), ...(point.out ? { out: put(...point.out) } : {}) }; }) }))); };
  const d = layers.slice(1).reduce((sum, layer) => joinShapes(sum, placed(layer), how), placed(layers[0]!)), lines = readPath(d), all = lines.flatMap((line) => line.points);
  if (!all.length) throw new Error('Nothing is left of these shapes.');
  const x = Math.min(...all.map((p) => p.x)), y = Math.min(...all.map((p) => p.y)), { fill, line, lineWidth, opacity, name } = layers[0]!;
  return { id, kind: 'path', ...(name ? { name } : {}), x: round(x), y: round(y), w: round(Math.max(...all.map((p) => p.x)) - x), h: round(Math.max(...all.map((p) => p.y)) - y), d: writePath(lines.map((one) => ({ ...one, points: one.points.map((p) => ({ x: p.x - x, y: p.y - y })) }))), ...(fill ? { fill } : {}), ...(line ? { line } : {}), ...(lineWidth ? { lineWidth } : {}), ...(opacity !== undefined ? { opacity } : {}) };
}

export interface ScreenLink { from: string; on?: 'press' | 'hover' | 'after'; do?: 'go' | 'open over' | 'close' | 'back' | 'address'; to?: string; move?: 'none' | 'fade' | 'slide'; ms?: number; after?: number }
/** Boards and the links between them as one page to click through, by finger, mouse or keyboard. It needs nothing from the network. */
export function toPrototype(design: Design, links: readonly ScreenLink[], options: { start?: string; title?: string } = {}): { page: string; problems: string[] } {
  const boards = design.layers.filter((layer) => layer.kind === 'board' && !layer.hidden), problems: string[] = [], safe = (text: unknown) => String(text).replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`), start = options.start ?? boards[0]?.id;
  if (!boards.length || !boards.some((board) => board.id === start)) throw new Error('A prototype needs a board to start on.');
  const reached = new Set([start]), usable = links.filter((link) => { const act = link.do ?? 'go', source = findLayer(design.layers, link.from); if (!source) problems.push(`There is no layer “${link.from}”.`); else if ((act === 'go' || act === 'open over') && !boards.some((board) => board.id === link.to)) problems.push(`The link from “${source.layer.name ?? link.from}” leads to no board.`); else if (act === 'address' && !/^https:\/\//.test(link.to ?? '')) problems.push(`The address of “${source.layer.name ?? link.from}” must begin with https://.`); else return true; return false; });
  const home = (id: string) => boards.find((board) => board.id === id || findLayer(board.children ?? [], id));
  for (let more = true; more;) { more = false; for (const link of usable) if (link.to && boards.some((one) => one.id === link.to) && reached.has(home(link.from)?.id ?? '') && !reached.has(link.to)) { reached.add(link.to); more = true; } }
  for (const board of boards) if (!reached.has(board.id)) problems.push(`Nothing leads to “${board.name ?? board.id}”.`);
  const words = (layer: Layer): string => { let found = layer.text ?? ''; if (!found) walk(layer.children ?? [], (one) => { if (!found && one.text) found = one.text; }); return found || layer.name || layer.id; };
  const screens = boards.map((board) => { const mine = usable.filter((link) => home(link.from) === board && link.on !== 'after'), wait = usable.find((link) => link.on === 'after' && home(link.from) === board); return `<section id="s-${safe(board.id)}" aria-label="${safe(board.name ?? board.id)}" style="width:${board.w}px;height:${board.h}px" hidden${wait ? ` data-wait='${safe(JSON.stringify({ ...wait, after: wait.after ?? 1000 }))}'` : ''}>${toSvg(design, board.id).replace('<svg ', '<svg aria-hidden="true" ').replace(/(id="|url\(#)c(\d)/g, `$1${board.id.replace(/[^\w-]/g, '_')}-c$2`)}${mine.map((link) => { const { layer, x, y } = findLayer(design.layers, link.from)!, whole = layer.id === board.id; return `<button type="button" data-link='${safe(JSON.stringify(link))}' aria-label="${safe(words(layer).slice(0, 80))}" style="left:${whole ? 0 : round(x - board.x)}px;top:${whole ? 0 : round(y - board.y)}px;width:${layer.w}px;height:${layer.h}px"></button>`; }).join('')}</section>`; }).join('\n');
  // The tags are put together here, so that this file can itself stand inside a page without ending or changing it.
  const raw = (text: string) => text.replace(/~/g, '<');
  const page = `${raw(`~!doctype html>\n~html lang="en">~head>~meta charset="utf-8">~meta name="viewport" content="width=device-width,initial-scale=1">~title>`)}${safe(options.title ?? 'Prototype')}${raw(`~/title>~style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e7e7ea;overflow:auto}main{position:relative;transform-origin:top left}section{position:relative;overflow:hidden;background:#fff}section[hidden]{display:none}section.over{position:absolute;inset:0;margin:auto;z-index:2;box-shadow:0 0 0 100vmax #0007}section>svg{display:block}button{position:absolute;padding:0;border:0;background:none;cursor:pointer}button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}@keyframes fade{from{opacity:0}}@keyframes slide{from{transform:translateX(100%)}}@media (prefers-reduced-motion:reduce){section{animation:none!important}}~/style>~/head>~body>~main>\n`)}${screens}${raw(`\n~/main>~script>
(function(){var past=[],over=[],now,timer,at=function(id){return document.getElementById('s-'+id)};
function wide(){return document.documentElement.clientWidth}
function size(){var s=at(now),k=Math.min(wide()/s.offsetWidth,1),m=document.querySelector('main');m.style.transform=k~1?'scale('+k+')':'';m.style.width=s.offsetWidth+'px';m.style.marginRight=k~1?(wide()-s.offsetWidth)+'px':''}
function show(id,l){var s=at(id);s.hidden=false;s.style.animation=l&&l.move&&l.move!=='none'?l.move+' '+(Number(l.ms)||250)+'ms ease':'';clearTimeout(timer);if(s.dataset.wait){var w=JSON.parse(s.dataset.wait);timer=setTimeout(function(){act(w)},w.after)}var f=s.querySelector('button');if(f&&l)f.focus({preventScroll:true})}
function go(id,l,keep){over.splice(0).forEach(hide);if(now){at(now).hidden=true;if(!keep)past.push(now)}now=id;show(id,l);size()}
function hide(id){var s=at(id);s.hidden=true;s.classList.remove('over');s.removeAttribute('role')}
function act(l){var d=l.do||'go';if(d==='go')go(l.to,l);else if(d==='open over'){if(l.to!==now&&over.indexOf(l.to)~0){over.push(l.to);at(l.to).classList.add('over');at(l.to).setAttribute('role','dialog');show(l.to,l)}}else if(d==='close'){if(over.length)hide(over.pop())}else if(d==='back'){if(past.length)go(past.pop(),l,true)}else if(d==='address')open(l.to,'_blank','noopener')}
document.querySelectorAll('[data-link]').forEach(function(b){var l=JSON.parse(b.dataset.link);b.addEventListener('click',function(){act(l)});if(l.on==='hover')b.addEventListener('mouseenter',function(){act(l)})});
addEventListener('keydown',function(e){if(e.key==='Escape'&&over.length)hide(over.pop())});addEventListener('resize',size);go(`)}${JSON.stringify(start).replace(/</g, '\\u003c')}${raw(`)})();
~/script>~/body>~/html>\n`)}`;
  return { page, problems };
}
