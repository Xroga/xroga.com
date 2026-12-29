import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { deflateRawSync, gzipSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { prepareAttachments } from './attachments.js';
import { DataEngine, findHeader, readDelimited, readingStatement, sniffDelimiter, typeColumn } from './dataEngine.js';
import { answerFromData, calculateFirst, dataLinks, streamWithoutBlocks, labelTexts, readLabels, KEPT_DATA_MARK, keptDataRule, dataKind, dataTiming, openData, readQueries, runQueries } from './dataFiles.js';
import { withProgressSink, type ProgressStepFrame } from './progressChannel.js';

const bytes = (text: string) => new Uint8Array(Buffer.from(text));
const csv = (name: string, text: string) => ({ name, kind: 'csv' as const, bytes: bytes(text) });
const load = async (...files: Parameters<DataEngine['load']>[0][]) => { const engine = new DataEngine(); for (const file of files) await engine.load(file); engine.seal(); return engine; };
const asUrl = (body: Buffer | string, type: string) => `data:${type};base64,${Buffer.from(body).toString('base64')}`;

test('delimited text keeps quotes, line breaks and empty cells, whatever the delimiter', () => {
  assert.deepEqual(readDelimited('a,b,c\r\n"x, ""y""","two\nlines",\n,,3', ','), [['a', 'b', 'c'], ['x, "y"', 'two\nlines', ''], ['', '', '3']]);
  assert.equal(sniffDelimiter('name;price\nTea;1,50\nMilk;2,10\n'), ';');
  assert.equal(sniffDelimiter('name\tnote\nTea\ta, b, c\nMilk\tx\n'), '\t');
  assert.equal(sniffDelimiter('sep=|\na|b\n'), '|');
});

test('a column gets a type only when every value agrees, and what is unsure is said', () => {
  const type = (...values: string[]) => { const { type: kind, values: read, notes } = typeColumn(values); return { kind, read, notes: notes.join(' ') }; };
  assert.deepEqual(type('$1,200.50', '(300)', 'N/A').read, [1200.5, -300, null]);
  assert.match(type('$1,200.50', '(300)', 'N/A').notes, /1 written as N\/A.*amounts in \$/);
  assert.deepEqual(type('1.234,56', '7,5').read, [1234.56, 7.5]);
  assert.deepEqual(type('12%', '3.5%').read, [12, 3.5]);
  assert.deepEqual([type('00123', '456').kind, type('4111111111111111').kind, type('+923001234567').kind], ['TEXT', 'TEXT', 'TEXT'], 'codes are not numbers');
  assert.deepEqual(type('31/12/2026', '01/02/2026').read, ['2026-12-31', '2026-02-01']);
  assert.deepEqual(type('12/31/2026', '01/02/2026').read, ['2026-12-31', '2026-01-02']);
  assert.equal(type('01/02/2026', '03/04/2026').kind, 'TEXT');
  assert.match(type('01/02/2026', '03/04/2026').notes, /day\/month or month\/day/);
  assert.deepEqual(type('5 Mar 2026', 'March 6, 2026').read, ['2026-03-05', '2026-03-06']);
  assert.deepEqual(type('2026-03-05T14:05:00Z', '2026-03-06 2:05 PM').read, ['2026-03-05 14:05:00', '2026-03-06 14:05:00']);
  assert.equal(type('31/02/2026', '30/12/2026').kind, 'TEXT', 'a date that does not exist is not read as one');
  assert.match(type('5', '7', 'about 9').notes, /2 of 3 values are numbers.*"about 9"/);
  // A total over mixed units would be wrong without a warning.
  assert.match(type('$5', '€7').notes, /several currencies/);
  assert.match(type('5%', '7').notes, /some are not/);
});

test('titles above the names, repeated names, totals rows and repeats are noticed', async () => {
  assert.deepEqual(findHeader([['Sales report 2026', null, null], [null, null, null], ['Region', 'Q1', 'Q2'], ['North', 5, 6]]), { header: 2, named: true });
  assert.deepEqual(findHeader([['1', '2'], ['3', '4']]), { header: 0, named: false });
  const { tables: [table] } = await load(csv('Sales 2026.csv', 'Report,,\nRegion,Net Sales,Net Sales\nNorth,5,1\nNorth,5,1\nSouth,7,2\nTotal,17,4\n'));
  assert.equal(table!.name, 'sales_2026');
  assert.deepEqual(table!.columns.map((column) => column.name), ['region', 'net_sales', 'net_sales_2']);
  assert.match(table!.notes.join(' '), /1 line above the column names was left out: Report.*1 row is an exact repeat.*last row looks like a total/);
});

test('names in any script, reserved words and odd headers become names SQL can use', async () => {
  const engine = await load(csv('x.csv', 'Order,2026,المبلغ,नाम\nA,1,5,x\nB,2,6,y\n'));
  assert.deepEqual(engine.tables[0]!.columns.map((column) => column.name), ['_order', '_2026', 'المبلغ', 'नाम'.replace(/[^\p{L}\p{N}]+/gu, '_')]);
  assert.deepEqual(engine.query('SELECT sum(المبلغ), sum(_2026) FROM x').rows, [[11, 3]]);
});

test('totals over 50,000 rows are exact, with joins, medians and windows', async () => {
  let text = 'id,region_id,amount\n', sum = 0;
  for (let n = 1; n <= 50_000; n += 1) { const amount = (n * 7919) % 1000; sum += amount; text += `${n},${n % 3},${amount}\n`; }
  const engine = await load(csv('orders.csv', text), csv('regions.csv', 'region_id,name\n0,North\n1,South\n2,East\n'));
  assert.deepEqual(engine.query('SELECT count(*), sum(amount) FROM orders').rows, [[50_000, sum]]);
  assert.deepEqual(engine.query('SELECT name, count(*) FROM orders JOIN regions USING (region_id) GROUP BY name ORDER BY name').rows, [['East', 16667], ['North', 16666], ['South', 16667]]);
  assert.deepEqual(engine.query("WITH v(x, y) AS (VALUES (1,2),(2,4),(3,6),(10,20)) SELECT median(x), percentile(x, 100), corr(x, y) FROM v").rows, [[2.5, 10, 1]]);
  const many = engine.query('SELECT * FROM orders');
  assert.deepEqual([many.rows.length, many.more], [200, true]);
});

test('a query can only read: files, settings, writes and second statements are refused', async () => {
  const engine = await load(csv('t.csv', 'a,b\n1,x;y\n2,z\n'));
  for (const sql of ["ATTACH 'C:/x.db' AS x", "VACUUM INTO 'x.db'", 'PRAGMA query_only = OFF', 'DROP TABLE t', 'SELECT 1; DROP TABLE t', '/* SELECT */ DELETE FROM t', "-- SELECT\nATTACH 'x' AS y"]) assert.throws(() => engine.query(sql), /reading query|one statement/, sql);
  assert.throws(() => engine.query('WITH q AS (SELECT 1) DELETE FROM t'), /readonly|query_only|attempt to write/i);
  assert.throws(() => engine.query("SELECT load_extension('x')"), /not authorized|no such function/i);
  assert.throws(() => engine.query("SELECT readfile('/etc/passwd')"), /no such function/);
  assert.deepEqual(engine.query("SELECT a FROM t WHERE b = 'x;y' -- the first; one\n;").rows, [[1]], 'a semicolon inside a value is not a second statement');
  assert.equal(readingStatement(' (SELECT 1) UNION SELECT 2 ; '), '(SELECT 1) UNION SELECT 2');
  assert.deepEqual(engine.query('SELECT count(*) FROM t').rows, [[2]]);
});

test('an Excel file gives a table for each sheet, with formulas, dates and rich text', async () => {
  const book = new ExcelJS.Workbook();
  const sales = book.addWorksheet('Sales'), staff = book.addWorksheet('Staff List');
  sales.addRows([['Quarterly sales'], [], ['Day', 'Item', 'Amount', 'Tax'], [new Date('2026-01-05'), 'Tea', 100, { formula: 'C4*0.1', result: 10 }], [new Date('2026-02-06'), { richText: [{ text: 'Green ' }, { text: 'tea' }] }, 250.5, { formula: 'C5*0.1', result: 25.05 }]]);
  staff.addRows([['Name', 'Pay'], ['A', 5], ['B', 7]]);
  const url = asUrl(Buffer.from(await book.xlsx.writeBuffer()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const prepared = await prepareAttachments([{ url, name: 'Book.xlsx' }], { keepData: true });
  try {
    assert.deepEqual(prepared.data!.tables.map((table) => [table.name, table.sheet, table.rows]), [['sales', 'Sales', 2], ['staff_list', 'Staff List', 2]]);
    assert.deepEqual((await prepared.data!.query("SELECT strftime('%m', day) AS month, item, amount + tax AS total FROM sales ORDER BY day")).rows, [['01', 'Tea', 110], ['02', 'Green tea', 275.55]]);
    assert.match(prepared.documentBlock, /Table sales: 2 rows from Book\.xlsx, sheet "Sales"[\s\S]*- day DATE/);
  } finally { prepared.data!.close(); }
});

test('an attached file is described and small ones shown whole; a large compressed one is counted in full', async () => {
  const small = await prepareAttachments([{ url: asUrl('city,people\nLahore,13\nKarachi,20\n', 'text/csv'), name: 'cities.csv' }], { keepData: true });
  small.data!.close();
  assert.match(small.documentBlock, /Rows of cities:\ncity,people\nLahore,13\nKarachi,20/);

  const text = 'n,word\n' + Array.from({ length: 80_000 }, (_, n) => `${n},word${n % 5}`).join('\n');
  const large = await prepareAttachments([{ url: asUrl(gzipSync(text), 'application/gzip'), name: 'large.csv' }], { keepData: true });
  try {
    assert.deepEqual((await large.data!.query('SELECT count(*), max(n) FROM large')).rows, [[80_000, 79_999]]);
    assert.ok(large.documentBlock.length < 5_000, 'its rows are not pasted into the question');
  } finally { large.data!.close(); }

  // A step that cannot calculate gets rows, and is told that they are not all.
  const reading = await prepareAttachments([{ url: asUrl(text, 'text/csv'), name: 'large.csv' }], { maxDocChars: 60_000 });
  assert.equal(reading.data, undefined);
  assert.match(reading.documentBlock, /Only the first rows are shown; the table has 80,000 rows/);
  assert.ok(reading.documentBlock.length <= 60_000);
});

test('what is no table stays readable, and a broken workbook is said, never dropped in silence', async () => {
  const settings = await prepareAttachments([{ url: asUrl('{"port": 8080}', 'application/json'), name: 'config.json' }], { keepData: true });
  assert.equal(settings.data, undefined);
  assert.match(settings.documentBlock, /"port": 8080/);
  const broken = await prepareAttachments([{ url: asUrl('not a workbook', 'application/octet-stream'), name: 'book.xlsx' }], { keepData: true });
  assert.equal(broken.data, undefined);
  assert.match(broken.documentBlock, /book\.xlsx could not be read as a table[\s\S]*do not guess/);
  assert.deepEqual([dataKind('a.CSV'), dataKind('a.ndjson'), dataKind('a.tsv.gz'), dataKind('a.pdf'), dataKind('a.txt', 'text/plain')], ['csv', 'json', 'csv', undefined, undefined]);
});

test('records in JSON and JSON lines become tables, one level of nesting becoming columns', async () => {
  const engine = await load({ name: 'users.json', kind: 'json', bytes: bytes('{"users":[{"id":1,"address":{"city":"Lahore"}},{"id":2,"tags":["a"]}],"page":1}') }, { name: 'log.ndjson', kind: 'json', bytes: bytes('{"ms":5}\n{"ms":9}\n') });
  assert.deepEqual(engine.query('SELECT id, address_city, tags FROM users ORDER BY id').rows, [[1, 'Lahore', null], [2, null, '["a"]']]);
  assert.deepEqual(engine.query('SELECT avg(ms) FROM log').rows, [[7]]);
});

const session = async () => (await openData([csv('sales.csv', 'region,amount\nN,10\nS,20\nN,5\n')]))!;

test('the model asks, gets the real result, and answers; a failed query comes back to be corrected', async () => {
  const data = await session();
  after(() => data.close());
  const steps: ProgressStepFrame[] = [], heard: string[] = [];
  const replies = ['```query\ntitle: Sales by region\nSELECT area, sum(amount) FROM sales GROUP BY area\n```', '```query\ntitle: Sales by region\nSELECT region, sum(amount) AS total FROM sales GROUP BY region ORDER BY total DESC\n```\n```query\nSELECT count(*) FROM sales\n```', 'South sold most: 20.'];
  let calls = 0;
  const answer = await withProgressSink((frame) => steps.push(frame), () => answerFromData(data, async (turns) => { heard.push(turns.at(-1)?.content ?? ''); return { text: replies[calls++]!, modelId: 'm' }; }));
  assert.deepEqual([answer.text, answer.modelId, calls], ['South sold most: 20.', 'm', 3]);
  assert.match(heard[1]!, /This query failed: no such column: area/);
  assert.match(heard[2]!, /region \| total\nS \| 20\nN \| 15[\s\S]*count\(\*\)\n3/);
  assert.deepEqual(steps.map((step) => [step.activityStatus, step.message]), [['running', 'Sales by region'], ['failed', 'Sales by region'], ['running', 'Sales by region'], ['completed', 'Sales by region'], ['running', 'Reading your data'], ['completed', 'Reading your data']]);
});

test('no calculation means one model call, and asking for ever ends with a plain message', async () => {
  const data = await session();
  after(() => data.close());
  let calls = 0;
  await answerFromData(data, async () => { calls += 1; return { text: 'It lists sales by region.' }; });
  assert.equal(calls, 1);
  calls = 0;
  const stuck = await answerFromData(data, async () => { calls += 1; return { text: '```query\nSELECT 1\n```' }; });
  assert.equal(calls, 3, 'the same request again is a loop');
  calls = 0;
  const long = await answerFromData(data, async () => { calls += 1; return { text: calls < 20 ? '```query\nSELECT ' + calls + '\n```' : 'Done.' }; });
  assert.equal(long.text, 'Done.', 'many different steps are work, not a loop');
  assert.match(stuck.text, /could not finish the calculation/);
  assert.deepEqual(readQueries('Use this:\n```sql\nSELECT 1\n```'), [], 'code shown to the reader is not a request to calculate');
});

test('a query that never ends is stopped, and the next one still works', async () => {
  const data = await session(), before = dataTiming.queryMs;
  after(() => data.close());
  dataTiming.queryMs = 400;
  try { assert.match(await runQueries(data, [{ title: 'x', sql: 'WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT count(*) FROM n' }]), /took too long/); }
  finally { dataTiming.queryMs = before; }
  assert.deepEqual((await data.query('SELECT sum(amount) FROM sales')).rows, [[35]]);
});

test('before a web answer only the needed figures are calculated, and none when none are needed', async () => {
  const data = await session();
  after(() => data.close());
  assert.equal(await calculateFirst(data, 'What is GDP?', async () => ({ text: 'NONE' })), '');
  const figures = await calculateFirst(data, 'Compare my total with the market', async (messages) => { assert.match(messages[1]!.content, /Table sales[\s\S]*Compare my total/); return { text: '```query\ntitle: Total\nSELECT sum(amount) AS total FROM sales\n```' }; });
  assert.match(figures, /total\n35/);
});

test('the helper gets no key of the server', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./dataFiles.ts', import.meta.url), 'utf8');
  assert.match(source, /env: process\.env\.SystemRoot \? \{ SystemRoot: process\.env\.SystemRoot \} : \{\}/);
  assert.doesNotMatch(source, /\.\.\.process\.env[,} ]/);
});

/** A ZIP as some programs write it: sizes only in its own list at the end, never beside each file. */
function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const packed = deflateRawSync(text), title = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 8); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(text.length, 24); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, title, packed); list.push(entry, title); at += 30 + title.length + packed.length;
  }
  const end = Buffer.alloc(22), names = Buffer.concat(list);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(names.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, names, end]);
}

test('Word tables keep their columns, slides keep their order and notes, and an unknown kind is said', async () => {
  const word = zip({ 'word/document.xml': '<w:p><w:r><w:t>Hel</w:t></w:r><w:r><w:t>lo &amp; welcome</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Rent</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>900</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' });
  const slide = (text: string) => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`;
  const deck = zip({ 'ppt/slides/slide10.xml': slide('Last'), 'ppt/slides/slide2.xml': slide('First'), 'ppt/slides/_rels/slide2.xml.rels': '<Relationship Target="../notesSlides/notesSlide1.xml"/>', 'ppt/notesSlides/notesSlide1.xml': slide('Say hi') });
  const { documents } = await prepareAttachments([{ url: asUrl(word, 'application/zip'), name: 'a.docx' }, { url: asUrl(deck, 'application/zip'), name: 'deck.pptx' }, { url: asUrl('x', 'application/vnd.ms-excel'), name: 'old.xls' }]);
  assert.match(documents[0]!.text, /^Hello & welcome\nRent \| 900/);
  assert.equal(documents[1]!.text, '[Slide 1]\nFirst\n[Notes]\nSay hi\n\n[Slide 2]\nLast');
  assert.match(documents[2]!.text, /old\.xls is a kind of file that cannot be read here/);
});

test('a table too large to calculate from shows its start and says so', async () => {
  const wide = `${Array.from({ length: 1_100 }, (_, n) => `c${n}`).join(',')}\n${Array(1_100).fill('7').join(',')}\n`;
  const { documents, data } = await prepareAttachments([{ url: asUrl(gzipSync(wide), 'application/gzip'), name: 'wide.csv' }], { keepData: true });
  assert.equal(data, undefined);
  assert.match(documents[0]!.text, /only its start is shown[\s\S]*c0,c1,c2/);
});

test('a later question is told how to calculate only while the browser still holds the table', () => {
  assert.equal(keptDataRule([{ content: 'Attached file "a.csv":\nTable a' }]), '');
  assert.match(keptDataRule([{ content: `Attached file "a.csv": ${KEPT_DATA_MARK}\nTable a` }]), /reply with exactly \[\[calculate\]\]/);
});

test('data links in a message are found, and ordinary pages are left to the page reader', () => {
  const sheet = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  assert.deepEqual(dataLinks(`Total of https://docs.google.com/spreadsheets/d/${sheet}/edit?usp=sharing#gid=42, and (https://example.com/files/Sales%202026.csv). See https://github.com/a/b/blob/main/data/x.json and https://example.com/about http://example.com/plain.csv`), [
    { url: `https://docs.google.com/spreadsheets/d/${sheet}/export?format=csv&gid=42`, name: 'Google Sheet 42.csv', sheet: true },
    { url: 'https://example.com/files/Sales%202026.csv', name: 'Sales 2026.csv' },
    { url: 'https://raw.githubusercontent.com/a/b/main/data/x.json', name: 'x.json' },
  ]);
  assert.deepEqual(dataLinks('https://docs.google.com.evil.example/spreadsheets/d/' + sheet), []);
});

test('a private sheet is said to be private, and a linked page that is no data leaves no trace', async () => {
  const page = asUrl('<!DOCTYPE html><html>Sign in</html>', 'text/html');
  const { documents } = await prepareAttachments([{ url: page, name: 'Google Sheet.csv', linked: 'sheet' }, { url: page, name: 'x.csv', linked: 'file' }], { keepData: true });
  assert.equal(documents.length, 1);
  assert.match(documents[0]!.text, /Anyone with the link/);
});

test('every text is read once and labelled, then counted exactly with its repeats', async () => {
  const lines = Array.from({ length: 200 }, (_, n) => (n % 4 === 0 ? 'Too expensive' : `Arrived late ${n}`));
  const data = (await openData([csv('reviews.csv', `comment,stars\n${lines.map((line, n) => `${line},${n % 5}`).join('\n')}\n`)]))!;
  after(() => data.close());
  const heard: string[] = [];
  let calls = 0, together = 0, most = 0;
  const replies = ['```label\ntitle: Reading every review\nas: topic\nlabels: price | delivery | other\nquestion: What is it about?\nSELECT DISTINCT comment FROM reviews\n```', '```query\ntitle: Count\nSELECT label, count(*) AS n FROM reviews JOIN topic ON value = comment GROUP BY label ORDER BY n DESC\n```', 'done'];
  await answerFromData(data, async (turns) => { heard.push(turns.at(-1)?.content ?? ''); return { text: replies[calls++]! }; }, undefined, async (messages) => {
    most = Math.max(most, ++together);
    await new Promise((done) => setTimeout(done, 5));
    together -= 1;
    const texts = messages[1]!.content.split('\n');
    return { text: JSON.stringify(Object.fromEntries(texts.map((line, index) => [index + 1, /expensive/.test(line) ? 'Price' : 'delivery']))) };
  });
  assert.match(heard[1]!, /Table topic \(value, label\) now holds a label for 151 of 151/);
  assert.match(heard[2]!, /delivery \| 150\nprice \| 50/);
  assert.ok(most > 1, 'batches are read at the same time');
});

test('a label that was not offered is never kept, a skipped text is asked again once, and a refusal to spend stops all', async () => {
  let calls = 0;
  const found = await labelTexts(['a', 'b', 'c'], { labels: ['x', 'y'], question: '' }, async () => ({ text: ++calls === 1 ? '{"1":"x","2":"invented"}' : 'not JSON {' }));
  assert.deepEqual([[...found], calls], [[['a', 'x']], 2]);
  calls = 0;
  await assert.rejects(labelTexts(Array.from({ length: 5_00 }, (_, n) => String(n)), { labels: ['x', 'y'], question: '' }, async () => { calls += 1; throw Object.assign(new Error('no budget'), { code: 'PROVIDER_BUDGET_EXHAUSTED' }); }), /no budget/);
  assert.ok(calls <= 6);
  assert.deepEqual(readLabels('```label\nas: t\nlabels: a | b | a\nSELECT x FROM y\n```')[0], { title: 'Reading every row', as: 't', labels: ['a', 'b'], question: '', sql: 'SELECT x FROM y' });
});

test('figures prepared for a web answer can come from labelled texts too, and a failed query is said, not thrown', async () => {
  const data = (await openData([csv('notes.csv', 'body\nlate parcel\nlate again\ntoo dear\n')]))!;
  after(() => data.close());
  const replies = ['```label\nas: kind\nlabels: delivery | price\nSELECT body FROM notes\n```\n```label\nas: bad\nlabels: a | b\nSELECT nothing FROM notes\n```', '```query\nSELECT label, count(*) AS n FROM kind GROUP BY label ORDER BY n DESC\n```'];
  let turn = 0;
  const figures = await calculateFirst(data, 'What do people complain about?', async (messages) => (messages[0]!.content.startsWith('Label each')
    ? { text: '{"1":"delivery","2":"delivery","3":"price"}' } : { text: replies[turn++] ?? 'NONE' }));
  assert.match(figures, /delivery \| 2\nprice \| 1/);
  assert.match(figures, /This failed: .*nothing/);
});

test('an answer over data is sent on as it is written, and a calculation is never shown however it is cut', () => {
  const stream = (text: string, size: number) => {
    const sent: string[] = [];
    const gate = streamWithoutBlocks((more) => sent.push(more));
    for (let at = 0; at < text.length; at += size) gate.delta(text.slice(at, at + size));
    const before = sent.join('').length;
    gate.end();
    return { text: sent.join(''), pieces: sent.length, before };
  };
  const answer = 'Total: 5\n\n```json\n{"a": 1}\n```\n  indented `code`\n```';
  for (const size of [1, 2, 3, 7, 100]) {
    assert.equal(stream(answer, size).text, answer);
    assert.equal(stream('```query\ntitle: x\nSELECT 1\n```\nafter', size).text, '');
    assert.equal(stream('Let me look.\n ```label\nas: t\n```', size).text, 'Let me look.\n');
  }
  const words = stream('The north sold most, with 40 in all.', 4);
  assert.deepEqual([words.pieces, words.before], [9, 36], 'nothing waits for the end');
});
