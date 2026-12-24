import assert from 'node:assert/strict';
import { test } from 'node:test';
import { givenWithBuild } from './given';
import { newBuildSession } from './loop';
import { modelSteps } from './modelSteps';
import { loadSessions, saveSession } from './sessionStore';

const table = '// Table "sales.csv": 2 rows (n integer).\nconst rows = [1, 2];\n' + 'x'.repeat(5_000);
const files = { 'src/App.tsx': 'app', 'src/xroga-table-sales.js': table };

test('the rows of an attached table never go back to the model, and a reply cannot replace them', async () => {
  const sent: Array<Record<string, unknown>> = [];
  const steps = modelSteps(async (body) => { sent.push(body); return { files: { 'src/App.tsx': 'new', 'src/xroga-table-sales.js': 'const rows = [];' } }; });
  const written = await steps.write('change', ['x'], 'none', undefined, files);
  const repaired = await steps.repair('change', files, ['broken'], 'none');
  for (const body of sent) assert.deepEqual(body.files, { 'src/App.tsx': 'app', 'src/xroga-table-sales.js': '// Table "sales.csv": 2 rows (n integer).\n' });
  assert.deepEqual(written, { 'src/App.tsx': 'new' });
  assert.deepEqual(repaired, { 'src/App.tsx': 'new' });
  assert.ok('src/xroga-table-sales.js' in (await steps.write('first', ['x'], 'none') as object), 'a first build receives it');
});

test('many versions of one build keep the table once, and each opens with all of it', () => {
  const kept = new Map<string, string>();
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } };
  for (const id of ['one', 'two', 'three']) saveSession(storage, 'me', { ...newBuildSession(id, 'x', files), files, past: [files], project: 'one' });
  assert.ok([...kept.values()].join('').length < 8_000, 'nine copies take the room of one');
  for (const session of loadSessions(storage, 'me')) { assert.deepEqual(session.files, files); assert.deepEqual(session.base, files); assert.deepEqual(session.past, [files]); }
  saveSession(storage, 'you', newBuildSession('other', 'y'));
  assert.equal(loadSessions(storage, 'me').length, 3);
  assert.deepEqual([...kept.keys()].filter((key) => key.includes('tables')), ['xroga-builder-tables:me']);
});

test('a file too large for a build is named to the builder instead of refusing the whole build', () => {
  const given = givenWithBuild([], [{ url: 'data:,' + 'x'.repeat(7_900_000), name: 'huge.csv' }, { url: 'data:,a', name: 'small.csv' }]);
  assert.deepEqual(given!.attachments!.map((file) => file.name), ['small.csv']);
  assert.match(given!.material!, /too large, or too many, to read for a build[\s\S]*huge\.csv/);
});
