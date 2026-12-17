// Opens the real Chromium with the built extension loaded and a persistent profile, so the owner can sign in to Excel and to Xroga once.
// The browser stays open with a debugging port; a driver script attaches to it later. Usage: node login-session.mjs <chromium.exe> <extension dist dir> <profile dir> [port]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const [exe, ext, profile, port = '9333'] = process.argv.slice(2);
const context = await chromium.launchPersistentContext(profile, {
  executablePath: exe,
  headless: false,
  viewport: null,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check'],
});
let worker = context.serviceWorkers()[0];
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 30000 }).catch(() => undefined);
const id = worker ? new URL(worker.url()).host : 'unknown';
writeFileSync(profile + '\\extension-id.txt', id);
console.log('EXTENSION_ID ' + id);
const excel = context.pages()[0] ?? (await context.newPage());
await excel.goto('https://excel.cloud.microsoft/').catch(() => {});
const xroga = await context.newPage();
await xroga.goto(process.env.SECOND_URL ?? 'https://xroga.com/').catch(() => {});
console.log('READY');
await new Promise(() => {});
