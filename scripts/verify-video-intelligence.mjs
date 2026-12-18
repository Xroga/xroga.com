// Real-browser check of the Workspace video engine on videos generated in the page itself.
// Usage: node scripts/verify-video-intelligence.mjs <output-directory>
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const fromBackend = createRequire(resolve('backend/package.json'));
const esbuild = require('esbuild');
const { chromium } = fromBackend('playwright');
const output = resolve(process.argv[2] ?? 'video-verification');
await mkdir(output, { recursive: true });

const bundle = await esbuild.build({
  stdin: { resolveDir: resolve('frontend/src/lib/video'), loader: 'ts', contents:
    "export * from './engine'; export * from './session'; export * from './evidence'; export * from './speech'; export * from './decoder';" },
  bundle: true, write: false, format: 'iife', globalName: 'video', tsconfig: resolve('frontend/tsconfig.json'),
});
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const report = {};
try {
  const page = await browser.newPage();
  const requests = [];
  await page.route('**/*', route => {
    if (route.request().url() === 'https://video.test/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>video</title>' });
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('https://video.test/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    // Draws each moment of a clip while the browser records it.
    window.record = async (name, seconds, draw, { width = 960, height = 540, sound = false } = {}) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const context = canvas.getContext('2d');
      draw(context, 0);
      const stream = canvas.captureStream(30);
      let audio, oscillator;
      if (sound) {
        audio = new AudioContext(); await audio.resume();
        const target = audio.createMediaStreamDestination();
        oscillator = audio.createOscillator(); oscillator.frequency.value = 440; oscillator.connect(target); oscillator.start();
        stream.addTrack(target.stream.getAudioTracks()[0]);
      }
      const recorder = new MediaRecorder(stream, { mimeType: sound ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8', videoBitsPerSecond: 4_000_000 });
      const chunks = []; recorder.ondataavailable = event => chunks.push(event.data);
      const stopped = new Promise(done => { recorder.onstop = done; });
      recorder.start(100);
      const began = performance.now();
      await new Promise(done => {
        const timer = setInterval(() => {
          const time = (performance.now() - began) / 1000;
          draw(context, Math.min(time, seconds));
          if (time >= seconds) { clearInterval(timer); done(); }
        }, 1000 / 30);
      });
      recorder.stop(); await stopped;
      oscillator?.stop(); await audio?.close();
      return new File(chunks, name, { type: 'video/webm' });
    };
    window.interfaceClip = (name = 'sidebar.webm') => window.record(name, 3, (ctx, t) => {
      ctx.fillStyle = '#0b0e14'; ctx.fillRect(0, 0, 960, 540);
      ctx.fillStyle = '#e6e9f0'; ctx.font = '28px sans-serif'; ctx.fillText('Dashboard', 420, 60);
      // A sidebar that slides in between 1.0 s and 1.6 s, fast at first.
      const progress = Math.max(0, Math.min(1, (t - 1) / 0.6)), eased = 1 - (1 - progress) ** 3;
      const x = -300 + 300 * eased;
      ctx.fillStyle = '#1c2740'; ctx.fillRect(x, 0, 300, 540);
      ctx.fillStyle = '#8ab4ff'; ctx.font = '11px sans-serif'; ctx.fillText('Settings v4.2', x + 20, 520);
    });
  });

  report.interface = await page.evaluate(async () => {
    const file = await window.interfaceClip();
    window.ui = file;
    const index = await video.indexVideo(file);
    const files = { V1: file };
    const look = request => video.inspect(request, id => files[id]);
    const range = await look({ tool: 'window', video: 'V1', start: 0.6, end: 2.2, fps: 30 });
    const zoom = await look({ tool: 'zoom', video: 'V1', at: 2.5, region: [0, 0.9, 0.2, 0.1] });
    const frames = await look({ tool: 'frames', video: 'V1', at: [0.2, 2.5] });
    const differs = await look({ tool: 'compare', a: { video: 'V1', at: 0.2 }, b: { video: 'V1', at: 2.5 } });
    const same = await look({ tool: 'compare', a: { video: 'V1', at: 0.2 }, b: { video: 'V1', at: 0.4 } });
    let unknown = '';
    try { await look({ tool: 'frames', video: 'V9', at: [1] }); } catch (error) { unknown = error.message; }
    const sizeOf = async picture => { const bitmap = await createImageBitmap(picture); return [bitmap.width, bitmap.height]; };
    const sheets = await video.overviewSheets('V1', index, 1);
    const dataUrl = picture => new Promise(done => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(picture); });
    return {
      duration: index.duration, size: [index.width, index.height], scanned: index.scanned, shots: index.shots.length, keyframes: index.keyframes.length,
      range: range.notes, zoomSize: await sizeOf(zoom.files[0]), frames: frames.files.length, differs: differs.notes[0], same: same.notes[0], unknown,
      images: { overview: await dataUrl(sheets[0]), range: await dataUrl(range.files[0]), zoom: await dataUrl(zoom.files[0]), compare: await dataUrl(differs.files[0]) },
    };
  });
  for (const [name, url] of Object.entries(report.interface.images)) await writeFile(resolve(output, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  delete report.interface.images;
  const ui = report.interface;
  assert.ok(ui.duration > 2.7 && ui.duration < 3.6, `duration ${ui.duration}`);
  assert.deepEqual(ui.size, [960, 540]);
  assert.ok(ui.keyframes >= 2 && ui.frames === 2);
  const change = /Change from ([\d.]+)s to ([\d.]+)s, about (\d+) ms .*estimated motion: ([^;]+);/.exec(ui.range.join('\n'));
  assert.ok(change, ui.range.join('\n'));
  assert.ok(Math.abs(Number(change[1]) - 1) <= 0.25, `animation start ${change[1]}`);
  assert.ok(Number(change[3]) >= 250 && Number(change[3]) <= 850, `animation length ${change[3]}`);
  assert.equal(change[4], 'starts fast, settles slowly');
  assert.ok(Math.max(...ui.zoomSize) >= 1000, `zoom ${ui.zoomSize}`);
  assert.match(ui.differs, /[1-9][\d.]*% of pixels differ/);
  assert.match(ui.same, /: 0(\.\d)?% of pixels differ/);
  assert.match(ui.unknown, /V9 is not available/);

  report.scenes = await page.evaluate(async () => {
    const colours = ['#b91c1c', '#15803d', '#1d4ed8', '#f59e0b', '#111827'];
    const file = await window.record('scenes.webm', 20, (ctx, t) => {
      ctx.fillStyle = colours[Math.min(4, Math.floor(t / 4))]; ctx.fillRect(0, 0, 960, 540);
    });
    const started = performance.now();
    const index = await video.indexVideo(file);
    return { seconds: index.duration, readMs: Math.round(performance.now() - started), shots: index.shots, keyframes: index.keyframes.length };
  });
  assert.equal(report.scenes.shots.length, 5, JSON.stringify(report.scenes.shots));
  report.scenes.shots.forEach((start, i) => assert.ok(Math.abs(start - i * 4) <= 0.8, `shot ${i} at ${start}`));

  report.sound = await page.evaluate(async () => {
    const file = await window.record('tone.webm', 2, (ctx, t) => { ctx.fillStyle = `hsl(${t * 90},70%,40%)`; ctx.fillRect(0, 0, 320, 180); }, { width: 320, height: 180, sound: true });
    const samples = await video.monoAudio(file);
    let sent = 0;
    const speech = await video.transcribeSamples(samples, async wav => { sent = wav.size; return 'a test tone'; });
    let silentError = '';
    try { await video.monoAudio(window.ui); } catch (error) { silentError = error.message; }
    return { seconds: samples.length / 22050, sent, speech, silentError };
  });
  assert.ok(report.sound.seconds > 1.5 && report.sound.sent > 10_000);
  assert.equal(report.sound.speech.segments[0].text, 'a test tone');
  assert.match(report.sound.silentError, /No readable sound track/);

  report.batch = await page.evaluate(async () => {
    const files = await Promise.all(Array.from({ length: 24 }, (_unused, i) => window.record(`clip-${i}.webm`, 1.2, (ctx, t) => {
      ctx.fillStyle = `hsl(${i * 15},70%,${30 + t * 20}%)`; ctx.fillRect(0, 0, 320, 180); ctx.fillStyle = '#fff'; ctx.font = '40px sans-serif'; ctx.fillText(String(i), 140, 100);
    }, { width: 320, height: 180 })));
    files.push(new File([new Uint8Array(2048)], 'damaged.mp4', { type: 'video/mp4' }));
    const session = video.createVideoSession((file, options) => video.indexVideo(file, options));
    let most = 0;
    session.subscribe(() => { most = Math.max(most, session.entries().filter(entry => entry.status === 'reading').length); });
    const started = performance.now();
    await session.add(files);
    const busy = () => session.entries().some(entry => entry.status === 'queued' || entry.status === 'reading');
    while (busy()) await new Promise(done => setTimeout(done, 50));
    const ms = Math.round(performance.now() - started);
    const reused = performance.now();
    await session.add(files.slice(0, 24));
    const reuseMs = Math.round(performance.now() - reused);
    const ready = session.entries().filter(entry => entry.index);
    const plan = video.sheetPlan(ready.length, 23);
    const sheets = plan.shared ? await video.sharedSheets(ready, plan.shared) : (await Promise.all(ready.map((entry, i) => video.overviewSheets(entry.id, entry.index, plan.perVideo[i])))).flat();
    // Stop one while it is being read.
    const stopSession = video.createVideoSession((file, options) => video.indexVideo(file, options), 1);
    const [entry] = await stopSession.add([window.ui]);
    stopSession.stop(entry.id);
    return { count: session.entries().length, ready: ready.length, failed: session.entries().filter(item => item.status === 'failed').map(item => item.error), most, ms, reuseMs,
      sheets: sheets.length, megabytes: Number((sheets.reduce((sum, file) => sum + file.size, 0) / 1048576).toFixed(2)), stopped: stopSession.find(entry.id).status,
      manifestCharacters: session.entries().map(video.describeVideo).join('\n').length };
  });
  const batch = report.batch;
  assert.equal(batch.count, 25);
  assert.equal(batch.ready, 24);
  assert.equal(batch.failed.length, 1);
  assert.ok(batch.most <= 2);
  assert.ok(batch.sheets <= 23 && batch.megabytes < 6.5, JSON.stringify(batch));
  assert.ok(batch.manifestCharacters < 70_000);
  assert.equal(batch.stopped, 'stopped');
  assert.deepEqual(requests, [], 'The engine makes no network requests');
  console.log(JSON.stringify(report, null, 2));
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
