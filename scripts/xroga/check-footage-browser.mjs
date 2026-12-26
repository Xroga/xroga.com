/**
 * A film from real footage, end to end in a real Chromium: clips are found and downloaded from the open library, cut, joined, titled and
 * given music by the code of this repository. Uses the internet; no model is called and no window opens.
 * node scripts/xroga/check-footage-browser.mjs <folder for the film>   (FIND="tiger walking,lion resting,giraffe")
 * PROMPT="a one minute film about ..." with ZURELAY_API_KEY: the real model chooses the clips and writes the film (well under a cent).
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
  stdin: { contents: `import { lookCloser, makeFiles } from '@/lib/video/workspace'; import { readVideoRequests } from '@/lib/video/requests'; import { continueInspection } from '@/lib/video/continuation'; import { videoSession } from '@/lib/video/workspace'; Object.assign(window, { continueInspection, lookCloser, makeFiles, readVideoRequests, videoSession });`, resolveDir: root + 'frontend', loader: 'tsx' },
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
  page.on('console', (one) => { if (/^(look|make) /.test(one.text())) console.log(one.text()); });
  if (process.env.TIMES) { const zero = Date.now(), ms = () => ((Date.now() - zero) / 1000).toFixed(1); page.on('request', (one) => { if (one.url().includes('wiki')) console.log(ms(), 'ask', one.url().slice(-60)); }); page.on('requestfinished', async (one) => { if (one.url().includes('wiki')) console.log(ms(), 'got', (await one.response())?.status(), one.url().slice(-60)); }); }
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.lookCloser);
  const started = Date.now();
  if (process.env.PROMPT) {
    const { mediaEditingSkill } = await import('tsx/esm/api').then(({ tsImport }) => tsImport('../../backend/src/ai/videoInspectionSkill.ts', import.meta.url));
    let round = 0;
    await page.exposeFunction('askModel', async (note, pictures) => {
      const at = Date.now();
      const response = await fetch('https://api.zurelay.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.ZURELAY_API_KEY}` },
        body: JSON.stringify({ model: 'deepseek-v4.1-flash-1214', stream: false, max_tokens: 8000, thinking: { type: 'disabled' }, messages: [{ role: 'system', content: `You are Xroga, an assistant.${mediaEditingSkill}` },
          { role: 'user', content: [{ type: 'text', text: `${process.env.PROMPT}${note ? `\n\n[${note}]` : ''}` }, ...pictures.map((url) => ({ type: 'image_url', image_url: { url } }))] }] }) });
      const said = (await response.json()).choices?.[0]?.message?.content ?? '';
      round += 1; console.log(`--- round ${round}, model ${((Date.now() - at) / 1000).toFixed(1)} s, ${pictures.length} pictures:\n${said.slice(0, 2600)}`);
      return said;
    });
    const film = await page.evaluate(async () => {
      const done = await window.continueInspection({ response: await window.askModel('', []) }, { look: async (requests) => { const at = Date.now(), seen = await window.lookCloser(requests); console.log(`look ${((Date.now() - at) / 1000).toFixed(1)} s: ${seen.notes.filter((note) => /footage|opened/.test(note)).join(' ')}`); return seen; }, make: async (edits) => { const at = Date.now(), made = await window.makeFiles(edits); console.log(`make ${((Date.now() - at) / 1000).toFixed(1)} s ${made.failed.join(' ')}`); return made; },
        ask: async ({ note, attachments }) => ({ response: await window.askModel(note, attachments.map((one) => one.url).filter((url) => url.startsWith('data:image'))) }) });
      const made = window.videoSession.entries().filter((one) => one.made).at(-1);
      let data = ''; if (made) { const bytes = new Uint8Array(await made.file.arrayBuffer()); for (let i = 0; i < bytes.length; i += 0x8000) data += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); data = btoa(data); }
      return { answer: done.response, files: (done.madeFiles ?? []).map((one) => ({ name: one.name, seconds: one.seconds, notes: one.notes })), data };
    });
    console.log(`=== ${((Date.now() - started) / 1000).toFixed(1)} s in all\n${film.answer}\n${JSON.stringify(film.files)}`);
    if (film.data) writeFileSync(join(out, 'film.mp4'), Buffer.from(film.data, 'base64'));
    process.exitCode = film.data ? 0 : 1; await browser.close(); server.close(); process.exit();
  }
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
