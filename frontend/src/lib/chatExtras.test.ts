import assert from 'node:assert/strict';
import test from 'node:test';
import { checkable, codeNotes } from './codeNotes';
import { packageNotes, packagesInCode } from './packageNotes';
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

test('packages an answer names are read from lists and install commands, and nothing else is taken for one', async () => {
  const names = (code: string, language?: string) => packagesInCode(code, language).map((one) => `${one.kind} ${one.name} ${one.wants}`.trim());
  assert.deepEqual(names('$ npm install -D express@4.17.1 @types/node ./local lodash@latest # tools', 'bash'), ['npm express 4.17.1', 'npm @types/node', 'npm lodash']);
  assert.deepEqual(names('python -m venv .venv && pip install -r requirements.txt "flask==2.2.0" requests>=2.0', 'sh'), ['pypi flask 2.2.0', 'pypi requests >=2.0']);
  assert.deepEqual(names('sudo gem install rails\ncargo add serde --features derive\nflutter pub add dio\ncomposer require guzzlehttp/guzzle:^7.0', 'console'), ['rubygems rails', 'cargo serde', 'pub dio', 'packagist guzzlehttp/guzzle ^7.0']);
  assert.deepEqual(names('flask==2.2.0\nrequests>=2.0', 'text'), ['pypi flask 2.2.0', 'pypi requests >=2.0']);
  assert.deepEqual(names('{"dependencies":{"react":"^19.0.0"}}', 'json'), ['npm react ^19.0.0']);
  for (const [code, language] of [['npm install', 'bash'], ['npm run build', 'bash'], ['npm install <package>', 'bash'], ['npm install user/repo', 'bash'], ['{"name":"x","require":"y"}', 'json'], ['Dear Sam\nthank you', 'text'], ['a == 1', 'python'], ['x: 1', 'yaml'], ['anything', undefined]] as const) assert.deepEqual(names(code, language), [], code);
  let asks = 0;
  const ask = async () => { asks += 1; return { problems: ['There is no package named “x-invented”.'], notes: ['y asks something of you'], checked: 1, unchecked: [] }; };
  const wanted = packagesInCode('npm i x-invented', 'bash');
  assert.deepEqual(await packageNotes(wanted, ask), ['There is no package named “x-invented”.', 'y asks something of you.']); await packageNotes(wanted, ask);
  assert.equal(asks, 1, 'the same packages are asked about once'); assert.deepEqual(await packageNotes([], ask), []);
});

test('conda commands, Conda environments and Podfiles in an answer are read', () => {
  const names = (code: string, language: string) => packagesInCode(code, language).map((one) => `${one.kind} ${one.name} ${one.wants}`.trim());
  assert.deepEqual(names('conda install -n data -c conda-forge numpy=1.26 scipy', 'bash'), ['conda numpy 1.26', 'conda scipy']);
  assert.deepEqual(names('channels: [conda-forge]\ndependencies:\n  - pandas>=2\n', 'yaml'), ['conda pandas >=2']);
  assert.deepEqual(names("pod 'Alamofire', '~> 5.9'", 'ruby'), ['cocoapods Alamofire ~> 5.9']);
});
