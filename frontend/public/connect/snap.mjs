// Look at a page: opens it in the Chrome or Edge already on this computer, hidden, and saves what it shows,
// with everything the page complained about. For anything drawn by a page: games, maps, 3D, sites, charts.
//
//   node snap.mjs <page.html | folder | http address> [picture.png] [--at 2,5,9] [--size 1280x720] [--press ArrowUp,Space]
//
// A local file is served over http, so modules, models and textures load as they would on a site.
// --at takes a picture at each of those seconds (motion, loading, a level further in); --press holds those keys
// while it waits, for games. No packages to install; the browser uses a new profile that is removed afterwards.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const option = (name, otherwise) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? otherwise : args.splice(at, 2)[1];
};
const times = String(option('at', '4')).split(',').map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
const [width, height] = String(option('size', '1280x800')).split('x').map(Number);
const keys = String(option('press', '')).split(',').filter(Boolean);
const [page, picture = 'snap.png'] = args;
const fail = (message) => { console.log(JSON.stringify({ error: message })); process.exit(1); };
if (!page) fail('usage: node snap.mjs <page.html | folder | address> [picture.png] [--at 2,5] [--size 1280x720] [--press ArrowUp]');

function browser() {
  const env = process.env, under = (roots, path) => roots.filter(Boolean).map((root) => join(root, path));
  const places = process.platform === 'win32'
    ? [env['ProgramFiles'], env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((root) => [...under([root], 'Google/Chrome/Application/chrome.exe'), ...under([root], 'Microsoft/Edge/Application/msedge.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((name) => ['/usr/bin', '/usr/local/bin', '/snap/bin'].map((root) => `${root}/${name}`));
  return env.BROWSER_PATH ?? places.find(existsSync) ?? fail('No Chrome, Edge or Chromium found; set BROWSER_PATH to one.');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.mp4': 'video/mp4' };

async function serve(target) {
  if (/^https?:\/\//.test(target)) return { url: target, stop() {} };
  const full = resolve(target);
  if (!existsSync(full)) fail(`${full} does not exist`);
  const folder = statSync(full).isDirectory() ? full : dirname(full);
  const server = createServer((request, response) => {
    let file = join(folder, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (file !== folder && !file.startsWith(folder + sep)) return response.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const name = folder === full ? '' : encodeURIComponent(basename(full));
  return { url: `http://127.0.0.1:${server.address().port}/${name}`, stop: () => server.close() };
}

const profile = mkdtempSync(join(tmpdir(), 'xroga-snap-'));
const site = await serve(page);
const child = spawn(browser(), [
  '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
  '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

// The DevTools protocol over two pipes: one JSON message, then a zero byte.
const waiting = new Map(), problems = [];
let buffer = '', next = 0, session;
const send = (method, params = {}) => new Promise((done, broke) => {
  const id = ++next;
  waiting.set(id, { done, broke, method });
  child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId: session })}\0`);
});
const note = (text) => { const line = String(text).slice(0, 400); if (!line.includes('/favicon.ico') && problems.length < 40 && !problems.includes(line)) problems.push(line); };
child.stdio[4].setEncoding('utf8').on('data', (chunk) => {
  const parts = (buffer + chunk).split('\0');
  buffer = parts.pop();
  for (const part of parts) {
    const message = JSON.parse(part);
    const asked = waiting.get(message.id);
    if (asked) {
      waiting.delete(message.id);
      if (message.error) asked.broke(new Error(`${asked.method}: ${message.error.message}`)); else asked.done(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const what = message.params.exceptionDetails;
      note(`${what.exception?.description ?? what.text} (${(what.url ?? '').split('/').pop()}:${what.lineNumber + 1})`);
    } else if (message.method === 'Runtime.consoleAPICalled' && /error|warning/.test(message.params.type)) {
      note(`${message.params.type}: ${message.params.args.map((one) => one.value ?? one.description ?? '').join(' ')}`);
    } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      note(`${message.params.entry.text} ${message.params.entry.url ?? ''}`);
    }
  }
});
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const finish = async (code) => {
  site.stop();
  session = undefined;
  await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]);
  child.kill();
  for (let tries = 0; tries < 10; tries++) {
    try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); }
  }
  process.exit(code);
};
child.on('error', (error) => fail(`The browser did not start: ${error.message}`));

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId: session } = await send('Target.attachToTarget', { targetId, flatten: true }));
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map((method) => send(method)));
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: site.url });
  const began = Date.now(), saved = [];
  for (const [index, at] of times.entries()) {
    for (const key of keys) await send('Input.dispatchKeyEvent', { type: 'keyDown', key: key === 'Space' ? ' ' : key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key });
    await sleep(Math.max(0, began + at * 1000 - Date.now()));
    for (const key of keys) await send('Input.dispatchKeyEvent', { type: 'keyUp', key: key === 'Space' ? ' ' : key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const file = resolve(times.length === 1 ? picture : picture.replace(/(\.\w+)?$/, `-${index + 1}$1`));
    writeFileSync(file, Buffer.from(data, 'base64'));
    saved.push(file);
  }
  const { result } = await send('Runtime.evaluate', {
    awaitPromise: true, returnByValue: true,
    expression: 'new Promise(done => { let n = 0; const from = performance.now(); const tick = () => { n++; performance.now() - from < 1000 ? requestAnimationFrame(tick) : done(n) }; requestAnimationFrame(tick); setTimeout(() => done(n), 2500) })',
  });
  console.log(JSON.stringify({ saved, size: `${width}x${height}`, framesPerSecond: result.value, problems }));
  await finish(0);
} catch (error) {
  console.log(JSON.stringify({ error: error.message, problems }));
  await finish(1);
}
