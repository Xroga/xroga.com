/** The chat bubble on somebody else's website, in a real Chromium: two addresses, one script tag. node scripts/xroga/check-widget-browser.mjs */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const built = await req('esbuild').build({ entryPoints: [root + 'frontend/src/lib/browserBuilder/widgetHelper.ts'], bundle: true, write: false, format: 'cjs' });
const body = new Function('module', 'exports', built.outputFiles[0].text + ';return module.exports')({ exports: {} }, {}).WIDGET;
const { widgetFile, allowedSite } = new Function(body + 'return { widgetFile, allowedSite };')();
const listen = async (handle) => { const one = createServer(handle).listen(0, '127.0.0.1'); await new Promise((done) => { one.once('listening', done); }); return one; };
const got = []; let sites = [], fail = false;
const app = await listen(async (request, response) => {
  if (request.url === '/widget.js') return response.writeHead(200, { 'content-type': 'text/javascript' }).end(widgetFile({ url: `http://127.0.0.1:${app.address().port}/api/chat`, title: 'Ask us', hello: 'Hello!', starters: ['Where is my order?'], ask: ['name', 'email'], color: '#0f766e' }));
  const allowed = allowedSite(request.headers.origin, sites);
  if (!allowed) return response.writeHead(403).end();
  if (request.method === 'OPTIONS') return response.writeHead(204, allowed).end();
  let text = ''; for await (const part of request) text += part;
  const asked = JSON.parse(text); got.push(asked);
  if (asked.rate) return response.writeHead(204, allowed).end();
  if (fail) { fail = false; return response.writeHead(503, { ...allowed, 'content-type': 'application/json' }).end('{"error":"Too busy just now."}'); }
  response.writeHead(200, { ...allowed, 'content-type': 'application/x-ndjson' });
  for (const line of [{ text: 'It left <img src=x onerror="window.broken=1"> yesterday. ' }, { text: 'See https://track.example/1' }, { next: ['When will it arrive?'], sources: [{ title: 'Delivery', url: 'https://shop.example/delivery' }, { title: 'bad', url: 'javascript:alert(1)' }] }]) { response.write(JSON.stringify(line) + '\n'); await new Promise((done) => { setTimeout(done, 60); }); }
  response.end();
});
const shop = await listen((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta name="viewport" content="width=device-width"><style>button{display:none!important}*{font-size:50px}</style><h1>Shop</h1><script src="http://127.0.0.1:${app.address().port}/widget.js" async></script>`));
const other = await listen((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta name="viewport" content="width=device-width"><script src="http://127.0.0.1:${app.address().port}/widget.js" async></script>`));
sites = [`http://127.0.0.1:${shop.address().port}`];
const browser = await chromium.launch(); let failed = 0;
const check = (name, ok, seen) => { if (!ok) failed += 1; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(seen)?.slice(0, 600)); };
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.on('pageerror', (error) => console.log('page error:', error.message)); page.setDefaultTimeout(8_000);
  await page.goto(sites[0]);
  await page.getByRole('button', { name: 'Open chat' }).click();
  await page.getByLabel('Name').fill('Mia'); await page.getByLabel('Email').fill('mia@example.com'); await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Where is my order?' }).click();
  await page.getByRole('button', { name: 'When will it arrive?' }).waitFor();
  check('an answer comes piece by piece, with sources and follow-up questions', await page.getByRole('link', { name: 'Delivery' }).count() === 1 && await page.getByRole('link', { name: 'https://track.example/1' }).count() === 1);
  check('an answer is never read as HTML, and a bad address is no link', !(await page.evaluate(() => window.broken)) && await page.getByRole('link', { name: 'bad' }).count() === 0);
  const size = await page.getByRole('dialog').boundingBox();
  check('it fills a phone, and the style of the website does not reach it', size.width === 390 && size.height === 844 && await page.getByRole('button', { name: 'Send' }).isVisible(), size);
  await page.getByRole('button', { name: 'Helpful', exact: true }).click();
  await page.waitForTimeout(200);
  check('a thumb names the answer it is about', got.at(-1).rate?.good === true && got.at(-1).rate.id === got[0].id, got.at(-1));
  await page.reload(); await page.getByRole('button', { name: 'Open chat' }).click();
  await page.getByRole('textbox').fill('And the price?'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => true); await page.waitForTimeout(500);
  const second = got.filter((one) => one.message).at(-1);
  check('a visit is kept after a reload', second.chat === got[0].chat && second.history.length === 2 && second.person.email === 'mia@example.com', second);
  fail = true;
  await page.getByRole('textbox').fill('Hello?'); await page.keyboard.press('Enter');
  await page.getByText('Too busy just now.').waitFor();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.waitForTimeout(500);
  check('a failure is said, and trying again works', await page.getByText('Too busy just now.').count() === 0 && got.at(-1).message === 'Hello?', got.at(-1));
  await page.keyboard.press('Escape');
  check('Escape closes it', !(await page.getByRole('dialog').isVisible()));
  const before = got.length, stranger = await browser.newPage(); stranger.setDefaultTimeout(8_000);
  await stranger.goto(`http://127.0.0.1:${other.address().port}`);
  await stranger.getByRole('button', { name: 'Open chat' }).click();
  await stranger.getByLabel('Name').fill('X'); await stranger.getByLabel('Email').fill('x@example.com'); await stranger.getByRole('button', { name: 'Start' }).click();
  await stranger.getByRole('button', { name: 'Where is my order?' }).click();
  await stranger.getByText('That did not work.').waitFor();
  check('a website that is not listed gets no answer', got.length === before);
} catch (error) { failed += 1; console.log('FAIL', error.message.slice(0, 700)); } finally { await browser.close(); for (const one of [app, shop, other]) one.close(); }
process.exitCode = failed ? 1 : 0;
