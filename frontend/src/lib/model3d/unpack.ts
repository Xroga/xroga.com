/** Turns a model whose shapes are compressed (Meshopt or Draco) into the same model with plain shapes, so that it can be measured and shown without a decoder. */
import { listOf, openModel, packing, PACKED_VIEW, saveModel } from './glb';
import type { Json } from './modelFile';
import { meshopt } from './meshopt';

/** What is used of Google's Draco decoder. */
interface DracoStatus { ok(): boolean; error_msg(): string }
interface DracoShape { ptr: number; num_faces(): number; num_points(): number }
interface DracoAttribute { ptr: number; num_components(): number }
interface DracoDecoder {
  DecodeArrayToMesh(data: Int8Array, size: number, into: DracoShape): DracoStatus;
  GetAttributeByUniqueId(shape: DracoShape, id: number): DracoAttribute;
  GetAttributeDataArrayForAllPoints(shape: DracoShape, attribute: DracoAttribute, type: number, size: number, to: number): boolean;
  GetTrianglesUInt32Array(shape: DracoShape, size: number, to: number): boolean;
}
export interface Draco { Decoder: new () => DracoDecoder; Mesh: new () => DracoShape; HEAPU8?: Uint8Array; HEAPF32: Float32Array; _malloc(size: number): number; _free(at: number): void; destroy(item: unknown): void; [type: string]: unknown }
export type LoadDraco = () => Promise<Draco>;

const DRACO = 'KHR_draco_mesh_compression', LANES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPES: Record<number, [string, number]> = { 5120: ['DT_INT8', 1], 5121: ['DT_UINT8', 1], 5122: ['DT_INT16', 2], 5123: ['DT_UINT16', 2], 5125: ['DT_UINT32', 4], 5126: ['DT_FLOAT32', 4] };

export const compressed = (json: Json): string | undefined => [DRACO, ...PACKED_VIEW].find((name) => [json.extensionsUsed, json.extensionsRequired].some((list) => Array.isArray(list) && list.includes(name)));

/** The plain model, or undefined when nothing in it is compressed. */
export async function unpack(bytes: Uint8Array, loadDraco: LoadDraco): Promise<Uint8Array | undefined> {
  const model = openModel(bytes);
  if (!model || !compressed(model.json)) return undefined;
  const { json, views, blocks } = model;
  views.forEach((view, i) => {
    const packed = packing(view);
    if (!packed) return;
    blocks[i] = meshopt(blocks[i]!, Number(packed.count), Number(packed.byteStride), String(packed.mode), String(packed.filter ?? 'NONE'));
    const { extensions: _gone, ...plain } = view;
    views[i] = plain;
  });
  const accessors = listOf(json, 'accessors').map((item) => ({ ...item }));
  let draco: Draco | undefined;
  const read = new Map<number, { shape: DracoShape; decoder: DracoDecoder }>(), done = new Set<number>(), emptied = new Set<number>();
  const put = (accessor: number, block: Uint8Array, count: number, extra: Json = {}) => {
    if (done.has(accessor) || !accessors[accessor]) return;
    done.add(accessor);
    const { byteOffset: _from, ...plain } = accessors[accessor]!;
    accessors[accessor] = { ...plain, count, bufferView: views.push({ ...extra }) - 1 };
    blocks.push(block);
  };
  for (const mesh of listOf(json, 'meshes')) for (const shape of (Array.isArray(mesh.primitives) ? mesh.primitives : []) as Json[]) {
    const packed = (shape.extensions as Record<string, Json> | undefined)?.[DRACO];
    if (!packed) continue;
    draco ??= await loadDraco();
    const at = Number(packed.bufferView);
    if (!read.has(at)) {
      const decoder = new draco.Decoder(), into = new draco.Mesh(), data = blocks[at]!, status = decoder.DecodeArrayToMesh(new Int8Array(data.buffer, data.byteOffset, data.length), data.length, into);
      if (!status.ok() || !into.ptr) throw new Error('its compressed shapes are damaged or cut short');
      read.set(at, { shape: into, decoder });
      emptied.add(at);
    }
    const { shape: open, decoder } = read.get(at)!, count = open.num_points(), faces = open.num_faces();
    const copy = (size: number, fill: (to: number) => boolean) => { const to = draco!._malloc(size); try { if (!fill(to)) throw new Error('its compressed shapes are damaged or cut short'); return new Uint8Array(draco!.HEAPF32.buffer, to, size).slice(); } finally { draco!._free(to); } };
    if (shape.indices !== undefined) {
      const wide = new Uint32Array(copy(faces * 12, (to) => decoder.GetTrianglesUInt32Array(open, faces * 12, to)).buffer), small = count < 65_535;
      const index = Number(shape.indices);
      put(index, new Uint8Array((small ? Uint16Array.from(wide) : wide).buffer), wide.length, { target: 34963 });
      if (accessors[index]) accessors[index] = { ...accessors[index]!, componentType: small ? 5123 : 5125 };
    }
    for (const [name, id] of Object.entries((packed.attributes ?? {}) as Record<string, number>)) {
      const to = Number(shape.attributes?.[name]), accessor = accessors[to], type = accessor && TYPES[Number(accessor.componentType)], lanes = accessor && LANES[String(accessor.type)];
      if (!type || !lanes || done.has(to)) continue;
      const width = lanes * type[1], stride = Math.ceil(width / 4) * 4;
      const tight = copy(count * width, (at) => decoder.GetAttributeDataArrayForAllPoints(open, decoder.GetAttributeByUniqueId(open, id), draco![type[0]] as number, count * width, at));
      let block = tight;
      if (stride !== width) { block = new Uint8Array(count * stride); for (let i = 0; i < count; i += 1) block.set(tight.subarray(i * width, (i + 1) * width), i * stride); }
      put(to, block, count, { target: 34962, ...(stride !== width ? { byteStride: stride } : {}) });
    }
    delete (shape.extensions as Record<string, Json>)[DRACO];
    if (!Object.keys(shape.extensions as object).length) delete shape.extensions;
  }
  for (const { shape, decoder } of read.values()) { draco!.destroy(shape); draco!.destroy(decoder); }
  // The packed blocks are not asked for any more; four bytes keep the numbers of the other views as they are.
  for (const at of emptied) blocks[at] = new Uint8Array(4);
  const gone = [DRACO, ...PACKED_VIEW], without = (list: unknown) => (Array.isArray(list) ? list.filter((name) => !gone.includes(name as string)) : []);
  const plain: Json = { ...json, accessors, extensionsUsed: without(json.extensionsUsed), extensionsRequired: without(json.extensionsRequired) };
  for (const key of ['extensionsUsed', 'extensionsRequired']) if (!(plain[key] as unknown[]).length) delete plain[key];
  return saveModel({ json: plain, views, blocks });
}
