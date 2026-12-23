import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderTables, tableCode, withTables } from './builderTables.js';
import { DataEngine } from './dataEngine.js';
import type { DataSession } from './dataFiles.js';

async function session(files: Record<string, string>): Promise<DataSession> {
  const engine = new DataEngine();
  for (const [name, text] of Object.entries(files)) await engine.load({ name, kind: 'csv', bytes: new Uint8Array(Buffer.from(text)) });
  engine.seal();
  return { tables: engine.tables, unread: [], query: async (sql) => engine.query(sql), rows: async (name, most) => engine.rows(name, most), texts: async (sql, most) => engine.texts(sql, most), label: async (name, pairs) => engine.label(name, pairs), close() {} };
}
const run = (code: string) => { const module = { exports: {} as { rows: Array<Record<string, unknown>>; columns: string[] } }; new Function('module', code.replace(/^export (.*);$/m, 'module.exports = $1;'))(module); return module.exports; };

test('every row of the file reaches the app exactly, and the module cannot end a page', async () => {
  const lines = Array.from({ length: 9_000 }, (_, n) => `${n},2026-0${1 + n % 9}-11,Region ${n % 7},${n % 50}.5,${n === 4 ? '"</script> ""x"""' : ''}`);
  const [table] = await builderTables(await session({ 'Sales 2026.csv': `id,day,region,amount,note\n${lines.join('\n')}` }), () => false);
  assert.equal(table!.name, 'xroga-table-sales_2026');
  assert.ok(table!.code!.length < 390_000, 'values that repeat are written once');
  assert.doesNotMatch(table!.code!, /<\/script/i);
  const { rows, columns } = run(`${table!.code}export { rows, columns };`);
  assert.deepEqual(columns, ['id', 'day', 'region', 'amount', 'note']);
  assert.equal(rows.length, 9_000);
  assert.deepEqual(rows[4], { id: 4, day: '2026-05-11', region: 'Region 4', amount: 4.5, note: '</script> "x"' });
  assert.equal(rows.reduce((sum, row) => sum + (row.amount as number), 0), lines.reduce((sum, line) => sum + Number(line.split(',')[3]), 0));
});

test('the module goes where each file looks for it, in the style of that file, and only when it is used', async () => {
  const tables = await builderTables(await session({ 'a.csv': 'n\n1\n2\n', 'b.csv': 'n\n3\n' }), () => false);
  const placed = withTables({ 'src/App.tsx': "import { rows } from './data/xroga-table-a.js';", 'xroga-table-a.js': 'const rows = [1];' }, tables);
  assert.deepEqual(Object.keys(placed), ['src/App.tsx', 'src/data/xroga-table-a.js']);
  assert.match(placed['src/data/xroga-table-a.js']!, /export \{ rows, columns \};\n$/);
  assert.match(withTables({ 'src/x/B.tsx': "import { rows } from '@/lib/xroga-table-b'" }, tables)['src/lib/xroga-table-b.js']!, /export/);
  assert.match(withTables({ 'server.js': "const { rows } = require('./xroga-table-b');" }, tables)['xroga-table-b.js']!, /module\.exports/);
  const page = withTables({ 'index.html': '<script src="xroga-table-a.js"></script><script src="xroga-table-b.js"></script>' }, tables);
  const window: { xrogaTables?: Record<string, { rows: unknown[] }> } = {};
  new Function('window', `${page['xroga-table-a.js']}\n${page['xroga-table-b.js']}`)(window);
  assert.deepEqual([window.xrogaTables!.a!.rows, window.xrogaTables!.b!.rows], [[{ n: 1 }, { n: 2 }], [{ n: 3 }]]);
  assert.deepEqual(Object.keys(withTables({ 'a.js': "import './xroga-table-a.js'" }, tables, { 'xroga-table-a.js': 'kept' })), ['a.js'], 'one that is there already is left alone');
});

test('a table too large for the app is never shipped in part, and one holding keys never leaves', async () => {
  const wide = `text\n${Array.from({ length: 5_000 }, (_, n) => `${n}${'long words '.repeat(20)}`).join('\n')}`;
  const [large] = await builderTables(await session({ 'large.csv': wide }), () => false);
  assert.equal(large!.code, undefined);
  assert.match(large!.note, /5000 rows, too many[\s\S]*opens the file in it/);
  assert.deepEqual(await builderTables(await session({ 'keys.csv': 'name,value\na,b\n' }), () => true), []);
  assert.match((await builderTables(await session({ 'a.csv': 'n\n1\n' }), () => false))[0]!.note, /anyone who can open the published app can read them/);
  assert.match(tableCode((await session({ 'q".csv': 'n\n1\n' })).tables[0]!, [[1]]), /^\/\/ Table "q\\"\.csv": 1 rows \(n integer\)/);
});
