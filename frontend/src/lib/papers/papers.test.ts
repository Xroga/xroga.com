import assert from 'node:assert/strict';
import test from 'node:test';
import * as PDFLib from 'pdf-lib';
import * as engine from './engine';
import type { PdfJob } from './engine';
import { cellOf, markdown, runPaperRequest } from './make';
import { readPaperRequests } from './requests';
import { beforePaperRequest, keepPaper, paperIdsOf, wantsPaperWork, withKeptPapers } from './kept';
import { finishPapers } from './chat';

const { PDFDocument, StandardFonts, degrees } = PDFLib;
const reader = import('pdfjs-dist/legacy/build/pdf.mjs');
/** Text written so that it reads upright on a page that is turned, as scanners and phones save them. */
async function paper(pages: string[][], turn = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([600, 800]);
    lines.forEach((line, i) => page.drawText(line, { x: 50, y: 740 - i * 24, size: 12, font }));
    if (turn) page.setRotation(degrees(turn));
  }
  return doc.save();
}
const make = async (job: PdfJob, files: Record<string, Uint8Array>) => engine.makePdf(job, { files, PDFLib, pdfjs: await reader });
const read = async (bytes: Uint8Array) => engine.wordsOf(await reader, bytes);
const said = async (bytes: Uint8Array) => (await read(bytes)).map((page) => page.words.map((word) => word.text).join(' '));
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

test('pages are named the way people name them', () => {
  assert.deepEqual(engine.pageList('1-3, 5', 9), [1, 2, 3, 5]);
  assert.deepEqual(engine.pageList('8-', 9), [8, 9]);
  assert.deepEqual(engine.pageList('last', 9), [9]);
  assert.deepEqual(engine.pageList('3-1', 9), [3, 2, 1]);
  assert.deepEqual(engine.pageList('even', 5), [2, 4]);
  assert.throws(() => engine.pageList('4', 3), /no page 4: the file has 3 pages/);
  assert.throws(() => engine.pageList('a-b', 3), /not a page/);
});

test('files are joined in the asked order, with a page twice, a picture as a page and pages left out', async () => {
  const made = await make({ parts: [{ file: 'F2', pages: 'last' }, { file: 'F1', pages: '2,2' }, { file: 'P1' }] }, { F1: await paper([['one'], ['two']]), F2: await paper([['three'], ['four']]), P1: PNG });
  assert.equal(made.files[0]!.pages, 4);
  assert.deepEqual(await said(made.files[0]!.bytes), ['four', 'two', 'two', '']);
});

test('a file is split by page, by count and back into its sources', async () => {
  const F1 = await paper([['a'], ['b'], ['c']]), F2 = await paper([['d']]);
  assert.deepEqual((await make({ parts: [{ file: 'F1' }], each: 'page' }, { F1 })).files.map((one) => one.label), ['page 1', 'page 2', 'page 3']);
  assert.deepEqual((await make({ parts: [{ file: 'F1' }], each: 2 }, { F1 })).files.map((one) => one.pages), [2, 1]);
  assert.deepEqual((await make({ parts: [{ file: 'F1' }, { file: 'F2' }], each: 'file' }, { F1, F2 })).files.map((one) => one.pages), [3, 1]);
});

test('a stamp stands where it was asked, upright, on pages turned every way', async () => {
  for (const turn of [0, 90, 180, 270]) {
    const F1 = await paper([['Body']], turn), made = await make({ parts: [{ file: 'F1' }], stamp: [{ text: 'STAMP', place: 'top-right', size: 14 }], numbers: { text: 'Page {n} of {total}', place: 'bottom' } }, { F1 });
    const [page] = await read(made.files[0]!.bytes), stamp = page!.words.find((word) => word.text === 'STAMP')!, number = page!.words.find((word) => word.text === 'Page 1 of 1')!;
    assert.deepEqual([page!.width, page!.height], turn % 180 ? [800, 600] : [600, 800]);
    assert.ok(stamp.w > stamp.h * 1.5 && stamp.x + stamp.w > page!.width * 0.93 && stamp.x + stamp.w <= page!.width && stamp.y < page!.height * 0.1, `turned ${turn}: ${JSON.stringify(stamp)}`);
    assert.ok(number.w > number.h && Math.abs(number.x + number.w / 2 - page!.width / 2) < 4 && number.y > page!.height * 0.9, `turned ${turn}: ${JSON.stringify(number)}`);
  }
});

test('words are put after a label, and a missing label is said', async () => {
  const F1 = await paper([['Invoice', 'Name:', 'Date:'], ['Name:']]);
  const made = await make({ parts: [{ file: 'F1' }], stamp: [{ text: 'Ali Khan', after: 'Name:' }, { picture: 'P1', above: 'Date:', width: 0.05 }] }, { F1, P1: PNG });
  const [page] = await read(made.files[0]!.bytes), label = page!.words.find((word) => word.text === 'Name:')!, name = page!.words.find((word) => word.text === 'Ali Khan')!;
  assert.ok(name.x > label.x + label.w && name.x < label.x + label.w + 12 && Math.abs(name.y - label.y) < 4, JSON.stringify([label, name]));
  assert.match(made.notes.join(), /"Name:" stands in 2 places; the first, on page 1/);
  await assert.rejects(make({ parts: [{ file: 'F1' }], stamp: [{ text: 'x', after: 'Signature' }] }, { F1 }), /"Signature" is not written on any page/);
});

test('a form is filled by its own names, and a wrong name or choice is refused with the right ones', async () => {
  const doc = await PDFDocument.create(), page = doc.addPage([400, 400]), form = doc.getForm();
  form.createTextField('Full Name').addToPage(page, { x: 20, y: 300, width: 200, height: 20 });
  form.createCheckBox('Agree').addToPage(page, { x: 20, y: 250, width: 15, height: 15 });
  const city = form.createDropdown('City'); city.setOptions(['Lahore', 'Delhi']); city.addToPage(page, { x: 20, y: 200, width: 100, height: 20 });
  const F1 = await doc.save(), made = await make({ parts: [{ file: 'F1' }], fill: { 'full name': 'Sara', Agree: true, City: 'delhi' } }, { F1 });
  const again = (await PDFDocument.load(made.files[0]!.bytes)).getForm();
  assert.deepEqual([again.getTextField('Full Name').getText(), again.getCheckBox('Agree').isChecked(), again.getDropdown('City').getSelected()], ['Sara', true, ['Delhi']]);
  await assert.rejects(make({ parts: [{ file: 'F1' }], fill: { Surname: 'x' } }, { F1 }), /no field "Surname". Its fields: Full Name, Agree, City/);
  await assert.rejects(make({ parts: [{ file: 'F1' }], fill: { City: 'Rome' } }, { F1 }), /not a choice of "City": Lahore, Delhi/);
  const flat = await make({ parts: [{ file: 'F1' }], fill: { 'Full Name': 'Sara' }, flat: true }, { F1 });
  assert.equal((await PDFDocument.load(flat.files[0]!.bytes)).getForm().getFields().length, 0);
  assert.match((await said(flat.files[0]!.bytes))[0]!, /Sara/);
  // Joined with another file the answers stay visible.
  assert.match((await said((await make({ parts: [{ file: 'F1' }, { file: 'F1' }], fill: { 'Full Name': 'Sara' } }, { F1 })).files[0]!.bytes))[1]!, /Sara/);
});

test('words are found when the file holds them in pieces', async () => {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), page = doc.addPage([600, 800]);
  page.drawText('Phone 0300', { x: 50, y: 700, size: 12, font }); page.drawText(' 1234567 end', { x: 50 + font.widthOfTextAtSize('Phone 0300', 12), y: 700, size: 12, font });
  const [words] = await read(await doc.save()), [box] = engine.findText(words!, '0300 1234567'), start = 50 + font.widthOfTextAtSize('Phone ', 12), end = start + font.widthOfTextAtSize('0300 1234567', 12);
  assert.ok(box!.x <= start && box!.x > start - 14 && box!.x + box!.w >= end && box!.x + box!.w < end + 14, JSON.stringify([box, start, end]));
});

test('a phrase that runs on into the next line is found for blacking out, one box for each line', async () => {
  const [page] = await read(await paper([['The buyer is Sara', 'Malik of Lahore', 'Malik again']]));
  assert.equal(engine.findText(page!, 'Sara Malik').length, 0);
  const boxes = engine.findText(page!, 'Sara Malik', true);
  assert.equal(boxes.length, 2);
  assert.ok(boxes[0]!.x > 90 && boxes[1]!.x < 60 && boxes[1]!.w < 60 && boxes[1]!.y > boxes[0]!.y + 15, JSON.stringify(boxes));
});

test('tables keep empty cells, join over pages and leave running text alone', async () => {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), at = [50, 250, 400];
  const row = (page: PDFLib.PDFPage, y: number, cells: string[]) => cells.forEach((cell, i) => cell && page.drawText(cell, { x: i ? at[i]! + 60 - font.widthOfTextAtSize(cell, 11) : at[i]!, y, size: 11, font }));
  const first = doc.addPage([600, 800]), second = doc.addPage([600, 800]);
  first.drawText('This report is about the sales of the shop in the last year.', { x: 50, y: 760, size: 11, font });
  [['Item', 'Units', 'Total'], ['Tea', '1,200', '3,400.50'], ['Coffee and cake', '', '7.00'], ['Milk', '9', '12.00']].forEach((cells, i) => row(first, 110 - i * 18, cells));
  [['Item', 'Units', 'Total'], ['Sugar', '4', '8.00']].forEach((cells, i) => row(second, 760 - i * 18, cells));
  const tables = engine.tablesOf(await read(await doc.save()));
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0], { pages: [1, 2], rows: [['Item', 'Units', 'Total'], ['Tea', '1,200', '3,400.50'], ['Coffee and cake', '', '7.00'], ['Milk', '9', '12.00'], ['Sugar', '4', '8.00']] });
});

test('a table becomes a sheet with real numbers and no formulas', async () => {
  assert.deepEqual(['1,200', '$3,400.50', '(45)', '007', '2026-01-02', '12.5%', '=1+1', '12345678901234567890', '1,23'].map(cellOf), [1200, 3400.5, -45, '007', '2026-01-02', '12.5%', '=1+1', '12345678901234567890', '1,23']);
  const F1 = await paper([['x']]), tools = { engine, PDFLib, pdfjs: await reader } as Parameters<typeof runPaperRequest>[2];
  await assert.rejects(runPaperRequest({ name: 'a.xlsx', format: 'xlsx', job: { parts: [{ file: 'F1' }] } }, { F1 }, tools), /no table was found/);
  const doc = await PDFDocument.create(), page = doc.addPage([600, 400]);
  [['Name', 'Sum', 'Note'], ['=cmd()', '1,200', 'say "hi", you'], ['Tea', '5', 'ok']].forEach((cells, y) => cells.forEach((cell, x) => page.drawText(cell, { x: 40 + x * 180, y: 350 - y * 18, size: 11 })));
  const F2 = await doc.save(), [sheet] = await runPaperRequest({ name: 'a.xlsx', format: 'xlsx', job: { parts: [{ file: 'F2' }] } }, { F2 }, tools);
  const Excel = (await import('exceljs')).default, book = new Excel.Workbook(); await book.xlsx.load(sheet!.data as ArrayBuffer);
  assert.deepEqual([book.worksheets[0]!.getCell('A2').value, book.worksheets[0]!.getCell('B2').value], ['=cmd()', 1200]);
  const [csv] = await runPaperRequest({ name: 'a.csv', format: 'csv', job: { parts: [{ file: 'F2' }] } }, { F2 }, tools);
  assert.equal(csv!.data, '\uFEFF"Name","Sum","Note"\r\n"\'=cmd()","1200","say ""hi"", you"\r\n"Tea","5","ok"\r\n');
  const [words] = await runPaperRequest({ name: 'a.docx', format: 'docx', job: { parts: [{ file: 'F2' }] } }, { F2 }, tools);
  assert.ok((words!.data as Blob).size > 2000);
});

test('pages fit a chosen paper and share a sheet, also when they are turned', async () => {
  for (const turn of [0, 90, 180, 270]) {
    const F1 = await paper([['first'], ['second']], turn), many = await make({ parts: [{ file: 'F1' }], paper: 'A4', perSheet: 2 }, { F1 }), pages = await read(many.files[0]!.bytes);
    assert.equal(pages.length, 1);
    const [a, b] = ['first', 'second'].map((text) => pages[0]!.words.find((word) => word.text === text)!);
    assert.ok(turn % 180 ? b!.y > a!.y + 100 : b!.x > a!.x + 100, `turned ${turn}`);
    for (const word of [a!, b!]) assert.ok(word.x > 0 && word.y > 0 && word.x < pages[0]!.width && word.y < pages[0]!.height && (turn % 180 ? word.h > word.w : word.w > word.h), `turned ${turn}`);
  }
});

test('cropping and turning, and a locked or damaged file is told apart', async () => {
  const F1 = await paper([['x'], ['y']]), made = await make({ parts: [{ file: 'F1' }], turn: [{ pages: '2', by: 90 }], crop: { at: [0, 0, 0.5, 0.25] } }, { F1 }), pages = await read(made.files[0]!.bytes);
  assert.deepEqual(pages.map((page) => [page.width, page.height]), [[300, 200], [400, 150]]);
  assert.match(made.notes.join(), /not removed/);
  await assert.rejects(make({ parts: [{ file: 'F1' }] }, { F1: new TextEncoder().encode('%PDF-1.7 broken') }), /damaged or not a PDF/);
  await assert.rejects(make({ parts: [{ file: 'F9' }] }, { F1 }), /no file F9/);
});

test('a request is read strictly and what cannot be read is said', () => {
  const block = (value: unknown) => `Making it.\n\`\`\`xroga-paper\n${JSON.stringify(value)}\n\`\`\``;
  const good = readPaperRequests(block({ files: [{ name: 'a/b.PDF', parts: [{ file: 'f1', pages: 3 }], stamp: [{ text: 'x', place: 'Bottom Right' }], hide: [{ words: ['a', 'b'] }] }] }));
  assert.equal(good.text, 'Making it.');
  assert.deepEqual(good.requests, [{ name: 'a b.pdf', format: 'pdf', job: { parts: [{ file: 'F1', pages: '3' }], stamp: [{ text: 'x', place: 'bottom-right' }], hide: [{ words: 'a' }, { words: 'b' }] } }]);
  const bad = readPaperRequests(block({ files: [{ name: 'a.pdf', parts: [{ file: 'https://x.test/a.pdf' }] }, { name: 'b.pdf', parts: [{ file: 'F1' }], turn: 45 }, { name: 'c.pdf', parts: [{ file: 'F1' }], hide: [{ at: [2, 0, 1, 1] }] }, { name: 'd.pdf' }] }));
  assert.equal(bad.requests.length, 0);
  assert.equal(bad.refused.length, 4);
  assert.match(bad.refused.join('\n'), /names a file by its id[\s\S]*90, 180 or 270[\s\S]*place to hide[\s\S]*names no file/);
  assert.match(readPaperRequests('```xroga-paper\n{"files":[{').refused[0]!, /not complete/);
});

test('a draft shows its words and never the request block', () => {
  assert.equal(beforePaperRequest('The notice period is 30 days.'), 'The notice period is 30 days.');
  for (const end of ['\n```', '\n```xroga', '\n```xroga-paper\n{"files":[']) assert.equal(beforePaperRequest('Signing it.' + end), 'Signing it.');
  assert.match(beforePaperRequest('Code:\n```js\nlet a'), /let a/);
});

test('an earlier PDF is named to the answer while it is still here', () => {
  const paperId = keepPaper(new File(['x'], 'a.pdf')), turns = [{ content: 'Read it', attachedFiles: [{ name: 'a.pdf', paperId }] }, { content: 'Gone', attachedFiles: [{ name: 'b.pdf', paperId: 'F999' }] }];
  assert.deepEqual(withKeptPapers(turns).map((turn) => turn.content), ['Read it\n\n[[pdf-kept]] "a.pdf"', 'Gone']);
  assert.deepEqual(paperIdsOf(turns), [paperId]);
});

test('the shortcut for a follow-up without a file', () => {
  for (const message of ['merge these', 'Rotate page 2', 'sign it with my signature', 'pull the tables into Excel', 'compress to under 2 MB', 'इन दोनों को जोड़ दो', 'page 3 hata do', 'یہ فارم بھر دو', '合并这两个文件', 'convertir en Word file']) assert.ok(wantsPaperWork(message), message);
  for (const message of ['What does this contract say about notice periods?', 'Summarise the findings', 'Who wrote this?', 'क्या लिखा है इसमें?']) assert.ok(!wantsPaperWork(message), message);
});

test('an answer without a request is left alone, and a failure is asked about once', async () => {
  const plain = { response: 'The notice period is 30 days.' };
  assert.equal((await finishPapers(plain, { ask: () => assert.fail('no second call') })).response, plain.response);
  const notes: string[] = [], bad = { response: 'Working.\n```xroga-paper\n{"files":[{"name":"x.pdf"}]}\n```' };
  const told = await finishPapers(bad, { ask: async (note) => { notes.push(note); return bad; } });
  assert.equal(notes.length, 1);
  assert.match(notes[0]!, /names no file/);
  assert.match(told.response!, /^Working\.\n\nNot made: x\.pdf/);
});

test('page text becomes paragraphs and tables', () => {
  assert.equal(markdown('# Title\nThe first line\ngoes on here.\nA | B\n1 | 2\nEnd.'), '# Title\n\nThe first line goes on here.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nEnd.');
});

test('built apps get this same engine, with the packages it needs', async () => {
  const { readFileSync } = await import('node:fs'), { HELPERS, withHelpers } = await import('../browserBuilder/helpers');
  const source = readFileSync(new URL('./engine.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\nexport \{[^}]*\};\n$/, '\n');
  assert.ok(HELPERS['xroga-documents']!.body.startsWith(source), 'run node scripts/xroga/write-paper-helper.mjs');
  const files = withHelpers({ 'package.json': '{"dependencies":{}}', 'src/App.tsx': "import { editPdf } from './xroga-documents.js';" }) as Record<string, string>;
  assert.match(files['src/xroga-documents.js']!, /import \* as PDFLib from 'pdf-lib';\nimport \* as pdfjs from 'pdfjs-dist';/);
  assert.deepEqual(Object.keys(JSON.parse(files['package.json']!).dependencies), ['pdf-lib', 'pdfjs-dist']);
  const api = new Function('PDFLib', 'pdfjs', `${HELPERS['xroga-documents']!.body}return { editPdf, readPdf, pdfTables, pdfFields };`)(PDFLib, await reader);
  const made = await api.editPdf({ parts: [{ file: 'F1', pages: '2,1' }] }, { F1: new Blob([await paper([['one'], ['two']]) as BlobPart]) });
  assert.deepEqual((await api.readPdf(made.files[0].bytes)).map((page: { text: string }) => page.text), ['two', 'one']);
});
