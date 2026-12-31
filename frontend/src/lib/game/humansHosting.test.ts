import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import * as humans from './humans.js';

const { human, rocketboxFiles } = humans as unknown as { human: { hosted: (who: string, moves?: string[], more?: { base?: string; size?: number }) => string | null }; rocketboxFiles: (who: string) => unknown };
const hostedPerson = human.hosted;
const folder = new URL('../../../public/game-assets/people/', import.meta.url);
const listed = JSON.parse(readFileSync(new URL('people.json', folder), 'utf8')) as { licence: string; commit: string; movements: Record<string, string>; people: Record<string, { file: string; bytes: number }> };

/** The description at the front of a GLB file. */
const described = (file: string) => { const data = readFileSync(new URL(file, folder)); return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8')); };

test('every listed person is a small file with its movements, hand, pictures and compression', () => {
  assert.equal(listed.licence, 'MIT');
  assert.match(listed.commit, /^[0-9a-f]{40}$/);
  let total = 0;
  for (const [who, { file, bytes }] of Object.entries(listed.people)) {
    rocketboxFiles(who);
    assert.equal(statSync(new URL(file, folder)).size, bytes, who);
    assert.ok(bytes < 2 * 1024 * 1024, `${who} is ${bytes} bytes`);
    total += bytes;
    const gltf = described(file);
    assert.deepEqual(gltf.animations.map((a: { name: string }) => a.name).sort(), Object.keys(listed.movements).sort(), who);
    assert.ok(gltf.extensionsRequired.includes('EXT_meshopt_compression'), who);
    for (const name of ['Bip01', 'Bip01 Pelvis', 'Bip01 Head', 'Bip01 R Hand']) assert.ok(gltf.nodes.some((n: { name: string }) => n.name === name), `${who} ${name}`);
    assert.ok(gltf.images.every((image: { mimeType: string }) => image.mimeType === 'image/webp'), who);
  }
  assert.ok(total < 25_000_000);
  assert.deepEqual(readdirSync(folder).filter((f) => f.endsWith('.glb')).sort(), Object.values(listed.people).map((p) => p.file).sort());
});

test('a listed person comes from Xroga, and only for what the file holds', () => {
  for (const who of Object.keys(listed.people)) {
    const url = hostedPerson(who, Object.keys(listed.movements));
    assert.equal(url, `https://xroga.com/game-assets/people/${who}.glb`);
    assert.ok(existsSync(new URL(`${who}.glb`, folder)));
  }
  assert.ok(hostedPerson('Male_Adult_01', [], { size: 512 }));
  assert.equal(hostedPerson('Female_Adult_03'), null);
  assert.equal(hostedPerson('Male_Adult_01', ['idle', 'sit_chair_breathe_01']), null);
  assert.equal(hostedPerson('Male_Adult_01', ['idle', 'toString']), null);
  assert.equal(hostedPerson('Male_Adult_01', ['idle'], { base: 'https://example.test/' }), null);
  assert.equal(hostedPerson('Male_Adult_01', ['idle'], { size: 2048 }), null);
});

test('the people the game kits ask for by default are all hosted', () => {
  const kit = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
  const names = new Set([...`${kit('./fighter.js')}\n${kit('./openworld.js')}\n${kit('./crowd3d.js')}`.matchAll(/'((?:Male|Female|Sports_Male|Sports_Female|Business_Male)_(?:Adult_)?\d\d)'/g)].map((m) => m[1]));
  assert.ok(names.size >= 10);
  for (const who of names) assert.ok(hostedPerson(who, ['idle', 'walk', 'run']), who);
});

test('a cast takes different people from the whole library, the same for the same seed', async () => {
  const { castPeople } = (await import('./humans.js')) as unknown as { castPeople: (n?: number, o?: object) => string[] };
  const cast = castPeople(12, { seed: 'one story' });
  assert.equal(new Set(cast).size, 12);
  assert.deepEqual(cast, castPeople(12, { seed: 'one story' }));
  assert.notDeepEqual(cast, castPeople(12, { seed: 'another story' }));
  for (const who of cast) assert.doesNotMatch(who, /Child|Sports/);
  for (const who of castPeople(5, { roles: 'police', sex: 'male', seed: 's' })) assert.match(who, /^Police_Male_0[1-7]$/);
  assert.throws(() => castPeople(1, { roles: ['wizard'] }), /Nobody in the library/);
});
