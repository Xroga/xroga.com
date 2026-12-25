/** Reads Collada (.dae), which SketchUp and older programs save: shapes, colours, names, places, units and which way is up. */
import { toGlb, type Shape } from './convert';
import { ModelFileError } from './modelFile';
import { Corners, cutFace, moved, scaled, still, times, turned, type Table } from './table';

interface Tag { name: string; has: Record<string, string>; inside: Tag[]; text: string }
const plain = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function tags(xml: string): Tag {
  const root: Tag = { name: '', has: {}, inside: [], text: '' }, open = [root];
  for (const [, skipped, shut, name, more, alone, text] of xml.matchAll(/(<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>)|<(\/)?([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?>|([^<]+)/g)) {
    if (skipped) continue;
    if (text !== undefined) { if (text.trim()) open.at(-1)!.text += text; continue; }
    if (shut) { if (open.length > 1) open.pop(); continue; }
    const one: Tag = { name: name!.replace(/^\w+:/, ''), has: Object.fromEntries(Array.from((more ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), (match) => [match[1]!, plain(match[2] ?? match[3] ?? '')])), inside: [], text: '' };
    open.at(-1)!.inside.push(one);
    if (!alone) open.push(one);
    if (open.length > 300) throw new ModelFileError('the file is damaged');
  }
  return root;
}
const all = (tag: Tag | undefined, name: string): Tag[] => tag?.inside.filter((one) => one.name === name) ?? [];
const first = (tag: Tag | undefined, ...path: string[]): Tag | undefined => path.reduce<Tag | undefined>((at, name) => at?.inside.find((one) => one.name === name), tag);
const deep = (tag: Tag | undefined, name: string): Tag | undefined => { for (const one of tag?.inside ?? []) { if (one.name === name) return one; const below = deep(one, name); if (below) return below; } return undefined; };
const numbers = (tag: Tag | undefined) => (tag?.text.trim() ? tag.text.trim().split(/\s+/).map(Number) : []);
const to = (address = '') => address.replace(/^#/, '');

export function readDae(bytes: Uint8Array): { plain: Uint8Array; left: string[] } {
  const root = first(tags(new TextDecoder().decode(bytes)), 'COLLADA');
  if (!root) throw new ModelFileError('it is not a Collada file, whatever its name says');
  const library = (name: string, item: string) => new Map(all(root, name).flatMap((one) => all(one, item)).map((one) => [one.has.id ?? '', one]));
  const shapesOf = library('library_geometries', 'geometry'), effects = library('library_effects', 'effect'), materials = library('library_materials', 'material'), held = library('library_controllers', 'controller'), nodesOf = library('library_nodes', 'node');
  let pictures = 0;
  const looks = new Map([...materials].map(([id, one]) => {
    const effect = effects.get(to(first(one, 'instance_effect')?.has.url)), diffuse = deep(effect, 'diffuse'), colour = numbers(first(diffuse, 'color'));
    if (first(diffuse, 'texture')) pictures += 1;
    const seen = Number(first(deep(effect, 'transparency'), 'float')?.text ?? 1), opaque = deep(effect, 'transparent')?.has.opaque ?? 'A_ONE', cover = deep(effect, 'transparency') ? (opaque === 'RGB_ZERO' ? 1 - seen : seen) : colour[3] ?? 1;
    const paint = colour.length >= 3 ? `#${colour.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}` : '#b9bcc2';
    return [id, { look: one.has.name || id, paint, ...(cover > 0.01 && cover < 0.999 ? { cover } : {}) }] as const;
  }));

  const made = new Map<string, Array<{ symbol: string; shape: ReturnType<Corners['shape']> }>>();
  const mesh = (id: string) => {
    const had = made.get(id);
    if (had) return had;
    const body = first(shapesOf.get(id), 'mesh'), out: Array<{ symbol: string; shape: ReturnType<Corners['shape']> }> = [];
    made.set(id, out);
    const sources = new Map(all(body, 'source').map((one) => { const how = deep(one, 'accessor'); return [one.has.id ?? '', { v: numbers(first(one, 'float_array')), step: Number(how?.has.stride ?? 1), from: Number(how?.has.offset ?? 0) }] as const; }));
    const vertices = new Map(all(body, 'vertices').map((one) => [one.has.id ?? '', new Map(all(one, 'input').map((input) => [input.has.semantic, to(input.has.source)]))]));
    for (const part of body?.inside ?? []) {
      if (!/^(?:triangles|polylist|polygons|tristrips|trifans)$/.test(part.name)) continue;
      const inputs = all(part, 'input').map((one) => ({ semantic: one.has.semantic!, source: to(one.has.source), offset: Number(one.has.offset ?? 0), set: Number(one.has.set ?? 0) })), wide = Math.max(0, ...inputs.map((one) => one.offset)) + 1;
      const point = inputs.find((one) => one.semantic === 'VERTEX'), own = vertices.get(point?.source ?? '') ?? vertices.get(point?.source.split('/').pop() ?? ''), place = sources.get(own?.get('POSITION') ?? ''), smooth = inputs.find((one) => one.semantic === 'NORMAL'), painted = inputs.filter((one) => one.semantic === 'TEXCOORD').sort((a, b) => a.set - b.set)[0];
      if (!point || !place) continue;
      const normals = sources.get(smooth?.source ?? own?.get('NORMAL') ?? ''), uv = sources.get(painted?.source ?? own?.get('TEXCOORD') ?? ''), corners = new Corners();
      const take = (from: typeof place | undefined, at: number, size: number) => { if (!from) return undefined; const start = from.from + at * from.step; return start + size <= from.v.length && at >= 0 ? from.v.slice(start, start + size) : undefined; };
      const face = (p: number[], from: number, count: number) => {
        const corner = (k: number) => { const at = (from + k) * wide, spot = take(place, p[at + point.offset]!, 3); if (!spot) throw new ModelFileError('it has faces that point at corners it does not have'); return [spot, take(normals, p[at + (smooth?.offset ?? point.offset)]!, 3), take(uv, p[at + (painted?.offset ?? point.offset)]!, 2)] as const; };
        if (count < 3) return;
        const own = Array.from({ length: count }, (_, k) => corner(k)), strip = Array.from({ length: count - 2 }, (_, k) => (part.name === 'trifans' ? [0, k + 1, k + 2] : k % 2 ? [k + 1, k, k + 2] : [k, k + 1, k + 2]));
        for (const three of /^tri(?:strips|fans)$/.test(part.name) ? strip : cutFace(own.map(([spot]) => spot))) for (const c of three) corners.add(...own[c]!);
      };
      const lists = all(part, 'p').map(numbers);
      if (part.name === 'triangles') { const p = lists[0] ?? []; for (let i = 0; i + 3 <= p.length / wide; i += 3) face(p, i, 3); }
      else if (part.name === 'polylist') { let at = 0; for (const count of numbers(first(part, 'vcount'))) { face(lists[0] ?? [], at, count); at += count; } }
      else for (const p of lists) face(p, 0, p.length / wide);
      if (corners.index.length) out.push({ symbol: part.has.material ?? '', shape: corners.shape() });
    }
    return out;
  };

  const shapes: Shape[] = [];
  const visit = (node: Tag, above: Table, depth: number) => {
    if (depth > 100 || shapes.length > 20_000) return;
    let at = above;
    for (const one of node.inside) {
      const v = numbers(one);
      if (one.name === 'matrix' && v.length === 16) at = times(at, Array.from({ length: 16 }, (_, i) => v[(i & 3) * 4 + (i >> 2)]!));
      else if (one.name === 'translate') at = times(at, moved(v));
      else if (one.name === 'rotate') at = times(at, turned(v, v[3] ?? 0));
      else if (one.name === 'scale') at = times(at, scaled(v));
    }
    for (const one of node.inside) {
      if (one.name === 'node') visit(one, at, depth + 1);
      else if (one.name === 'instance_node') { const other = nodesOf.get(to(one.has.url)); if (other) visit(other, at, depth + 1); }
      else if (one.name === 'instance_geometry' || one.name === 'instance_controller') {
        const skin = one.name === 'instance_controller' ? deep(held.get(to(one.has.url)), 'skin') : undefined, bound = new Map((deep(one, 'technique_common')?.inside ?? []).map((link) => [link.has.symbol ?? '', to(link.has.target)])), parts = mesh(to(skin?.has.source ?? one.has.url)), name = node.has.name || node.has.id || `part ${shapes.length + 1}`;
        for (const part of parts) { const look = looks.get(bound.get(part.symbol) ?? part.symbol); shapes.push({ name: parts.length > 1 && look ? `${name} (${look.look})` : name, ...part.shape, at, ...look }); }
      }
    }
  };
  const scenes = library('library_visual_scenes', 'visual_scene'), scene = scenes.get(to(first(root, 'scene', 'instance_visual_scene')?.has.url)) ?? [...scenes.values()][0];
  for (const node of all(scene, 'node')) visit(node, still(), 0);
  if (!shapes.length) throw new ModelFileError('it holds no shapes');
  const asset = first(root, 'asset'), unit = Number(first(asset, 'unit')?.has.meter ?? 1) || 1, up = first(asset, 'up_axis')?.text.trim() ?? 'Y_UP';
  return { plain: toGlb(shapes, times(up === 'Z_UP' ? turned([1, 0, 0], -90) : up === 'X_UP' ? turned([0, 0, 1], 90) : still(), scaled([unit, unit, unit]))), left: [...(held.size || all(root, 'library_animations').length ? ['its movements and bones were left out: the parts stand as they were first placed'] : []), ...(pictures ? ['the pictures of its surfaces are separate files and were left out, so only a plain colour is shown'] : [])] };
}
