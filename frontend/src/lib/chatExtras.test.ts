import assert from 'node:assert/strict';
import test from 'node:test';
import { checkable, codeNotes } from './codeNotes';
import { readTest, testRows } from './experiment';
import { XROGA_PRODUCT } from './browserBuilder/helpersProduct';
import { publicAnswerExportText } from './publicAnswerText';

test('counts of a test are read with separators and a heading row, and mistakes are refused', () => {
  assert.deepEqual(testRows('| Version | People | Bought |\n|---|---|---|\n| A | 1,200 | 48 |\n| B | 1 180 | 71 |'), [{ name: 'A', people: 1200, hits: 48 }, { name: 'B', people: 1180, hits: 71 }]);
  for (const wrong of ['A | 10 | 20\nB | 10 | 2', 'A | 100 | 5', 'A | many | 5\nB | 100 | x', 'A | 0 | 0\nB | 5 | 1']) assert.equal(testRows(wrong), undefined, wrong);
});

test('the chat and apps made by Builder come to the same numbers', () => {
  const compare = new Function(`${XROGA_PRODUCT.body}; return compareVersions;`)() as (rows: unknown, options?: unknown) => { compared: Array<{ change: number; low: number; high: number; better: number; verdict: string }> };
  for (const rows of [[[1200, 48], [1180, 71]], [[5000, 400], [5000, 405]], [[4000, 300], [4100, 210]], [[60, 9], [60, 14]]]) {
    const list = rows.map(([people, hits], i) => ({ name: `v${i}`, people: people!, hits: hits! })), own = readTest(list).versions[1]!, theirs = compare(list).compared[0]!;
    for (const key of ['change', 'better'] as const) assert.ok(Math.abs(own[key]! - theirs[key]) < 1e-9, key);
    assert.equal(own.verdict, theirs.verdict);
    // The range shown never contradicts the result: a winner's range stays above nothing.
    assert.equal(own.verdict === 'better', own.low! > 0 && own.verdict !== 'too early');
  }
});

test('with several versions a lucky one is not called a winner so soon', () => {
  const pair = [{ name: 'a', people: 2000, hits: 100 }, { name: 'b', people: 2000, hits: 130 }];
  assert.equal(readTest(pair).versions[1]!.verdict, 'better');
  assert.equal(readTest([...pair, { name: 'c', people: 2000, hits: 101 }, { name: 'd', people: 2000, hits: 99 }]).versions[1]!.verdict, 'no clear difference');
});

test('code in an answer is told about its weak places, and sound code is left alone', async () => {
  const weak = await codeNotes("const { exec } = require('child_process');\napp.get('/x', (req, res) => { exec('ping ' + req.query.host); });", 'js');
  assert.ok(weak.length && /command/.test(weak[0]!) && /^Line 2/.test(weak[0]!), weak.join());
  assert.deepEqual(await codeNotes('export const add = (a, b) => a + b;', 'js'), []);
  assert.deepEqual(await codeNotes('anything', 'text'), []); assert.equal(checkable('constructor'), false); assert.equal(checkable(undefined), false);
});

test('a 3D model in a copied answer is its name, never its plan, and other code stays', () => {
  const text = 'Here.\n\n```model3d\n{"name":"Phone \\"X\\" stand","parts":[]}\n```\n\nPrint it flat.\n\n```js\nlet a = 1;\n```';
  assert.equal(publicAnswerExportText(text), 'Here.\n\n[3D model: Phone "X" stand]\n\n\nPrint it flat.\n\n```js\nlet a = 1;\n```');
  assert.equal(publicAnswerExportText('Hi\n```model3d\n{"name":"Half'), 'Hi\n[3D model]\n');
});
