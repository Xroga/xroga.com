// An unpacked install picks up a newer build by itself: a copy of dist is loaded, its build.json is replaced by a newer one,
// and the extension must reload and report the new number. Nothing outside a temporary folder is written.
//
//   node fixtures/self-update.mjs        (after `npx wxt build`)
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { findChrome } from './find-chrome.mjs';

const root = resolve(import.meta.dirname, '..');
const scratch = mkdtempSync(join(tmpdir(), 'nb3-selfupdate-'));
const ext = join(scratch, 'ext');
// A folder to check may be named, for example one extracted from a zip.
cpSync(process.argv[2] ?? join(root, 'dist'), ext, { recursive: true });
const first = JSON.parse(readFileSync(join(ext, 'build.json'), 'utf8'));
const PORT = 9357;
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
// A localized name is a message key; the words to look for are then the product's.
const wanted = manifest.name.startsWith('__MSG_') ? 'Xroga' : manifest.name;
const chrome = spawn(
  findChrome(),
  [`--user-data-dir=${join(scratch, 'profile')}`, `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, `--remote-debugging-port=${PORT}`, '--headless=new', '--no-first-run', '--no-default-browser-check', 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** One expression in one worker target. */
async function evaluate(url, expression) {
  const ws = new WebSocket(url);
  try {
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
    const answer = await new Promise(ok => {
      // The first message may be an event about the worker; only the reply to this request is the answer.
      ws.onmessage = e => {
        const message = JSON.parse(e.data);
        if (message.id === 1) ok(message);
      };
      ws.onclose = () => ok(undefined);
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    return answer?.result?.result?.value;
  } catch {
    return undefined;
  } finally {
    ws.close();
  }
}

/** The same in this extension's service worker (the browser has workers of its own); undefined while there is none (it sleeps, or is reloading). */
async function inWorker(expression) {
  const targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json()).catch(() => []);
  for (const t of targets.filter(t => t.type === 'service_worker' && t.url.endsWith('/background.js'))) {
    if ((await evaluate(t.webSocketDebuggerUrl, 'chrome.runtime.getManifest().name'))?.includes(wanted)) return evaluate(t.webSocketDebuggerUrl, expression);
  }
  return undefined;
}

async function until(what, ms, read) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(1_000);
  }
}

const loaded = () => inWorker("chrome.storage.session.get('xroga.build.loaded').then(x => x['xroga.build.loaded'])");
let failed = false;
try {
  const before = await until('the first load', 30_000, loaded);
  await inWorker('globalThis.__sameLoad = true');
  console.log(`loaded build ${before} (installType ${await inWorker('chrome.management.getSelf().then(s => s.installType)')})`);
  const newer = first.build + 10;
  writeFileSync(join(ext, 'build.json'), JSON.stringify({ ...first, build: newer }));
  const started = Date.now();
  await until('the reload', 120_000, async () => (await loaded()) === newer);
  const same = await inWorker('globalThis.__sameLoad === true');
  if (same) throw new Error('the number changed but the extension was not reloaded');
  console.log(`PASS self-update: build ${before} -> ${newer} reloaded by itself after ${Math.round((Date.now() - started) / 1000)} s`);
} catch (error) {
  failed = true;
  console.log(`FAIL self-update: ${error.message}`);
} finally {
  const exited = new Promise(r => (chrome.exitCode !== null ? r() : chrome.once('exit', r)));
  chrome.kill();
  await exited;
  try {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    console.log(`left behind: ${scratch}`);
  }
}
process.exit(failed ? 1 : 0);
