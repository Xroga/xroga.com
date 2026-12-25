import assert from 'node:assert/strict';
import test from 'node:test';
import { planEdit, TRANSITIONS, type EditRequest, type SourceFacts } from './edits';
import { flacWriter } from './flac';
import { areasAt, coverable, faceOf, type Found } from './found';
import { mp3Tags, mp3Writer } from './mp3';
import { divided, onlyCopied } from './render';
import { readVideoRequests } from './requests';
import { partedAt, timeLeft } from './store';

const fence = (...requests: object[]) => '```xroga-video\n' + JSON.stringify({ requests }) + '\n```';
const read = (edit: object) => { const { edits, refused } = readVideoRequests(fence({ tool: 'edit', ...edit })); assert.deepEqual(refused, []); return edits[0] as EditRequest; };
const refused = (edit: object) => readVideoRequests(fence({ tool: 'edit', parts: [{ video: 'V1' }], ...edit })).refused[0] ?? 'accepted';
const facts = (over: Partial<SourceFacts> = {}): SourceFacts => ({ duration: 60, width: 1920, height: 1080, fps: 30, hasSound: true, ...over });

test('a sound or a tune can be a whole file, a part, the music or lie at a moment', () => {
  const rain = read({ name: 'sleep', parts: [{ sound: 'rain', seconds: 600 }] });
  assert.deepEqual([rain.format, rain.parts[0]!.video, rain.made.S1], ['m4a', 'S1', { sound: 'rain', seconds: 600 }]);
  assert.equal(planEdit(rain, () => facts({ width: 0, height: 0, fps: 0, duration: 600 })).duration, 600);
  const film = read({ parts: [{ video: 'V1' }], music: { tune: { tempo: 90, tracks: [{ play: 'piano', notes: 'C4 E4 G4' }] }, volume: 0.4 }, sounds: [{ sound: 'whoosh', at: 2.5 }, { video: 'V2', at: 4 }] });
  assert.deepEqual([film.format, film.music!.video, film.sounds.map(one => one.video)], ['mp4', 'S1', ['S2', 'V2']]);
  assert.match(refused({ parts: [{ sound: 'explosions' }] }), /sound must be one of/);
  assert.match(refused({ music: { tune: { tracks: [{ play: 'kazoo', notes: 'C4' }] } } }), /./);
  assert.match(refused({ sounds: [{ at: 3 }] }), /sounds needs/);
});

test('repeats, there and back, and the size asked for are kept exactly', () => {
  const edit = read({ parts: [{ video: 'V1', start: 1, end: 2, boomerang: true, loop: 3 }], resolution: '8k' });
  assert.deepEqual(edit.parts.map(part => Boolean(part.reverse)), [false, true, false, true, false, true]);
  const plan = planEdit(edit, () => facts());
  assert.deepEqual([plan.width, plan.height, plan.duration], [7680, 4320, 6]);
  assert.deepEqual([planEdit(read({ parts: [{ video: 'V1' }], format: 'gif' }), () => facts()).width, planEdit(read({ parts: [{ video: 'V1' }], format: 'gif', size: [1000, 500] }), () => facts()).width], [480, 1000]);
  assert.equal(planEdit(read({ parts: [{ video: 'V1' }] }), () => facts({ width: 7680, height: 4320 })).width, 7680, 'an 8K source stays 8K');
  assert.match(refused({ resolution: 'huge' }), /resolution/);
  for (const style of TRANSITIONS) assert.equal(read({ parts: [{ video: 'V1' }, { video: 'V2' }], transition: style }).transition!.style, style);
});

test('a file is divided into pieces that join up without a gap', () => {
  const edit = read({ name: 'talk', parts: [{ video: 'V1', start: 10, end: 40, speed: 2 }, { video: 'V2', end: 20, reverse: true }], split: 10, text: [{ text: 'late', start: 12, end: 18 }] }), plan = planEdit(edit, () => facts());
  const all = divided(edit, plan);
  assert.deepEqual(all.map(one => one.name), ['talk 1.mp4', 'talk 2.mp4', 'talk 3.mp4', 'talk 4.mp4']);
  assert.deepEqual(all.map(one => one.parts.map(part => [part.video, part.start, part.end])), [[['V1', 10, 30]], [['V1', 30, 40], ['V2', 15, 20]], [['V2', 5, 15]], [['V2', 0, 5]]]);
  assert.deepEqual([all[0]!.texts.length, all[1]!.texts[0]!.start, all[1]!.texts[0]!.end], [0, 2, 8]);
});

test('only an edit that changes nothing in the pictures or sound is taken over as it is', () => {
  assert.ok(onlyCopied(read({ parts: [{ video: 'V1' }], format: 'mov' })));
  assert.ok(onlyCopied(read({ parts: [{ video: 'V1' }], mute: true, tags: { title: 'x' } })));
  assert.ok(!onlyCopied(read({ parts: [{ video: 'V1', start: 3 }] })), 'an exact cut is written anew');
  assert.ok(onlyCopied(read({ parts: [{ video: 'V1', start: 3 }], copy: true })));
  for (const more of [{ shape: '1:1' }, { look: { brightness: 1.2 } }, { sound: { mono: true } }, { sound: { loudness: -14 } }, { grain: 0.3 }, { under: 8 }, { captions: true }, { format: 'gif' }, { format: 'mp3' }]) assert.ok(!onlyCopied(read({ parts: [{ video: 'V1' }], ...more })), JSON.stringify(more));
});

test('a long film is parted everywhere but inside a change', () => {
  const parts = [{ frames: 300, first: true }, { frames: 300, first: true }, { frames: 25, first: true }], cuts = partedAt(parts, 100, 20);
  assert.equal(cuts[0], 0); assert.equal(cuts.at(-1), 625);
  for (const cut of cuts.slice(1, -1)) assert.ok(!(cut >= 300 && cut < 320) && !(cut >= 600 && cut < 620), String(cut));
  assert.ok(cuts.every((cut, i) => !i || cut > cuts[i - 1]!));
  assert.deepEqual(partedAt([{ frames: 90, first: true }], 100), [0, 90]);
  assert.equal(timeLeft(0.01, 60), ''); assert.equal(timeLeft(0.5, 120), ', about 2 min left'); assert.equal(timeLeft(0.1, 3600), ', about 9.0 hours left');
});

test('what is found stays covered when it is missed for a moment', () => {
  const at = (time: number, x?: number): Found => ({ time, areas: x === undefined ? [] : [[x, 0.2, 0.1, 0.1]] }), found = [at(0, 0.1), at(0.25), at(0.5, 0.12), at(0.75, 0.16), at(3, 0.5)];
  assert.equal(areasAt(found, 0.3).length, 1);
  assert.ok(Math.abs(areasAt(found, 0.625)[0]![0] - 0.14) < 1e-9);
  assert.equal(areasAt(found, 1.9).length, 0);
  assert.deepEqual(['faces', 'people', 'cars', 'cell phones', 'knives', 'phones', 'unicorns'].map(coverable), ['face', 'person', 'car', 'cell phone', 'knife', 'phone', undefined]);
  const joint = (name: string, x: number, y: number, sure = 0.9) => ({ name, x, y, sure }), face = faceOf({ region: [0.4, 0.1, 0.2, 0.8], joints: [joint('nose', 0.5, 0.2), joint('left eye', 0.51, 0.18), joint('right eye', 0.49, 0.18), joint('left ear', 0.525, 0.19), joint('right ear', 0.475, 0.19)] }, 16 / 9)!;
  assert.ok(face[0] < 0.475 && face[0] + face[2] > 0.525 && face[1] < 0.18 && face[1] + face[3] > 0.22, JSON.stringify(face));
  assert.ok(faceOf({ region: [0.4, 0.1, 0.2, 0.8], joints: [] }, 16 / 9), 'someone turned away is covered too');
});

/** Reads the written FLAC again, to see that every sample comes back. */
function unpacked(bytes: Uint8Array): number[][] {
  let at = 4, bit = 0;
  for (let last = false; !last;) { last = Boolean(bytes[at]! & 128); at += 4 + (bytes[at + 1]! << 16 | bytes[at + 2]! << 8 | bytes[at + 3]!); }
  bit = at * 8;
  const get = (size: number) => { let value = 0; for (let i = 0; i < size; i += 1, bit += 1) value = value * 2 + (bytes[bit >> 3]! >> 7 - (bit & 7) & 1); return value; }, signed = (size: number) => { const value = get(size); return value >= 2 ** (size - 1) ? value - 2 ** size : value; };
  const out: number[][] = [[], []];
  while (bit + 64 < bytes.length * 8) {
    assert.equal(get(16), 0xfff8);
    const code = get(4), rate = get(4), sides = get(4); assert.equal(rate, 10); get(4);
    const first = get(8); for (let more = first; more & 0x80 && more & 0x40; more <<= 1) get(8);
    const size = code === 12 ? 4096 : get(16) + 1; get(8);
    const both = [0, 1].map(c => {
      const wide = sides === 10 && c ? 17 : 16, kind = get(8) >> 1;
      if (!kind) return Array(size).fill(signed(wide)) as number[];
      const order = kind - 8, samples = Array.from({ length: order }, () => signed(wide)); assert.equal(get(2), 1);
      const groups = get(4);
      for (let g = 0; g < 1 << groups; g += 1) { const own = get(5); for (let i = g ? 0 : order; i < size >> groups; i += 1) { let high = 0; while (!get(1)) high += 1; const value = high * 2 ** own + (own ? get(own) : 0), rest = value & 1 ? -(value + 1) / 2 : value / 2, n = samples.length, p = (k: number) => samples[n - k]!; samples.push(rest + [0, p(1), 2 * p(1) - p(2), 3 * p(1) - 3 * p(2) + p(3), 4 * p(1) - 6 * p(2) + 4 * p(3) - p(4)][order]!); } }
      return samples;
    });
    bit = Math.ceil(bit / 8) * 8; get(16);
    for (let i = 0; i < size; i += 1) if (sides === 10) { const mid = both[0]![i]! * 2 + (both[1]![i]! & 1); out[0]!.push((mid + both[1]![i]!) / 2); out[1]!.push((mid - both[1]![i]!) / 2); } else { out[0]!.push(both[0]![i]!); out[1]!.push(both[1]![i]!); }
  }
  return out;
}
test('FLAC gives every sample back', async () => {
  const count = 9001, sound = [0, 1].map(c => Float32Array.from({ length: count }, (_unused, i) => i > 4096 && i < 8192 ? 0 : 0.6 * Math.sin(i / (17 + c)) + 0.2 * Math.sin(i * i / 900) * c)), writer = flacWriter(), body = [...writer.push(sound.map(one => one.subarray(0, 5000))), ...writer.push(sound.map(one => one.subarray(5000)))], { head, tail } = writer.end({ title: 'Test' });
  const back = unpacked(new Uint8Array(await new Blob([head, ...body, ...tail]).arrayBuffer()));
  assert.equal(back[0]!.length, count);
  sound.forEach((channel, c) => assert.deepEqual(back[c], [...channel].map(value => Math.round(value * 32767))));
});

test('MP3 comes in whole frames of a steady rate, with its tags in front', () => {
  const writer = mp3Writer(128), sound = [0, 1].map(() => Float32Array.from({ length: 48_000 }, (_unused, i) => 0.4 * Math.sin(i / 20))), bytes = [...writer.push(sound), ...writer.end()];
  assert.equal(bytes.length % 384, 0);
  for (let at = 0; at < bytes.length; at += 384) assert.deepEqual(bytes.slice(at, at + 3), [0xff, 0xfb, 0x94]);
  const tags = mp3Tags({ title: 'हैलो', artist: 'A' });
  assert.equal(String.fromCharCode(...tags.slice(0, 3)), 'ID3');
  assert.equal((tags[6]! << 21 | tags[7]! << 14 | tags[8]! << 7 | tags[9]!) + 10, tags.length);
});

test('several voices and facts about a file can be asked for', () => {
  const { edits, requests, refused: no } = readVideoRequests(fence({ tool: 'speak', name: 'talk.mp3', voice: 'M1', language: 'hi', lines: [{ text: 'नमस्ते', start: 1, end: 3 }, { text: 'Hello', voice: 'F2', language: 'en' }] }, { tool: 'info', video: 'v1' }));
  assert.deepEqual(no, []);
  assert.deepEqual(requests, [{ tool: 'info', video: 'V1' }]);
  assert.deepEqual((edits[0] as { lines: unknown }).lines, [{ text: 'नमस्ते', voice: 'M1', language: 'hi', start: 1, end: 3 }, { text: 'Hello', voice: 'F2', language: 'en' }]);
});
