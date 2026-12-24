/** The GLB file as parts that can be changed: its description, and one block of bytes for each of its views. */
import { dataUri, openGlb, type Json } from './modelFile';

export interface OpenModel { json: Json; views: Json[]; blocks: Uint8Array[] }
export const listOf = (json: Json, key: string): Json[] => (Array.isArray(json[key]) ? json[key] as Json[] : []);

/** Opens a GLB, or a glTF that holds all its data. Undefined when some of its data is in other files. */
export function openModel(bytes: Uint8Array): OpenModel | undefined {
  const isGlb = bytes[0] === 0x67 && bytes[1] === 0x6c;
  const { json, binary } = isGlb ? openGlb(bytes) : { json: JSON.parse(new TextDecoder().decode(bytes)) as Json, binary: undefined };
  const buffers = listOf(json, 'buffers').map((buffer, i) => (buffer.uri === undefined ? (i === 0 && isGlb ? binary : undefined) : dataUri(String(buffer.uri))));
  const views = listOf(json, 'bufferViews').map((view) => ({ ...view })), blocks: Uint8Array[] = [];
  for (const view of views) {
    const packed = packing(view), buffer = buffers[Number((packed ?? view).buffer)], from = Number((packed ?? view).byteOffset ?? 0), size = Number((packed ?? view).byteLength);
    if (!buffer || !(from + size <= buffer.length)) return undefined;
    blocks.push(buffer.subarray(from, from + size));
  }
  const whole = { ...json };
  if (json.images) whole.images = listOf(json, 'images').map((image) => {
    const held = image.uri === undefined ? undefined : dataUri(String(image.uri));
    if (!held) return image;
    const { uri, ...more } = image;
    views.push({});
    return { ...more, mimeType: image.mimeType ?? /^data:([^;,]+)/.exec(String(uri))?.[1], bufferView: blocks.push(held) - 1 };
  });
  if (listOf(whole, 'images').some((image) => image.uri !== undefined)) return undefined;
  return { json: whole, views, blocks };
}
export const PACKED_VIEW = ['EXT_meshopt_compression', 'KHR_meshopt_compression'];
export const packing = (view: Json): Json | undefined => { const more = view.extensions as Record<string, Json> | undefined; return more?.[PACKED_VIEW[0]!] ?? more?.[PACKED_VIEW[1]!]; };

/** The model as one GLB file with a single block of bytes, in the order given. */
export function saveModel({ json, views, blocks }: OpenModel): Uint8Array {
  let at = 0;
  const placed = views.map((view, i) => { const from = at; at += Math.ceil(blocks[i]!.length / 4) * 4; return { ...view, buffer: 0, byteOffset: from, byteLength: blocks[i]!.length }; });
  const { uri: _uri, extensions: _more, ...buffer } = listOf(json, 'buffers')[0] ?? {};
  const said: Json = { ...json, bufferViews: placed, buffers: [{ ...buffer, byteLength: at }] };
  if (!placed.length) { delete said.bufferViews; delete said.buffers; }
  const text = new TextEncoder().encode(JSON.stringify(said)), room = Math.ceil(text.length / 4) * 4, out = new Uint8Array(20 + room + (at ? 8 + at : 0)), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  out.fill(32, 20, 20 + room).set(text, 20);
  if (at) { view.setUint32(20 + room, at, true); view.setUint32(24 + room, 0x004e4942, true); }
  placed.forEach((item, i) => out.set(blocks[i]!, 28 + room + item.byteOffset));
  return out;
}
