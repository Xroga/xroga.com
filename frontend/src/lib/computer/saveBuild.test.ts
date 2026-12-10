import assert from 'node:assert/strict';
import test from 'node:test';
import { CHUNK_BYTES, inParts, saveBuild } from './saveBuild';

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

test('a missing folder and a missing project each get a clear reason', async () => {
  const never = async () => { throw new Error('should not be called'); };
  assert.match(String((await saveBuild('p1', {}, false, never, source(1))).error), /needs \{to\}/);
  assert.match(String((await saveBuild(null, { to: 'x' }, false, never, source(1))).error), /Builder mode has to make it first/);
});

test('a large project has no size limit: it is sent in pieces that are appended in order', async () => {
  const writes: Array<{ append?: unknown; length: number }> = [];
  const size = CHUNK_BYTES * 2 + 123;
  const result = await saveBuild('p1', { to: 'D:\big' }, true, async (tool, args) => { if (tool === 'write') writes.push({ append: args.append, length: String(args.base64).length }); return { ok: true, result: {} }; }, source(size));
  assert.equal(result.ok, true);
  assert.equal(writes.length, 3);
  assert.deepEqual(writes.map(write => write.append), [undefined, true, true]);
  assert.ok(writes.every(write => write.length < 12_000_000));
  assert.equal((result.result as { bytes: number }).bytes, size);
});
test('an Allow given for the write is forwarded to the unpack, never invented', async () => {
  const seen: boolean[] = [];
  await saveBuild('p1', { to: 'D:\allow-forwarded' }, true, async (_tool, _args, approved) => { seen.push(approved); return { ok: true, result: {} }; }, source(10));
  assert.deepEqual(seen, [true, true]);
  const unpackAsks = await saveBuild('p1', { to: 'D:\allow-second' }, false, async tool => tool === 'unzip' ? { ok: false, needsApproval: true } : { ok: true, result: {} }, source(10));
  assert.equal(unpackAsks.needsApproval, true);
});

test('text added to a file goes to the helper encoded, so an older connect window adds it instead of overwriting', async () => {
  const sent: Record<string, unknown>[] = [];
  const send = async (args: Record<string, unknown>) => { sent.push(args); return { ok: true }; };
  await inParts('write', { path: 'a', text: 'two é', append: 'true' }, send);
  await inParts('write', { path: 'a', text: 'one' }, send);
  assert.deepEqual(sent, [{ path: 'a', append: true, base64: Buffer.from('two é').toString('base64') }, { path: 'a', text: 'one' }]);
  assert.equal((await inParts('write', { path: 'a', text: '', append: true }, send)).ok, false);
  assert.equal(sent.length, 2);
});
