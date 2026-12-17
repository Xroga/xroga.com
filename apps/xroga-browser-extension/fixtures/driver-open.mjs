// Brings a tab with the given address to the front of the login session (opens it if missing). Usage: node driver-open.mjs <url>
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const url = process.argv[2];
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
let page = context.pages().find(p => p.url().startsWith(url.split('/workspace')[0]));
if (!page) page = await context.newPage();
await page.goto(url).catch(e => console.log('goto', String(e).slice(0, 120)));
await page.bringToFront();
await page.waitForTimeout(2000);
console.log('OPEN', page.url());
console.log('TABS', context.pages().map(p => p.url().slice(0, 80)));
await browser.close();
