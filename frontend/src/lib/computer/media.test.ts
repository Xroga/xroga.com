import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPUTER_TOOLS } from '../../../../backend/src/ai/computerStep';
import { toGlb } from '../model3d/convert';
import { work as aside } from '../model3d/aside';
import { describeModel } from '../model3d/modelFile';
import { mediaTool, type MediaWork } from './media';
import { modelTool } from './modelTool';

function computer(files: Record<string, Buffer>, piece = 500) {
  const calls: string[] = [];
  return { files, calls, call: async (tool: string, args: Record<string, unknown>) => {
    const path = String(args.path); calls.push(`${tool} ${path}`);
    if (tool === 'read') { const all = files[path]; if (!all) return { ok: false, error: `${path} is not there.` }; const from = Number(args.from), next = Math.min(all.length, from + piece); return { ok: true, result: { base64: all.subarray(from, next).toString('base64'), next, more: next < all.length } }; }
    files[path] = Buffer.concat([args.append ? files[path]! : Buffer.alloc(0), Buffer.from(String(args.base64), 'base64')]);
    return { ok: true, result: { bytes: files[path]!.length } };
  } };
}
const film = Buffer.from(Array.from({ length: 1300 }, (_, i) => i % 251));

test('a video of the computer is read whole and every job becomes a file beside it, never over it', async () => {
  const pc = computer({ 'C:\\clips\\a.mp4': film }), asked: string[] = [];
  const work: MediaWork = {
    async make(edit, files) { asked.push(edit.name); assert.deepEqual(Buffer.from(await files.get('V1')!.arrayBuffer()), film); if (edit.name === 'bad.mp4') throw new Error('no speech was heard'); return [{ file: new File([edit.name], edit.name), seconds: 2, notes: [] }]; },
    look: async () => { throw new Error('not asked'); },
  };
  const jobs = [...Array.from({ length: 8 }, (_, i) => ({ name: `part ${i}.mp4`, parts: [{ video: 'V1', start: i, end: i + 1 }] })), { name: 'a.mp4', parts: [{ video: 'V1' }] }];
  const done = await mediaTool({ files: { v1: 'C:\\clips\\a.mp4' }, jobs }, pc.call, undefined, work);
  assert.ok(done.ok, done.error);
  assert.equal(asked.length, 9, 'no job is dropped for being one too many');
  assert.ok(pc.files['C:\\clips\\a.mp4']!.equals(film));
  assert.ok(pc.files['C:\\clips\\a (new).mp4']);
  const part = await mediaTool({ files: { V1: 'C:\\clips\\a.mp4' }, jobs: [{ name: 'good.mp4', parts: [{ video: 'V1' }] }, { name: 'bad.mp4', parts: [{ video: 'V1' }] }] }, pc.call, undefined, work);
  assert.equal(part.ok, false);
  assert.match(part.error!, /bad\.mp4: no speech/);
  assert.equal((part.result as { made: unknown[] }).made.length, 1, 'what did work is told too');
});

test('without a job the files are looked at, and wrong requests are said in words before anything is read', async () => {
  const pc = computer({ '/home/a.mov': film });
  const work: MediaWork = { make: async () => [], look: async request => ({ facts: [request?.tool ?? 'whole'], image: 'data:image/jpeg;base64,AA' }) };
  assert.deepEqual(await mediaTool({ files: { V1: '/home/a.mov' } }, pc.call, undefined, work), { ok: true, result: { seen: ['whole'], image: 'data:image/jpeg;base64,AA' } });
  assert.deepEqual((await mediaTool({ files: { V1: '/home/a.mov' }, look: { tool: 'frames', video: 'V1', at: [1] } }, pc.call, undefined, work)).result, { seen: ['frames'], image: 'data:image/jpeg;base64,AA' });
  const before = pc.calls.length;
  for (const [args, say] of [[{}, /needs files/], [{ files: { P1: '/home/a.mov' } }, /not a picture/], [{ files: { V1: '/home/a.blend' } }, /ffmpeg/], [{ files: { V1: '/home/a.mov' }, look: { tool: 'dance' } }, /look is one of/], [{ jobs: [{ name: 'x.mp4', parts: [{ card: 'Hello', seconds: 2 }] }] }, /which folder/]] as const) {
    const answer = await mediaTool(args as Record<string, unknown>, pc.call, undefined, work);
    assert.equal(answer.ok, false); assert.match(answer.error!, say);
  }
  assert.equal(pc.calls.length, before);
});

const tools = { aside: (ask: Parameters<typeof aside>[0]) => aside(ask, async () => { throw new Error('none'); }), describe: describeModel };
test('a 3D file is measured, turned into GLB and made lighter, and read back before it is handed over', async () => {
  const side = 24, rows: string[] = [];
  for (let y = 0; y <= side; y += 1) for (let x = 0; x <= side; x += 1) rows.push(`v ${x} ${y} 0`);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) { const a = y * (side + 1) + x + 1; rows.push(`f ${a} ${a + 1} ${a + side + 2}`, `f ${a} ${a + side + 2} ${a + side + 1}`); }
  const pc = computer({ 'C:\\3d\\plate.obj': Buffer.from(rows.join('\n')) }, 4000);
  const seen = await modelTool({ path: 'C:\\3d\\plate.obj' }, pc.call, tools);
  assert.match((seen.result as { about: string }).about, /1,152 triangles/);
  assert.equal(Object.keys(pc.files).length, 1, 'measuring writes nothing');
  const made = await modelTool({ path: 'C:\\3d\\plate.obj', name: 'plate.glb', keep: 0.3 }, pc.call, tools);
  assert.ok(made.ok, made.error);
  assert.equal(pc.files['C:\\3d\\plate.glb']!.subarray(0, 4).toString(), 'glTF');
  assert.match((await modelTool({ path: 'C:\\3d\\a.fbx' }, pc.call, tools)).error ?? '', /Blender|not there|could not/);
  assert.match((await modelTool({ path: 'C:\\3d\\plate.obj', name: '..\\x.glb' }, pc.call, tools)).error!, /without a folder/);
  assert.ok(toGlb);
});

test('the model is told of both tools', () => { for (const tool of ['media', 'model']) assert.ok((COMPUTER_TOOLS as readonly string[]).includes(tool)); });
