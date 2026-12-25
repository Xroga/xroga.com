/**
 * Makes a GLB smaller, the harmless steps first: what is there twice or not used at all goes, numbers are rounded to
 * what an eye can see, and only then does the shape lose triangles, within a limit. Names, parts and movements stay.
 */
import { listOf, openModel, saveModel, type OpenModel } from './glb';
import type { Json } from './modelFile';
import { samePlace, simplify } from './simplify';

export interface Lightness { /** Round what no eye sees. */ round?: boolean; /** Share of the triangles to keep. */ keep?: number; /** Most the surface may move, as a share of the model's size. */ limit?: number }
export interface Lighter { bytes: Uint8Array; before: number; triangles: number; /** How far the surface moved at most, as a share of the model's size, by estimate. */ moved: number }

/** A hint about the order of triangles that only one program reads, and that new triangles would make untrue. */
const HINT = 'FB_ngon_encoding';
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, LANES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** Extensions that point at nothing but pictures, so renumbering the data cannot break them. */
const KNOWN = /^(?:KHR_materials_\w+|KHR_texture_(?:transform|basisu)|KHR_lights_punctual|KHR_mesh_quantization|EXT_texture_\w+|KHR_animation_pointer|KHR_node_visibility|KHR_xmp_json_ld)$/;

/** The rows of an accessor as tight bytes. */
function rowsOf(model: OpenModel, accessor: Json): { bytes: Uint8Array; row: number } | undefined {
  const width = BYTES[Number(accessor.componentType)]! * LANES[String(accessor.type)]!, count = Number(accessor.count), out = new Uint8Array(width * count);
  if (accessor.sparse || !width) return undefined;
  if (accessor.bufferView === undefined) return { bytes: out, row: width };
  const block = model.blocks[Number(accessor.bufferView)], stride = Number(model.views[Number(accessor.bufferView)]?.byteStride ?? 0) || width, from = Number(accessor.byteOffset ?? 0);
  if (!block || from + stride * (count - 1) + width > block.length) return undefined;
  if (stride === width) out.set(block.subarray(from, from + out.length)); else for (let i = 0; i < count; i += 1) out.set(block.subarray(from + i * stride, from + i * stride + width), i * width);
  return { bytes: out, row: width };
}

const FULL: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32_767, 5123: 65_535 };
/** Places as real numbers, however the file keeps them. */
function placesOf(item: Json, bytes: Uint8Array): Float32Array {
  const type = Number(item.componentType), values = type === 5126 ? new Float32Array(bytes.buffer) : type === 5122 ? new Int16Array(bytes.buffer) : type === 5123 ? new Uint16Array(bytes.buffer) : type === 5120 ? new Int8Array(bytes.buffer) : bytes, by = item.normalized ? FULL[type] ?? 1 : 1;
  return type === 5126 ? values as Float32Array : Float32Array.from(values, (v) => v / by);
}
const quadrants = (value: number) => 2 ** Math.floor(Math.log2(value));
function snapped(bytes: Uint8Array, step: number): Uint8Array {
  const values = new Float32Array(bytes.slice().buffer);
  for (let i = 0; i < values.length; i += 1) values[i] = Math.round(values[i]! / step) * step + 0;
  return new Uint8Array(values.buffer);
}

/** Corners that are equal in everything become one, in the order the triangles use them. */
function welded(index: Uint32Array, lists: Array<{ bytes: Uint8Array; row: number }>): { index: Uint32Array; keep: Uint32Array } {
  const count = lists[0]!.bytes.length / lists[0]!.row, words = lists.map(({ bytes, row }) => ({ bytes, row })), size = 1 << (32 - Math.clz32(count * 2)), table = new Int32Array(size).fill(-1), same = new Int32Array(count).fill(-1);
  const equal = (a: number, b: number) => words.every(({ bytes, row }) => { for (let i = 0; i < row; i += 1) if (bytes[a * row + i] !== bytes[b * row + i]) return false; return true; });
  const keep = new Uint32Array(count), out = new Uint32Array(index.length);
  let next = 0;
  for (let i = 0; i < index.length; i += 1) {
    const v = index[i]!;
    if (same[v]! < 0) {
      let h = 2166136261;
      for (const { bytes, row } of words) for (let k = v * row, end = k + row; k < end; k += 1) h = Math.imul(h ^ bytes[k]!, 16777619);
      for (let at = (h ^ (h >>> 15)) & (size - 1); ; at = (at + 1) & (size - 1)) {
        const k = table[at]!;
        if (k < 0) { table[at] = v; same[v] = next; keep[next++] = v; break; }
        if (equal(k, v)) { same[v] = same[k]!; break; }
      }
    }
    out[i] = same[v]!;
  }
  return { index: out, keep: keep.slice(0, next) };
}

/** True when every corner faces exactly as its own triangle does: programs draw that by themselves when no directions are given. */
function facesOnly(p: Float32Array, n: Float32Array, index: Uint32Array): boolean {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3, b = index[t + 1]! * 3, c = index[t + 2]! * 3, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (l) for (const k of [a, b, c]) if (n[k]! * x + n[k + 1]! * y + n[k + 2]! * z < 0.9998 * l * Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!)) return false;
  }
  return true;
}

/** True when each triangle has one direction for its three corners: a faceted shape, where every edge would count as a seam. */
function faceted(n: Float32Array, index: Uint32Array): boolean {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3;
    for (const k of [index[t + 1]! * 3, index[t + 2]! * 3]) if (n[a]! * n[k]! + n[a + 1]! * n[k + 1]! + n[a + 2]! * n[k + 2]! < 0.9998 * Math.hypot(n[a]!, n[a + 1]!, n[a + 2]!) * Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!)) return false;
  }
  return true;
}

/** Leaves out moments of a movement that lie on the way between their neighbours. */
function fewerMoments(times: Float32Array, values: Float32Array, lanes: number, step: boolean, slack: number): number[] {
  const keep = [0];
  for (let i = 1; i < times.length - 1; i += 1) {
    const from = keep[keep.length - 1]!, to = i + 1;
    let fine = to - from < 200;
    for (let k = from + 1; k <= i && fine; k += 1) {
      const t = step ? 0 : (times[k]! - times[from]!) / (times[to]! - times[from]! || 1);
      for (let lane = 0; lane < lanes; lane += 1) if (Math.abs(values[from * lanes + lane]! * (1 - t) + values[to * lanes + lane]! * t - values[k * lanes + lane]!) > slack) { fine = false; break; }
      if (step && fine) for (let lane = 0; lane < lanes; lane += 1) if (values[from * lanes + lane] !== values[k * lanes + lane]) { fine = false; break; }
    }
    if (!fine) keep.push(i);
  }
  if (times.length > 1) keep.push(times.length - 1);
  return keep;
}

/** The lighter model, or undefined when it holds something these steps do not know. */
export function lighter(bytes: Uint8Array, { round = false, keep = 1, limit = 0 }: Lightness = {}, budgetMs = 8_000): Lighter | undefined {
  const model = openModel(bytes);
  if (!model) return undefined;
  const { json } = model, old = listOf(json, 'accessors'), until = Date.now() + budgetMs;
  if ([json.extensionsUsed, json.extensionsRequired].some((list) => Array.isArray(list) && list.some((name) => name !== HINT && !KNOWN.test(String(name)))) || old.some((item) => item.sparse || item.extensions)) return undefined;
  const accessors: Json[] = [], views: Json[] = [], blocks: Uint8Array[] = [], held = new Map<string, number>();
  const block = (data: Uint8Array, view: Json) => {
    let h = 2166136261;
    for (let i = 0; i < data.length; i += 1) h = Math.imul(h ^ data[i]!, 16777619);
    const key = `${h} ${data.length} ${JSON.stringify(view)}`, known = held.get(key);
    if (known !== undefined && blocks[known]!.every((v, i) => v === data[i])) return known;
    held.set(key, blocks.length); views.push(view);
    return blocks.push(data) - 1;
  };
  const put = (from: Json, tight: Uint8Array, row: number, count: number, target?: number, type?: number) => {
    // Data for the graphics card starts every row at a whole number of four bytes.
    const stride = target === 34962 ? Math.ceil(row / 4) * 4 : row;
    let data = tight;
    if (stride !== row) { data = new Uint8Array(stride * count); for (let i = 0; i < count; i += 1) data.set(tight.subarray(i * row, (i + 1) * row), i * stride); }
    const { byteOffset: _from, bufferView: _view, ...more } = from;
    const said: Json = { ...more, count, ...(type ? { componentType: type } : {}), bufferView: block(data, { ...(target ? { target } : {}), ...(stride !== row ? { byteStride: stride } : {}) }) };
    const known = accessors.findIndex((item) => JSON.stringify(item) === JSON.stringify(said));
    return known >= 0 ? known : accessors.push(said) - 1;
  };
  const floats = (item: Json) => Number(item.componentType) === 5126;
  const extent = (p: Float32Array) => { let most = 0; for (let k = 0; k < 3; k += 1) { let low = Infinity, high = -Infinity; for (let i = k; i < p.length; i += 3) { if (p[i]! < low) low = p[i]!; if (p[i]! > high) high = p[i]!; } most = Math.max(most, high - low); } return most || 1; };

  // How large each shape is shown, so that the limit is the same for a part that its node shrinks.
  const nodes = listOf(json, 'nodes'), scaleOf = new Map<number, number>();
  const visit = (at: number, above: number, depth: number) => {
    const node = nodes[at];
    if (!node || depth > 200) return;
    const m = node.matrix as number[] | undefined, own = m ? Math.max(Math.hypot(m[0]!, m[1]!, m[2]!), Math.hypot(m[4]!, m[5]!, m[6]!), Math.hypot(m[8]!, m[9]!, m[10]!)) : Math.max(...((node.scale as number[] | undefined) ?? [1]).map(Math.abs)), here = above * own;
    if (node.mesh !== undefined) scaleOf.set(Number(node.mesh), Math.max(scaleOf.get(Number(node.mesh)) ?? 0, here));
    for (const child of (Array.isArray(node.children) ? node.children : []) as number[]) visit(child, here, depth + 1);
  };
  const below = new Set(nodes.flatMap((node) => (Array.isArray(node.children) ? node.children as number[] : [])));
  nodes.forEach((_, i) => { if (!below.has(i)) visit(i, 1, 0); });
  const meshes = listOf(json, 'meshes'), done = new Map<string, Json>();
  const largest = Math.max(1e-9, ...meshes.map((mesh, i) => Math.max(0, ...((Array.isArray(mesh.primitives) ? mesh.primitives : []) as Json[]).map((shape) => { const item = old[Number(shape.attributes?.POSITION)]; return item?.max && Array.isArray(item.min) ? Math.max(...item.max.map((v, k) => v - (item.min as number[])[k]!)) / (item.normalized ? FULL[Number(item.componentType)] ?? 1 : 1) * (scaleOf.get(i) ?? 1) : 0; }))));
  let before = 0, after = 0, moved = 0, failed = false;

  const lighterMeshes = meshes.map((mesh, m) => ({ ...mesh, primitives: ((Array.isArray(mesh.primitives) ? mesh.primitives : []) as Json[]).map((shape) => {
    const key = JSON.stringify([shape.attributes, shape.indices, shape.mode, shape.targets, keep < 1 ? scaleOf.get(m) : 0, shape.extensions ? shape.material : 0]), known = done.get(key);
    const count = Number(old[Number(shape.indices ?? shape.attributes?.POSITION)]?.count ?? 0) / 3;
    if (known) { before += Math.floor(count); after += Number(known.triangles); return { ...shape, ...(known.shape as Json) }; }
    const targets = (Array.isArray(shape.targets) ? shape.targets : []) as Array<Record<string, number>>;
    const wanted = [...Object.entries(shape.attributes ?? {}).map(([name, at]) => ({ name, at: Number(at), target: -1 })), ...targets.flatMap((target, i) => Object.entries(target).map(([name, at]) => ({ name, at: Number(at), target: i })))];
    let lists = wanted.map((one) => { const item = old[one.at], rows = item && rowsOf(model, item); return { ...one, item: item!, bytes: rows?.bytes ?? new Uint8Array(), row: rows?.row ?? 0 }; });
    const place = lists.find((one) => one.name === 'POSITION' && one.target < 0), order = shape.indices === undefined ? undefined : old[Number(shape.indices)] && rowsOf(model, old[Number(shape.indices)]!);
    if (!place?.row || lists.some((one) => !one.row || one.item.count !== place.item.count) || (shape.indices !== undefined && !order)) { failed = true; return shape; }
    const total = Number(place.item.count), triangles = Number(shape.mode ?? 4) === 4;
    let index = !order ? Uint32Array.from({ length: total }, (_, i) => i) : order.row === 4 ? new Uint32Array(order.bytes.buffer) : order.row === 2 ? Uint32Array.from(new Uint16Array(order.bytes.buffer)) : Uint32Array.from(order.bytes);
    if (index.some((v) => v >= total)) { failed = true; return shape; }
    const alone = !targets.length && !lists.some((one) => /^(?:JOINTS|WEIGHTS)_/.test(one.name));
    if (triangles && floats(place.item)) {
      const turned = lists.find((one) => one.name === 'NORMAL' && one.target < 0);
      if (alone && turned && floats(turned.item) && !lists.some((one) => one.name === 'TANGENT') && (facesOnly(new Float32Array(place.bytes.buffer), new Float32Array(turned.bytes.buffer), index) || (keep < 1 && faceted(new Float32Array(turned.bytes.buffer), index)))) lists = lists.filter((one) => one !== turned);
    }
    if (round) for (const one of lists) {
      if (!floats(one.item)) continue;
      const values = new Float32Array(one.bytes.buffer);
      if (one.name === 'POSITION') one.bytes = snapped(one.bytes, quadrants(extent(new Float32Array(place.bytes.buffer)) / 8_192));
      else if (one.name === 'NORMAL') one.bytes = snapped(one.bytes, 1 / 256);
      else if (one.name === 'TANGENT' || /^COLOR_/.test(one.name)) one.bytes = snapped(one.bytes, 1 / 128);
      else if (/^WEIGHTS_/.test(one.name)) one.bytes = snapped(one.bytes, 1 / 1_024);
      else if (/^TEXCOORD_/.test(one.name) && values.every((v) => Math.abs(v) < 64)) one.bytes = snapped(one.bytes, 1 / 8_192);
    }
    let weld = welded(index, lists), error = 0;
    const take = () => { for (const one of lists) { const out = new Uint8Array(weld.keep.length * one.row); weld.keep.forEach((v, i) => out.set(one.bytes.subarray(v * one.row, (v + 1) * one.row), i * one.row)); one.bytes = out; } index = weld.index; };
    take();
    before += triangles ? index.length / 3 : 0;
    if (keep < 1 && triangles && !targets.length && index.length > 60) {
      const p = placesOf(place.item, place.bytes), scale = scaleOf.get(m) || 1;
      const less = simplify(p, index, Math.max(12, Math.floor((index.length / 3) * keep)), (limit * largest) / scale, until);
      if (less.index.length && less.index.length < index.length) { error = (less.error * scale) / largest; index = less.index; weld = welded(index, lists); take(); }
    }
    moved = Math.max(moved, error);
    const corners = weld.keep.length, made: Json = { attributes: {} };
    const range = (one: (typeof lists)[number]): Json => { if (one.name !== 'POSITION' || !floats(one.item)) return one.item; const p = new Float32Array(one.bytes.buffer), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 1) { min[i % 3] = Math.min(min[i % 3]!, p[i]!); max[i % 3] = Math.max(max[i % 3]!, p[i]!); } return { ...one.item, min, max }; };
    for (const one of lists) if (one.target < 0) made.attributes![one.name] = put(range(one), one.bytes, one.row, corners, 34962);
    if (targets.length) made.targets = targets.map((_, i) => Object.fromEntries(lists.filter((one) => one.target === i).map((one) => [one.name, put(range(one), one.bytes, one.row, corners, 34962)])));
    const small = corners < 65_535, { min: _min, max: _max, ...plain } = (shape.indices === undefined ? {} : old[Number(shape.indices)]!);
    made.indices = put({ ...plain, type: 'SCALAR' }, new Uint8Array((small ? Uint16Array.from(index) : index).buffer), small ? 2 : 4, index.length, 34963, small ? 5123 : 5125);
    after += triangles ? index.length / 3 : 0;
    done.set(key, { shape: made, triangles: triangles ? index.length / 3 : 0 });
    return { ...shape, ...made };
  }) }));
  if (failed) return undefined;

  const copy = (at: unknown) => { const item = old[Number(at)], rows = item && rowsOf(model, item); if (!rows) { failed = true; return 0; } return put(item, rows.bytes, rows.row, Number(item.count)); };
  const animations = listOf(json, 'animations').map((animation) => {
    const channels = (Array.isArray(animation.channels) ? animation.channels : []) as Array<Json & { target?: { path?: string } }>;
    return { ...animation, samplers: ((Array.isArray(animation.samplers) ? animation.samplers : []) as Json[]).map((sampler, s) => {
      const input = old[Number(sampler.input)], output = old[Number(sampler.output)], a = input && rowsOf(model, input), b = output && rowsOf(model, output), kind = String(sampler.interpolation ?? 'LINEAR'), path = channels.find((one) => Number(one.sampler) === s)?.target?.path;
      if (!round || !a || !b || !floats(input) || !floats(output) || kind === 'CUBICSPLINE' || !path || path === 'weights' || output.count !== input.count) return { ...sampler, input: copy(sampler.input), output: copy(sampler.output) };
      const times = new Float32Array(a.bytes.buffer), values = new Float32Array(b.bytes.buffer), lanes = b.row / 4;
      let most = 0;
      for (const v of values) most = Math.max(most, Math.abs(v));
      const kept = fewerMoments(times, values, lanes, kind === 'STEP', path === 'rotation' ? 2e-4 : most * 1e-4), pick = (rows: { bytes: Uint8Array; row: number }) => { const out = new Uint8Array(kept.length * rows.row); kept.forEach((k, i) => out.set(rows.bytes.subarray(k * rows.row, (k + 1) * rows.row), i * rows.row)); return out; };
      return { ...sampler, input: put(input, pick(a), 4, kept.length), output: put(output, snapped(pick(b), path === 'rotation' ? 1 / 16_384 : quadrants((most || 1) / 16_384)), b.row, kept.length) };
    }) };
  });
  const skins = listOf(json, 'skins').map((skin) => (skin.inverseBindMatrices === undefined ? skin : { ...skin, inverseBindMatrices: copy(skin.inverseBindMatrices) }));
  const images = listOf(json, 'images').map((image) => (image.bufferView === undefined ? image : { ...image, bufferView: block(model.blocks[Number(image.bufferView)]!, {}) }));
  if (failed) return undefined;
  const said: Json = { ...json, accessors, meshes: lighterMeshes };
  if (Array.isArray(json.extensionsUsed)) { said.extensionsUsed = json.extensionsUsed.filter((name) => name !== HINT); if (!(said.extensionsUsed as unknown[]).length) delete said.extensionsUsed; }
  if (animations.length) said.animations = animations;
  if (skins.length) said.skins = skins;
  if (images.length) said.images = images;
  return { bytes: saveModel({ json: said, views, blocks }), before, triangles: after, moved };
}
export { samePlace };
