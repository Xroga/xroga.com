/** Clicks through every ready business app in a real Chromium at phone size with a slowed processor. node scripts/xroga/check-app-browser.mjs [screenshot folder] */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const shots = process.argv[2];
const built = await req('esbuild').build({ stdin: { contents: `export { withHelpers } from './frontend/src/lib/browserBuilder/helpers'; export { auditOpenPage } from './frontend/src/lib/browserBuilder/engines/pageAudit';`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'kit', tsconfig: root + 'frontend/tsconfig.json', logLevel: 'error' });
let files = {};
const server = createServer((request, response) => {
  const name = request.url.slice(1) || 'index.html';
  if (name === 'kit.js') return response.writeHead(200, { 'content-type': 'text/javascript' }).end(built.outputFiles[0].text);
  if (name === 'kit') return response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><script src="/kit.js"></script>');
  response.writeHead(files[name] === undefined ? 404 : 200, { 'content-type': name.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }).end(files[name] ?? '');
}).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const address = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--js-flags=--max-old-space-size=256'] });
let failed = 0;
const say = (ok, name, more = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `: ${more}` : ''}`); };
const app = (code) => ({ 'index.html': '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>App</title><style>body{margin:0}</style></head><body><div id="app"></div><script type="module" src="./main.js"></script></body></html>', 'main.js': `import { createApp, blueprint } from './xroga-records.js';\n${code}` });
try {
  const maker = await browser.newPage(); await maker.goto(`${address}/kit`);
  const open = (code, width = 360) => openWith(app(code), width, '.xa header, .xa form');
  async function openWith(given, width, ready) {
    files = await maker.evaluate((made) => kit.withHelpers(made), given);
    const context = await browser.newContext({ viewport: { width, height: 760 }, acceptDownloads: true }), page = await context.newPage(), errors = [];
    page.on('pageerror', (error) => errors.push(error.message)); page.on('console', (message) => { if (message.type() === 'error' && !/favicon|404/.test(message.text())) errors.push(message.text()); });
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(address); await page.waitForSelector(ready);
    await page.addScriptTag({ url: `${address}/kit.js` });
    return { page, context, errors };
  }
  const audit = (page) => page.evaluate(() => { const found = kit.auditOpenPage(document); return [...(found.failures ?? []), ...(found.unchecked ?? [])]; });
  const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const kinds = ['crm', 'helpdesk', 'projects', 'accounting', 'inventory', 'shop', 'booking', 'learning', 'hr', 'events', 'maintenance', 'rental', 'community'];
  for (const name of kinds) {
    const start = Date.now(), { page, context, errors } = await open(`window.app = createApp('#app', blueprint('${name}'));`);
    const ready = Date.now() - start, faults = new Set();
    let seen = 0, overflow = 0;
    const note = async () => { seen += 1; overflow = Math.max(overflow, await wide(page)); for (const one of await audit(page)) faults.add(one); };
    const tabs = await page.locator('nav button').count();
    for (let at = 0; at < tabs; at += 1) {
      await page.locator('nav button').nth(at).click(); await note();
      const views = await page.locator('main button[aria-pressed]').allInnerTexts();
      for (const view of views.filter((one) => /^(Table|Board|Calendar|Timeline|Cards|Tree|Report)$/.test(one))) { await page.locator('main button[aria-pressed]', { hasText: view }).click(); await note(); }
      const add = page.locator('main h1 + button.main-button');
      if (await add.count() && !/^Basket/.test(await add.innerText())) {
        await add.click(); await note();
        await page.locator('dialog button.main-button').click();
        if (!await page.locator('dialog [role=alert]').innerText() && await page.locator('dialog').isVisible()) faults.add(`empty form of tab ${at} saved nothing and said nothing`);
        await page.locator('dialog button[aria-label=Close]').first().click({ timeout: 3000 }).catch(() => {});
      }
      const record = page.locator('main button.open').first();
      if (await record.count()) { await record.click(); await note(); await page.locator('dialog button[aria-label=Close]').click(); }
    }
    if (shots) { await page.locator('nav button').first().click(); await page.screenshot({ path: `${shots}/${name}.png` }); }
    say(!errors.length && !faults.size && overflow <= 0, `${name}: ${tabs} sections, ${seen} screens, ready in ${ready} ms`, [...errors, ...faults, overflow > 0 ? `${overflow}px too wide` : ''].filter(Boolean).slice(0, 6).join(' | '));
    await context.close();
  }

  // Work through the flows a person would.
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('crm'));`, 1100);
    await page.click('nav >> text=Contacts'); await page.click('text=+ New Contact');
    await page.fill('dialog input[name=name]', 'زینب <img src=x onerror=alert(1)>'); await page.fill('dialog input[name=email]', 'z@example.com'); await page.click('dialog button.main-button');
    await page.fill('input[type=search]', 'زینب');
    say(await page.locator('tbody tr').count() === 1 && await page.locator('tbody img').count() === 0, 'a record is added, found by search, and its text stays text');
    await page.click('nav >> text=Deals'); await page.click('main button[aria-pressed] >> text=Board');
    await page.locator('.ticket select').first().selectOption('Won');
    say(await page.locator('section[aria-label=Won] .ticket').count() === 1, 'a card is moved without dragging');
    await page.locator('.ticket').first().dragTo(page.locator('section[aria-label=Open]'));
    say(await page.locator('section[aria-label=Open] .ticket').count() === 1, 'and by dragging');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('text=Export CSV')]);
    say(file.suggestedFilename() === 'deals.csv', 'the table is downloaded');
    await page.reload(); await page.waitForSelector('.xa header'); await page.click('nav >> text=Contacts');
    say(await page.getByText('زینب', { exact: false }).count() > 0, 'it is still there after a reload');
    await page.click('nav >> text=People');
    await page.fill('input[autocomplete=username]', 'Boss'); await page.fill('input[type=password]', 'long-enough-1'); await page.click('form button.main-button');
    await page.waitForSelector('text=Add a person'); await page.fill('input[autocomplete=username]', 'Sara'); await page.fill('input[type=password]', 'long-enough-2'); await page.locator('form select').selectOption('viewer'); await page.click('form button.main-button');
    await page.waitForSelector('text=Sara'); await page.click('text=Sign out');
    await page.fill('input[autocomplete=username]', 'sara'); await page.fill('input[type=password]', 'wrong-password'); await page.click('form button.main-button');
    await page.waitForSelector('text=Wrong name or password.');
    await page.fill('input[type=password]', 'long-enough-2'); await page.click('form button.main-button'); await page.waitForSelector('nav');
    const nav = await page.locator('nav').innerText();
    await page.click('nav >> text=Contacts');
    say(!/Leads|People|Data/.test(nav) && await page.locator('text=+ New Contact').count() === 0, 'a viewer signs in and sees and may do only what the role allows', nav.replace(/\s+/g, ' '));
    const stored = await page.evaluate(() => localStorage.getItem('customers'));
    say(!stored.includes('long-enough'), 'no password is kept as text');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('shop'));`);
    await page.click('nav >> text=Shop front');
    await page.locator('article button').first().click(); await page.locator('article button').first().click();
    await page.click('text=Basket (2)');
    await page.fill('dialog input[name=name]', 'Ali'); await page.fill('dialog input[name=email]', 'ali@example.com'); await page.fill('dialog textarea[name=address]', 'Street 1'); await page.click('text=Place the order');
    await page.click('nav >> text=Orders');
    say(await page.getByRole('button', { name: 'Ali' }).count() === 1, 'an order placed in the shop reaches the owner');
    await page.getByRole('button', { name: 'Ali' }).click(); await page.click('dialog >> text=→ Paid'); await page.click('dialog >> text=Send the parcel'); await page.click('dialog button[aria-label=Close]');
    await page.click('nav >> text=Products');
    const cards = await page.locator('article').allInnerTexts();
    say(cards.some((one) => one.includes('Beeswax') && one.includes('Stock: 10')), 'and sending it takes the goods from stock', cards.join(' / ').replace(/\s+/g, ' '));
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('shop'));`);
    await page.click('nav >> text=Shop front'); await page.locator('article button').first().click(); await page.click('text=Basket (1)');
    await page.fill('input[aria-label="Discount code"]', 'welcome10'); await page.locator('input[aria-label="Discount code"]').blur();
    say(await page.locator('dialog >> text=$9.90').count() === 1, 'a discount code takes its share off');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('crm'));`, 1100);
    await page.fill('input[aria-label="Search everything"]', 'example trad');
    say(await page.getByRole('button', { name: 'Example Traders' }).count() >= 1, 'everything is searched from the first page');
    await page.click('nav >> text=Contacts');
    await page.click('text=Add a field'); await page.fill('dialog input', 'Birthday'); await page.selectOption('dialog select', 'date'); await page.click('dialog button.main-button');
    await page.click('text=+ New Contact');
    say(await page.locator('dialog input[name=Birthday]').count() === 1, 'an admin adds a field while using the app');
    await page.fill('dialog input[name=name]', 'Sam Example'); await page.fill('dialog input[name=email]', 'sam@example.com'); await page.click('dialog button.main-button');
    await page.click('text=Find duplicates'); await page.click('dialog >> text=Merge'); 
    say(await page.locator('tbody tr').count() === 1, 'duplicates are found and merged');
    await page.fill('input[type=search]', 'sam'); await page.click('text=Save this view'); await page.fill('dialog input', 'Sam'); await page.click('dialog button.main-button');
    await page.fill('input[type=search]', ''); await page.selectOption('select[aria-label="Saved views"]', 'Sam');
    say(await page.inputValue('input[type=search]') === 'sam', 'a view is saved and brought back');
    await page.locator('tbody input[type=checkbox]').first().check(); await page.click('[aria-label="Chosen records"] >> text=Delete');
    const gone = await page.locator('tbody tr').count(); await page.click('.toast >> text=Undo');
    say(gone === 0 && await page.locator('tbody tr').count() === 1, 'chosen records are deleted together and brought back');
    await page.click('nav >> text=Deals'); await page.click('main button[aria-pressed] >> text=Report');
    say((await page.locator('main .card').last().innerText()).includes('Total: 1'), 'a report groups and counts');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('helpdesk'));`);
    await page.click('nav >> text=Help centre'); await page.click('summary');
    await page.fill('main input[name=email]', 'a@b.co'); await page.fill('main input[name=subject]', 'Help me'); await page.fill('main textarea[name=message]', 'Please'); await page.click('main button:text-is("Send")');
    await page.click('nav >> text=Tickets');
    say(await page.getByRole('button', { name: 'Help me' }).count() === 1, 'a request from the help centre reaches the desk');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('shop'));`, 1100);
    await page.evaluate(() => { const data = window.app.data, soap = data.list('products').find((row) => row.name === 'Olive soap').id; data.add('variants', { product: soap, name: 'Large', price: 9, stock: 2 }); window.app.go('@till'); });
    await page.click('main .grid button:has-text("Olive soap")'); await page.click('main .grid button:has-text("Olive soap")');
    await page.fill('input[type=number]', '20');
    say((await page.locator('main [role=status]').innerText()).includes('$8.00'), 'the till counts the change');
    await page.click('text=Take the payment');
    say(await page.locator('dialog .receipt >> text=2 × Olive soap').count() === 1, 'a sale prints a receipt');
    await page.click('text=Next customer');
    say(await page.evaluate(() => window.app.data.list('products').find((row) => row.name === 'Olive soap').stock) === 22, 'the sale takes the goods from stock');
    await page.click('nav >> text=Shop front'); await page.selectOption('select[aria-label="Choose: Olive soap"]', { label: 'Large' });
    say(await page.locator('article:has-text("Olive soap") >> text=$9.00').count() === 1, 'a size has its own price');
    await page.locator('article:has-text("Olive soap") button').click(); await page.click('text=Basket (1)');
    say(await page.locator('dialog >> text=Olive soap – Large × 1').count() === 1, 'the basket holds the chosen size');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('projects'));`, 1100);
    await page.click('nav >> text=Tasks'); await page.click('main button[aria-pressed] >> text=Timeline');
    const bar = page.locator('[data-bar]').first(), id = await bar.getAttribute('data-bar');
    const date = () => page.evaluate((one) => window.app.data.full('tasks', one).start, id);
    const before = await date(); await bar.focus(); await page.keyboard.press('ArrowRight');
    say(await date() > before, 'an arrow key moves a bar a day');
    const box = await page.locator(`[data-bar="${id}"]`).boundingBox(), after = await date();
    await page.mouse.move(box.x + 5, box.y + 10); await page.mouse.down(); await page.mouse.move(box.x + 250, box.y + 10, { steps: 5 }); await page.mouse.up();
    say(await date() > after, 'a bar is dragged along the timeline');
    await page.keyboard.press('Control+k'); await page.fill('dialog input[type=search]', 'new project'); await page.keyboard.press('Enter');
    say(await page.locator('dialog h2:has-text("New Project")').count() === 1, 'the command menu opens a new record');
    await page.click('dialog button[aria-label=Close]');
    await page.click('button[aria-label="Go to or find"]'); await page.fill('dialog input[type=search]', 'write the home'); await page.keyboard.press('Enter');
    await page.click('dialog >> text=☆ Favourite'); await page.click('dialog >> text=Watch'); await page.click('dialog button[aria-label=Close]'); await page.click('nav >> text=Home');
    say(await page.locator('section:has(h2:has-text("Favourites")) >> text=Write the home page').count() === 1, 'a favourite is on the first page');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('accounting'));`, 1100);
    await page.click('nav >> text=Invoices'); await page.click('text=INV-001'); await page.click('dialog >> text=Send the invoice');
    const href = await page.locator('dialog a:has-text("Open in my mail")').getAttribute('href');
    say(href.startsWith('mailto:accounts@example.com?subject=Invoice%20INV-001') && href.includes('450'), 'a letter is written from the record', href.slice(0, 120));
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    files = {}; const { page, context, errors } = await openWith({ 'index.html': '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Design</title><style>body{margin:0}</style></head><body><main id="app"></main><script type="module" src="./main.js"></script></body></html>', 'main.js': "import { createStudio } from './xroga-design.js'; window.studio = createStudio('#app', { key: 'more' });" }, 1200, '.xs');
    await page.click('button:text-is("Pen")'); const box = await page.locator('.xs .page').boundingBox();
    for (const [x, y] of [[40, 60], [200, 60], [120, 180]]) await page.mouse.click(box.x + x, box.y + y);
    await page.click('button[aria-label="Close shape"]');
    const shape = () => page.evaluate(() => window.studio.design.layers[0].children.find((layer) => layer.kind === 'path'));
    say(/Z$/.test((await shape()).d), 'the pen draws a closed shape');
    const before = (await shape()).d, dot = await page.locator('.xs .dot[data-point="0-2"]').boundingBox();
    await page.mouse.move(dot.x + 9, dot.y + 9); await page.mouse.down(); await page.mouse.move(dot.x + 60, dot.y + 40, { steps: 4 }); await page.mouse.up();
    say((await shape()).d !== before, 'a point of the shape is dragged');
    await page.locator('.xs label:has-text("Gradient") input').check(); await page.locator('.xs label:has-text("Shadow") input').first().check();
    say(!!(await shape()).blend && (await shape()).shadows.length === 1, 'gradient and shadow controls');
    await page.fill('input[aria-label="Name of the shared colour"]', 'brand'); await page.click('text=Share this colour');
    say((await shape()).fill === '{brand}', 'a colour is shared by name');
    await page.click('text=+ Comment'); await page.mouse.click(box.x + 250, box.y + 100); await page.fill('dialog textarea', 'Make this bigger'); await page.click('text=Keep');
    say(await page.locator('.xs .pin').count() === 1, 'a comment is pinned');
    await page.click('button[aria-label="Add a vertical guide"]');
    say(await page.locator('.xs .guide.x').count() === 1 && await page.locator('.xs .rule').count() > 2, 'guides and rulers');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('learning'));`, 900);
    const chooser = page.waitForEvent('filechooser');
    await page.click('text=Import questions');
    await (await chooser).setFiles({ name: 'q.gift', mimeType: 'text/plain', buffer: Buffer.from('::A::Two plus two? {#4}\n\n::B::Match {=cat -> meow =dog -> woof}\n') });
    await page.click('section:has(h2:has-text("Take a quiz")) button:has-text("Imported quiz")');
    await page.fill('input[aria-label^="Two plus two"]', '4');
    await page.selectOption('label:has-text("cat") select', 'meow'); await page.selectOption('label:has-text("dog") select', 'woof');
    await page.click('text=Check my answers');
    say((await page.locator('dialog [role=status]').innerText()).includes('2 / 2'), 'imported questions of several kinds are marked');
    await page.click('dialog >> text=Close');
    await page.click('nav >> text=Lessons'); await page.click('main >> text=Clean hands'); await page.click('dialog >> text=Print layout');
    await page.fill('dialog input[placeholder=Lesson]', 'Handout'); await page.locator('dialog input[placeholder=Lesson]').blur(); await page.click('dialog >> text=Done');
    say(await page.evaluate(() => document.querySelector('.xa dialog .paper h1').textContent.startsWith('Handout')), 'the printed page follows the designed layout');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    // A stand-in for Supabase, in the page: it keeps rows and echoes the channel.
    files = {}; const given = app(''); given['main.js'] = `import { createChat, createPointers } from './xroga-records.js';\n
      const rows = [], handlers = [], sent = [];
      const channel = { on(type, filter, run) { handlers.push({ type, event: filter.event, run }); return channel; }, subscribe(run) { setTimeout(() => run('SUBSCRIBED')); return channel; }, send(message) { sent.push(message); return Promise.resolve(); }, track() { return Promise.resolve(); }, presenceState: () => ({ me: [], other: [] }) };
      const supabase = { auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) }, channel: () => channel, removeChannel() {},
        from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: rows }) }) }) }), insert: (row) => ({ select: () => ({ single: () => Promise.resolve({ data: { ...row, id: 'm' + rows.push(row), author: 'me', at: new Date().toISOString() } }) }) }) }) };
      window.fire = (event, payload) => handlers.filter((one) => one.event === event).forEach((one) => one.run(payload));
      window.sent = sent; window.chat = createChat('#app', { supabase, name: 'Ana' }); window.pointers = createPointers(document.body, { supabase, room: 'r', name: 'Ana' });`;
    const { page, context, errors } = await openWith(given, 400, '.xc');
    await page.evaluate(() => window.chat.ready);
    await page.fill('input[aria-label=Message]', 'Hello <b>there</b>'); await page.click('text=Send');
    await page.evaluate(() => { window.fire('INSERT', { new: { id: 'x', name: 'Staff', body: 'Hi Ana', at: new Date().toISOString(), author: 'them' } }); window.fire('typing', { payload: { name: 'Staff' } }); window.fire('at', { payload: { id: 'p', name: 'Bo', x: 0.5, y: 0.5 } }); });
    say(await page.locator('.xc .said p').count() === 2 && await page.locator('.xc .said b').count() === 0, 'chat shows messages as text only');
    say((await page.locator('.xc [role=status]').innerText()).includes('typing') && await page.locator('text=Bo').count() === 1, 'typing and another pointer are shown');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('rental'));`, 900);
    await page.click('nav >> text=Hires'); await page.click('main >> text=+ New hire');
    const pad = page.locator('dialog canvas'); await pad.scrollIntoViewIfNeeded(); const box = await pad.boundingBox();
    await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.mouse.move(box.x + 200, box.y + 50, { steps: 5 }); await page.mouse.up();
    await page.evaluate(() => { window.signed = document.querySelector('dialog canvas').toDataURL(); });
    say(await page.evaluate(() => window.signed.length > 1000), 'a signature can be drawn');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    // A two-chapter book, made here: a zip with stored (uncompressed) entries.
    const book = (files) => { const parts = [], central = []; let at = 0; for (const [name, text] of files) { const n = Buffer.from(name), d = Buffer.from(text), head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt32LE(d.length, 18); head.writeUInt32LE(d.length, 22); head.writeUInt16LE(n.length, 26); const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt32LE(d.length, 20); entry.writeUInt32LE(d.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42); parts.push(head, n, d); central.push(entry, n); at += 30 + n.length + d.length; } const dir = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, dir, end]); };
    const epub = book([['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'], ['OPS/book.opf', '<?xml version="1.0"?><package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Small book</dc:title></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>'], ['OPS/a.xhtml', '<html><body><h1>One</h1><p onclick="window.ran=1">Hello<img src="x" onerror="window.ran=1"></p><script>window.ran=1</script></body></html>'], ['OPS/b.xhtml', '<html><body><h1>Two</h1></body></html>']]).toString('base64');
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('learning'));`, 900);
    await page.evaluate((data) => { const lesson = window.app.data.list('lessons')[0]; window.app.data.change('lessons', lesson.id, { file: { name: 'small.epub', url: 'data:application/epub+zip;base64,' + data } }); }, epub);
    await page.click('nav >> text=Lessons'); await page.click('main >> text=Clean hands'); await page.click('dialog >> text=Read');
    say(await page.locator('dialog .chapter h1:has-text("One")').count() === 1, 'an EPUB book opens');
    await page.click('dialog >> text=Next');
    say(await page.locator('dialog .chapter h1:has-text("Two")').count() === 1, 'its chapters turn');
    say(await page.evaluate(() => window.ran === undefined), 'nothing in the book runs');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('booking'));`);
    await page.click('nav >> text=Booking page');
    await page.selectOption('main select[name=service]', { index: 1 }); await page.selectOption('main select[name=with]', { index: 1 });
    await page.fill('main input[name=date]', '2027-03-01');
    await page.click('[aria-label="Free times"] >> text=10:00'); await page.fill('main input[name=name]', 'Ali'); await page.fill('main input[name=phone]', '0300 1234567'); await page.click('main button:text-is("Book")');
    await page.waitForSelector('text=Booked: 2027-03-01 10:00');
    await page.selectOption('main select[name=service]', { index: 1 }); await page.selectOption('main select[name=with]', { index: 1 }); await page.fill('main input[name=date]', '2027-03-01');
    say(await page.locator('[aria-label="Free times"] >> text=10:00').count() === 0, 'a booked time is not offered again');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    const { page, context, errors } = await open(`window.app = createApp('#app', blueprint('learning'));`);
    await page.locator('section', { hasText: 'Take a quiz' }).locator('button', { hasText: 'First check' }).click(); await page.click('dialog >> label:has-text("20 seconds")'); await page.click('text=Check my answers');
    say((await page.locator('dialog [role=status]').innerText()).includes('1 / 1'), 'a quiz is taken and marked');
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  {
    // Words and direction of the person's own language, and a kind of app with no ready definition.
    const { page, context, errors } = await open(`window.app = createApp('#app', { name: 'لائبریری', direction: 'rtl', language: 'ur', words: { Home: 'گھر', New: 'نیا' }, kinds: { books: { name: 'کتابیں', one: 'کتاب', fields: { title: { type: 'text', label: 'نام', required: true }, pages: 'number' } } }, seed: { books: [{ title: 'دیوان', pages: 200 }] } });`);
    await page.click('nav >> text=کتابیں');
    say(await page.locator('text=نیا کتاب').count() === 1 && await wide(page) <= 0, 'an app of its own kind, right to left, in Urdu');
    if (shots) await page.screenshot({ path: `${shots}/urdu.png` });
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
  for (const width of [360, 1200]) {
    files = {}; const { page, context, errors } = await openWith({ 'index.html': '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design</title><style>body{margin:0}</style></head><body><main id="app"></main><script type="module" src="./main.js"></script></body></html>', 'main.js': "import { createStudio } from './xroga-design.js'; createStudio('#app', { title: 'Studio' });" }, width, '.xs');
    await page.click('text=+ Box'); await page.click('text=+ Text');
    await page.fill('textarea', '<img src=x onerror=alert(1)> سلام'); await page.locator('textarea').blur();
    const box = page.locator('.hit[aria-label=box]'); await box.scrollIntoViewIfNeeded(); const before = await box.boundingBox();
    await page.mouse.move(before.x + 20, before.y + 5); await page.mouse.down(); await page.mouse.move(before.x + 70, before.y + 85, { steps: 4 }); await page.mouse.up();
    const after = await box.boundingBox();
    say(after.y - before.y > 40 && after.y - before.y < 120 && after.x - before.x > 20, `${width}px design editor: a shape is dragged`, `${Math.round(after.x - before.x)},${Math.round(after.y - before.y)}`);
    await box.press('ArrowRight'); await page.click('button[aria-label=Undo]'); await page.click('button[aria-label=Undo]');
    say(Math.abs((await box.boundingBox()).y - before.y) < 2, 'and undone');
    await page.click('text=+ Board'); await page.locator('.panel >> text=↳ box').click(); await page.selectOption('text=On press, go to >> select', { index: 1 });
    await page.click('button[aria-label=Play]'); await page.waitForSelector('dialog iframe'); await page.click('dialog >> text=Close');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('text=Export SVG')]);
    await page.reload(); await page.waitForSelector('.xs'); await page.addScriptTag({ url: `${address}/kit.js` });
    say(file.suggestedFilename() === 'design.svg' && await page.locator('.hit[aria-label=box]').count() === 1 && await page.locator('.page img').count() === 0, 'it plays, exports, keeps the work and shows typed tags as text');
    const faults = await audit(page);
    say(!errors.length && !faults.length && await wide(page) <= 0, 'no errors, no audit faults, no sideways scroll', [...errors, ...faults].join(' | '));
    if (shots) await page.screenshot({ path: `${shots}/studio-${width}.png` });
    await context.close();
  }
  {
    files = {}; const given = app(''); given['main.js'] = `import { createApp, blueprint } from './xroga-records.js';
import { record, replay, starter, measureSpeed } from './xroga-testing.js';
location.hash = 'with=noor'; window.tools = { record, replay, starter, measureSpeed }; createApp('#app', blueprint('booking')).go('@public');`;
    const { page, context, errors } = await openWith(given, 900, '.xa header, .xa form');
    say(await page.evaluate(() => [...document.querySelectorAll('.xa select')].some((select) => select.selectedOptions[0]?.textContent === 'Noor')), 'a booking link for one team member picks them');
    const result = await page.evaluate(async () => {
      const taken = window.tools.record(); const name = document.querySelector('.xa form input:not([type]), .xa form input[type=text]');
      name.value = 'Ana'; name.dispatchEvent(new Event('change', { bubbles: true }));
      const steps = taken.stop(); name.value = '';
      const played = await window.tools.replay(steps), again = name.value, first = await window.tools.replay(window.tools.starter()), missing = await window.tools.replay([{ do: 'click', on: 'No such thing' }], document.body, 100), speed = await window.tools.measureSpeed();
      return { steps: steps.length, played: played.ok, again, first: first.ok, missing: missing.ok, paint: speed.largestPaintMs };
    });
    say(result.steps === 1 && result.played && result.again === 'Ana' && result.first && !result.missing && result.paint > 0, 'steps are recorded and played again, and speed is measured', JSON.stringify(result));
    say(!errors.length, 'no errors on the way', errors.join(' | ')); await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
