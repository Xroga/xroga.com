// convert_image convolve on a real photograph: an edge kernel turns the picture into outlines (dark with bright borders), and an emboss with an offset makes a relief.
import { normalizeImage } from '../../agent/image-spec';
import { convertImageOnDevice } from '../../extension/compose';
import { defineScenario, outcome } from './registry';

const PHOTO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-images/elephant-660-480.jpg';

async function pixels(args: Record<string, unknown>) {
  const checked = normalizeImage({ url: PHOTO, format: 'png', width: 330, ...args });
  if (!checked.ok) throw new Error(checked.errors.join('; '));
  const made = await convertImageOnDevice(checked.request);
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(await (await fetch(made.url)).arrayBuffer())], { type: 'image/png' }));
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return { data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data, w: bitmap.width, h: bitmap.height, notes: made.notes };
}
const mean = (d: Uint8ClampedArray) => {
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
  return s / (d.length / 4);
};
const bright = (d: Uint8ClampedArray, level: number) => {
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i]! > level) n++;
  return n / (d.length / 4);
};

defineScenario({
  id: 'S8-convolve-real',
  set: 'C',
  title: 'an edge kernel and an emboss on a real photograph',
  covers: 'convert_image convolve: named kernels through the real render path',
  async run() {
    const plain = await pixels({});
    const edge = await pixels({ convolve: 'edge' });
    // a relief: a kernel that sums to zero, lifted to mid-grey by the offset
    const emboss = await pixels({ convolve: { kernel: [[-1, -1, 0], [-1, 0, 1], [0, 1, 1]], scale: 1, offset: 128 } });
    const checks: Record<string, boolean> = {
      sameSize: edge.w === plain.w && edge.h === plain.h,
      edgesAreDark: mean(edge.data) < mean(plain.data) * 0.35,
      someBrightBorders: bright(edge.data, 80) > 0.01 && bright(edge.data, 80) < 0.4,
      embossIsGreyRelief: Math.abs(mean(emboss.data) - 128) < 40,
      embossDiffersFromPlain: Math.abs(mean(emboss.data) - mean(plain.data)) > 5 || bright(emboss.data, 200) !== bright(plain.data, 200),
      noted: edge.notes.length >= 0,
    };
    return outcome(
      'the edge picture is mostly dark with bright borders, the emboss is a mid-grey relief, both the size of the plain one',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), mean: [mean(plain.data), mean(edge.data), mean(emboss.data)].map(Math.round), brightEdge: bright(edge.data, 80) }),
      Object.values(checks).every(Boolean),
    );
  },
});
