import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire('C:/xr-1214/package.json');
const { chromium } = require('playwright');
const ext = 'C:/Users/hp/Xroga-Extension';
const profile = mkdtempSync(join(tmpdir(), 'xr-chk-'));
const ctx = await chromium.launchPersistentContext(profile, { headless: false, executablePath: 'C:/Users/hp/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'] });
try {
  let sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 30000 });
  console.log('service worker', sw.url().slice(0, 60));
  const code = readFileSync('C:/xr-chk/content-store.iife.js', 'utf8');
  const result = await sw.evaluate(async (src) => {
    const XL = (0, eval)(src + '\n;XL');
    const { LocalContentStore, OpfsBackend, IdbManifests, storageUsage, requestPersistence } = XL;
    const store = new LocalContentStore(new OpfsBackend('xroga-check'), new IdbManifests('xroga-check-manifests'), 'check-user');
    const out = {};
    const text = ('é😀日本x'.repeat(1_500_000)); // ~14 MB utf-8, several 4 MB chunks
    let t = performance.now();
    const ref = await store.putText('run', 'check', text);
    out.writeMs = Math.round(performance.now() - t); out.bytes = ref.bytes;
    t = performance.now();
    const back = await store.getText(ref.id);
    out.readMs = Math.round(performance.now() - t); out.roundTrip = back === text;
    out.preview = await store.preview(ref.id, 5);
    const list = await store.list(); out.listed = list.length; out.chunks = list[0].chunks;
    out.usage = await storageUsage(); out.persist = await requestPersistence();
    await store.remove(ref.id);
    out.afterRemove = (await store.list()).length;
    try { await store.getText(ref.id); out.removedReadable = true; } catch (e) { out.removedError = e.code; }
    return out;
  }, code);
  console.log(JSON.stringify(result, null, 1));
} finally { await ctx.close(); }
