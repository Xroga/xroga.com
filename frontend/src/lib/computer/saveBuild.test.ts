import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_BUILD_BYTES, saveBuild } from './saveBuild';

const source = (size: number) => ({ download: async () => ({ blob: new Blob([new Uint8Array(size).fill(65)]), filename: 'My Site.zip' }) });

test('Builder output is written as a zip and unpacked into the folder the person chose', async () => {
  const calls: Array<{ tool: string; args: Record<string, unknown>; approved: boolean }> = [];
  const result = await saveBuild('p1', { to: 'C:\Users\a\Desktop\site' }, false, async (tool, args, approved) => { calls.push({ tool, args, approved }); return { ok: true, result: {} }; }, source(1000));
  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(call => call.tool), ['write', 'unzip']);
  assert.equal(calls[0]!.approved, false);
  assert.equal(typeof calls[0]!.args.base64, 'string');
  assert.equal(calls[1]!.args.to, 'C:\Users\a\Desktop\site');
  assert.ok(String(calls[0]!.args.path).startsWith('C:\Users\a\Desktop\site-'));
  assert.equal(calls[1]!.approved, false);
});

test('when the helper wants the person to allow the write, that is passed on and nothing is unpacked', async () => {
  const tools: string[] = [];
  const result = await saveBuild('p1', { to: 'D:\site' }, false, async tool => { tools.push(tool); return { ok: false, needsApproval: true }; }, source(10));
  assert.equal(result.needsApproval, true);
  assert.deepEqual(tools, ['write']);
});

test('a missing folder, a missing project and an oversized project each get a clear reason', async () => {
  const never = async () => { throw new Error('should not be called'); };
  assert.match(String((await saveBuild('p1', {}, false, never, source(1))).error), /needs \{to\}/);
  assert.match(String((await saveBuild(null, { to: 'x' }, false, never, source(1))).error), /Builder mode has to make it first/);
  assert.match(String((await saveBuild('p1', { to: 'x' }, false, never, source(MAX_BUILD_BYTES + 1))).error), /Download ZIP/);
});

test('an Allow given for the write is forwarded to the unpack, never invented', async () => {
  const seen: boolean[] = [];
  await saveBuild('p1', { to: 'D:\site' }, true, async (_tool, _args, approved) => { seen.push(approved); return { ok: true, result: {} }; }, source(10));
  assert.deepEqual(seen, [true, true]);
  const unpackAsks = await saveBuild('p1', { to: 'D:\site' }, false, async tool => tool === 'unzip' ? { ok: false, needsApproval: true } : { ok: true, result: {} }, source(10));
  assert.equal(unpackAsks.needsApproval, true);
});
