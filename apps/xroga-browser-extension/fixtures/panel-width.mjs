// Opens the built side panel page headless at a narrow width and reports anything wider than the window.
// Usage: CHROME_PATH=<chromium> node fixtures/panel-width.mjs [width]
import puppeteer from 'puppeteer-core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const width = Number(process.argv[2] ?? 400);
const ext = resolve('dist');
const profile = mkdtempSync(join(tmpdir(), 'xr-panel-'));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: 'new', userDataDir: profile, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'] });
try {
  const sw = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 20000 });
  const id = new URL(sw.url()).host;
  const page = await browser.newPage();
  await page.setViewport({ width, height: 800 });
  await page.goto(`chrome-extension://${id}/sidepanel.html`, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 3000));
  const out = await page.evaluate(w => {
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > w + 1 || r.left < -1)) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} ${Math.round(r.left)}..${Math.round(r.right)} "${(el.textContent || '').trim().slice(0, 24)}"`);
    }
    return { scrollWidth: document.documentElement.scrollWidth, bodyText: document.body.innerText.slice(0, 200), bad: bad.slice(0, 15), count: bad.length };
  }, width);
  console.log(JSON.stringify({ width, ...out }, null, 1));
  await page.screenshot({ path: process.env.SHOT ?? 'panel.png' });
} finally { await browser.close(); rmSync(profile, { recursive: true, force: true }); }
