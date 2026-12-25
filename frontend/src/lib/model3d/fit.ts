/** Finds the least harmful way for a model to fit inside an app: shapes and pictures are made lighter step by step, each no more than it takes. */
import { listOf, openModel, saveModel } from './glb';
import { lighter, type Lightness } from './lighter';
import { squeeze, type Range } from './squeeze';

export type Picture = (bytes: Uint8Array, type: string, side: number) => Promise<{ bytes: Uint8Array; type: string } | undefined>;
export interface Fitted { bytes: Uint8Array; /** The model as it is once restored. */ model: Uint8Array; ranges: Range[]; side?: number; triangles?: [before: number, after: number]; moved?: number }

export async function gzip(bytes: Uint8Array): Promise<Uint8Array | undefined> {
  if (typeof CompressionStream === 'undefined') return undefined;
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** The same model with smaller pictures: shapes, parts, names and movements stay exactly as they were. */
export async function withSmallerPictures(bytes: Uint8Array, side: number, draw: Picture): Promise<Uint8Array | undefined> {
  const model = openModel(bytes);
  if (!model) return undefined;
  let changed = false;
  const images = await Promise.all(listOf(model.json, 'images').map(async (image) => {
    const at = Number(image.bufferView), old = model.blocks[at];
    if (!old || !/^image\/(?:png|jpeg|webp)$/.test(String(image.mimeType))) return image;
    const small = await draw(old, String(image.mimeType), side).catch(() => undefined);
    if (!small || small.bytes.length >= old.length) return image;
    changed = true;
    model.views.push({});
    return { ...image, mimeType: small.type, bufferView: model.blocks.push(small.bytes) - 1 };
  }));
  if (!changed) return undefined;
  // What the old pictures took is given back; an emptied block keeps the numbers of the others as they are.
  const asked = new Set([...images, ...listOf(model.json, 'accessors')].map((item) => Number(item.bufferView)));
  model.blocks.forEach((_, i) => { if (!asked.has(i) && listOf(model.json, 'images').some((image) => Number(image.bufferView) === i)) model.blocks[i] = new Uint8Array(4); });
  return saveModel({ ...model, json: { ...model.json, images } });
}

const SHAPES: ReadonlyArray<Lightness | undefined> = [undefined, {}, { round: true }, { round: true, keep: 0.5, limit: 0.002 }, { round: true, keep: 0.25, limit: 0.005 }, { round: true, keep: 0.1, limit: 0.01 }, { round: true, keep: 0.04, limit: 0.02 }];
const SIDES = [Infinity, 1024, 512, 256];
/** Pairs of steps, the least harmful first. The first three steps for shapes cannot be seen. */
const ORDER = SHAPES.flatMap((_, shape) => SIDES.map((_, side) => ({ shape, side, harm: Math.max(0, shape - 2) * 1.1 + side }))).sort((a, b) => a.harm - b.harm || a.shape - b.shape);

export interface Steps { lighter(bytes: Uint8Array, how: Lightness): Promise<ReturnType<typeof lighter>>; draw: Picture; /** Whether the parts still hold together as they did. */ sound(bytes: Uint8Array): Promise<boolean> }

export async function fitted(bytes: Uint8Array, room: number, steps: Steps): Promise<Fitted | undefined> {
  const zip = async (part: Uint8Array) => (await gzip(part))?.length ?? part.length;
  const pack = async (model: Uint8Array) => { const packed = await squeeze(model, zip); return packed && packed.ranges.length ? { bytes: packed.bytes, model, ranges: packed.ranges } : { bytes: model, model, ranges: [] as Range[] }; };
  const all = openModel(bytes);
  if (!all) return undefined;
  const base = saveModel(all), images = listOf(all.json, 'images');
  const shapes = SHAPES.map(() => undefined as Promise<{ made: Uint8Array; size: number; triangles?: [number, number]; moved?: number } | undefined> | undefined), sides = SIDES.map(() => undefined as Promise<{ made: Uint8Array; size: number }> | undefined);
  // Pictures do not shrink when zipped, so they are left out of the zipping and only counted.
  const bare = (model: Uint8Array) => { const open = openModel(model)!; for (const image of listOf(open.json, 'images')) if (image.bufferView !== undefined) open.blocks[Number(image.bufferView)] = new Uint8Array(4); return saveModel(open); };
  const pictureBytes = (model: Uint8Array) => { const open = openModel(model)!, seen = new Set<number>(); return listOf(open.json, 'images').reduce((sum, image) => { const at = Number(image.bufferView); if (seen.has(at) || !open.blocks[at]) return sum; seen.add(at); return sum + open.blocks[at]!.length; }, 0); };
  const shapeStep = (i: number) => (shapes[i] ??= (async () => {
    const how = SHAPES[i], light = how ? await steps.lighter(base, how) : undefined;
    if (how && !light) return undefined;
    const made = light?.bytes ?? base, size = await zip((await pack(bare(made))).bytes);
    return { made, size, ...(light && light.triangles < light.before ? { triangles: [light.before, light.triangles] as [number, number], moved: light.moved } : {}) };
  })());
  const sideStep = (i: number) => (sides[i] ??= (async () => { const made = i && images.length ? await withSmallerPictures(base, SIDES[i]!, steps.draw) ?? base : base; return { made, size: pictureBytes(made) }; })());
  for (const { shape, side } of ORDER) {
    if (side && !images.length) continue;
    const pictures = await sideStep(side);
    if (pictures.size > room) continue;
    // Rounded shapes tell how small fewer triangles can make them, so a step that cannot be enough is not tried.
    const share = SHAPES[shape]?.keep, round = share && await shapeStep(2);
    if (round && round.size * share * 0.85 + pictures.size * 0.97 > room) continue;
    const form = await shapeStep(shape);
    // Pictures hardly shrink when zipped, so the two sizes add up; a little is left for the zip's own estimate.
    if (!form || form.size + pictures.size * 0.97 > room) continue;
    const made = side ? await withSmallerPictures(form.made, SIDES[side]!, steps.draw) ?? form.made : form.made, packed = await pack(made);
    if ((await zip(packed.bytes)) > room || (form.triangles && !(await steps.sound(made)))) continue;
    return { ...packed, ...(side ? { side: SIDES[side]! } : {}), ...(form.triangles ? { triangles: form.triangles, moved: form.moved } : {}) };
  }
  return undefined;
}
