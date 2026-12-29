/** Changes made to a picture before it is used: joining photos, taking something out, straightening a page, removing a background. */
import { stacked, together } from './stack';
import { canvasOf, drawing, throwIfStopped } from './decoder';
import { cleanEdges, cutOut } from './cutout';
import { CARD, type EditRequest, type SourceFacts } from './edits';
import { askLocal, type LocalTasks } from '@/lib/local/ai';
import { filled, flattened, inked, pageCorners, stitched, type Rgba } from './pixels';

const read = (canvas: HTMLCanvasElement) => drawing(canvas, true).getImageData(0, 0, canvas.width, canvas.height);
function reduced(picture: HTMLCanvasElement, longest: number): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height)), out = canvasOf(picture.width * scale, picture.height * scale);
  drawing(out, true).drawImage(picture, 0, 0, out.width, out.height);
  return out;
}
function canvasFrom({ width, height, data }: Rgba): HTMLCanvasElement {
  const out = canvasOf(width, height);
  drawing(out, true).putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return out;
}
/** Lets the page draw its progress between two long steps. */
const breath = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });

/** Work for a trained model on this device; without one (no network, declined, too old a browser) the caller has its own way. */
async function trained<Task extends 'fill' | 'matte' | 'pick'>(task: Task, input: LocalTasks[Task]['input'], signal?: AbortSignal): Promise<LocalTasks[Task]['output'] | undefined> {
  try { return await askLocal(task, input, { ...(signal ? { signal } : {}) }); } catch (error) { if (signal?.aborted) throw error; return undefined; }
}

export async function prepare(edit: EditRequest, tools: { picture(id: string, start: number): Promise<{ canvas: HTMLCanvasElement; facts: SourceFacts }>; replace(id: string, picture: HTMLCanvasElement): void; notes: string[]; signal?: AbortSignal }) {
  const { notes, signal } = tools, used = [...new Set(edit.parts.filter(part => part.video !== CARD).map(part => part.video))], startOf = (id: string) => edit.parts.find(part => part.video === id)?.start ?? 0;
  if (!used.length) return;
  if (edit.panorama) {
    const pictures: Rgba[] = [];
    for (const part of edit.parts) pictures.push(read(reduced((await tools.picture(part.video, 0)).canvas, 1100)));
    await breath();
    tools.replace(used[0]!, canvasFrom(stitched(pictures)));
    edit.parts = [{ video: used[0]!, speed: 1, end: 3 }];
  }
  if (edit.stack) {
    const pictures: Rgba[] = [];
    for (const part of edit.parts) { throwIfStopped(signal); const { canvas } = await tools.picture(part.video, 0), small = reduced(canvas, 3000); if (small.width < canvas.width && !pictures.length) notes.push('The photos were joined at 3000 points on the longer side.'); pictures.push(read(small)); await breath(); }
    const { laid, loose } = together(pictures);
    if (loose) notes.push(`${loose} of the photos could not be lined up by what they show and were taken as they lie, which is right only from a tripod.`);
    await breath();
    tools.replace(used[0]!, canvasFrom(stacked(laid, edit.stack)));
    edit.parts = [{ video: used[0]!, speed: 1, end: 3 }];
  }
  for (const id of new Set(edit.erase.map(one => one.video))) {
    const { canvas } = await tools.picture(id, startOf(id)), image = read(canvas), mask = new Uint8Array(image.width * image.height);
    for (const { video, region: [x, y, w, h] } of edit.erase) if (video === id) for (let v = Math.max(0, Math.floor(y * image.height)); v < Math.min(image.height, Math.ceil((y + h) * image.height)); v += 1) mask.fill(1, v * image.width + Math.max(0, Math.floor(x * image.width)), v * image.width + Math.min(image.width, Math.ceil((x + w) * image.width)));
    const redone = await trained('fill', { image, mask }, signal);
    if (!redone) for (const one of edit.erase) if (one.video === id) { throwIfStopped(signal); await breath(); filled(image, one.region); }
    tools.replace(id, canvasFrom(redone ?? image));
    notes.push('What stood in the marked area was filled in from its surroundings. Look closely before using it.');
  }
  if (edit.flatten) for (const id of new Set(edit.parts.map(part => part.video))) {
    const { canvas } = await tools.picture(id, startOf(id)), corners = edit.corners ?? pageCorners(read(reduced(canvas, 320)));
    if (!corners) throw new Error('no clear page was found in the picture; its four corners must be given as corners, clockwise from the top left');
    await breath();
    const page = flattened(read(reduced(canvas, 3000)), corners);
    if (edit.flatten !== 'only') inked(page, edit.flatten === 'ink');
    tools.replace(id, canvasFrom(page));
  }
  // A result that is not trustworthy is refused rather than handed over.
  if (edit.cutout) for (const id of new Set(edit.parts.filter(part => part.video !== CARD).map(part => part.video))) {
    throwIfStopped(signal);
    const { canvas } = await tools.picture(id, startOf(id)), small = reduced(canvas, 512), image = read(canvas), own = cutOut(image, read(small), edit.cutout.region);
    let { alpha } = own, { sure } = own, { share } = own;
    // A plain background is told apart by colour at once; anything harder goes to a model that knows what things look like.
    if (sure < 0.92 || !share) {
      const { region } = edit.cutout, found: Uint8Array | Uint8ClampedArray | undefined = region ? (await trained('pick', { image, box: region }, signal))?.mask.map(value => value * 255) : await trained('matte', { image }, signal), covered = found ? (found as Uint8Array).reduce((sum: number, value: number) => sum + value, 0) / 255 / found.length : 0;
      if (found && covered > 0.002 && covered < 0.995) { alpha = Uint8ClampedArray.from(found); sure = 1; share = covered; }
    }
    if (!share || sure < 0.35) throw new Error('the subject and its background are too alike in colour to be separated cleanly here. A photo with a plainer background works.');
    if (sure < 0.7) notes.push('Parts of the edge were hard to tell from the background. Look at the outline before using it.');
    if (edit.mask) for (let i = 0; i < alpha.length; i += 1) { image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = alpha[i]!; image.data[i * 4 + 3] = 255; }
    else { cleanEdges(image, alpha); for (let i = 0; i < alpha.length; i += 1) image.data[i * 4 + 3] = alpha[i]!; }
    tools.replace(id, canvasFrom(image));
  }
}
