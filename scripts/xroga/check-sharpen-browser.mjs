/** The sharpening on the graphics chip gives the same picture as the sums on the processor, and how long each takes. Hidden Chromium, seconds. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const built = await req('esbuild').build({ stdin: { contents: `import { createSharpener } from '@/lib/video/sharpen'; import { detailed } from '@/lib/video/pixels'; Object.assign(window, { createSharpener, detailed });`, resolveDir: root + 'frontend', loader: 'ts' },
  bundle: true, format: 'iife', write: false, platform: 'browser', logLevel: 'error', tsconfig: root + 'frontend/tsconfig.json' });
const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage(); await page.addScriptTag({ content: built.outputFiles[0].text });
  const seen = await page.evaluate(() => [[1920, 1080], [1080, 1920], [641, 359]].map(([width, height]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height }), context = canvas.getContext('2d');
    context.fillStyle = '#467'; context.fillRect(0, 0, width, height);
    for (let i = 0; i < 400; i += 1) { context.fillStyle = `hsl(${i * 47 % 360} 70% ${20 + i * 13 % 60}%)`; context.beginPath(); context.ellipse(i * 911 % width, i * 577 % height, 20 + i % 90, 10 + i % 60, i, 0, 7); context.fill(); }
    context.clearRect(0, 0, 30, height);
    const before = context.getImageData(0, 0, width, height), own = new ImageData(new Uint8ClampedArray(before.data), width, height);
    let at = performance.now(); window.detailed(own, 0.4, 0); const processor = performance.now() - at;
    const sharper = window.createSharpener(width, height, 0.4); if (!sharper) return { width, height, none: true };
    const copy = Object.assign(document.createElement('canvas'), { width, height }), back = copy.getContext('2d'), rounds = 20;
    sharper.draw(canvas); at = performance.now(); for (let i = 0; i < rounds; i += 1) { back.globalCompositeOperation = 'copy'; back.drawImage(sharper.draw(canvas), 0, 0); } back.getImageData(0, 0, 1, 1);
    const chip = (performance.now() - at) / rounds, got = back.getImageData(0, 0, width, height).data;
    let most = 0, total = 0, count = 0, changed = 0;
    // The very edge differs by how each averages past the border.
    for (let y = 3; y < height - 3; y += 1) for (let x = 34; x < width - 3; x += 1) for (let c = 0; c < 3; c += 1) { const i = (y * width + x) * 4 + c, off = Math.abs(got[i] - own.data[i]); most = Math.max(most, off); total += off; count += 1; changed += Math.abs(before.data[i] - own.data[i]); }
    sharper.close(); return { width, height, processor: Math.round(processor), chip: Math.round(chip * 10) / 10, most, mean: total / count, changed: changed / count, clear: got[3] };
  }));
  console.log(seen.map((one) => JSON.stringify(one)).join('\n'));
  const ok = seen.every((one) => !one.none && one.most <= 2 && one.changed > 0.1 && one.clear === 0);
  console.log(ok ? 'SAME PICTURE' : 'FAIL'); process.exitCode = ok ? 0 : 1;
} finally { await browser.close(); }
