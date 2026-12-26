import assert from 'node:assert/strict';
import test from 'node:test';
import { describeAttached, saveAttached } from './attached';

const data = (type: string, bytes: Buffer | string) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const files = [
  { url: data('image/png', Buffer.alloc(900, 7)), mimeType: 'image/png', name: 'chair.png' },
  { url: data('text/plain', 'seat height 45 cm'), mimeType: 'text/plain', name: 'notes.txt' },
  { url: data('application/pdf', '%PDF-1.7'), mimeType: 'application/pdf', name: 'plan.pdf' },
];

test('the computer agent is given the attached picture and text, and the name of what only a program can open', async () => {
  const seen = await describeAttached({ files }, async file => file);
  assert.equal(seen![0]!.picture, files[0]!.url);
  assert.deepEqual(seen!.slice(1), [{ name: 'notes.txt', text: 'seat height 45 cm' }, { name: 'plan.pdf' }]);
  assert.equal(await describeAttached(undefined), undefined);
});

test('attachments are read where the site policy refuses every data: and blob: request, as it does on xroga.com', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    const plain = { url: `data:text/plain;charset=utf-8,${encodeURIComponent('Höhe 45 cm')}`, name: 'plain.txt' };
    const seen = await describeAttached({ files: [...files, plain] }, async file => file);
    assert.equal(seen![0]!.picture, files[0]!.url);
    assert.equal(seen![1]!.text, 'seat height 45 cm');
    assert.equal(seen![3]!.text, 'Höhe 45 cm');
    const saved = await saveAttached({ files }, { name: 'chair.png' }, false, async (_tool, args) => ({ ok: true, result: args }));
    assert.ok(saved.ok);
  } finally { globalThis.fetch = real; }
});

test('many pictures together still fit in one step', async () => {
  const many = Array.from({ length: 24 }, (_, at) => ({ url: files[0]!.url, mimeType: 'image/png', name: `f${at}.png` }));
  const seen = await describeAttached({ files: many }, async (file, max) => new File([new Uint8Array(max)], file.name, { type: 'image/jpeg' }));
  assert.equal(seen!.filter(file => file.picture).length, 24);
  assert.ok(seen!.reduce((sum, file) => sum + (file.picture?.length ?? 0), 0) <= 3_000_000);
});

test('an attached file is put on the computer whole, in a folder of its own unless a place is named', async () => {
  const wrote: Array<Record<string, unknown>> = [];
  const call = async (tool: string, args: Record<string, unknown>) => { assert.equal(tool, 'write'); wrote.push(args); return { ok: true as const, result: { path: args.path } }; };
  const video = new File([new Uint8Array(4_500_000)], 'clip:1.mp4');
  assert.ok((await saveAttached({ files, originals: [video] }, { name: 'CHAIR.png' }, false, call)).ok);
  assert.equal(wrote[0]!.path, '~/Downloads/Xroga/chair.png');
  assert.equal(Buffer.from(String(wrote[0]!.base64), 'base64').length, 900);
  await saveAttached({ files, originals: [video] }, { name: 'clip:1.mp4', to: 'D:\\work\\' }, false, call);
  assert.equal(wrote[1]!.path, 'D:\\work/clip-1.mp4');
  assert.equal(wrote[2]!.append, true);
  assert.equal(wrote.slice(1).reduce((sum, part) => sum + Buffer.from(String(part.base64), 'base64').length, 0), 4_500_000);
  assert.match((await saveAttached({ files }, { name: 'other.png' }, false, call)).error!, /chair\.png/);
});
