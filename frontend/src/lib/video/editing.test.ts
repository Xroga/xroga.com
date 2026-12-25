import assert from 'node:assert/strict';
import { test } from 'node:test';
import { continueInspection } from './continuation';
import { evenLines, passages, projectCues, toCsv, toSrt, toVtt, wrapped } from './cues';
import { cutOut, outlineOf } from './cutout';
import { landed, planEdit, type EditRequest, type SourceFacts } from './edits';
import { createGif, paletteOf } from './gif';
import { wantsNewMedia, wantsPictureEdit } from './pictures';
import { readVideoRequests } from './requests';
import { describeVideo, speechAnswer } from './evidence';
import { createVideoSession, type VideoEntry } from './session';
import { quietSpans, soften, speechPieces, Tempo } from './sound';
import { transcribeSamples } from './speech';
import { apart } from './workspace';
import { createTracker, lostSpans, placeAt, type Grey } from './track';

const fence = (...requests: object[]) => 'Making it.\n```xroga-video\n' + JSON.stringify({ requests }) + '\n```';
const read = (edit: object): EditRequest => {
  const { edits, refused } = readVideoRequests(fence({ tool: 'edit', ...edit }));
  assert.deepEqual(refused, []);
  return edits[0]!;
};
const facts = (over: Partial<SourceFacts> = {}): SourceFacts => ({ duration: 60, width: 1920, height: 1080, fps: 29.97, hasSound: true, ...over });

test('an edit is read strictly and a bad one is refused with its reason', () => {
  const edit = read({ name: '../../My clip!.exe', parts: [{ video: 'v1', start: '0:05', end: 20 }], shape: '9:16', captions: true, format: '.MP4' });
  assert.equal(edit.name, 'My clip.mp4');
  assert.deepEqual(edit.parts, [{ video: 'V1', speed: 1, start: 5, end: 20 }]);
  const refused = (one: object) => readVideoRequests(fence({ tool: 'edit', ...one })).refused[0] ?? 'accepted';
  assert.match(refused({ parts: [] }), /no part/);
  assert.match(refused({ parts: [{ video: '../etc' }] }), /id of an attached/);
  assert.match(refused({ parts: [{ video: 'V1', start: 9, end: 3 }] }), /ends before/);
  assert.match(refused({ parts: [{ video: 'V1', speed: 200 }] }), /speed/);
  assert.match(refused({ parts: [{ video: 'V1' }], format: 'exe' }), /cannot be made/);
  assert.match(refused({ parts: [{ video: 'V1' }], cutout: true, background: 'transparent' }), /cannot be see-through/);
  assert.match(refused({ parts: [{ video: 'P1' }], background: 'url(x)' }), /background/);
  assert.match(refused({ parts: [{ video: 'V1' }], overlay: [{ picture: 'V2' }] }), /overlay/);
  assert.equal(read({ parts: [{ video: 'P1' }], cutout: true }).format, 'png');
  // A picture that is to last, to sound or to be a film becomes one; alone it stays a picture.
  assert.equal(read({ name: 'ad.mp4', parts: [{ video: 'P1', seconds: 4 }] }).format, 'mp4');
  assert.equal(read({ parts: [{ video: 'P1', seconds: 4 }] }).format, 'mp4');
  assert.equal(read({ name: 'small.webp', parts: [{ video: 'P1' }] }).format, 'webp');
});

test('looks, cards, layers and sound changes are read strictly too', () => {
  const edit = read({ parts: [{ card: ' Hello ', seconds: 2, background: 'url(x)' }, { video: 'V1', reverse: true, move: 'sideways' }, { video: 'V1', start: 4, hold: 2 }], transition: 'fade', turn: -90, look: { brightness: 99, warmth: 0.5, filter: 'drop-shadow' }, key: { color: '#00B140' }, music: { style: 'calm' }, with: [{ video: 'V2', place: [0.7, 0.7, 0.3, 0.3] }], captions: 'words', mark: { line: [0, 0, 1, 7] } });
  assert.deepEqual([edit.parts[0]!.card, edit.parts[1]!.reverse, edit.parts[1]!.move, edit.turn, edit.look!.brightness, edit.look!.filter, edit.key!.colour, edit.words, edit.mark], [{ text: 'Hello', background: '#101828', color: '#ffffff' }, true, undefined, 270, 1, undefined, [0, 177, 64], true, {}]);
  const plan = planEdit(edit, () => facts());
  assert.deepEqual(plan.parts.map(part => [part.frames, part.first]), [[60, true], [1800, true], [60, true]]);
  assert.deepEqual([plan.width, plan.height], [1080, 1920]);
  const words = planEdit(read({ shape: '9:16', parts: [{ card: 'Only words' }] }), () => undefined);
  assert.deepEqual([words.width, words.height, words.duration], [1080, 1920, 3]);
  const refused = (one: object) => readVideoRequests(fence({ tool: 'edit', parts: [{ video: 'V1' }], ...one })).refused[0] ?? 'accepted';
  assert.match(refused({ key: { color: 'green' } }), /colour to take out/);
  assert.match(refused({ transition: 'explode' }), /transition/);
  assert.match(refused({ erase: [{ region: [0, 0, 0.1, 0.1] }] }), /hide covers/);
  assert.match(refused({ panorama: true, format: 'jpg' }), /overlapping/);
  assert.match(refused({ turn: 45 }), /turn/);
  assert.match(refused({ parts: [{ video: 'V1', hold: 3 }] }), /held moment/);
});

test('an edit for each part becomes one file each, and movement can be asked about', () => {
  const many = apart(read({ name: 'shoe', each: true, format: 'png', cutout: true, parts: [{ video: 'P1' }, { video: 'P2' }] }));
  assert.deepEqual(many.map(one => [one.name, one.parts.map(part => part.video)]), [['shoe 1.png', ['P1']], ['shoe 2.png', ['P2']]]);
  assert.deepEqual(readVideoRequests(fence({ tool: 'watch', video: 'v1', line: [0.5, 0, 0.5, 1], end: '0:30' })).requests, [{ tool: 'watch', video: 'V1', end: 30, line: [0.5, 0, 0.5, 1] }]);
  assert.equal(toCsv([{ start: 0, end: 1, text: '=1+1 "x"' }]).split('\r\n')[1], '0.00,1.00,"\'=1+1 ""x"""');
});

test('something made from nothing is told from an app about videos', () => {
  for (const yes of ['make a 10 second intro video for my bakery', 'Create a birthday GIF', 'make a trailer for my game', 'compose calm background music', 'दुकान के लिए वीडियो बना दो', 'meri dukaan ke liye video bana do']) assert.equal(wantsNewMedia(yes), true, yes);
  for (const no of ['build a video editor app', 'make a website with a video background', 'what is a video codec', 'create a React component for a clip', 'how to make a video', 'make a video game', 'create a video gallery']) assert.equal(wantsNewMedia(no), false, no);
});

test('many short parts add up exactly, whatever their rounding', () => {
  const parts = Array.from({ length: 100 }, (_unused, i) => ({ video: 'V1', start: i / 2, end: i / 2 + 0.1111 }));
  const plan = planEdit(read({ parts }), () => facts());
  assert.equal(plan.fps, 30);
  assert.ok(Math.abs(plan.duration - 11.11) < 1 / 30, String(plan.duration));
  plan.parts.reduce((at, part) => { assert.equal(Math.round(part.at * 30), at); return at + part.frames; }, 0);
});

test('size follows the wanted shape without inventing pixels, and is always even', () => {
  const plan = (edit: object, over = {}) => { const { width, height } = planEdit(read({ parts: [{ video: 'V1' }], ...edit }), () => facts(over)); return [width, height]; };
  assert.deepEqual(plan({ shape: '9:16' }), [608, 1080]);
  assert.deepEqual(plan({ shape: '1:1', fit: 'pad' }), [1920, 1920]);
  assert.deepEqual(plan({ size: [1080, 1920] }), [1080, 1920]);
  assert.deepEqual(plan({}, { width: 853, height: 479 }).map(side => side % 2), [0, 0]);
  assert.equal(Math.max(...plan({ format: 'gif' })), 480);
  assert.throws(() => planEdit(read({ parts: [{ video: 'V1', start: 70 }] }), () => facts()), /only 60\.0 seconds/);
  assert.throws(() => planEdit(read({ parts: [{ video: 'V4' }] }), () => undefined), /not available/);
  // A covered area lands on the same thing after cropping.
  assert.deepEqual(landed([0.5, 0.5, 0.1, 0.1], [0, 0, 1, 1], { width: 1000, height: 1000 }, { width: 500, height: 1000 }, 'crop'), { x: 250, y: 500, width: 100, height: 100 });
});

test('captions stay with their words through cuts and speed changes', () => {
  const cues = [{ start: 1, end: 2, text: 'cut away' }, { start: 9.5, end: 11.5, text: 'kept' }, { start: 20, end: 24, text: 'fast' }];
  const placed = planEdit(read({ parts: [{ video: 'V1', start: 10, end: 12 }, { video: 'V1', start: 20, end: 24, speed: 2 }] }), () => facts()).parts;
  assert.deepEqual(projectCues(cues, placed, 'V1').map(cue => [cue.text, +cue.start.toFixed(2), +cue.end.toFixed(2)]), [['kept', 0, 1.5], ['fast', 2, 4]]);
  assert.deepEqual(projectCues(cues, placed, 'V2'), []);
  assert.match(toSrt([{ start: 59.9996, end: 3661.5, text: 'a --> b' }]), /00:01:00,000 --> 01:01:01,500\r\na -> b/);
  assert.match(toVtt([{ start: 0, end: 1, text: '<b>&' }]), /&lt;b>&amp;/);
  assert.deepEqual(wrapped('one two, three', 8, line => line.length), ['one two,', 'three']);
  assert.ok(wrapped('这是一个没有空格的很长的句子需要换行', 6, line => line.length).length > 1);
  assert.equal(passages([{ start: 0, end: 2, text: 'a' }, { start: 2, end: 4, text: 'b' }, { start: 30, end: 31, text: 'c' }]).length, 2);
  const even = evenLines([{ start: 0, end: 60, text: 'First sentence here. Second one is somewhat longer than the first.' }]);
  assert.equal(even.estimated, true);
  assert.equal(even.lines.at(-1)!.end, 60);
  assert.equal(even.lines.map(line => line.text).join(' '), 'First sentence here. Second one is somewhat longer than the first.');
});

const tone = (seconds: number, rate: number, hz = 220) => Float32Array.from({ length: seconds * rate }, (_unused, i) => 0.4 * Math.sin(2 * Math.PI * hz * i / rate));
test('pauses are found, music without pauses is left alone, and speech is cut where it is quiet', () => {
  const rate = 8000, samples = tone(20, rate);
  samples.fill(0, 5 * rate, 8 * rate);
  const [span, ...others] = quietSpans(samples, rate);
  assert.equal(others.length, 0);
  assert.ok(Math.abs(span!.start - 5.15) < 0.05 && Math.abs(span!.end - 7.85) < 0.05, JSON.stringify(span));
  assert.deepEqual(quietSpans(tone(5, rate), rate), []);
  assert.deepEqual(quietSpans(new Float32Array(rate * 5), rate), []);
  const pieces = speechPieces(samples, rate, 9);
  assert.ok(pieces[0]!.to > 5 * rate && pieces[0]!.to < 8 * rate, String(pieces[0]!.to / rate));
  assert.equal(pieces.reduce((at, piece) => { assert.equal(piece.from, at); assert.ok(piece.to - piece.from <= 9 * rate); return piece.to; }, 0), samples.length);
});

test('a changed speed keeps the pitch and the length, and loud mixes never clip flat', () => {
  const rate = 16_000, source = tone(4, rate);
  for (const speed of [0.5, 1.5, 3]) {
    const tempo = new Tempo(speed, rate, 1), out: number[] = [];
    for (let at = 0; at < source.length; at += 7000) out.push(...tempo.push([source.subarray(at, at + 7000)], at + 7000 >= source.length)[0]!);
    assert.ok(Math.abs(out.length / rate - 4 / speed) < 0.06, `${speed}: ${out.length / rate}`);
    let rises = 0;
    const from = 2000, to = out.length - 2000;
    for (let i = from; i < to; i += 1) if (out[i - 1]! <= 0 && out[i]! > 0) rises += 1;
    assert.ok(Math.abs(rises / ((to - from) / rate) - 220) < 5, `${speed}: ${rises / ((to - from) / rate)} Hz`);
  }
  const loud = Float32Array.from([0.5, 1.5, -3]);
  soften(loud);
  assert.equal(loud[0], 0.5);
  assert.ok(Math.max(...loud.map(Math.abs)) < 1);
});

function scene(x: number, y: number, shown = true): Grey {
  const width = 240, height = 160, data = new Float32Array(width * height);
  for (let v = 0; v < height; v += 1) for (let u = 0; u < width; u += 1) {
    const a = u - x, b = v - y, inside = shown && a >= 0 && b >= 0 && a < 40 && b < 40;
    data[v * width + u] = inside ? 128 + 100 * Math.sin(a * 0.5) * Math.cos(b * 0.37 + a * 0.1) : 90 + 25 * Math.sin(u * 0.11 + v * 0.07) * Math.sin(v * 0.13);
  }
  return { width, height, data };
}
test('an area is followed, said to be lost when hidden, and found again', () => {
  const at = (i: number) => [20 + i * 3.5, 40 + 8 * Math.sin(i / 4)] as const;
  const tracker = createTracker(scene(...at(0)), [20 / 240, 40 / 160, 40 / 240, 40 / 160]);
  const path = Array.from({ length: 40 }, (_unused, k) => { const i = k + 1; return tracker.next(scene(...at(i), i < 15 || i > 20), i / 10); });
  for (const one of path.filter(item => item.found)) {
    const [x, y] = at(Math.round(one.time * 10));
    assert.ok(Math.hypot(one.region[0] * 240 - x, one.region[1] * 160 - y) < 4, `${one.time}: ${one.region[0] * 240} for ${x}`);
  }
  assert.equal(path.at(-1)!.found, true);
  const [lost, ...more] = lostSpans(path);
  assert.equal(more.length, 0);
  assert.ok(lost!.start >= 1.4 && lost!.start <= 1.7 && lost!.end >= 2 && lost!.end <= 2.4, JSON.stringify(lost));
  assert.deepEqual(placeAt([{ time: 0, region: [0, 0, 1, 1], found: true }, { time: 1, region: [0.5, 0, 1, 1], found: true }], 0.5), [0.25, 0, 1, 1]);
  assert.equal(placeAt([], 1), undefined);
});

/** A plain GIF reader, written from the format's description, to check the writer against. */
function readGif(bytes: Uint8Array) {
  const width = bytes[6]! | bytes[7]! << 8, height = bytes[8]! | bytes[9]! << 8, palette = bytes.subarray(13, 13 + 768), screen = new Uint8Array(width * height), frames: Uint8Array[] = [];
  let at = 13 + 768, wait = 0, clear = -1;
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) { if (bytes[at + 1] === 0xf9) { wait += bytes[at + 4]! | bytes[at + 5]! << 8; clear = bytes[at + 6]!; } at += 2; while (bytes[at]) at += bytes[at]! + 1; at += 1; continue; }
    const [x, y, w, h] = [1, 3, 5, 7].map(k => bytes[at + k]! | bytes[at + k + 1]! << 8) as [number, number, number, number];
    at += 11;
    const data: number[] = [];
    while (bytes[at]) { data.push(...bytes.subarray(at + 1, at + 1 + bytes[at]!)); at += bytes[at]! + 1; }
    at += 1;
    const out: number[] = []; let table: number[][] = [], size = 9, bit = 0, last: number[] | undefined;
    for (;;) {
      let code = 0;
      for (let k = 0; k < size; k += 1, bit += 1) code |= (data[bit >> 3]! >> (bit & 7) & 1) << k;
      if (code === 257) break;
      if (code === 256) { table = Array.from({ length: 258 }, (_unused, k) => [k]); size = 9; last = undefined; continue; }
      const run = table[code] ?? [...last!, last![0]!];
      out.push(...run);
      if (last && table.length < 4096) { table.push([...last, run[0]!]); if (table.length === 1 << size && size < 12) size += 1; }
      last = run;
    }
    assert.equal(out.length, w * h);
    out.forEach((value, k) => { if (value !== clear) screen[(y + Math.floor(k / w)) * width + x + k % w] = value; });
    frames.push(Uint8Array.from(screen));
  }
  return { width, height, palette, frames, wait };
}
test('a written GIF reads back with the right size, colours and length', async () => {
  const width = 90, height = 70, picture = (i: number) => {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rgba.set(x >= i * 10 && x < i * 10 + 20 ? [230, 30, 30, 255] : [(x * 2) & 255, (y * 3) & 255, (x * y) & 127, 255], (y * width + x) * 4);
    return rgba;
  };
  const pictures = [0, 1, 2, 2, 3, 4, 5].map(picture), gif = createGif(width, height, paletteOf(pictures), 12);
  pictures.forEach(one => gif.add(one));
  const back = readGif(new Uint8Array(await gif.finish().arrayBuffer()));
  assert.deepEqual([back.width, back.height, back.frames.length], [width, height, pictures.length]);
  assert.equal(back.wait, Math.round(700 / 12));
  back.frames.forEach((frame, k) => {
    let off = 0;
    for (let i = 0; i < frame.length; i += 1) for (let c = 0; c < 3; c += 1) off += Math.abs(back.palette[frame[i]! * 3 + c]! - pictures[k]![i * 4 + c]!);
    assert.ok(off / (frame.length * 3) < 12, `picture ${k} is off by ${off / (frame.length * 3)}`);
  });
});

function photo(back: (x: number, y: number) => number[], front: number[]) {
  const width = 160, height = 120, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([...(Math.hypot(x - 80, y - 60) < 35 ? front : back(x, y)), 255], (y * width + x) * 4);
  return { width, height, data };
}
test('a subject is separated from its background, and one that cannot be is not trusted', () => {
  const clear = photo((x, y) => [200 - x / 8, 210 - y / 8, 220], [160, 50, 40]), { alpha, sure } = cutOut(clear, clear, [0.2, 0.15, 0.6, 0.7]);
  assert.ok(sure > 0.7, String(sure));
  assert.ok(alpha[60 * 160 + 80]! > 250 && alpha[5 * 160 + 5] === 0 && alpha[60 * 160 + 35] === 0);
  const same = photo(() => [160, 50, 40], [160, 50, 40]);
  assert.equal(cutOut(same, same).sure, 0);
  const lines = outlineOf(clear);
  let dark = 0;
  for (let i = 0; i < lines.length; i += 4) if (lines[i]! < 128) dark += 1;
  assert.ok(dark > 100 && dark < 900, String(dark));
});

test('a finished file ends the answer without another call; a refused one is explained by the assistant', async () => {
  const wants = { response: fence({ tool: 'edit', parts: [{ video: 'V1', start: 0, end: 5 }], name: 'short' }) };
  let asked = 0;
  const ok = await continueInspection(wants, { look: async () => { throw new Error('nothing to look at'); }, make: async edits => ({ files: edits.map(edit => ({ name: edit.name })), failed: [] }), ask: async () => { asked += 1; return wants; } });
  assert.equal(asked, 0);
  assert.equal(ok.response, 'Making it.');
  assert.deepEqual(ok.madeFiles, [{ name: 'short.mp4' }]);
  const notes: string[] = [];
  const failed = await continueInspection(wants, { look: async () => ({ attachments: [], notes: [] }), make: async () => ({ files: [], failed: ['short.mp4: V1 is only 3.0 seconds long.'] }), ask: async ({ note }) => { notes.push(note); return { response: 'V1 is too short for that.' }; } });
  assert.match(notes[0]!, /Not made: short\.mp4: V1 is only 3\.0 seconds long/);
  assert.equal(failed.madeFiles, undefined);
  assert.equal(failed.response, 'V1 is too short for that.');
  // An assistant that never corrects itself still ends, and the reason is what the person reads.
  const stuck = await continueInspection(wants, { look: async () => ({ attachments: [], notes: [] }), make: async () => ({ files: [], failed: ['short.mp4: no.'] }), ask: async () => wants });
  assert.match(stuck.response!, /Not made: short\.mp4: no\./);
});

test('a made file gets its own id and is not read until it is asked about', async () => {
  let reads = 0;
  const session = createVideoSession(async () => { reads += 1; return { duration: 1 } as never; });
  const id = session.keep(new File(['x'], 'made.mp4', { type: 'video/mp4' }));
  assert.equal(reads, 0);
  session.retry(id);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(reads, 1);
  assert.equal(session.find(id)?.status, 'ready');
});

test('line times from the speech service are kept, and a busy service is asked again', async () => {
  const samples = tone(4, 22_050);
  let calls = 0;
  const { segments, note } = await transcribeSamples(samples, async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error('busy'), { data: { code: 'VOICE_BUSY' } });
    return { text: 'one two', lines: [{ start: 0.5, end: 1, text: 'one' }, { start: 2, end: 9, text: 'two' }] };
  });
  assert.equal(note, undefined);
  assert.deepEqual(segments, [{ start: 0.5, end: 1, text: 'one' }, { start: 2, end: 4, text: 'two' }]);
});

test('editing instructions travel only with a request to change a picture', () => {
  for (const yes of ['remove the background', 'Crop this to a square', 'इसका बैकग्राउंड हटाओ', 'اس کا بیک گراؤنڈ ہٹا دو', 'make it 1080x1080', 'convert to webp']) assert.equal(wantsPictureEdit(yes), true, yes);
  for (const no of ['What is in this picture?', 'Explain the error', 'यह क्या है?']) assert.equal(wantsPictureEdit(no), false, no);
});

test('speech that could not be read is never described as silence', () => {
  const entry = { id: 'V1', file: new File(['x'], 'a.mp3', { type: 'audio/mpeg' }), status: 'ready', index: { duration: 5, width: 0, motion: [] }, speech: { segments: [], note: 'Sign in to read speech.' } } as unknown as VideoEntry;
  assert.match(describeVideo(entry), /sound recording without pictures[\s\S]*Sign in to read speech/);
  assert.doesNotMatch(describeVideo(entry) + speechAnswer(entry), /No speech was heard|Nothing matching/);
  assert.match(describeVideo({ ...entry, speech: { segments: [] } }), /No speech was heard/);
});
