/** Checks in a real Chromium, at phone size with a slowed processor and little memory: the page audit and the work libraries inside a built page. node scripts/xroga/check-work-browser.mjs */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const built = await req('esbuild').build({ stdin: { contents: `export { checkInBrowser } from './frontend/src/lib/browserBuilder/browserCheck'; export { withHelpers } from './frontend/src/lib/browserBuilder/helpers'; export { auditOpenPage } from './frontend/src/lib/browserBuilder/engines/pageAudit'; export { createOffline, deviceStore } from './frontend/src/lib/browserBuilder/engines/offline';`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'kit', tsconfig: root + 'frontend/tsconfig.json', define: { 'process.env.NODE_ENV': '"production"' }, external: ['node:*'], logLevel: 'error' });
const server = createServer((request, response) => { response.writeHead(200, { 'content-type': request.url === '/kit.js' ? 'text/javascript' : 'text/html' }).end(request.url === '/kit.js' ? built.outputFiles[0].text : '<!doctype html><meta name="viewport" content="width=device-width"><body><script src="/kit.js"></script></body>'); }).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const browser = await chromium.launch({ args: ['--js-flags=--max-old-space-size=256'] });
let failed = 0;
const say = (ok, name, more = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `: ${more}` : ''}`); };
const page$ = (head, body) => `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Try</title>${head}</head><body>${body}</body></html>`;
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), page = await context.newPage(), slow = await context.newCDPSession(page);
  page.on('pageerror', (error) => console.log('page error:', error.message));
  const open = async () => { await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.kit); };
  await open(); await slow.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const check = async (files) => { const start = Date.now(), result = await page.evaluate(async (given) => { const made = kit.withHelpers(given); return kit.checkInBrowser(made); }, files); return { ...result, picture: undefined, ms: Date.now() - start }; };

  const bad = await check({ 'index.html': page$('<style>body{background:#fff}.p{color:#f4f4f4}.w{color:#999}</style>', '<h1 id="t">Shop</h1><h3>Jump</h3><button class="x" onclick="document.getElementById(`t`).textContent+=1"><svg width="20" height="20"></svg></button><input name="city"><div role="button" onclick="this.textContent=1">Go</div><p class="p">You cannot read this text</p><p class="w">Weak text</p><input placeholder="Mail">') });
  for (const what of [/no name/, /name="city".*no label/, /cannot be reached with the keyboard/, /cannot be read/]) say(bad.failures.some((one) => what.test(one)), `a bad page is sent back for ${what}`, bad.failures.some((one) => what.test(one)) ? '' : bad.failures.join(' | '));
  for (const what of [/placeholder/, /paler than/, /skip a level/]) say(bad.unchecked.some((one) => what.test(one)), `a smaller fault is told: ${what}`);

  const fine = await check({ 'index.html': page$('<style>body{background:#101828;color:#fff;margin:0}.hero{background:linear-gradient(#000,#333);color:#eee;padding:20px}.over{position:relative}.over img{width:100%}.over b{position:absolute;left:0;top:0;color:#fff}a{color:#9cf}button{padding:12px;background:#fff;color:#111}.gone{display:none}</style>', '<h1>خوش آمدید</h1><h2>नमस्ते</h2><div class="hero">Over a gradient</div><div class="over"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><b>On a picture</b></div><p>See <a href="#more">the terms</a></p><label>Name <input id="n"></label><button aria-label="Close" onclick="this.textContent=\'✓\'">×</button><button class="gone"></button><p id="more">More</p>') });
  say(!fine.failures.length && !fine.unchecked.some((one) => /paler|smaller than|skip a level/.test(one)), 'a good page in three languages gets no complaint', JSON.stringify([fine.failures, fine.unchecked]));

  const uses = { books: "invoiceTotals({ lines: [{ name: 'a', price: 9.99, quantity: 3 }], taxes: [{ name: 'V', rate: 19 }] }).total === 35.66", stock: "reorder([{ item: 'a', used: 30, days: 30, lead: 5, safety: 5, onHand: 2 }])[0].order > 0", booking: "freeTimes({ zone: 'Asia/Karachi' }, { from: '2027-01-04', to: '2027-01-08', minutes: 30 }).length === 80", plan: "timelineSvg(schedule([{ id: 'a', days: 2 }, { id: 'b', after: ['a'] }], { start: '2027-01-04' })).startsWith('<svg')", crm: "findDuplicates([{ e: 'a@b.co' }, { e: 'A@b.co ' }], { email: 'e' })[0].sure", orders: "priceCart([{ id: '1', product: 'p', price: 5, quantity: 2 }]).total === 10", learn: "readNumber('٣٫٥') === 3.5", checks: "checkTable([{ a: 1 }], [{ is: 'filled', column: 'a' }]).ok", offline: "joinChanges({ a: 1 }, { a: 2 }, { a: 1 }).fields.a === 2", design: "createDesign().get().layers.length === 0" };
  const cap = (name) => `xroga${name[0].toUpperCase()}${name.slice(1)}`, call = (name) => /^\w+/.exec(uses[name])[0];
  const plain = await check({ 'index.html': page$(Object.keys(uses).map((name) => `<script src="./xroga-${name}.js"></script>`).join(''), '<h1>Tools</h1><ul id="out"></ul><script src="./main.js"></script>'), 'main.js': Object.keys(uses).map((name) => `(function(){with(${cap(name)}){if(!(${uses[name]}))throw new Error('${name} is wrong');}})();`).join('\n') + "\ndocument.getElementById('out').innerHTML='<li>All ten work</li>';" });
  say(!plain.failures.length, 'all ten libraries work in a plain page', `${plain.ms} ms ${plain.failures.join(' | ')}`);
  const asModules = await check({ 'index.html': page$('', '<h1>Tools</h1><p id="out">…</p><script type="module" src="./main.js"></script>'), 'main.js': Object.keys(uses).map((name) => `import { ${[...new Set([call(name), ...(name === 'plan' ? ['schedule'] : [])])].join(', ')} } from './xroga-${name}.js';`).join('\n') + '\n' + Object.keys(uses).map((name) => `if(!(${uses[name]}))throw new Error('${name} is wrong');`).join('\n') + "\ndocument.getElementById('out').textContent='All ten work';", 'xroga.test.js': "check('it shows the result', async function(){ if (document.getElementById('out').textContent !== 'All ten work') throw new Error('not shown'); });" });
  say(!asModules.failures.length, 'and as modules', `${asModules.ms} ms ${asModules.failures.join(' | ')}`);

  const large = await page.evaluate(() => { const home = document.createElement('div'); home.innerHTML = '<section><h2>Row</h2><p>Some text to read</p><button>Open</button></section>'.repeat(1300); document.body.append(home); const start = performance.now(), found = kit.auditOpenPage(document); home.remove(); return [Math.round(performance.now() - start), found.looked]; });
  say(large[0] < 6000, 'the audit of a page with thousands of parts is quick on a slow phone', `${large[0]} ms for ${large[1]} parts`);

  const kept = () => page.evaluate(async () => { const app = await kit.createOffline({ store: kit.deviceStore('try'), async send() { throw new Error('offline'); } }); if (!app.all().length) await app.add({ title: 'نوٹ', photo: new Blob(['abc']) }); await app.sync(); return [app.all().length, app.waiting(), app.all()[0].fields?.title ?? app.all()[0].title]; });
  await kept(); await open(); const after = await kept(); say(after[0] === 1 && after[1] === 1 && after[2] === 'نوٹ', 'a change made offline is still there after a reload', JSON.stringify(after));
} finally { await browser.close(); server.close(); }
console.log(failed ? `${failed} failed` : 'All passed');
process.exitCode = failed ? 1 : 0;
