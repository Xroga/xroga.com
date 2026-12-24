import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { acrossInUpload, createRunner, lookInUpload } from './browserBuilder/runner';
import { readyToSend } from './chatUploads';
import { attachedProject, changedArchive, isZip, keepProject, lookInProject, openZip, projectSinceBuild, projectText, rememberProject } from './uploadedProject';

const zipOf = async (files: Record<string, string | Uint8Array>, name = 'shop.zip') => {
  const zip = new JSZip();
  for (const [path, body] of Object.entries(files)) zip.file(path, body);
  return new File([await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }) as BlobPart], name, { type: 'application/zip' });
};
const picture = new Uint8Array([137, 80, 78, 71, 0, 0, 0, 1]);
const SHOP = {
  'shop-main/index.html': '<h1>Shop</h1>', 'shop-main/src/cart.js': 'export function total() { return 1; }', 'shop-main/logo.png': picture,
  'shop-main/.env': 'KEY=secret-value', 'shop-main/.env.example': 'KEY=', 'shop-main/node_modules/a/index.js': 'installed', 'shop-main/package-lock.json': '{}', 'shop-main/data.bin': new Uint8Array([1, 0, 2]),
};
const project = async (files: Record<string, string | Uint8Array> = SHOP, request = '') => {
  const inside = await openZip(await zipOf(files), request);
  assert.ok('project' in inside);
  return inside;
};

test('a project ZIP becomes its source without packages, secrets, lock files and pictures', async () => {
  const { project: shop, text } = await project();
  assert.deepEqual(Object.keys(text).sort(), ['.env.example', 'index.html', 'src/cart.js']);
  assert.equal(shop.root, 'shop-main/');
  const words = projectText(shop, text, 10_000);
  assert.match(words, /===== src\/cart\.js \(1 lines\) =====/);
  assert.doesNotMatch(words, /secret-value|installed/);
  assert.match(projectText(shop, text, 60), /have not been read/);
});

test('a large project gives Builder what the request is about first and lets it ask for the rest', async () => {
  const files = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`src/part${i}.js`, `export function part${i}() {}`]));
  const { project: large } = await project({ ...files, 'deep/er/checkout.js': 'export function pay() {}' }, 'fix the checkout page');
  assert.equal(Object.keys(large.files).length, 100);
  assert.ok(large.files['deep/er/checkout.js']);
  const hidden = Object.keys(large.rest)[0]!, name = hidden.match(/part\d+/)![0];
  assert.match(large.outline, new RegExp(`- ${hidden.replace('.', '\\.')}\\n  export function ${name}`));
  assert.equal(Object.keys(lookInProject({ ...large.files, ...large.rest }, [], [`${name}(`]))[0], hidden);
});

test('a file that unpacks to far more than its size is left out while it is unpacking', async () => {
  const { text } = await project({ 'app.js': 'run()', 'bomb.js': 'a'.repeat(30_000_000) });
  assert.deepEqual(Object.keys(text), ['app.js']);
});

test('a ZIP of documents becomes those documents, and says what was not read', async () => {
  const inside = await openZip(await zipOf({ 'in/march.csv': 'a,b\n1,2', 'in/scan.png': picture, 'in/tool.exe': 'x' }, 'papers.zip'));
  assert.ok('contents' in inside);
  assert.deepEqual(inside.contents.map((file) => file.name), ['in/march.csv', 'in/scan.png']);
  assert.deepEqual(inside.left, ['in/tool.exe']);
  await assert.rejects(openZip(new File(['not a zip'], 'x.zip')), /x\.zip could not be opened because it appears to be damaged/);
  assert.equal(isZip({ name: 'a.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), false);
});

test('a download is the person’s own ZIP with only the changed files replaced', async () => {
  const { project: shop } = await project();
  const zip = await JSZip.loadAsync(await changedArchive(shop, { ...shop.files, 'index.html': '<h1>New</h1>', 'about.html': 'About' }));
  assert.equal(await zip.file('shop-main/index.html')!.async('string'), '<h1>New</h1>');
  assert.equal(await zip.file('shop-main/about.html')!.async('string'), 'About');
  assert.deepEqual([...await zip.file('shop-main/logo.png')!.async('uint8array')], [...picture]);
  assert.equal(await zip.file('shop-main/.env')!.async('string'), 'KEY=secret-value');
});

test('the message carries the project as text, and later messages still know the project', async () => {
  const scope = globalThis as { FileReader?: unknown }, before = scope.FileReader;
  scope.FileReader = class { result = ''; onload?: () => void; readAsDataURL(file: File) { void file.text().then((text) => { this.result = 'data:' + file.type + ',' + encodeURIComponent(text); this.onload?.(); }); } };
  try {
    const sent = await readyToSend([await zipOf(SHOP), new File(['print(1)'], 'job.py')], 'explain');
    assert.deepEqual(sent.map((item) => [item.name, item.mimeType]), [['job.py', 'text/plain'], ['shop.zip (text).txt', 'text/plain']]);
    assert.equal(attachedProject(sent)!.name, 'shop.zip');
    rememberProject('m1', sent);
    const said = [{ id: 'm1', role: 'user', content: 'explain' }, { id: 'm2', role: 'assistant', content: 'It is a shop.' }];
    assert.equal(projectSinceBuild(said)?.name, 'shop.zip');
    assert.equal(projectSinceBuild([...said, { id: 'm3', role: 'assistant', content: '```xroga-build\nid\n```' }]), undefined);
    const asked: unknown[] = [];
    const found = await lookInUpload(attachedProject(sent)!.id, { read: ['src/cart.js'], search: [], web: ['cart'] }, async (need) => { asked.push(need); return { files: {}, notes: 'web' }; });
    assert.deepEqual([Object.keys(found.files), found.notes, asked], [['src/cart.js'], 'web', [{ read: [], search: [], web: ['cart'] }]]);
    assert.match((await lookInUpload('gone', { read: ['a.js'], search: [], web: [] }, async () => assert.fail('nothing to ask'))).notes, /attached again/);
  } finally { scope.FileReader = before; }
});

test('Builder changes the attached project itself, and the next change goes on from there', async () => {
  const kept = new Map<string, string>();
  const bases: Array<Record<string, string> | undefined> = [];
  const repositories: boolean[] = [];
  const runner = createRunner(() => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: (key) => { kept.delete(key); } }), async (repository) => {
    repositories.push(repository);
    return {
      plan: async () => assert.fail('a change to files that are there needs no plan'),
      write: async (_request, _plan, _effort, _signal, base) => { bases.push(base); return { 'index.html': `<h1>${bases.length}</h1>` }; },
      repair: async () => ({}), check: async () => ({ failures: [], checked: ['ran'], unchecked: [] }),
    };
  });
  runner.setOwner('owner');
  const { project: shop } = await project();
  await runner.start('one', 'make it blue', [], undefined, undefined, shop);
  await runner.start('two', 'now green', ['one']);
  assert.deepEqual(bases[0], shop.files);
  assert.equal(bases[1]!['index.html'], '<h1>1</h1>');
  assert.equal(runner.view('two').session!.files['src/cart.js'], shop.files['src/cart.js']);
  assert.equal(runner.view('two').session!.upload!.id, shop.id);
  assert.deepEqual(repositories, [true, true]);
});

test('a rename sends the files of the attached ZIP, those that hold the name first, and names what did not fit', async () => {
  const big = 'x'.repeat(390_000);
  const id = crypto.randomUUID();
  keepProject({}, { id, name: 'p.zip', root: '', archive: new Blob([]), files: { 'a.js': 'total' }, rest: { ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`big${i}.js`, big + (i > 1 ? '' : 'total')])), 'last.js': 'total()' }, outline: '- last.js', left: 0 });
  const change = { renames: [['total', 'sum']] as Array<[string, string]>, rewrites: [] };
  let body: { files: Record<string, string> } | undefined;
  const ask = async (sent: object) => { body = sent as typeof body; return { before: {}, after: {}, problems: [], notes: [] }; };
  assert.deepEqual((await acrossInUpload(id, change, ['a.js'], {}, ask)).notes, [], 'files without the name need no change');
  assert.deepEqual(Object.keys(body!.files).slice(0, 4), ['a.js', 'big0.js', 'big1.js', 'last.js']);
  assert.ok(JSON.stringify(body).length < 9_000_000);
  const ruled = await acrossInUpload(id, { ...change, rewrites: [{ search: 'a', replace: 'b', found: 0 }] }, ['a.js'], { 'big0.js': 'sum' }, ask);
  assert.equal(body!.files['big0.js'], undefined, 'a file changed before goes as it is now');
  assert.match(ruled.notes[0]!, /files were not checked for this change: big/);
  await assert.rejects(acrossInUpload('gone', change, [], {}, ask), /attached again/);
});
