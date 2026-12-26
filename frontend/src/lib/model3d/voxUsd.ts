/** Voxel models (MagicaVoxel .vox) and USD files (.usdz, .usda, and .usd written as text), read into shapes. Written here; no other program's code. */
import { toGlb, type Shape } from './convert';
import { ModelFileError } from './modelFile';

const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
const hex = (values: readonly number[]) => `#${values.slice(0, 3).map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;

/** Only the faces that can be seen: those beside no other cube. */
export function readVox(bytes: Uint8Array): { plain: Uint8Array; left: string[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = (at: number, n = 4) => new TextDecoder('latin1').decode(bytes.subarray(at, at + n));
  if (bytes.length < 20 || text(0) !== 'VOX ') throw new ModelFileError('it is not a .vox file, whatever its name says');
  const models: Array<{ cubes: Uint8Array; size: number[] }> = [], moves = new Map<number, { child: number; at: number[] }>(), shapeOf = new Map<number, number>();
  let palette: Uint8Array | undefined, size = [0, 0, 0];
  for (let at = 20; at + 12 <= bytes.length;) {
    const id = text(at), own = view.getUint32(at + 4, true), from = at + 12;
    if (from + own > bytes.length) throw new ModelFileError('the file is cut short: it holds less than it says');
    if (id === 'SIZE') size = [view.getUint32(from, true), view.getUint32(from + 4, true), view.getUint32(from + 8, true)];
    else if (id === 'XYZI') models.push({ cubes: bytes.subarray(from + 4, from + 4 + Math.min(view.getUint32(from, true) * 4, own - 4)), size });
    else if (id === 'RGBA') palette = bytes.subarray(from, from + 1024);
    else if (id === 'nTRN' || id === 'nSHP') {
      let p = from;
      const int = () => { const v = view.getInt32(p, true); p += 4; return v; }, string = () => { const n = int(); const s = text(p, n); p += n; return s; }, dict = () => Object.fromEntries(Array.from({ length: Math.min(int(), 64) }, () => [string(), string()]));
      const node = int(); dict();
      if (id === 'nSHP') { if (int() > 0) shapeOf.set(node, int()); } else { const child = int(); int(); int(); int(); const frame = dict() as Record<string, string>; moves.set(node, { child, at: (frame._t ?? '0 0 0').split(' ').map(Number) }); }
    }
    // MAIN holds everything else as its own chunks.
    at = id === 'MAIN' ? from + own : from + own + view.getUint32(at + 8, true);
  }
  if (!models.length) throw new ModelFileError('it holds no cubes');
  if (models.reduce((n, m) => n + m.cubes.length / 4, 0) > 400_000) throw new ModelFileError('it has too many cubes to read here');
  const placed = new Map<number, number[]>();
  for (const move of moves.values()) { const model = shapeOf.get(move.child); if (model !== undefined) placed.set(model, move.at); }
  const FACES: ReadonlyArray<[number[], number[][]]> = [[[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]]], [[0, 1, 0], [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]]]];
  const shapes: Shape[] = models.map((model, m) => {
    const full = new Set<number>(), key = (x: number, y: number, z: number) => (x + 1) + 258 * ((y + 1) + 258 * (z + 1)), points: number[] = [], colors: number[] = [], index: number[] = [];
    for (let i = 0; i < model.cubes.length; i += 4) full.add(key(model.cubes[i]!, model.cubes[i + 1]!, model.cubes[i + 2]!));
    const shift = (placed.get(m) ?? [0, 0, 0]).map((v, k) => (placed.has(m) ? v - Math.floor(model.size[k]! / 2) : 0));
    for (let i = 0; i < model.cubes.length; i += 4) {
      const [x, y, z, c] = [model.cubes[i]!, model.cubes[i + 1]!, model.cubes[i + 2]!, model.cubes[i + 3]!];
      // The palette is counted from one; without one, the colours are spread round the wheel.
      const color = palette ? [palette[(c - 1) * 4]!, palette[(c - 1) * 4 + 1]!, palette[(c - 1) * 4 + 2]!] : [0, 1, 2].map((k) => Math.round(128 + 100 * Math.cos(c / 7 + k * 2.1)));
      const linear = color.map((v) => Math.round(255 * ((v / 255) <= 0.04045 ? v / 255 / 12.92 : (((v / 255) + 0.055) / 1.055) ** 2.4)));
      for (const [way, corners] of FACES) {
        if (full.has(key(x + way[0]!, y + way[1]!, z + way[2]!))) continue;
        const first = points.length / 3;
        for (const corner of corners) { points.push(x + corner[0]! + shift[0]!, z + corner[2]! + shift[2]!, -(y + corner[1]! + shift[1]!)); colors.push(linear[0]!, linear[1]!, linear[2]!, 255); }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    }
    return { name: models.length > 1 ? `model ${m + 1}` : 'model', positions: Float32Array.from(points), colors: Uint8Array.from(colors), index: Uint32Array.from(index) };
  });
  return { plain: toGlb(shapes), left: [] };
}

interface Prim { type: string; name: string; path: string; own: string; above?: Prim; /** The name its writer shows. */ shown?: string }

/** The text of the first layer in a .usdz: a ZIP whose files are not squeezed. */
function layerOf(bytes: Uint8Array): string {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    if (new TextDecoder('latin1').decode(bytes.subarray(0, 8)) === 'PXR-USDC') throw new ModelFileError('it is a binary USD file: open it in Blender (free) and export it as GLB');
    return new TextDecoder().decode(bytes);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 30 <= bytes.length && view.getUint32(at, true) === 0x04034b50;) {
    const method = view.getUint16(at + 8, true), size = view.getUint32(at + 18, true), long = view.getUint16(at + 26, true), extra = view.getUint16(at + 28, true), from = at + 30 + long + extra;
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + long));
    if (/\.usdc?$|\.usda$/i.test(name)) { if (method) throw new ModelFileError('its files are squeezed, which a .usdz may not be'); return layerOf(bytes.subarray(from, from + size)); }
    at = from + size;
  }
  throw new ModelFileError('it holds no USD layer');
}

/** Every prim with the text that is its own, not its children's. */
function prims(text: string): Prim[] {
  const out: Prim[] = [], open: Array<{ prim: Prim; depth: number; from: number }> = [], step = /"(?:\\.|[^"\\\n])*"|\bdef\s+(\w+)\s+"((?:\\.|[^"\\])*)"|[{}()]|#[^\n]*/g;
  let depth = 0, round = 0, waiting: Prim | undefined;
  for (let found = step.exec(text); found; found = step.exec(text)) {
    const [whole, type, name] = found;
    if (type !== undefined) { const above = open.at(-1); const shown = /^\s*\([^{]{0,400}?\bdisplayName\s*=\s*"((?:\\.|[^"\\])*)"/.exec(text.slice(step.lastIndex, step.lastIndex + 600))?.[1]; waiting = { type, name: name!, ...(shown ? { shown: shown.replace(/\\(.)/g, "$1") } : {}), path: `${above?.prim.path ?? ''}/${name}`, own: '', above: above?.prim }; if (above) { above.prim.own += text.slice(above.from, found.index); above.from = found.index; } }
    else if (whole === '(') round += 1; else if (whole === ')') round -= 1;
    else if (whole === '{') { depth += 1; if (waiting && !round) { open.push({ prim: waiting, depth, from: step.lastIndex }); out.push(waiting); waiting = undefined; } }
    else if (whole === '}') { const top = open.at(-1); if (top && top.depth === depth) { top.prim.own += text.slice(top.from, found.index); open.pop(); const above = open.at(-1); if (above) above.from = step.lastIndex; } depth -= 1; }
    if (out.length > 20_000) break;
  }
  return out;
}

const numbers = (text: string) => (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);
/** The written value of one attribute; of a moving one, its first moment. */
function value(own: string, name: string): string | undefined {
  const found = new RegExp(`(?:^|[\\s])${name.replace(/[:.[\]]/g, '\\$&')}(\\.timeSamples)?\\s*=\\s*`).exec(own);
  if (!found) return undefined;
  let at = found.index + found[0].length;
  if (found[1]) { const first = /-?[\d.]+\s*:\s*/.exec(own.slice(at, at + 200)); if (!first) return undefined; at += first.index + first[0].length; }
  const opening = own[at];
  if (opening !== '[' && opening !== '(') return /^[^\n]*/.exec(own.slice(at, at + 300))![0];
  let deep = 0;
  for (let i = at; i < own.length; i += 1) { if (own[i] === '[' || own[i] === '(') deep += 1; else if (own[i] === ']' || own[i] === ')') { deep -= 1; if (!deep) return own.slice(at, i + 1); } }
  return undefined;
}

const times = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; return a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; });
const SAME = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Where a prim puts its children: a whole table, or move, turn and size in the order they are named. */
function placeOf(own: string): number[] {
  const order = /xformOpOrder\s*=\s*\[([^\]]*)\]/.exec(own)?.[1] ?? '';
  let out = SAME();
  for (const [, op] of order.matchAll(/"(xformOp:[\w:]+)"/g)) {
    const given = value(own, op!); if (given === undefined) continue;
    const v = numbers(given), kind = op!.split(':')[1];
    let table = SAME();
    // This format writes its tables row by row for points in rows, which is column by column for points in columns.
    if (kind === 'transform' && v.length === 16) table = v;
    else if (kind === 'translate') { table[12] = v[0]!; table[13] = v[1]!; table[14] = v[2]!; }
    else if (kind === 'scale') { table[0] = v[0]!; table[5] = v[1]!; table[10] = v[2]!; }
    else if (/^rotate/.test(kind!)) {
      const axes = kind!.slice(6).toLowerCase() || 'xyz';
      [...axes].forEach((axis, i) => { const a = ((axes.length === 1 ? v[0]! : v[i]!) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), turn = SAME(), [p, q] = axis === 'x' ? [1, 2] : axis === 'y' ? [2, 0] : [0, 1]; turn[p * 4 + p] = c; turn[p * 4 + q] = s; turn[q * 4 + p] = -s; turn[q * 4 + q] = c; table = times(turn, table); });
    }
    out = times(out, table);
  }
  return out;
}

export function readUsd(bytes: Uint8Array): { plain: Uint8Array; left: string[] } {
  const text = layerOf(bytes);
  if (!/^#usda /.test(text)) throw new ModelFileError('it is not a USD file that can be read here');
  const all = prims(text), head = text.slice(0, Math.min(text.indexOf('def ') >>> 0, 4_000)), unit = Number(/metersPerUnit\s*=\s*([\d.eE-]+)/.exec(head)?.[1] ?? 0.01) || 0.01, zUp = /upAxis\s*=\s*"Z"/.test(head);
  const looks = new Map<string, { paint?: string; cover?: number }>();
  for (const prim of all) {
    if (prim.type !== 'Shader') continue;
    let material: Prim | undefined = prim.above; while (material && material.type !== 'Material') material = material.above;
    const color = value(prim.own, 'color3f inputs:diffuseColor'), opacity = value(prim.own, 'float inputs:opacity');
    if (material && (color || opacity)) looks.set(material.path, { ...looks.get(material.path), ...(color?.startsWith('(') ? { paint: hex(numbers(color).map(srgb)) } : {}), ...(opacity && Number(opacity) < 1 ? { cover: Number(opacity) } : {}) });
  }
  const shapes: Shape[] = [], left = new Set<string>(), turn = [unit, 0, 0, 0, 0, zUp ? 0 : unit, zUp ? -unit : 0, 0, 0, zUp ? unit : 0, zUp ? 0 : unit, 0, 0, 0, 0, 1];
  let total = 0;
  for (const prim of all) {
    if (/references|payload|variantSet/.test(prim.own)) left.add('it brings parts in from other files or variants, which are not read');
    if (prim.type !== 'Mesh') continue;
    const points = numbers(value(prim.own, 'point3f[] points') ?? ''), counts = numbers(value(prim.own, 'int[] faceVertexCounts') ?? ''), corners = numbers(value(prim.own, 'int[] faceVertexIndices') ?? ''), index: number[] = [];
    let at = 0;
    for (const many of counts) { for (let i = 2; i < many; i += 1) index.push(corners[at]!, corners[at + i - 1]!, corners[at + i]!); at += many; }
    if (!points.length || !index.length) continue;
    if (index.some((v) => !(v >= 0 && v < points.length / 3))) throw new ModelFileError(`“${prim.name}” is damaged: its faces point at corners it does not have`);
    if ((total += index.length / 3) > 3_000_000) throw new ModelFileError('it is too large to read here');
    let table = placeOf(prim.own);
    for (let above = prim.above; above; above = above.above) table = times(placeOf(above.own), table);
    let bound: Prim | undefined = prim, look: { paint?: string; cover?: number } | undefined;
    for (; bound && !look; bound = bound.above) { const to = /rel material:binding[^=\n]*=\s*<([^>]+)>/.exec(bound.own)?.[1]; if (to) look = looks.get(to) ?? {}; }
    const tint = numbers(value(prim.own, 'color3f[] primvars:displayColor') ?? ''), per = tint.length === points.length;
    const name = prim.above && /^(?:Surface|mesh|Geom)$/i.test(prim.name) ? prim.above.shown ?? prim.above.name : prim.shown ?? prim.name;
    shapes.push({ name, positions: Float32Array.from(points), index: Uint32Array.from(index), at: times(turn, table), ...(look?.paint ? { paint: look.paint } : tint.length === 3 ? { paint: hex(tint.map(srgb)) } : {}), ...(look?.cover !== undefined ? { cover: look.cover } : {}), ...(per ? { colors: Uint8Array.from({ length: (points.length / 3) * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.round(255 * tint[(i >> 2) * 3 + (i % 4)]!))) } : {}) });
  }
  if (!shapes.length) throw new ModelFileError('it holds no surfaces that can be read here');
  return { plain: toGlb(shapes), left: [...left] };
}
