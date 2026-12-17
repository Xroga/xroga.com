// Attaches to the login session and prints what the extension panel shows. Usage: node driver-inspect.mjs <extension id> <screenshot png>
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const [id, shot] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
console.log('PAGES', context.pages().map(p => p.url().slice(0, 90)));
let panel = context.pages().find(p => p.url().includes(id + '/sidepanel.html'));
if (!panel) { panel = await context.newPage(); await panel.goto(`chrome-extension://${id}/sidepanel.html`); }
await panel.waitForTimeout(2500);
await panel.screenshot({ path: shot });
console.log((await panel.innerText('body')).slice(0, 1500));
console.log('INPUTS', await panel.evaluate(() => [...document.querySelectorAll('textarea,input,[contenteditable=true],button')].slice(0, 25).map(e => `${e.tagName}:${e.getAttribute('aria-label') || e.placeholder || e.textContent?.trim().slice(0, 30) || ''}`)));
await browser.close();
