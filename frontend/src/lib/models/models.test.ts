import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { mock } from 'node:test';
import { checkByEye } from './eye';
import { modelAnswerer, modelAsk } from './previewBridge';
import { fetchCommand, fetchOnComputer } from './computerFetch';
import { grabChoice, objaverseChoices, polyforkChoices, rankGrab, type GrabModel, type ModelChoice, type Source } from './sources';
import { findModelFile } from './vault';

const file = (name: string, variant = 'full', bytes = 20) => ({ format: 'glb', variant, bytes, url: `https://grab3d.com/dl/${name}/${name}${variant === 'light' ? '-light' : ''}.glb` });
const models: GrabModel[] = [
  { slug: 'lion', name: { en: 'Lion' }, style: 'realistic', files: [file('lion'), file('lion', 'light', 12)] },
  { slug: 'stone-lion-fountain', name: { en: 'Stone Lion Fountain' }, style: 'realistic', files: [file('stone-lion-fountain')] },
  { slug: 'low-poly-lion', name: { en: 'Low Poly Lion' }, style: 'low poly', files: [file('low-poly-lion')] },
  { slug: 'arctic-wolf', name: { en: 'Arctic Wolf' }, style: 'realistic', tags: ['wolf'], specs: { dimensionsMeters: [0.5, 1.7, 1.2] }, files: [file('arctic-wolf')], rigged: { animations: ['walk', 'run'], files: [file('arctic-wolf-rigged', 'full', 30)] } },
];

test('the words find the thing itself, realistic unless drawn is asked for', () => {
  assert.equal(rankGrab(models, 'a realistic lion')[0].slug, 'lion');
  assert.deepEqual(rankGrab(models, 'low poly lion').map((m) => m.slug), ['low-poly-lion']);
  assert.deepEqual(rankGrab(models, 'penguin'), []);
  assert.ok(!rankGrab(models, 'lion').some((m) => m.slug === 'low-poly-lion'), 'a drawn lion never stands in for a real one');
});

test('the moving version is used, and the full model unless the light one is asked for', () => {
  const wolf = grabChoice(models[3], { words: 'arctic wolf' })!;
  assert.equal(wolf.file, 'arctic-wolf-rigged.glb');
  assert.deepEqual(wolf.animations, ['walk', 'run']);
  assert.equal(wolf.metres, 1.7);
  assert.equal(grabChoice(models[0], { words: 'lion' })!.file, 'lion.glb');
  assert.equal(grabChoice(models[0], { words: 'lion', detail: 'light' })!.file, 'lion-light.glb');
});

test('Polyfork answers carry the credit its licence asks for, and only its own files', () => {
  const found = polyforkChoices([
    { provider: 'polyfork', nativeId: 'eastern-dragon-base', title: 'Eastern dragon' },
    { provider: 'other', nativeId: 'dragon', title: 'Dragon' },
    { provider: 'polyfork', nativeId: '../secret', title: 'Dragon' },
  ], 'low poly dragon');
  assert.deepEqual(found.map((one) => one.url), ['https://polyfork.dev/cdn/eastern-dragon-base.glb']);
  assert.match(found[0].credit!, /Polyfork.*CC BY 4\.0/);
});

/** A GLB header whose length is right, and the private folder as a map. */
function glb(size: number) {
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, 0x46546c67, true);
  new DataView(bytes.buffer).setUint32(8, size, true);
  return bytes;
}
function folder() {
  const files = new Map<string, Uint8Array>();
  const handle = {
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name) && !options?.create) throw new Error('NotFoundError');
      return {
        getFile: async () => new Blob([files.get(name) ?? new Uint8Array()]),
        async createWritable() {
          const parts: Array<string | Uint8Array> = [];
          return { write: async (part: string | Uint8Array) => void parts.push(part), close: async () => void files.set(name, new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())), abort: async () => undefined };
        },
      };
    },
    removeEntry: async (name: string) => void files.delete(name),
  };
  return { files, open: async () => handle as unknown as FileSystemDirectoryHandle };
}
const choice = (name: string, more: Partial<ModelChoice> = {}): ModelChoice => ({ file: `${name}.glb`, name, url: `https://grab3d.com/dl/${name}/${name}.glb`, animations: [], source: 'Grab3D', licence: 'CC0-1.0', ...more });
const source = (name: ModelChoice['source'], ...choices: ModelChoice[]): Source => ({ name, find: async () => choices });
/** The network for one test. */
const answer_with = (get: (url: string) => Promise<Response>) => mock.method(globalThis, 'fetch', ((url: string) => get(url)) as typeof fetch);
const roomy = async () => ({ quota: 1e9, usage: 0 });

test('a model is downloaded once and then comes from this computer', async () => {
  const at = folder();
  let asked = 0;
  answer_with(async () => (asked++, new Response(glb(64))));
  const deps = { computer: async () => undefined, sources: [source('Grab3D', choice('lion', { bytes: 64 }))], folder: at.open, estimate: roomy };
  const first = await findModelFile({ words: 'lion' }, deps), second = await findModelFile({ words: 'lion' }, deps);
  assert.ok(first.ok && second.ok);
  assert.equal(asked, 1);
  assert.deepEqual([first.ok && first.kept, second.ok && second.kept], [false, true]);
  assert.match(new TextDecoder().decode(at.files.get('lion.glb.json')), /"sha256":"[0-9a-f]{64}"/);
  // A copy that has been damaged is fetched again.
  at.files.set('lion.glb', glb(63));
  await findModelFile({ words: 'lion' }, deps);
  assert.equal(asked, 2);
});

test('a source a browser may not read is passed over, and nothing half-written stays', async () => {
  const at = folder();
  answer_with(async (url) => {
    if (url.startsWith('https://grab3d.com/')) throw new TypeError('Failed to fetch');
    return new Response(glb(40));
  });
  const sources = [source('Grab3D', choice('wolf'), choice('dire-wolf')), source('Polyfork', choice('poly', { url: 'https://polyfork.dev/cdn/poly.glb', source: 'Polyfork' }))];
  const found = await findModelFile({ words: 'wolf' }, { sources, computer: async () => undefined, folder: at.open, estimate: roomy });
  assert.ok(found.ok && found.choice.source === 'Polyfork');
  assert.ok(!at.files.has('wolf.glb'));
  const none = await findModelFile({ words: 'wolf' }, { sources: sources.slice(0, 1), computer: async () => undefined, folder: at.open, estimate: roomy });
  assert.deepEqual(none, { ok: false, why: 'Grab3D does not let a web page download its files' });
});

test('a page that is not a model, or a full disk, is refused', async () => {
  const at = folder();
  answer_with(async () => new Response('<html>not a model</html>'));
  const deps = { computer: async () => undefined, sources: [source('Grab3D', choice('cat'))], folder: at.open };
  assert.deepEqual(await findModelFile({ words: 'cat' }, { ...deps, estimate: roomy }), { ok: false, why: 'not-the-model' });
  assert.ok(!at.files.has('cat.glb'));
  assert.deepEqual(await findModelFile({ words: 'cat' }, { ...deps, sources: [source('Grab3D', choice('cat', { bytes: 500 }))], estimate: async () => ({ quota: 600, usage: 0 }) }), { ok: false, why: 'storage-full' });
});

test('only a sealed preview is answered, with a copy of the bytes', async () => {
  assert.equal(modelAsk('https://xroga.com', { xrogaModel: 1, words: 'lion' }), undefined);
  assert.equal(modelAsk('null', { xrogaModel: 1, words: 'x'.repeat(81) }), undefined);
  const at = folder(), sent: Array<{ message: { xrogaModelReply?: number; bytes?: ArrayBuffer }; give: Transferable[] }> = [];
  const frame = { postMessage: (message: { xrogaModelReply?: number; bytes?: ArrayBuffer }, _target: string, give: Transferable[]) => sent.push({ message, give }) } as unknown as Window;
  answer_with(async () => new Response(glb(32)));
  const answer = modelAnswerer({ sources: [source('Grab3D', choice('owl'))], folder: at.open, estimate: roomy });
  await answer({ origin: 'null', data: { xrogaModel: 7, words: 'owl' }, source: frame });
  assert.equal(sent[0].message.xrogaModelReply, 7);
  assert.equal(sent[0].message.bytes!.byteLength, 32);
  assert.equal(sent[0].give.length, 1);
});

test('the Workspace page may reach each source, and answers previews', () => {
  const root = join(__dirname, '../../..');
  const config = readFileSync(join(root, 'next.config.mjs'), 'utf8');
  for (const host of ['https://grab3d.com', 'https://3d.shep.bot', 'https://polyfork.dev', 'https://api.sketchfab.com', 'https://media.sketchfab.com', 'https://huggingface.co', 'https://*.hf.co']) assert.ok(config.includes(`'${host}'`), host);
  assert.match(readFileSync(join(root, 'src/components/terminal/PreviewDownload.tsx'), 'utf8'), /modelAnswerer\(\)/);
});

const line = (id: string, name: string, flags: string, likes = 10, size = 20, extra = '') => ['000-001', id.repeat(32).slice(0, 32), name, 'maker', flags, 9000, size, likes, extra].join('\t');

test('Objaverse gives the thing itself, moving first, drawn only when asked, with the credit its licence needs', () => {
  const list = [line('a', 'Lion Skull', 'b', 900), line('b', 'Lion', 'ba'), line('c', 'Lion', 'c'), line('d', 'Low Poly Lion', 'bd'), line('e', 'Dandelion', 'b')].join('\n');
  const found = objaverseChoices(list, { words: 'realistic lion' });
  assert.deepEqual(found.map((one) => one.name), ['Lion', 'Lion', 'Lion Skull']);
  assert.match(found[0].credit!, /"Lion" by maker, CC BY 4\.0, sketchfab\.com\/3d-models\/b{32}/);
  assert.equal(found[1].credit, undefined);
  assert.match(found[0].url, /^https:\/\/huggingface\.co\/datasets\/allenai\/objaverse\/resolve\/main\/glbs\/000-001\/b{32}\.glb$/);
  assert.deepEqual(objaverseChoices(list, { words: 'low poly lion' }).map((one) => one.name), ['Low Poly Lion']);
});

test('the shipped list finds realistic animals and holds no address or unwanted licence', () => {
  const list = readFileSync(join(__dirname, '../../../public/game-assets/objaverse/index.txt'), 'utf8');
  for (const words of ['great white shark', 'wolf', 'lion', 'eagle', 'horse', 'spider', 'dragon']) assert.ok(objaverseChoices(list, { words }).length, words);
  const rows = list.trimEnd().split('\n');
  assert.ok(rows.length > 30_000);
  assert.ok(rows.every((row) => /^000-\d{3}\t[A-Za-z0-9]{20,32}\t[^\t]+\t[^\t]*\t[bc]a?d?\t\d+\t\d+\t\d+\t[^\t]*$/.test(row)));
  assert.ok(!/[\w.]+@[\w-]+\.[a-z]{2,}/i.test(list));
});

test('a refused file is fetched by the computer with a fixed command, and only from the one address', async () => {
  const shark = choice('great-white-shark', { bytes: 7 });
  assert.match(fetchCommand('windows', shark, 100), /curl\.exe" -sS --fail --proto '=https' --max-filesize 100 -o "\$f\.part" 'https:\/\/grab3d\.com\/dl\/great-white-shark\/great-white-shark\.glb'/);
  assert.match(fetchCommand('unix', shark, 100), /\$HOME\/Documents\/Xroga\/assets\/grab3d/);
  assert.throws(() => fetchCommand('windows', choice('x', { url: "https://grab3d.com/dl/x/x.glb'; calc; '" }), 100), /not-allowed/);
  assert.equal(await fetchOnComputer(choice('x', { url: 'https://polyfork.dev/cdn/x.glb' }), 100, async () => assert.fail('no computer for this source')), undefined);

  const asked: Array<{ tool: string; approved: boolean }> = [];
  answer_with(async () => assert.fail('unused'));
  mock.method(globalThis, 'fetch', (async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(String(init.body));
    asked.push(sent);
    const result = sent.tool === 'run' ? { id: 1, running: true } : sent.tool === 'output' ? { id: 1, running: false, exitCode: 0 }
      : sent.tool === 'read' ? (sent.args.from ? { base64: btoa('defg'), next: 7, more: false, bytes: 7 } : { base64: btoa('abc'), next: 3, more: true, bytes: 7 }) : {};
    return new Response(JSON.stringify({ ok: true, result }));
  }) as typeof fetch);
  const bytes = await fetchOnComputer(shark, 100, async () => ({ url: 'http://127.0.0.1:47820', key: 'k', system: 'windows' }));
  assert.equal(new TextDecoder().decode(bytes), 'abcdefg');
  assert.deepEqual(asked.map((one) => one.tool), ['run', 'output', 'read', 'read', 'write']);
});

test('the vault takes what the computer fetched when the page is refused', async () => {
  const at = folder();
  answer_with(async () => { throw new TypeError('Failed to fetch'); });
  const found = await findModelFile({ words: 'shark' }, { sources: [source('Grab3D', choice('shark', { bytes: 48 }))], computer: async () => glb(48).buffer as ArrayBuffer, folder: at.open, estimate: roomy });
  assert.ok(found.ok && found.bytes.byteLength === 48);
  assert.ok(at.files.has('shark.glb.json'));
});

test('a look at the pictures drops what only shares the name, and is not paid for twice', async () => {
  const lions = ['statue', 'lion', 'gone'].map((name, index) => choice(name, { file: `objaverse-${String(index).repeat(32)}.glb`, source: 'Objaverse' }));
  const kept = new Map<string, string>();
  const memory = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  let looks = 0;
  const deps = (answer: string[]) => ({ memory, pictures: async () => [new Blob(['a']), new Blob(['b']), undefined], sheet: async () => 'data:image/jpeg;base64,AAAA', ask: async (_words: string, _sheet: string, count: number) => { looks += 1; assert.equal(count, 2); return answer; } });
  assert.deepEqual((await checkByEye('lion', lions, deps(['2']))).map((one) => one.name), ['lion']);
  assert.deepEqual((await checkByEye('Lion', lions, deps(['1']))).map((one) => one.name), ['lion']);
  assert.equal(looks, 1);
  assert.deepEqual(await checkByEye('tiger', lions, deps(['none'])), []);
  // Nothing could look, or it answered nonsense: the order by name stands and nothing is remembered.
  assert.deepEqual(await checkByEye('bear', lions, deps([])), lions);
  assert.deepEqual(await checkByEye('bear', lions, { ...deps([]), ask: async () => { throw new Error('signed out'); } }), lions);
  assert.equal(kept.size, 1);
  assert.equal(Object.keys(JSON.parse(kept.get('xroga-model-looks')!)).length, 2);
});
