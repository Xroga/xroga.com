import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectBuild } from './buildInspection.js';

const manifest = (dependencies: Record<string, string>) => ({ path: 'package.json', content: JSON.stringify({ name: 'app', dependencies }) });
const route = { path: 'src/ping.ts', content: 'app.get("/p", (req, res) => {\n  exec(`ping ${req.query.host}`);\n});' };
const none = async () => ({ problems: [], notes: [], checked: 1, unchecked: [] });

test('weak places and unsafe packages of a change are found together', async () => {
  const asked: string[] = [];
  const found = await inspectBuild([manifest({ express: '4.0.0', old: '1.0.0' }), route], [manifest({ old: '1.0.0' })], async (wanted) => { asked.push(...wanted.map((item) => item.name)); return { problems: ['express is unsafe.'], notes: ['a note'], checked: 1, unchecked: ['left-out'] }; });
  assert.deepEqual(asked, ['express'], 'only what the change adds');
  assert.match(found.problems[0]!, /^src\/ping\.ts \(line 2\) runs a command/);
  assert.equal(found.problems[1], 'express is unsafe.');
  assert.deepEqual(found.notes, ['a note', 'Known security problems could not be looked up for: left-out']);
});

test('what was there before is not reported, and nothing is asked when no package was added', async () => {
  const never = async () => { throw new Error('asked'); };
  assert.deepEqual(await inspectBuild([route, manifest({ old: '1' })], [route, manifest({ old: '1' })], never), { problems: [], notes: [] });
  assert.deepEqual(await inspectBuild([{ path: 'gone.ts', content: null }], [], none), { problems: [], notes: [] });
});

test('a lookup that fails is said, never taken as safe', async () => {
  assert.deepEqual(await inspectBuild([manifest({ express: '4.0.0' })], [], async () => { throw new Error('offline'); }), { problems: [], notes: ['Known security problems could not be looked up for: express'] });
});

test('a check that fails itself is said and never stops the build', async () => {
  const odd = { path: 'package.json', content: '{"dependencies":{"a":"1.0.0"}}' };
  const got = await inspectBuild([odd], [], () => { throw new Error('broken'); });
  assert.deepEqual([got.problems, got.notes.length], [[], 1]);
});
