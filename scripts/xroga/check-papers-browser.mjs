/** Checks in a real Chromium what a test without a screen cannot: blacking out, other scripts, photos, page pictures. node scripts/xroga/check-papers-browser.mjs */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const root = fileURLToPath(new URL('../../', import.meta.url)), req = createRequire(root + 'package.json'), { chromium } = req('playwright');
const built = await req('esbuild').build({ stdin: { contents: `import * as engine from './frontend/src/lib/papers/engine.js'; import * as PDFLib from 'pdf-lib'; import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'; import { runPaperRequest } from './frontend/src/lib/papers/make.ts'; import * as chat from './frontend/src/lib/papers/chat.ts'; import { cardsFor } from './frontend/src/lib/video/cards.ts'; pdfjs.GlobalWorkerOptions.workerSrc='/worker.mjs'; window.kit={engine,PDFLib,pdfjs,runPaperRequest,chat,cardsFor};`, resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', write: false, platform: 'browser', alias: { '@': root + 'frontend/src' }, logLevel: 'error' });
const worker = readFileSync(req.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs')), text = { 'content-type': 'text/javascript' };
const server = createServer((request, response) => { if (request.url === '/kit.mjs') response.writeHead(200, text).end(built.outputFiles[0].text); else if (/worker(\.min)?\.mjs$/.test(request.url)) response.writeHead(200, text).end(worker); else response.writeHead(200, { 'content-type': 'text/html' }).end('<script type="module" src="/kit.mjs"></script>'); }).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
// SMALL=1: a cheap phone. Its screen, 256 MB for the page's own memory, and a processor four times slower than this one.
const small = process.env.SMALL === '1';
const browser = await chromium.launch(small ? { args: ['--js-flags=--max-old-space-size=256', '--enable-low-end-device-mode'] } : {});
let failed = 1;
try {
  const page = await browser.newPage(small ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {});
  if (small) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.kit, undefined, { timeout: 30_000 });
  const results = await page.evaluate(async () => {
    const { engine, PDFLib, pdfjs, runPaperRequest } = window.kit, { PDFDocument, StandardFonts, degrees } = PDFLib, out = [], tools = { engine, PDFLib, pdfjs };
    const check = async (name, run) => { const start = performance.now(); try { const wrong = await run(); out.push([!wrong, name, wrong || '', Math.round(performance.now() - start)]); } catch (error) { out.push([false, name, String(error.stack || error).slice(0, 400), 0]); } };
    const make = (job, files) => engine.makePdf(job, { files, PDFLib, pdfjs }), read = (bytes) => engine.wordsOf(pdfjs, bytes);
    const paper = async (lines, turn = 0) => { const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica); for (const page of lines) { const one = doc.addPage([600, 800]); page.forEach((line, i) => one.drawText(line, { x: 50, y: 700 - i * 40, size: 14, font })); one.setRotation(degrees(turn)); } return doc.save(); };
    const pixels = async (bytes, number = 1, dpi = 72) => { const drawn = await engine.paintPage(pdfjs, bytes, number, { dpi, type: 'image/png' }), bitmap = await createImageBitmap(new Blob([drawn.bytes])), canvas = new OffscreenCanvas(bitmap.width, bitmap.height), pen = canvas.getContext('2d'); pen.drawImage(bitmap, 0, 0); return { w: bitmap.width, h: bitmap.height, data: pen.getImageData(0, 0, bitmap.width, bitmap.height).data }; };
    const inkBox = ({ w, h, data }, is = (r, g, b) => r + g + b < 380) => { let x0 = w, y0 = h, x1 = 0, y1 = 0, count = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (is(data[i], data[i + 1], data[i + 2])) { count++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } return { x0, y0, x1, y1, count }; };
    const photo = async (w, h, type = 'image/jpeg', paint) => { const canvas = new OffscreenCanvas(w, h), pen = canvas.getContext('2d'); if (paint) paint(pen); else { const image = pen.createImageData(w, h); for (let i = 0; i < image.data.length; i += 4) { image.data[i] = (i / 16) % 255; image.data[i + 1] = (Math.random() * 90) | 0; image.data[i + 2] = 120; image.data[i + 3] = 255; } pen.putImageData(image, 0, 0); } return new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.95 })).arrayBuffer()); };
    const raw = (bytes) => new TextDecoder('latin1').decode(bytes);

    for (const turn of [0, 90, 180, 270]) await check(`words are blacked out for good, page turned ${turn}`, async () => {
      const F1 = await paper([['Name: Sara Malik', 'Phone 0300 1234567 home', 'This stays'], ['Page two stays']], turn), made = await make({ parts: [{ file: 'F1' }], hide: [{ words: 'Sara Malik' }, { words: '0300 1234567' }] }, { F1 }), bytes = made.files[0].bytes, pages = await read(bytes);
      if (pages[0].words.length) return 'words are left on the page'; if (pages[1].words[0]?.text !== 'Page two stays') return 'the other page lost its words';
      if (/Sara|0300/.test(raw(bytes))) return 'the bytes still hold it';
      const [before] = await read(F1), box = engine.findText(before, 'Sara Malik')[0], shot = await pixels(bytes); let light = 0;
      for (let y = Math.ceil(box.y); y < box.y + box.h - 1; y++) for (let x = Math.ceil(box.x); x < box.x + box.w - 1; x++) if (shot.data[(y * shot.w + x) * 4] > 60) light++;
      return light ? `${light} pixels are not black` : Math.round(shot.w) !== Math.round(before.width) ? 'the size changed' : '';
    });
    await check('a filled form field and a note are blacked out too', async () => {
      const doc = await PDFDocument.create(), one = doc.addPage([400, 400]), field = doc.getForm().createTextField('iban'); field.setText('PK00SECRET77'); field.addToPage(one, { x: 40, y: 300, width: 200, height: 24 });
      const bytes = (await make({ hide: [{ words: 'PK00SECRET77' }] }, { F1: await doc.save() })).files[0].bytes;
      return /SECRET/.test(raw(bytes)) || (await PDFDocument.load(bytes)).getForm().getFields().length ? 'still there' : '';
    });
    await check('a place on a scan is blacked out', async () => {
      const made = await make({ parts: [{ file: 'P1' }], hide: [{ at: [0.25, 0.25, 0.5, 0.5] }] }, { P1: await photo(400, 400, 'image/png', (pen) => { pen.fillStyle = '#f33'; pen.fillRect(0, 0, 400, 400); }) }), shot = await pixels(made.files[0].bytes), box = inkBox(shot, (r) => r < 60);
      return Math.abs(box.x0 - 100) > 3 || Math.abs(box.x1 - 299) > 3 ? JSON.stringify(box) : '';
    });
    await check('missing words are said, not passed over', async () => make({ hide: [{ words: 'nobody' }] }, { F1: await paper([['x']]) }).then(() => 'no error', (error) => (/was not found/.test(error.message) ? '' : error.message)));
    for (const [script, words] of [['Urdu', 'علی خان'], ['Hindi', 'नमस्ते दुनिया'], ['Chinese', '合同签名'], ['symbols', '✓ → €']]) for (const turn of [0, 90]) await check(`${script} is written after a label, page turned ${turn}`, async () => {
      const F1 = await paper([['Name:']], turn), [first] = await read(F1), label = engine.findText(first, 'Name:')[0], made = await make({ stamp: [{ text: words, after: 'Name:', size: 16, color: '#0000ff' }] }, { F1 }), box = inkBox(await pixels(made.files[0].bytes), (r, g, b) => b > 150 && r < 120 && g < 120);
      return box.count < 40 ? 'nothing was drawn' : box.x0 < label.x || box.y0 < label.y - 30 || box.y1 > label.y + label.h + 30 || (turn === 0 && box.x1 - box.x0 < 20) ? JSON.stringify([label, box]) : '';
    });
    await check('a form takes Urdu', async () => {
      const doc = await PDFDocument.create(), one = doc.addPage([400, 400]); doc.getForm().createTextField('نام').addToPage(one, { x: 40, y: 300, width: 200, height: 24, borderWidth: 0 });
      const made = await make({ fill: { نام: 'علی خان' } }, { F1: await doc.save() }), box = inkBox(await pixels(made.files[0].bytes));
      return box.count > 30 && box.x0 >= 38 && box.y0 > 74 && box.y1 < 102 ? '' : JSON.stringify(box);
    });
    await check('photos are made smaller and the words stay', async () => {
      const doc = await PDFDocument.create(), one = doc.addPage([600, 800]), big = await photo(2600, 1800); one.drawImage(await doc.embedJpg(big), { x: 0, y: 0, width: 600, height: 400 }); one.drawText('Sharp words', { x: 40, y: 700 });
      const F1 = await doc.save(), made = (await make({ smaller: true }, { F1 })).files[0].bytes, most = (await make({ smaller: 'most' }, { F1 })).files[0].bytes, shot = await pixels(most);
      return made.length > F1.length * 0.6 || most.length >= made.length ? `${F1.length} ${made.length} ${most.length}` : (await read(most))[0].words[0].text !== 'Sharp words' ? 'the words are gone' : shot.data[(700 * shot.w + 300) * 4 + 2] < 60 ? 'the photo is gone' : '';
    });
    await check('a phone photo that lies on its side stands upright', async () => {
      const plain = await photo(300, 200, 'image/jpeg', (pen) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, 300, 200); pen.fillStyle = '#000'; pen.fillRect(0, 0, 60, 200); });
      const exif = Uint8Array.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]), P1 = new Uint8Array(plain.length + 36); P1.set(plain.subarray(0, 2)); P1.set(exif, 2); P1.set(plain.subarray(2), 38);
      const shot = await pixels((await make({ parts: [{ file: 'P1' }] }, { P1 })).files[0].bytes), box = inkBox(shot);
      return shot.w === 200 && shot.h === 300 && box.y1 < 65 && box.x1 > 190 ? '' : JSON.stringify([shot.w, shot.h, box]);
    });
    await check('a slanted mark runs over the middle of a turned page', async () => {
      const box = inkBox(await pixels((await make({ stamp: [{ text: 'CONFIDENTIAL', watermark: true, color: '#000000', opacity: 1 }] }, { F1: await paper([[]], 90) })).files[0].bytes));
      return Math.abs((box.x0 + box.x1) / 2 - 400) < 12 && Math.abs((box.y0 + box.y1) / 2 - 300) < 12 && box.x1 - box.x0 > 250 && box.y1 - box.y0 > 250 ? '' : JSON.stringify(box);
    });
    await check('pages become pictures of the asked sharpness', async () => { const made = await runPaperRequest({ name: 'a.png', format: 'png', dpi: 144, job: { parts: [{ file: 'F1', pages: '2-' }] } }, { F1: await paper([['a'], ['b'], ['c']]) }, tools), bitmap = await createImageBitmap(new Blob([made[0].data])); return made.length === 2 && made[0].name === 'a page 2.png' && bitmap.width === 1200 ? '' : `${made.length} ${made[0].name} ${bitmap.width}`; });
    await check('a hundred pages are joined and numbered quickly', async () => { const F1 = await paper(Array.from({ length: 100 }, (_, i) => [`Page body ${i}`])), start = performance.now(), made = await make({ parts: [{ file: 'F1' }, { file: 'F1' }], numbers: true }, { F1 }); return made.files[0].pages !== 200 ? 'pages are missing' : performance.now() - start > 15_000 ? 'too slow' : ''; });
    await check('everything at once: what is drawn at each step is still there at the end', async () => {
      const form = await PDFDocument.create(), one = form.addPage([600, 800]); form.getForm().createTextField('who').addToPage(one, { x: 40, y: 500, width: 300, height: 40 }); one.drawText('Sign here', { x: 50, y: 300 });
      const P1 = await photo(900, 900, 'image/png', (pen) => { pen.fillStyle = '#f00'; pen.fillRect(0, 0, 900, 900); }), F1 = await form.save(), F2 = await paper([['secret words', 'Sign here']]);
      const made = await make({ parts: [{ file: 'F1' }, { file: 'F2' }, { file: 'P1' }], fill: { who: 'علی خان' }, hide: [{ words: 'secret' }], stamp: [{ picture: 'P1', after: 'Sign here', width: 0.1 }, { text: 'नमस्ते', place: 'top-left', color: '#0000ff', size: 20 }], numbers: true, paper: 'A4', smaller: true, each: 'page', title: 'All' }, { F1, F2, P1 });
      if (made.files.length !== 3) return made.files.length + ' files';
      const red = (r, g, b) => r > 200 && g < 60 && b < 60, blue = (r, g, b) => b > 150 && r < 120 && g < 120, shots = await Promise.all(made.files.map((file) => pixels(file.bytes))), words = await Promise.all(made.files.map((file) => read(file.bytes)));
      const counts = shots.map((shot) => [inkBox(shot, red).count, inkBox(shot, blue).count, inkBox(shot).count]);
      return words.some(([page], i) => !page.words.some((word) => word.text === String(i + 1))) ? 'a page number is missing' : counts[0][0] < 1500 || counts[2][0] < 100000 || counts.some((count) => count[1] < 60) || counts[1][2] < 500 || inkBox({ ...shots[0], data: shots[0].data }).y0 > 330 ? JSON.stringify([counts, inkBox(shots[0])]) : '';
    });
    await check('the chat: attach, ask, get a file, correct one mistake, go on with the result', async () => {
      const { chat, cardsFor } = window.kit, file = new File([await paper([['Contract'], ['Signature:']])], 'contract.pdf', { type: 'application/pdf' }), ink = new File([await photo(300, 100, 'image/png', (pen) => { pen.fillStyle = '#f00'; pen.fillRect(0, 0, 300, 100); })], 'sign.png', { type: 'image/png' });
      const sent = [{ url: 'data:application/pdf;base64,AA==', mimeType: 'application/pdf', name: 'contract.pdf' }], textOf = (one) => new TextDecoder().decode(Uint8Array.from(atob(one.url.split(',')[1]), (c) => c.charCodeAt(0)));
      const [list] = await chat.paperAttachments([file, ink], sent, [], [], 'sign it'), index = textOf(list), F = /(F\d+) "contract.pdf": 2 pages/.exec(index)?.[1], P = /(P\d+) "sign.png"/.exec(index)?.[1];
      if (!F || !P || cardsFor(list).length || cardsFor(sent[0])[0].paperId !== F) return index;
      const answer = (label) => ({ response: 'Signing it.\n```xroga-paper\n' + JSON.stringify({ files: [{ name: 'signed.pdf', parts: [{ file: F }], stamp: [{ picture: P, after: label, width: 0.2 }] }] }) + '\n```' });
      const asked = [], done = await chat.finishPapers(answer('Sign here'), { ask: async (note) => { asked.push(note); return answer('Signature:'); } }), made = done.madeFiles?.[0];
      if (asked.length !== 1 || !/"Sign here" is not written/.test(asked[0]) || done.response !== 'Signing it.' || made?.name !== 'signed.pdf' || !made.paperId) return JSON.stringify([asked, done]);
      if ((await chat.paperAttachments([], [], [made.paperId], [], 'What does it say?')).length) return 'an ordinary follow-up carries the list';
      if (!textOf((await chat.keptPaperAttachments([made.paperId], []))[0]).includes('signed.pdf')) return 'the answer cannot ask for it';
      const [next] = await chat.paperAttachments([], [], [made.paperId], [], 'now turn page 1');
      return textOf(next).includes(made.paperId + ' "signed.pdf": 2 pages') ? '' : 'the result cannot be worked on again';
    });
    return out;
  });
  for (const [ok, name, why, ms] of results) console.log(ok ? 'ok  ' : 'FAIL', name, ok ? `${ms} ms` : why);
  failed = results.filter(([ok]) => !ok).length;
  console.log(`${results.length - failed} of ${results.length} passed`);
} finally { await browser.close(); server.close(); }
process.exitCode = failed ? 1 : 0;
