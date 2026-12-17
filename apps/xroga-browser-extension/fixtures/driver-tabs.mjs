import { createRequire } from 'node:module';
const require = createRequire('C:/xr-final/apps/xroga-browser-extension/fixtures/x.mjs');
const { chromium } = require('playwright-core');
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
for (const p of b.contexts()[0].pages()) console.log(p.url().slice(0, 100));
await b.close();
