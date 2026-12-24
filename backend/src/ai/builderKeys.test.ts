import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { builderStepMessages, readFinished, type BuilderStep } from './browserBuilderStep.js';
import { hideKeys } from './builderKeys.js';

const samples = JSON.parse(readFileSync(new URL('../security/secretSamples.json', import.meta.url), 'utf8')) as { secret: Record<string, string[]> };
const key = samples.secret.stripeLive!.join(''), other = samples.secret.openaiLegacy!.join('');
const step = (files: Record<string, string>, request = 'Take the key out'): BuilderStep => ({ step: 'repair', attempt: '11111111-1111-4111-8111-111111111111', request, files, failures: [`script.js has a secret key written into it`] } as BuilderStep);

test('a file with a key can be worked on: the model sees a mark, never the key', () => {
  const files = { 'script.js': `const a = '${key}';\nconst b = '${other}';\nconst c = '${key}';\n`, 'about.html': '<p>Hello</p>' };
  const hidden = hideKeys(step(files, `Use my key ${other} please`));
  const sent = JSON.stringify(builderStepMessages(hidden.step));
  assert.equal(containsCredentialSecretText(sent), false);
  assert.ok(!sent.includes(key) && !sent.includes(other));
  assert.match(sent, /<hidden-key-1>/);
  const reply = 'Done.\n\n```js path=script.js\n<<<<<<< SEARCH\nconst a = \'<hidden-key-1>\';\n=======\nconst a = await setting();\n>>>>>>> REPLACE\n```';
  const read = readFinished('repair', reply, 'stop', (hidden.step as { files: Record<string, string> }).files);
  assert.ok(read && 'files' in read);
  assert.equal(hidden.restore(read.files)['script.js'], `const a = await setting();\nconst b = '${other}';\nconst c = '${key}';\n`);
});

test('a step with no key is passed on as it is', () => {
  const plain = step({ 'a.css': '.sk-loading-spinner { color: red }' });
  const hidden = hideKeys(plain);
  assert.deepEqual(hidden.restore({ 'a.js': 'const x = "<hidden-key-1>"' }), { 'a.js': 'const x = "<hidden-key-1>"' });
  assert.equal((hidden.step as { request: string }).request, 'Take the key out');
});

test('a private key leaves whole, not only its first line', () => {
  const pem = samples.secret.pkcs8Key!.join('');
  const hidden = hideKeys(step({ 'key.ts': `export const k = \`${pem}\`;` }));
  assert.equal((hidden.step as { files: Record<string, string> }).files['key.ts'], 'export const k = `<hidden-key-1>`;');
});

test('a key in one line of a long file is found without asking about every line, and files without one stay the same object', () => {
  const lines = Array.from({ length: 4_000 }, (_, n) => `export const row${n} = 'value ${n}';`), key = ['Bearer', 'q7Zk2Lw9Vt4Rb8Xn1Mc6'].join(' ');
  const files = { 'a.ts': lines.join('\n'), 'b.ts': [...lines.slice(0, 3_000), `headers.Authorization = '${key}';`, ...lines.slice(3_000)].join('\n') };
  const started = performance.now(), { step, restore } = hideKeys({ request: 'make it blue', files });
  assert.ok(performance.now() - started < 1_500);
  assert.ok(!step.files['b.ts'].includes(key.slice(7)));
  assert.equal(step.files['a.ts'], files['a.ts']);
  assert.deepEqual(restore(step.files), files);
  const clean = { 'a.ts': files['a.ts'] };
  assert.equal(hideKeys({ request: 'x', files: clean }).step.files, clean);
});

test('a rule for files the model was not shown carries the key itself, never its mark', () => {
  const hidden = hideKeys(step({ 'a.js': `connect('${key}');` }));
  const reply = { files: {}, everywhere: { renames: [], rewrites: [{ search: "connect('<hidden-key-1>')", replace: "open('<hidden-key-1>', '<hidden-key-9>')", only: ['<hidden-key-1>'], found: 1 }] } };
  assert.deepEqual(hidden.restoreReply(reply).everywhere.rewrites[0], { search: `connect('${key}')`, replace: `open('${key}', '<hidden-key-9>')`, only: [key], found: 1 });
  const plain = hideKeys(step({ 'a.css': 'p { color: red }' }));
  assert.equal(plain.restoreReply(reply), reply);
});

test('a key in the part of a long file that was read can be found and taken out', () => {
  const hidden = hideKeys({ ...step({ 'a.js': 'go();' }), repository: true, notes: `### src/long.ts (lines 900 to 902)\nexport const pay = open('${key}');` } as BuilderStep);
  const sent = JSON.stringify(builderStepMessages(hidden.step));
  assert.ok(!sent.includes(key));
  assert.match(sent, /open\('<hidden-key-1>'\)/);
  const edits = [{ path: 'src/long.ts', search: "open('<hidden-key-1>')", replace: "open(process.env.PAY_KEY)" }, { path: 'src/other.ts', search: 'x', replace: "y('<hidden-key-1>')" }];
  const back = hidden.restoreReply({ files: {}, everywhere: { renames: [], rewrites: [], edits } }).everywhere.edits;
  assert.deepEqual(back, [{ path: 'src/long.ts', search: `open('${key}')`, replace: 'open(process.env.PAY_KEY)' }, { path: 'src/other.ts', search: 'x', replace: `y('${key}')` }]);
});
