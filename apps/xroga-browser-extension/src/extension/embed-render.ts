// Text to meaning vectors on the device (runs in the offscreen document): the MiniLM sentence model (Apache-2.0, all-MiniLM-L6-v2, 384 numbers per text, quantised ONNX, about 23 MB) through
// transformers.js, downloaded on first use and kept by the browser cache. Vectors come back length-normalised and quantised to whole numbers from -127 to 127, one base64 string each, which is
// small enough to keep beside the text they stand for. Nothing leaves the device but the one model download.
import { loadTransformers } from './speech';

export const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';
export const EMBED_DIMS = 384;

type Extract = (texts: string[], options: { pooling: 'mean'; normalize: boolean }) => Promise<{ data: Float32Array; dims: number[] }>;
let extractor: Promise<Extract> | undefined;
function load(): Promise<Extract> {
  extractor ??= (async () => {
    const tf = await loadTransformers();
    return (await tf.pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8', device: 'wasm' })) as unknown as Extract;
  })();
  extractor.catch(() => (extractor = undefined));
  return extractor;
}

export function toBase64(bytes: Int8Array): string {
  let bin = '';
  const u = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** One base64 vector per text, in order. Long texts are cut by the model at its own limit (about 256 words). */
export async function embedTexts(texts: string[]): Promise<{ model: string; vectors: string[] }> {
  const run = await load();
  const vectors: string[] = [];
  // a few at a time: one pass over many long passages would hold all their activations at once
  for (let i = 0; i < texts.length; i += 8) {
    const batch = texts.slice(i, i + 8).map(t => t.replace(/\s+/g, ' ').trim().slice(0, 2000) || ' ');
    const out = await run(batch, { pooling: 'mean', normalize: true });
    const dims = out.dims[out.dims.length - 1] ?? EMBED_DIMS;
    for (let k = 0; k < batch.length; k++) {
      const q = new Int8Array(dims);
      for (let d = 0; d < dims; d++) q[d] = Math.max(-127, Math.min(127, Math.round(out.data[k * dims + d]! * 127)));
      vectors.push(toBase64(q));
    }
  }
  return { model: EMBED_MODEL, vectors };
}
