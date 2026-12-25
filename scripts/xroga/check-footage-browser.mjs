/**
 * A film from real footage, end to end in a real Chromium: clips are found and downloaded from the open library, cut, joined, titled and
 * given music by the code of this repository. Uses the internet; no model is called and no window opens.
 * node scripts/xroga/check-footage-browser.mjs <folder for the film>   (FIND="tiger walking,lion resting,giraffe")
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const out = process.argv[2]; if (!out) throw new Error('Name the folder for the film.');
const find = (process.env.FIND ?? 'tiger walking,lion resting,giraffe').split(',');
const built = await req('esbuild').build({
  stdin: { contents: `import { lookCloser, makeFiles } from '@/lib/video/workspace'; import { readVideoRequests } from '@/lib/video/requests'; import { videoSession } from '@/lib/video/workspace'; Object.assign(window, { lookCloser, makeFiles, readVideoRequests, videoSession });`, resolveDir: root + 'frontend', loader: 'tsx' },
  bundle: true, splitting: true, format: 'esm', outdir: 'kit', write: false, platform: 'browser', jsx: 'automatic', logLevel: 'error', tsconfig: root + 'frontend/tsconfig.json',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' }, loader: { '.woff2': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
});
const scripts = new Map(built.outputFiles.map((file) => ['/' + basename(file.path), file.text]));
const server = createServer((request, response) => { const text = scripts.get(request.url); response.writeHead(200, { 'content-type': text ? 'text/javascript' : 'text/html' }).end(text ?? '<!doctype html><script type="module" src="/stdin.js"></script>'); }).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const browser = await chromium.launch({ channel: 'chromium' });
let ok = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message.slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.lookCloser);
  const started = Date.now();
  const seen = await page.evaluate(async (words) => {
    const { requests } = window.readVideoRequests('```xroga-video\n' + JSON.stringify({ requests: [{ tool: 'footage', find: words }] }) + '\n```');
    const { notes, attachments } = await window.lookCloser(requests);
    return { notes, pictures: attachments.map((one) => one.url).filter((url) => url.startsWith('data:image')), ids: window.videoSession.entries().filter((one) => one.index).map((one) => ({ id: one.id, seconds: one.index.duration, bytes: one.file.size })) };
  }, find);
  console.log(`footage in ${((Date.now() - started) / 1000).toFixed(1)} s:`, JSON.stringify(seen.ids)); console.log(seen.notes.map((note) => note.slice(0, 220)).join('\n'));
  seen.pictures.forEach((url, i) => writeFileSync(join(out, `sheet${i + 1}.jpg`), Buffer.from(url.split(',')[1], 'base64')));
  const making = Date.now();
  const film = await page.evaluate(async (clips) => {
    const parts = clips.map((clip) => ({ video: clip.id, start: 0, end: Math.min(4, clip.seconds) }));
    const { edits, refused } = window.readVideoRequests('```xroga-video\n' + JSON.stringify({ requests: [{ tool: 'edit', name: 'zoo.mp4', size: [1280, 720], fit: 'crop', parts, transition: 'fade', music: { style: 'bright' }, mute: true, text: [{ text: 'Wild', place: 'bottom', start: 0, end: 3 }] }] }) + '\n```');
    const { files, failed } = await window.makeFiles(edits);
    const entry = window.videoSession.entries().find((one) => one.made);
    let data = ''; if (entry) { const bytes = new Uint8Array(await entry.file.arrayBuffer()); for (let i = 0; i < bytes.length; i += 0x8000) data += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); data = btoa(data); }
    return { refused, failed, files: files.map((one) => ({ ...one, url: undefined, preview: undefined })), data };
  }, seen.ids);
  console.log(`film in ${((Date.now() - making) / 1000).toFixed(1)} s:`, JSON.stringify({ ...film, data: film.data.length }).slice(0, 1200));
  if (film.data) writeFileSync(join(out, 'zoo.mp4'), Buffer.from(film.data, 'base64'));
  ok = seen.ids.length === find.length && Boolean(film.data) && !film.failed.length;
} finally { await browser.close(); server.close(); }
console.log(ok ? 'FOOTAGE FILM MADE' : 'FAIL'); process.exitCode = ok ? 0 : 1;
