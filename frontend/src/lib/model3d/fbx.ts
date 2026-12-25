/**
 * Reads FBX, the file most 3D shops and games hand out, both its binary and its text form: shapes with smooth surfaces,
 * colours, pictures held inside, names, places and sizes. Written from the form itself; no code of others is in it.
 * Movements and bones are left out, and the person is told.
 */
import { toGlb, type Shape } from './convert';
import { ModelFileError } from './modelFile';
import { Corners, cutFace, moved, scaled, still, times, turned, type Table } from './table';

type Value = number | string | boolean | Uint8Array | number[] | Float32Array | Float64Array | Int32Array;
interface Node { name: string; values: Value[]; inside: Node[] }
const MAGIC = 'Kaydara FBX Binary  \0', MOST = 400_000_000;
const damaged = () => new ModelFileError('the file is damaged or cut short');

async function inflate(bytes: Uint8Array, most: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), out = new Uint8Array(most);
  let at = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; if (at + value.length > most) { await reader.cancel(); throw damaged(); } out.set(value, at); at += value.length; }
  if (at !== most) throw damaged();
  return out;
}

async function binary(bytes: Uint8Array): Promise<Node[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), wide = view.getUint32(23, true) >= 7500, words = new TextDecoder(), waiting: Array<Promise<void>> = [];
  let total = 0;
  const long = (at: number) => (wide ? Number(view.getBigUint64(at, true)) : view.getUint32(at, true)), step = wide ? 8 : 4;
  const values = (at: number, count: number): Value[] => {
    const out: Value[] = [];
    for (let i = 0; i < count; i += 1) {
      const kind = String.fromCharCode(bytes[at]!); at += 1;
      if (kind === 'Y') { out.push(view.getInt16(at, true)); at += 2; } else if (kind === 'C' || kind === 'B') { out.push(bytes[at]! !== 0); at += 1; } else if (kind === 'I') { out.push(view.getInt32(at, true)); at += 4; }
      else if (kind === 'F') { out.push(view.getFloat32(at, true)); at += 4; } else if (kind === 'D') { out.push(view.getFloat64(at, true)); at += 8; } else if (kind === 'L') { out.push(String(view.getBigInt64(at, true))); at += 8; }
      else if (kind === 'S' || kind === 'R') { const n = view.getUint32(at, true), part = bytes.subarray(at + 4, at + 4 + n); if (part.length !== n) throw damaged(); out.push(kind === 'S' ? words.decode(part) : part); at += 4 + n; }
      else if ('fdlibc'.includes(kind)) {
        const n = view.getUint32(at, true), packed = view.getUint32(at + 4, true), size = view.getUint32(at + 8, true), each = kind === 'd' || kind === 'l' ? 8 : kind === 'b' || kind === 'c' ? 1 : 4, part = bytes.subarray(at + 12, at + 12 + size), place = out.push(0) - 1;
        if (part.length !== size || (total += n * each) > MOST) throw damaged();
        const read = (raw: Uint8Array) => { if (raw.length < n * each) throw damaged(); const own = raw.slice(0, n * each).buffer as ArrayBuffer; out[place] = kind === 'd' ? new Float64Array(own) : kind === 'f' ? new Float32Array(own) : kind === 'i' ? new Int32Array(own) : kind === 'l' ? Array.from(new BigInt64Array(own), Number) : new Uint8Array(own); };
        if (packed) waiting.push(inflate(part, n * each).then(read)); else read(part);
        at += 12 + size;
      } else throw damaged();
    }
    return out;
  };
  const nodes = (from: number, until: number, depth: number): Node[] => {
    const out: Node[] = [];
    for (let at = from; at + step * 3 + 1 <= until;) {
      const end = long(at), count = long(at + step), size = long(at + step * 2), n = bytes[at + step * 3]!, start = at + step * 3 + 1 + n;
      if (!end) break;
      if (end <= at || end > bytes.length || start + size > end || depth > 40) throw damaged();
      out.push({ name: words.decode(bytes.subarray(start - n, start)), values: values(start, count), inside: start + size < end ? nodes(start + size, end, depth + 1) : [] });
      at = end;
    }
    return out;
  };
  const tree = nodes(27, bytes.length, 0);
  await Promise.all(waiting);
  return tree;
}

/** The text form: Name: value, value { inside }, with long lists written as *count { a: … }. */
function written(text: string): Node[] {
  const TOKEN = /;[^\n]*|"([^"]*)"|([{}])|([A-Za-z_][\w|]*)\s*:|\*\d+|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([A-Za-z]\w*)|(,)/g, root: Node = { name: '', values: [], inside: [] }, open: Node[] = [root];
  let now = root;
  for (const [whole, quoted, brace, name, number, word] of text.matchAll(TOKEN)) {
    if (whole[0] === ';' || whole === ',' || whole[0] === '*') continue;
    if (brace === '{') open.push(now);
    else if (brace) { if (open.length > 1) open.pop(); } else if (name) { now = { name, values: [], inside: [] }; open.at(-1)!.inside.push(now); }
    else now.values.push(quoted !== undefined ? quoted : number !== undefined ? (number.length > 15 && !/[.eE]/.test(number) ? number : Number(number)) : word!);
  }
  // A long list stands one step deeper, under the name a.
  const lift = (node: Node) => { const list = node.inside.find((one) => one.name === 'a'); if (list) node.values = [list.values.map(Number)]; node.inside.forEach(lift); };
  lift(root);
  return root.inside;
}

const child = (node: Node | undefined, name: string) => node?.inside.find((one) => one.name === name);
const list = (node: Node | undefined): ArrayLike<number> | undefined => { const value = node?.values[0]; return typeof value === 'object' ? (value as ArrayLike<number>) : node && node.values.length > 1 ? node.values.map(Number) : undefined; };
const settings = (node: Node | undefined) => new Map((child(node, 'Properties70') ?? child(node, 'Properties60'))?.inside.map((one) => [String(one.values[0]), one.values.slice(one.name === 'P' ? 4 : 3)] as const) ?? []);
/** A name is kept with its kind behind two hidden signs, or before two colons in the text form. */
const called = (value: Value | undefined) => String(value ?? '').split('\0')[0]!.replace(/^\w+::/, '').trim();
const ORDER = ['XYZ', 'XZY', 'YZX', 'YXZ', 'ZXY', 'ZYX'], LINE: Record<string, number[]> = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
const spin = (v: readonly number[], order = 'XYZ') => times(...Array.from(order).reverse().map((axis) => turned(LINE[axis]!, v['XYZ'.indexOf(axis)] ?? 0)));
const back = (v: readonly number[]) => times(...Array.from('XYZ').map((axis, i) => turned(LINE[axis]!, -(v[i] ?? 0))));
const other = (v: readonly number[]) => v.map((one) => -one);

export async function readFbx(bytes: Uint8Array): Promise<{ plain: Uint8Array; left: string[] }> {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 400)), old = head.startsWith(MAGIC);
  if (!old && !/^\s*;\s*FBX|FBXHeaderExtension/.test(head)) throw new ModelFileError('it is not an FBX file, whatever its name says');
  let tree: Node[];
  try { tree = old ? await binary(bytes) : written(new TextDecoder().decode(bytes)); } catch (error) { throw error instanceof ModelFileError ? error : damaged(); }
  const top = (name: string) => tree.find((one) => one.name === name), objects = top('Objects')?.inside ?? [], byId = new Map(objects.map((one) => [String(one.values[0]), one]));
  const below = new Map<string, Array<{ id: string; as?: string }>>(), above = new Map<string, string[]>();
  for (const { values } of top('Connections')?.inside ?? []) { const id = String(values[1]), to = String(values[2]); below.set(to, [...(below.get(to) ?? []), { id, ...(values[3] !== undefined ? { as: String(values[3]) } : {}) }]); above.set(id, [...(above.get(id) ?? []), to]); }
  const under = (id: string, kind: string) => (below.get(id) ?? []).flatMap((one) => { const node = byId.get(one.id); return node?.name === kind ? [{ ...one, node }] : []; });
  if (!objects.length) throw new ModelFileError('it holds no shapes');

  const inside = new Map<string, Uint8Array>();
  for (const video of objects) if (video.name === 'Video') { const content = child(video, 'Content')?.values[0], bytesOf = content instanceof Uint8Array ? content : typeof content === 'string' && content.length > 100 ? Uint8Array.from(atob(content.replace(/\s/g, '')), (one) => one.charCodeAt(0)) : undefined; if (bytesOf?.length) inside.set(String(video.values[0]), bytesOf); }
  let away = 0;
  const looks = new Map<string, Pick<Shape, 'paint' | 'look' | 'picture' | 'cover'>>();
  for (const one of objects) if (one.name === 'Material') {
    const id = String(one.values[0]), said = settings(one), colour = (said.get('DiffuseColor') ?? said.get('Diffuse') ?? [0.8, 0.8, 0.8]).map(Number), strong = Number(said.get('DiffuseFactor')?.[0] ?? 1), seen = said.has('Opacity') ? Number(said.get('Opacity')![0]) : 1 - Number(said.get('TransparencyFactor')?.[0] ?? 0) * (said.has('TransparentColor') ? Number(said.get('TransparentColor')![0]) : 1);
    const texture = under(id, 'Texture').find((link) => /Diffuse|BaseColor|base_color/i.test(link.as ?? '')), held = texture && under(texture.id, 'Video').map((video) => inside.get(video.id)).find(Boolean);
    const mime = held && (held[0] === 0x89 ? 'image/png' : held[0] === 0xff && held[1] === 0xd8 ? 'image/jpeg' : undefined);
    if (texture && !mime) away += 1;
    // Colours are written as light here, and Shape takes them as signs of a screen.
    const screen = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v * strong) ** (1 / 2.2))).toString(16).padStart(2, '0');
    looks.set(id, { look: called(one.values[1]) || 'Material', paint: mime ? '#ffffff' : `#${colour.slice(0, 3).map(screen).join('')}`, ...(mime ? { picture: { bytes: held!, mime } } : {}), ...(seen < 0.999 && seen > 0.01 ? { cover: seen } : {}) });
  }

  /** The shape of a mesh, one part for each of its materials. */
  const made = new Map<string, Array<{ at: number; shape: ReturnType<Corners['shape']> }>>();
  const mesh = (id: string, node: Node) => {
    const had = made.get(id);
    if (had) return had;
    const points = list(child(node, 'Vertices')), turns = list(child(node, 'PolygonVertexIndex')), groups = new Map<number, Corners>();
    if (!points?.length || !turns?.length) { made.set(id, []); return []; }
    const layer = (name: string, value: string, index: string) => { const one = child(node, name), all = list(child(one, value)); return one && all ? { all, index: list(child(one, index)), how: String(child(one, 'MappingInformationType')?.values[0] ?? 'ByPolygonVertex') } : undefined; };
    const smooth = layer('LayerElementNormal', 'Normals', 'NormalsIndex'), places = layer('LayerElementUV', 'UV', 'UVIndex'), kinds = layer('LayerElementMaterial', 'Materials', 'Materials');
    const pick = (from: typeof smooth, size: number, corner: number, vertex: number, face: number) => { if (!from) return undefined; let at = /^ByPolygonVertex$/.test(from.how) ? corner : /^ByVert/.test(from.how) ? vertex : from.how === 'ByPolygon' ? face : 0; if (from.index) at = from.index[at]!; return at >= 0 && at * size + size <= from.all.length ? Array.from({ length: size }, (_, k) => from.all[at * size + k]!) : undefined; };
    for (let i = 0, start = 0, face = 0; i < turns.length; i += 1) {
      if (turns[i]! >= 0) continue;
      const kind = kinds ? (kinds.how === 'AllSame' ? kinds.all[0]! : kinds.all[face] ?? 0) : 0, corners = groups.get(kind) ?? new Corners(), count = i - start + 1;
      groups.set(kind, corners);
      const corner = (k: number) => { const at = start + k, vertex = turns[at]! < 0 ? ~turns[at]! : turns[at]!; if (vertex * 3 + 2 >= points.length) throw new ModelFileError('it has faces that point at corners it does not have'); return [[points[vertex * 3]!, points[vertex * 3 + 1]!, points[vertex * 3 + 2]!], pick(smooth, 3, at, vertex, face), pick(places, 2, at, vertex, face)] as const; };
      if (count > 2) { const own = Array.from({ length: count }, (_, k) => corner(k)); for (const three of cutFace(own.map(([spot]) => spot))) for (const c of three) corners.add(...own[c]!); }
      start = i + 1; face += 1;
    }
    const out = [...groups].filter(([, corners]) => corners.index.length).map(([at, corners]) => ({ at, shape: corners.shape() }));
    made.set(id, out);
    return out;
  };

  const shapes: Shape[] = [], own = new Map<string, Table>(), hidden = objects.some((one) => one.name === 'Deformer');
  const place = (id: string, depth = 0): Table => {
    const known = own.get(id), node = byId.get(id);
    if (known) return known;
    if (!node || node.name !== 'Model' || depth > 200) return still();
    const said = settings(node), v = (name: string, usual = 0) => { const got = said.get(name); return got && got.length >= 3 ? got.slice(0, 3).map(Number) : [usual, usual, usual]; };
    const turning = v('RotationPivot'), sizing = v('ScalingPivot'), self = times(moved(v('Lcl Translation')), moved(v('RotationOffset')), moved(turning), spin(v('PreRotation')), spin(v('Lcl Rotation'), ORDER[Number(said.get('RotationOrder')?.[0] ?? 0)] ?? 'XYZ'), back(v('PostRotation')), moved(other(turning)), moved(v('ScalingOffset')), moved(sizing), scaled(v('Lcl Scaling', 1)), moved(other(sizing)));
    const parent = above.get(id)?.find((one) => byId.get(one)?.name === 'Model'), all = parent ? times(place(parent, depth + 1), self) : self;
    own.set(id, all);
    return all;
  };
  for (const model of objects) {
    if (model.name !== 'Model') continue;
    const id = String(model.values[0]), name = called(model.values[1]) || `part ${shapes.length + 1}`, looksOf = under(id, 'Material').map((one) => looks.get(one.id)), said = settings(model), v = (key: string, usual = 0) => said.get(key)?.slice(0, 3).map(Number) ?? [usual, usual, usual];
    if (Number(said.get('Visibility')?.[0] ?? 1) === 0) continue;
    const at = times(place(id), moved(v('GeometricTranslation')), spin(v('GeometricRotation')), scaled(v('GeometricScaling', 1)));
    for (const geometry of under(id, 'Geometry')) for (const part of mesh(geometry.id, geometry.node)) { const look = looksOf[part.at] ?? looksOf[0]; shapes.push({ name: look?.look && looksOf.length > 1 ? `${name} (${look.look})` : name, ...part.shape, at, ...look }); }
    if (shapes.length > 20_000) throw new ModelFileError('it holds more parts than can be read here');
  }
  if (!shapes.length) throw new ModelFileError('it holds no shapes: only movements, lights or curves');
  const world = settings(top('GlobalSettings')), unit = (Number(world.get('UnitScaleFactor')?.[0] ?? 1) || 1) / 100, up = Number(world.get('UpAxis')?.[0] ?? 1), upSign = Number(world.get('UpAxisSign')?.[0] ?? 1);
  const turn = up === 2 ? turned([1, 0, 0], -90 * upSign) : up === 0 ? turned([0, 0, 1], 90 * upSign) : upSign < 0 ? turned([1, 0, 0], 180) : still();
  return { plain: toGlb(shapes, times(turn, scaled([unit, unit, unit]))), left: [...(objects.some((one) => one.name === 'AnimationCurve') || hidden ? ['its movements and bones were left out: the parts stand as they were first placed'] : []), ...(away ? [`${away === 1 ? 'one picture of its surface is a separate file and was' : `${away} pictures of its surfaces are separate files and were`} left out, so only the plain colour is shown`] : [])] };
}
