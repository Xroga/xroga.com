/**
 * An attached 3D model on its way into a message and into a build. The message gets its description; a build that asks
 * for it gets the model itself as a module of the app, with its pictures made smaller when that is what it takes to fit.
 */
import { work, type Ask, type Told } from './aside';
import { fitted, gzip, type Fitted, type Picture } from './fit';
import { describeModel, ModelFileError } from './modelFile';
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

const canvasBytes = async (canvas: HTMLCanvasElement, type: string) => { const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.88)); return blob?.type === type ? { bytes: new Uint8Array(await blob.arrayBuffer()), type } : undefined; };
const redraw: Picture = async (bytes, type, side) => {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type }));
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const paper = canvas.getContext('2d', { willReadFrequently: true });
  paper?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  if (!paper) return undefined;
  const own = await canvasBytes(canvas, type);
  if (type !== 'image/png') return own;
  // A PNG with nothing see-through in it is far smaller as a JPEG.
  const { data } = paper.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return own;
  const photo = await canvasBytes(canvas, 'image/jpeg');
  return photo && (!own || photo.bytes.length < own.bytes.length) ? photo : own;
};

/** One piece of work beside the page. A worker that cannot start is no fault of the file, so the page does it then. */
export async function aside(ask: Ask): Promise<Told> {
  const here = () => work(ask, async () => { throw new Error('its compressed shapes cannot be unpacked in this browser'); });
  if (typeof Worker === 'undefined') return here();
  let worker: Worker;
  try { worker = new Worker(new URL('./readWorker.ts', import.meta.url)); } catch { return here(); }
  try {
    return await new Promise<Told>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<Told & { problem?: string }>) => (event.data.problem === undefined ? resolve(event.data) : reject(new ModelFileError(event.data.problem)));
      worker.onerror = () => { here().then(resolve, reject); };
      worker.postMessage(ask);
    });
  } finally { worker.terminate(); }
}

/** The model as text that fits in the app, or nothing when it cannot. */
async function packed(bytes: Uint8Array, file: string, told: Told, draw: Picture): Promise<(Omit<Fitted, 'bytes' | 'model'> & { text: string; plain: boolean; converted: boolean }) | undefined> {
  const room = Math.floor((PIECE * MOST_PIECES) / 4) * 3, info = told.info!;
  const said = async (data: Uint8Array) => { const zipped = await gzip(data), whole = zipped ?? data; return whole.length <= room ? { text: base64(whole), plain: !zipped } : undefined; };
  let model = told.plain ?? bytes, converted = Boolean(told.plain) && info.kind !== 'gltf' && !info.unpacked;
  if (!told.plain && info.kind !== 'glb') {
    // STL and OBJ go as they are when they fit; a GLB of the same shapes is far smaller.
    const whole = await said(bytes);
    if (whole) return { ...whole, ranges: [], converted: false };
    if (info.kind === 'gltf') return undefined;
    model = (await aside({ do: 'glb', bytes, file })).plain!;
    converted = true;
  }
  const groups = info.joined?.complete ? info.joined.groups.length : undefined;
  const fit = await fitted(model, room, {
    lighter: async (from, how) => (await aside({ do: 'lighter', bytes: from, how })).light, draw,
    sound: async (made) => { const joined = (await aside({ do: 'read', bytes: made, file: 'model.glb' })).info?.joined; return groups === undefined || (Boolean(joined?.complete) && joined!.groups.length <= groups); },
  });
  const text = fit && await said(fit.bytes);
  return text && { ...text, ranges: fit.ranges, side: fit.side, triangles: fit.triangles, moved: fit.moved, converted };
}

/** The text that goes with the message in place of the model. */
export async function readAttachedModel(file: File, draw: Picture = redraw): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let told: Told;
  try { told = await aside({ do: 'read', bytes, file: file.name }); } catch (error) {
    return `[The 3D model ${file.name} could not be read: ${error instanceof Error ? error.message : 'it is damaged'}. Say so plainly and do not guess what it shows.]`;
  }
  const info = told.info!, about = describeModel(info), name = slug(file.name);
  const broken = info.problems.some((item) => /missing|cut short|more files? that|holds no shapes/.test(item));
  const fit = broken ? undefined : await packed(bytes, file.name, told, draw).catch(() => undefined);
  if (fit) {
    holdModel({ name, info, plain: fit.plain, ranges: fit.ranges, packed: fit.text.match(new RegExp(`.{1,${PIECE}}`, 'g'))! });
  }
  const loader = fit?.converted ? 'GLTFLoader (the file was turned into GLB for the app)' : info.kind === 'stl' ? 'STLLoader (it gives one geometry with no material)' : info.kind === 'obj' ? 'OBJLoader (give it the text: new TextDecoder().decode(buffer))' : 'GLTFLoader';
  const decoder = info.unpacked ? ' Its shapes were unpacked, so it needs no decoder.' : info.extensions.includes('KHR_draco_mesh_compression') ? ' It needs DRACOLoader.' : info.extensions.includes('EXT_meshopt_compression') ? ' It needs MeshoptDecoder.' : '';
  const use = fit
    ? `The model itself is ready for an app built here: import { loadModel, modelUrl, parts, materials, animations } from './${name}.js' (the path from the file that imports it, in a module script or React). const buffer = await loadModel() is for ${loader} from three (parse it with parse or parseAsync); modelUrl() gives an address for useGLTF.${decoder} Do not write that file: it is added for you. Use the real part and material names above, never others.${fit.side || fit.triangles ? ` To fit in the app ${[fit.side ? `its pictures were reduced to ${fit.side} pixels` : '', fit.triangles ? `its shapes were simplified from ${fit.triangles[0].toLocaleString('en')} to ${fit.triangles[1].toLocaleString('en')} triangles (its surface moved by about ${Math.max(0.01, +(fit.moved! * 100).toFixed(2))}% of its size at most)` : ''].filter(Boolean).join(' and ')}; say so.` : ''} The model becomes part of the app, so anyone who can open the published app can take it.`
    : broken ? 'An app cannot use the file as it is: say what is wrong and how to export it again.'
      : 'The model is too large to carry inside an app built here. Build the app so the person opens the file in it (a file button and drag and drop), or so it loads from an address they give, and say so. Never draw a stand-in and call it their model.';
  const shown = broken ? '' : `\nIn an answer the file can be shown to turn and saved as STL, 3MF, OBJ or GLB, without any app, by a fenced block with the language model3d holding {"file":${JSON.stringify(file.name)}}.`;
  return `${about}${shown}\n${use}`;
}

/** What is wrong with model files a build wrote itself. Loose parts are told and not forced: a scene may be meant that way. */
export async function writtenModels(files: Record<string, string>): Promise<{ failures: string[]; checked: string[]; unchecked: string[] }> {
  const out = { failures: [] as string[], checked: [] as string[], unchecked: [] as string[] };
  await Promise.all(Object.entries(files).map(async ([file, body]) => {
    try {
      const info = (await aside({ do: 'read', bytes: new TextEncoder().encode(body), file })).info!;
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
