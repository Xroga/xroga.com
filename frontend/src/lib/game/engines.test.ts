/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { engineProject, levelData, zipFiles } from './engines.js';
import { soundtrack, voices } from './actors.js';
import { withHelpers } from '../browserBuilder/helpers';

test('a map in letters becomes walls, a start and opponents', () => {
  const data = levelData({ name: 'A "B"\n', map: '###\n#PE\n###', cell: 2 });
  assert.equal(data.walls.length, 7); assert.deepEqual(data.player.at, [0, 1, 0]); assert.deepEqual(data.enemies[0].at, [2, 1, 0]); assert.doesNotMatch(data.name, /["\n]/);
});

test('the Godot and Unity projects carry the level, and nothing else is accepted', () => {
  const godot = engineProject('godot', { map: '#P E#' }), unity = engineProject('unity', { map: '#P E#' });
  assert.match(godot['project.godot'], /run\/main_scene="res:\/\/main\.tscn"/); assert.equal(JSON.parse(godot['level.json']).enemies.length, 1); assert.match(godot['main.gd'], /res:\/\/level\.json/);
  assert.doesNotMatch(godot['main.gd'], /^ {4}/m, 'GDScript is indented with tabs');
  assert.match(unity['Assets/Scripts/XrogaGame.cs'], /Resources\.Load<TextAsset>\("level"\)/); assert.ok(unity['Assets/Resources/level.json']);
  assert.throws(() => engineProject('unreal', {}));
});

test('the zip can be read back file by file', () => {
  const files = { 'a.txt': 'hello', 'dir/b.bin': new Uint8Array([0, 1, 2, 255]) }, zip = Buffer.from(zipFiles(files));
  let at = 0; const got: Record<string, Buffer> = {};
  while (zip.readUInt32LE(at) === 0x04034b50) { const size = zip.readUInt32LE(at + 18), n = zip.readUInt16LE(at + 26), name = zip.toString('utf8', at + 30, at + 30 + n); got[name] = zip.subarray(at + 30 + n, at + 30 + n + size); at += 30 + n + size; }
  assert.equal(got['a.txt']!.toString(), 'hello'); assert.deepEqual([...got['dir/b.bin']!], [0, 1, 2, 255]); assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50); assert.equal(zip.readUInt16LE(zip.length - 12), 2);
});

test('lines are spoken with each speaker voice, and audio files are placed at their shots', async () => {
  const said: any[] = []; class Line { constructor(public text: string) {} }
  const cast = voices({ Mira: { pitch: 1.3 } }, { speech: { speak: (l: any) => said.push(l), cancel() {}, getVoices: () => [] }, make: Line });
  cast.shot({ who: 'Mira', words: 'Go.' }); cast.shot({});
  assert.equal(said.length, 1); assert.equal(said[0].pitch, 1.3);
  assert.equal(voices({}, { speech: undefined, make: undefined }).say('x', 'y'), false);
  const started: number[] = [];
  const context = { currentTime: 0, destination: {}, createMediaStreamDestination: () => ({ stream: 's' }), decodeAudioData: async () => ({ duration: 1 }), createBufferSource: () => ({ connect() {}, start: (when: number) => started.push(when), stop() {} }), createGain: () => ({ gain: { value: 0 }, connect() {} }) };
  const track = await soundtrack({ shots: [{ for: 2 }, { for: 3 }], long: 5 }, { 1: new ArrayBuffer(4) }, { context });
  track.start(); assert.deepEqual(started, [2]); assert.equal(track.stream, 's');
});

test('apps get the engine and website parts under their own names, packed from the tested files', async () => {
  const pack = await import(new URL('../../../../scripts/xroga/write-shape-helper.mjs', import.meta.url).href);
  for (const [file, id, constant, global, to] of pack.PACKED) assert.equal(readFileSync(new URL(`../browserBuilder/${to}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), pack.packedText(file, id, constant, global), to);
  const built = withHelpers({ 'index.html': '<script type="module" src="main.js"></script>', 'main.js': "import { engineProject } from './xroga-engines.js'; import { backdrop } from './xroga-site.js';" });
  assert.ok(built['xroga-engines.js']?.includes('engineProject')); assert.ok(built['xroga-site.js']?.includes('backdrop'));
});
