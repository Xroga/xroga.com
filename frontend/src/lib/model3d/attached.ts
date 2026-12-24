/**
 * An attached 3D model on its way into a message and into a build. The message gets its description; a build that asks
 * for it gets the model itself as a module of the app, with its pictures made smaller when that is what it takes to fit.
 */
import { describeModel, ModelFileError, openGlb, readModel, type ModelInfo } from './modelFile';
import { holdModel } from './modelModule';

/** Every place a build is saved or published accepts files up to 400,000 characters. */
const PIECE = 380_000;
/** More than this would crowd the person's other builds out of the browser's storage. */
const MOST_PIECES = 3;

const slug = (file: string) => `xroga-model-${file.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-\d$/, (end) => end.replace('-', '')) || 'object'}`;

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_766) text += btoa(String.fromCharCode(...bytes.subarray(i, i + 32_766)));
  return text;
}
async function gzip(bytes: Uint8Array): Promise<Uint8Array | undefined> {
  if (typeof CompressionStream === 'undefined') return undefined;
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

type Picture = (bytes: Uint8Array, type: string, side: number) => Promise<Uint8Array | undefined>;
const redraw: Picture = async (bytes, type, side) => {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type }));
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  return blob?.type === type ? new Uint8Array(await blob.arrayBuffer()) : undefined;
};

/** The same model with smaller pictures: shapes, parts, names and movements stay exactly as they were. */
export async function withSmallerPictures(bytes: Uint8Array, side: number, draw: Picture = redraw): Promise<Uint8Array | undefined> {
  const { json, binary } = openGlb(bytes);
  const views = json.bufferViews as Array<{ buffer: number; byteOffset?: number; byteLength: number }> | undefined;
  const images = (json.images ?? []) as Array<{ bufferView?: number; mimeType?: string }>;
  if (!binary || !views || json.buffers?.length !== 1 || JSON.stringify(json.extensionsUsed ?? []).includes('meshopt') || !images.some((image) => image.bufferView !== undefined)) return undefined;
  const changed = new Map<number, Uint8Array>();
  for (const image of images) {
    const view = image.bufferView === undefined ? undefined : views[image.bufferView];
    if (!view || !/^image\/(?:png|jpeg)$/.test(image.mimeType ?? '')) continue;
    const old = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const small = await draw(old, image.mimeType!, side).catch(() => undefined);
    if (small && small.length < old.length) changed.set(image.bufferView!, small);
  }
  if (!changed.size) return undefined;
  const parts = views.map((view, index) => changed.get(index) ?? binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  let at = 0;
  const placed = views.map((view, index) => { const from = at; at += Math.ceil(parts[index]!.length / 4) * 4; return { ...view, byteOffset: from, byteLength: parts[index]!.length }; });
  const text = new TextEncoder().encode(JSON.stringify({ ...json, bufferViews: placed, buffers: [{ ...json.buffers[0], byteLength: at }] }));
  const room = Math.ceil(text.length / 4) * 4, out = new Uint8Array(28 + room + at), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  out.fill(32, 20, 20 + room).set(text, 20);
  view.setUint32(20 + room, at, true); view.setUint32(24 + room, 0x004e4942, true);
  placed.forEach((item, index) => out.set(parts[index]!, 28 + room + item.byteOffset));
  return out;
}

/** The model as text that fits in the app, or nothing when it cannot. */
async function packed(bytes: Uint8Array, info: ModelInfo, draw?: Picture): Promise<{ text: string; smaller?: number; plain: boolean } | undefined> {
  const fit = async (data: Uint8Array) => {
    const zipped = await gzip(data), text = Math.ceil((zipped ?? data).length / 3) * 4 <= PIECE * MOST_PIECES ? base64(zipped ?? data) : undefined;
    return text === undefined ? undefined : { text, plain: !zipped };
  };
  const whole = await fit(bytes);
  if (whole || info.kind !== 'glb') return whole;
  const pictures = info.textures.reduce((sum, item) => sum + (item.bytes ?? 0), 0);
  // Shapes shrink to about half when packed, so when they alone are far too large no picture is worth redrawing.
  if (!pictures || (bytes.length - pictures) * 0.5 > PIECE * MOST_PIECES * 0.75) return undefined;
  for (const side of [1024, 512, 256]) {
    const smaller = await withSmallerPictures(bytes, side, draw), fits = smaller && await fit(smaller);
    if (fits) return { ...fits, smaller: side };
  }
  return undefined;
}

async function readAside(bytes: Uint8Array, file: string): Promise<ModelInfo> {
  if (typeof Worker === 'undefined') return readModel(bytes, file);
  let worker: Worker;
  try { worker = new Worker(new URL('./readWorker.ts', import.meta.url)); } catch { return readModel(bytes, file); }
  try {
    return await new Promise<ModelInfo>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ info?: ModelInfo; problem?: string }>) => (event.data.info ? resolve(event.data.info) : reject(new ModelFileError(event.data.problem)));
      // A worker that cannot start is no fault of the file.
      worker.onerror = () => { try { resolve(readModel(bytes, file)); } catch (error) { reject(error as Error); } };
      worker.postMessage({ bytes, file });
    });
  } finally { worker.terminate(); }
}

/** The text that goes with the message in place of the model. */
export async function readAttachedModel(file: File, draw?: Picture): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let info: ModelInfo;
  try { info = await readAside(bytes, file.name); } catch (error) {
    return `[The 3D model ${file.name} could not be read: ${error instanceof Error ? error.message : 'it is damaged'}. Say so plainly and do not guess what it shows.]`;
  }
  const about = describeModel(info), name = slug(file.name);
  const broken = info.problems.some((item) => /missing|cut short|more files? that|holds no shapes/.test(item));
  const fit = broken ? undefined : await packed(bytes, info, draw).catch(() => undefined);
  if (fit) {
    holdModel({ name, info, plain: fit.plain, packed: fit.text.match(new RegExp(`.{1,${PIECE}}`, 'g'))! });
  }
  const loader = info.kind === 'stl' ? 'STLLoader (it gives one geometry with no material)' : info.kind === 'obj' ? 'OBJLoader (give it the text: new TextDecoder().decode(buffer))' : 'GLTFLoader';
  const decoder = info.extensions.includes('KHR_draco_mesh_compression') ? ' It needs DRACOLoader.' : info.extensions.includes('EXT_meshopt_compression') ? ' It needs MeshoptDecoder.' : '';
  const use = fit
    ? `The model itself is ready for an app built here: import { loadModel, modelUrl, parts, materials, animations } from './${name}.js' (the path from the file that imports it, in a module script or React). const buffer = await loadModel() is for ${loader} from three (parse it with parse or parseAsync); modelUrl() gives an address for useGLTF.${decoder} Do not write that file: it is added for you. Use the real part and material names above, never others.${fit.smaller ? ` Its pictures were reduced to ${fit.smaller} pixels to fit; say so.` : ''} The model becomes part of the app, so anyone who can open the published app can take it.`
    : broken ? 'An app cannot use the file as it is: say what is wrong and how to export it again.'
      : 'The model is too large to carry inside an app built here. Build the app so the person opens the file in it (a file button and drag and drop), or so it loads from an address they give, and say so. Never draw a stand-in and call it their model.';
  return `${about}\n${use}`;
}

/** What is wrong with model files a build wrote itself. Loose parts are told and not forced: a scene may be meant that way. */
export async function writtenModels(files: Record<string, string>): Promise<{ failures: string[]; checked: string[]; unchecked: string[] }> {
  const out = { failures: [] as string[], checked: [] as string[], unchecked: [] as string[] };
  await Promise.all(Object.entries(files).map(async ([file, body]) => {
    try {
      const info = await readAside(new TextEncoder().encode(body), file);
      // The pictures and data a .gltf names may be other files of the app, which are not read here.
      const wrong = info.problems.filter((item) => !/more files? that/.test(item));
      out.failures.push(...wrong.map((item) => `${file}: ${item}`));
      if (!info.measured || !info.joined?.complete) { out.unchecked.push(`Whether the parts of ${file} are joined was not checked`); return; }
      const loose = info.joined.groups.slice(1).filter((group) => !group.stands);
      if (loose.length) out.unchecked.push(`In ${file} ${loose.slice(0, 3).map((group) => group.parts[0]).join(', ')} ${loose.length === 1 ? 'touches' : 'touch'} no other part`);
      if (!wrong.length) out.checked.push(`Read ${file}: ${info.parts.length} ${info.parts.length === 1 ? 'part' : 'parts'}, ${info.triangles.toLocaleString('en')} triangles`);
    } catch (error) {
      out.failures.push(`${file} is not a model that opens: ${error instanceof Error ? error.message : 'it is damaged'}`);
    }
  }));
  return out;
}
