// Shapes that draw themselves on a real render: a rectangle outline comes on over two seconds, a filled one fills after its outline, an arrow draws shaft then head, and a passing flash shows only a stretch.
import { previewOnDevice } from '../../extension/compose';
import { defineScenario, outcome } from './registry';

const pixels = async (base64: string) => {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height - 18);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, -18);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
};
const near = (px: Uint8ClampedArray, c: [number, number, number], tol = 70) => {
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i]! - c[0]) < tol && Math.abs(px[i + 1]! - c[1]) < tol && Math.abs(px[i + 2]! - c[2]) < tol) n++;
  return n;
};
const clip = (layer: object) => ({ width: 640, height: 360, fps: 15, clips: [{ duration: 5, layers: [{ type: 'fill-color', color: '#101820' }, layer] }] });
const YELLOW: [number, number, number] = [250, 204, 21];

defineScenario({
  id: 'S6-shape-draw',
  set: 'C',
  title: 'outlines that draw themselves on a real render: a box, a filled box, an arrow, a passing flash',
  covers: 'compose_video shape draw: Create (outline drawn on over draw seconds), DrawBorderThenFill (fill after the outline), arrow with a head, passing flash',
  async run() {
    const box = clip({ type: 'shape', shape: 'rect', color: '#facc15', stroke: 6, draw: 2, x: 0.2, y: 0.2, width: 0.6, height: 0.6 });
    const b1 = near(await pixels((await previewOnDevice(box, [0.4])).base64), YELLOW);
    const b2 = near(await pixels((await previewOnDevice(box, [1.2])).base64), YELLOW);
    const b3 = near(await pixels((await previewOnDevice(box, [3])).base64), YELLOW);
    const filled = clip({ type: 'shape', shape: 'ellipse', color: '#facc15', stroke: 0, draw: 1, x: 0.2, y: 0.2, width: 0.6, height: 0.6 });
    const f1 = near(await pixels((await previewOnDevice(filled, [0.8])).base64), YELLOW);
    const f2 = near(await pixels((await previewOnDevice(filled, [3])).base64), YELLOW);
    const arrow = clip({ type: 'shape', shape: 'arrow', color: '#facc15', stroke: 6, draw: 2, x: 0.1, y: 0.2, width: 0.7, height: 0.6 });
    const a1 = near(await pixels((await previewOnDevice(arrow, [0.5])).base64), YELLOW);
    const a2 = near(await pixels((await previewOnDevice(arrow, [3])).base64), YELLOW);
    const flash = clip({ type: 'shape', shape: 'rect', color: '#facc15', stroke: 6, draw: 2, passing: true, x: 0.2, y: 0.2, width: 0.6, height: 0.6 });
    const p1 = near(await pixels((await previewOnDevice(flash, [1])).base64), YELLOW);
    const p2 = near(await pixels((await previewOnDevice(flash, [4])).base64), YELLOW);
    const checks: Record<string, boolean> = {
      outlineGrows: b1 > 100 && b2 > b1 * 1.5 && b3 > b2 * 1.2,
      fillAfterOutline: f2 > f1 * 4 && f2 > 20000,
      arrowGrows: a1 > 50 && a2 > a1 * 1.5,
      passingOnlyAStretch: p1 > 100 && p1 < b3 * 0.6 && p2 < 50,
    };
    return outcome(
      'an outline that grows, a fill that follows it, an arrow that grows, a flash that is only a stretch and is gone afterwards',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), box: [b1, b2, b3], filled: [f1, f2], arrow: [a1, a2], flash: [p1, p2] }),
      Object.values(checks).every(Boolean),
    );
  },
});

defineScenario({
  id: 'S6-text-write',
  set: 'C',
  title: 'text that is written: the outline of the letters sweeps in, then the fill comes',
  covers: 'compose_video text look write (manim Write / DrawBorderThenFill)',
  async run() {
    const text = clip({ type: 'title', text: 'WRITE', textColor: '#facc15', fontSize: 0.2, position: 'center', write: 1, start: 0, stop: 5 });
    const w1 = near(await pixels((await previewOnDevice(text, [0.3])).base64), YELLOW);
    const w2 = near(await pixels((await previewOnDevice(text, [1.2])).base64), YELLOW);
    const w3 = near(await pixels((await previewOnDevice(text, [4])).base64), YELLOW);
    const checks: Record<string, boolean> = { outlineFirst: w1 > 20 && w1 < w3 * 0.5, growsToFill: w3 > w2 * 1.3 && w3 > 2000 };
    return outcome(
      'a thin outline early, more later, and the full filled letters at the end',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), outline: [w1, w2, w3] }),
      Object.values(checks).every(Boolean),
    );
  },
});
