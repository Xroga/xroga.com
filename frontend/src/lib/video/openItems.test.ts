import assert from 'node:assert/strict';
import test from 'node:test';
import { loudnesses } from '../../../public/local-ai/maths.js';
import { changed, crosses, kindsOf, wantsMovement, worthTelling } from './cameraWatch';
import { collectionLine, keepCollection, keptCollection } from './collections';
import { cameraAt } from './deep';
import { readEdit, planEdit } from './edits';
import { withSpeakers } from './evidence';
import { alike, best, copies, greyPrint } from './finding';
import { cardOfCamera } from './made';
import { freshNumbers, inOrder, numbersIn, ownVoice, voiceHeight } from './ownVoice';
import { readVideoRequests, type CameraRequest, type VideoRequest } from './requests';
import { keepText, parseCues } from './texts';

const asked = (...requests: unknown[]) => readVideoRequests('```xroga-video\n' + JSON.stringify({ requests }) + '\n```');

test('photos are searched by words, likeness, copies or groups, and only in what is named', () => {
  assert.deepEqual(asked({ tool: 'find', in: 'c1', words: 'a dog', most: 99, zip: true }).requests, [{ tool: 'find', in: ['C1'], words: ['a dog'], most: 40, zip: true }]);
  assert.deepEqual((asked({ tool: 'find', in: ['P1', 'P2', '../x'], sort: ['food', 'people'] }).requests[0] as Extract<VideoRequest, { tool: 'find' }>).sort, ['food', 'people']);
  assert.deepEqual([asked({ tool: 'find', in: 'C1' }).requests.length, asked({ tool: 'find', words: 'x' }).requests.length, asked({ tool: 'find', in: 'C1', copies: true }).requests.length], [0, 0, 1]);
  const a = Float32Array.from([1, 0]), b = Float32Array.from([0, 1]);
  assert.equal(alike([a], [b, a]), 1);
  assert.deepEqual(best([{ score: 0.3 }, { score: 0.1 }, { score: 0.28 }, { score: 0.22 }], 5, 0.2, 0.05).map(one => one.score), [0.3, 0.28]);
});
test('copies are found when lighter or recompressed, and different or cropped pictures are not taken for copies', () => {
  const picture = (of: (i: number) => number) => greyPrint(Array.from({ length: 1024 }, (_none, i) => i % 4 === 3 ? 255 : of(i >> 2))), scene = (i: number) => 60 + 50 * Math.sin(i / 9) + 40 * Math.cos((i % 16) / 3);
  const one = { grey: picture(scene), shape: 1.5, name: 'a' }, lighter = { grey: picture(i => scene(i) * 1.1 + 20 + (i % 3)), shape: 1.5, name: 'b' }, other = { grey: picture(i => 100 + 60 * Math.sin(i / 3)), shape: 1.5, name: 'c' }, tall = { ...one, shape: 0.7, name: 'd' };
  assert.deepEqual(copies([one, other, lighter, tall]).map(group => group.map(item => item.name)), [['a', 'b']]);
});
test('a folder becomes a collection of its photos only, named and kept without sending them', () => {
  const kept = keepCollection([new File(['x'], 'a.jpg', { type: 'image/jpeg' }), new File(['x'], 'notes.txt', { type: 'text/plain' }), new File(['x'], 'b.HEIC')], 'Trip')!;
  assert.equal(kept.collection.files.length, 2); assert.equal(keptCollection(kept.collection.id.toLowerCase())?.name, 'Trip');
  assert.match(collectionLine(kept.collection), /not attached.*find tool/); assert.match(kept.note.name, /Trip \(2 photos\)\.photos/);
  assert.equal(keepCollection([new File([''], 'a.txt')]), undefined);
});

test('a camera is a card to start, never a file or something that begins by itself', () => {
  const { edits, refused } = asked({ tool: 'camera', name: 'Door', want: 'person', areas: [{ name: 'Gate', region: [0, 0, 0.5, 1] }] }, { tool: 'camera', lines: [{ line: [2, 0, 1, 1] }] });
  assert.equal(refused.length, 1); const card = cardOfCamera(edits[0] as CameraRequest);
  assert.deepEqual([card.type, card.camera?.want, card.camera?.areas?.[0]?.name, card.camera?.source], ['xroga/camera', ['person'], 'Gate', 'camera']);
});
test('a person is told of in the right area or on crossing the line, a cat is not, and a cloud is no movement', () => {
  const at = (name: string, x: number) => ({ name, region: [x, 0.4, 0.1, 0.4] as [number, number, number, number] }), gate = { want: ['people'], areas: [{ name: 'Gate', region: [0, 0, 0.5, 1] as [number, number, number, number] }] }, door = { want: ['person'], lines: [{ name: 'Door', line: [0.5, 0, 0.5, 1] as [number, number, number, number] }] };
  assert.equal(worthTelling(gate, [at('person', 0.2)], []), 'person in Gate'); assert.equal(worthTelling(gate, [at('person', 0.7), at('cat', 0.2)], []), undefined);
  assert.equal(worthTelling(door, [at('person', 0.55)], [at('person', 0.35)]), 'person crossed Door'); assert.equal(worthTelling(door, [at('person', 0.7)], [at('person', 0.6)]), undefined);
  assert.equal(worthTelling({ want: ['vehicle'] }, [at('car', 0), at('car', 0.5), at('dog', 0)], []), '2 × car');
  assert.ok(crosses([0, 0], [1, 1], [0, 1, 1, 0])); assert.ok(!crosses([0, 0], [0.2, 0.2], [0, 1, 1, 0]));
  assert.ok(kindsOf(['dogs']).has('dog')); assert.ok(wantsMovement(['movement']));
  const scene = new Float32Array(400).fill(100); assert.equal(changed(scene, new Float32Array(400).fill(140), 20), 0);
  const walker = new Float32Array(400).fill(100); for (let i = 0; i < 12; i += 1) walker[100 + i] = 220; assert.ok(changed(new Float32Array(400).fill(100), walker, 20) > 0.02);
});

test('only somebody who reads the fresh numbers in order gives a voice, in many languages', async () => {
  assert.equal(freshNumbers().join(' ').replace(/\D/g, '').length, 16);
  assert.equal(numbersIn('One, two three. 4'), '1234'); assert.equal(numbersIn('एक दो तीन ४'), '1234'); assert.equal(numbersIn('ایک دو تین چار'), '1234'); assert.equal(numbersIn('三四五'), '345'); assert.equal(numbersIn('uno, dos, tres'), '123');
  assert.equal(inOrder('1234', '1934'), 3); assert.ok(inOrder('4815162342', '1234567890') < 7);
  await assert.rejects(ownVoice(), /read a few numbers/);
  const tone = (pitch: number) => Float32Array.from({ length: 22050 }, (_none, i) => 0.3 * Math.sin(2 * Math.PI * pitch * i / 22050) + 0.15 * Math.sin(4 * Math.PI * pitch * i / 22050));
  for (const pitch of [110, 220]) assert.ok(Math.abs(voiceHeight(tone(pitch), 22050) - pitch) < 4, String(voiceHeight(tone(pitch), 22050)));
  const [me] = asked({ tool: 'speak', text: 'Hello', voice: 'me' }).edits; assert.equal(me!.tool === 'speak' && me!.voice, 'ME');
  const { values, frames, bins } = loudnesses(tone(430.66)), row = [...values.subarray(bins * 20, bins * 21)]; assert.deepEqual([frames, bins, row.indexOf(Math.max(...row))], [86, 513, 20]);
});
test('minutes name the voice of each passage', () => {
  const lines = withSpeakers([{ start: 0, end: 2, text: 'Hello.' }, { start: 2.1, end: 4, text: 'All here?' }, { start: 4.5, end: 6, text: 'Yes.' }], [{ start: 0, end: 4.2, who: 1 }, { start: 4.2, end: 7, who: 2 }]);
  assert.deepEqual(lines.map(line => line.text), ['Speaker 1: Hello. All here?', 'Speaker 2: Yes.']);
});

test('a still gets real depth, a video does not, and the camera path is smooth', () => {
  const read = { region: () => undefined, video: (value: unknown) => String(value) }, edit = readEdit({ parts: [{ video: 'P1', seconds: 2, move: 'orbit' }, { video: 'P1', seconds: 2, deep: true, move: 'in' }] }, read);
  assert.ok(typeof edit !== 'string'); const plan = planEdit(edit, () => ({ duration: 3600, width: 100, height: 100, fps: 0, hasSound: false }), () => []);
  assert.deepEqual(plan.parts.map(part => [part.deep, part.move]), [[true, 'orbit'], [true, 'in']]);
  assert.match(String(readEdit({ parts: [{ video: 'V1', deep: true }] }, read)), /still picture/);
  assert.deepEqual([cameraAt('in', 0).z, cameraAt('in', 1).z, cameraAt('right', 0.5).x], [0, 1, 0]);
});
test('an attached ASS file keeps its own look unless a plain one is asked for, and its drawings are never read as words', () => {
  keepText('song.ass', '[V4+ Styles]\n[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,{\\p1}m 0 0 l 10 0{\\p0}Hi {\\b1}there');
  assert.deepEqual(parseCues('[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,{\\p1}m 0 0 l 10 0{\\p0}Hi {\\b1}there').map(cue => cue.text), ['Hi there']);
  const read = { region: () => undefined, video: (value: unknown) => String(value) }, styled = (more: object) => { const edit = readEdit({ parts: [{ video: 'V1' }], lines: 'song.ass', ...more }, read); return typeof edit !== 'string' && Boolean(edit.styled); };
  assert.deepEqual([styled({}), styled({ captions: 'words' }), styled({ format: 'srt' })], [true, false, false]);
});
test('markers are asked for with a real length, and made only with a number they have', () => {
  assert.deepEqual(asked({ tool: 'see', picture: 'P1', want: 'markers', side: 5, measure: [[0, 0, 1, 1], [0, 2, 1, 1]] }).requests, [{ tool: 'see', video: 'P1', at: 0, want: ['markers'], side: 5, unit: 'cm', measure: [[0, 0, 1, 1]] }]);
  assert.equal(asked({ tool: 'code', name: 'm.png', text: '7', format: 'ArUco4x4' }).edits.length, 1); assert.match(asked({ tool: 'code', name: 'm.png', text: 'seven', format: 'AprilTag36h11' }).refused[0]!, /number/);
});
