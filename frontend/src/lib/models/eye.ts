/**
 * Upload names lie: "eagle" is also a pistol and "lion" a pair of statues. Before a model is downloaded, its preview
 * picture is shown, with a few others and numbered, to Xroga's own model, which says which of them really are the thing.
 * Only those pictures and the few words asked for are sent. When nothing can look, the order by name stands.
 */
import type { ModelChoice } from './sources';

export interface EyeDeps {
  /** A small picture of each model, in order; undefined where its publisher no longer has one. */
  pictures?: (choices: readonly ModelChoice[]) => Promise<Array<Blob | undefined>>;
  /** One numbered sheet of the pictures, as a JPEG data address. */
  sheet?: (pictures: readonly Blob[]) => Promise<string>;
  /** Xroga's model: the numbers that are the thing, ["none"] when none is, [] when it could not look. */
  ask?: (words: string, sheet: string, count: number) => Promise<string[]>;
  memory?: Pick<Storage, 'getItem' | 'setItem'>;
}

const OBJAVERSE_ID = /objaverse-([A-Za-z0-9]{20,32})\.glb$/;
const PREVIEW = /^https:\/\/media\.sketchfab\.com\//;
const KEPT = 'xroga-model-looks';
// Measured on 2026-12-31 against the live model: a look takes 7 to 25 s.
const LONGEST_LOOK = 60_000;

async function preview(choice: ModelChoice): Promise<Blob | undefined> {
  const id = OBJAVERSE_ID.exec(choice.file)?.[1];
  if (!id) return;
  try {
    const about = await fetch(`https://api.sketchfab.com/v3/models/${id}`, { credentials: 'omit', signal: AbortSignal.timeout(8_000) });
    if (!about.ok) return;
    const images = ((await about.json()) as { thumbnails?: { images?: Array<{ url: string; width: number }> } }).thumbnails?.images ?? [];
    const small = [...images].sort((a, b) => a.width - b.width).find((image) => image.width >= 256);
    if (!small || !PREVIEW.test(small.url)) return;
    const picture = await fetch(small.url, { credentials: 'omit', signal: AbortSignal.timeout(8_000) });
    return picture.ok ? await picture.blob() : undefined;
  } catch {
    return;
  }
}

/** Three across, each cell numbered in its corner. */
async function drawSheet(pictures: readonly Blob[]): Promise<string> {
  const wide = 320, high = 200, canvas = document.createElement('canvas');
  canvas.width = wide * 3;
  canvas.height = high * Math.ceil(pictures.length / 3);
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = '#777';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  for (const [index, blob] of pictures.entries()) {
    const image = await createImageBitmap(blob), x = (index % 3) * wide, y = Math.floor(index / 3) * high;
    const scale = Math.min(wide / image.width, high / image.height);
    draw.drawImage(image, x + (wide - image.width * scale) / 2, y + (high - image.height * scale) / 2, image.width * scale, image.height * scale);
    image.close();
    draw.fillStyle = '#000';
    draw.fillRect(x, y, 34, 30);
    draw.fillStyle = '#fff';
    draw.font = 'bold 22px sans-serif';
    draw.fillText(String(index + 1), x + 9, y + 23);
  }
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function askXroga(words: string, sheet: string, count: number): Promise<string[]> {
  const { apiFetch } = await import('@/lib/api');
  const said = await apiFetch<{ findings?: string[] }>('/api/browser-builder/step', {
    method: 'POST',
    body: JSON.stringify({ step: 'review', attempt: crypto.randomUUID(), request: words, files: {}, picture: sheet, candidates: count }),
    signal: AbortSignal.timeout(LONGEST_LOOK),
  });
  return said.findings ?? [];
}

/** The choices that look like what was asked, best first; all of them, unchanged, when no look was possible. */
export async function checkByEye(words: string, choices: ModelChoice[], deps: EyeDeps = {}): Promise<ModelChoice[]> {
  if (!choices.length) return choices;
  const memory = deps.memory ?? globalThis.localStorage;
  const key = `${words.toLowerCase()}|${choices.map((choice) => choice.file).join(',')}`;
  let looks: Record<string, string[]> = {};
  try { looks = JSON.parse(memory?.getItem(KEPT) ?? '{}'); } catch { /* a spoiled note is started again */ }
  const byFile = (files: readonly string[]) => files.map((file) => choices.find((choice) => choice.file === file)).filter((one): one is ModelChoice => !!one);
  if (Array.isArray(looks[key])) return byFile(looks[key]);
  try {
    const found = await (deps.pictures ?? ((list) => Promise.all(list.map(preview))))(choices);
    const seen = choices.flatMap((choice, index) => (found[index] ? [{ choice, picture: found[index]! }] : []));
    if (!seen.length) return choices;
    const answer = await (deps.ask ?? askXroga)(words, await (deps.sheet ?? drawSheet)(seen.map((one) => one.picture)), seen.length);
    const picked = [...new Set(answer.map((value) => seen[Number(value) - 1]?.choice.file).filter((file): file is string => !!file))];
    // Neither a number nor "none" means nothing was judged, and nothing is remembered.
    if (!picked.length && !answer.some((value) => /^none$/i.test(value))) return choices;
    try { memory?.setItem(KEPT, JSON.stringify({ ...Object.fromEntries(Object.entries(looks).slice(-199)), [key]: picked })); } catch { /* full or closed storage only costs another look */ }
    return byFile(picked);
  } catch {
    return choices;
  }
}
