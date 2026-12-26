import assert from 'node:assert/strict';
import test from 'node:test';
import { awebpWriter, insideWebp } from './awebp';
import { readEdit, type EditRequest } from './edits';
import { calmed, refined } from './matting';
import { oneMoment } from './pixels';
import { runMediaTool } from './mediaWorker';
import { readVideoRequests, type Region } from './requests';
import { keepText, noteOn, parseCube, parseCues, tabled } from './texts';
import { areaCount, createWatch, emptyScene, lineCount, readPlaces, speeds, tintsOf, watchFacts, watchTable } from './watch';

const region = (value: unknown) => Array.isArray(value) && value.length === 4 ? value as unknown as Region : undefined, read = { region, video: (value: unknown) => typeof value === 'string' && /^[VP]\d+$/.test(value) ? value : undefined };
const edit = (item: Record<string, unknown>) => readEdit(item, read) as EditRequest;
const cube = (size: number, turn: (r: number, g: number, b: number) => number[]) => { const rows = [`TITLE "x"`, '# note', `LUT_3D_SIZE ${size}`]; for (let b = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1) rows.push(turn(r / (size - 1), g / (size - 1), b / (size - 1)).map(value => value.toFixed(6)).join(' ')); return rows.join('\r\n'); };

test('a colour table changes colours as it says, between its steps too, and only by the amount asked', () => {
  const points = () => new Uint8ClampedArray([10, 100, 200, 255, 77, 33, 240, 9, 255, 0, 128, 255]);
  const same = points(); tabled(same, parseCube(cube(17, (r, g, b) => [r, g, b]))); same.forEach((value, i) => assert.ok(Math.abs(value - points()[i]!) <= 1));
  const swapped = points(); tabled(swapped, parseCube(cube(9, (r, g, b) => [b, r, g]))); assert.deepEqual([...swapped.slice(0, 4)], [200, 10, 100, 255]);
  const half = points(); tabled(half, parseCube(cube(5, () => [1, 1, 1])), 0.5); assert.deepEqual([...half.slice(0, 4)], [132, 178, 228, 255]);
  const line = points(); tabled(line, parseCube('LUT_1D_SIZE 2\n1 1 1\n0 0 0')); assert.deepEqual([...line.slice(0, 3)], [245, 155, 55]);
  const wide = parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n' + '0 0 0\n1 1 1\n'.repeat(4)); assert.deepEqual(wide.high, [2, 2, 2]);
  for (const broken of ['', 'LUT_3D_SIZE 3\n0 0 0', 'LUT_3D_SIZE 900', 'LUT_3D_SIZE 2\n' + '0 x 0\n'.repeat(8)]) assert.throws(() => parseCube(broken));
});

test('an attached colour table or subtitle file is used by its name, and a missing one is said', () => {
  const asked = { parts: [{ video: 'V1' }], look: { lut: 'Film Look.cube', lutAmount: 0.7 } };
  assert.match(String(readEdit(asked, read)), /not attached/);
  keepText('Film Look.CUBE', cube(3, (r, g, b) => [r, g, b]));
  assert.equal(edit(asked).more.lut?.amount, 0.7);
  const print = edit(asked).more.lut!.print; keepText('Film Look.cube', cube(3, (r, g, b) => [b, g, r])); assert.notEqual(edit(asked).more.lut!.print, print);
  keepText('a.srt', '1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hallo</i>\r\nWelt\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n你好\r\n');
  assert.deepEqual(edit({ parts: [{ video: 'V1' }], lines: 'a.srt' }).lines, [{ start: 1, end: 2.5, text: 'Hallo Welt' }, { start: 3, end: 4, text: '你好' }]);
  assert.match(String(readEdit({ parts: [{ video: 'V1' }], lines: 'b.srt' }, read)), /not attached/);
  assert.match(noteOn('a.srt', 'WEBVTT\n\n00:01.000 --> 00:02.000 line:0\nHi'), /1 lines up to 2\.0 seconds/);
  assert.match(noteOn('x.cube', 'nothing'), /cannot be used/);
});
test('the three kinds of subtitles are read, with commas in the words', () => {
  assert.deepEqual(parseCues('[Script Info]\n[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:01.50,0:00:03.00,Main,{\\an8}Yes, of course\\Nnow'), [{ start: 1.5, end: 3, text: 'Yes, of course now' }]);
  assert.deepEqual(parseCues('\uFEFFWEBVTT\n\nNOTE x\n\nid\n01:00:00.000 --> 01:00:01.000 align:start\nEnd &amp; out'), [{ start: 3600, end: 3601, text: 'End & out' }]);
});

test('several areas and lines are counted in one pass, each under its own name', () => {
  const W = 160, H = 90, frame = (time: number) => { const data = new Float32Array(W * H).fill(90); const block = (x: number, y: number) => { for (let v = y; v < y + 12; v += 1) for (let u = Math.round(x); u < Math.round(x) + 12; u += 1) if (u >= 0 && u < W) data[v * W + u] = 220; }; if (time < 6) block(4 + time * 24, 14); if (time > 2 && time < 9) block(150 - (time - 2) * 20, 62); return { data, width: W, height: H }; };
  const times = Array.from({ length: 100 }, (_unused, i) => i / 10), ask = readPlaces({ areas: [{ name: 'Top, left', region: [0, 0, 0.5, 0.5] }, { name: 'Bottom', region: [0, 0.5, 1, 0.5] }, { name: 'Empty', region: [0, 0.4, 0.1, 0.05] }], lines: [{ name: 'Middle', line: [0.5, 0, 0.5, 1] }] }, region);
  assert.ok(typeof ask !== 'string');
  const watch = createWatch(emptyScene(times.map(frame)), W, H, ask); times.forEach(time => watch.see(frame(time), time));
  const found = { ...watch.end(), seconds: 10 }, facts = watchFacts(found, ask).join('\n');
  assert.equal(found.movers.length, 2);
  assert.deepEqual(lineCount(found.movers, [0.5, 0, 0.5, 1]).map(one => one.way).sort(), ['left', 'right']);
  const left = areaCount(found.movers, [0, 0, 0.5, 0.5]); assert.equal(left.stays.length, 1); assert.ok(Math.abs(left.stays[0]!.seconds - 2.9) < 0.4, String(left.stays[0]!.seconds));
  assert.match(facts, /Line "Middle": 2 crossed/); assert.match(facts, /Area "Bottom": 1 came in/); assert.match(facts, /Area "Empty": nothing/); assert.match(facts, /parked/);
  const [head, ...rows] = watchTable(found, ask).trim().split('\r\n'); assert.ok(rows.every(row => row.split(',').length === head!.split(',').length)); assert.match(head!, /Top left: came in at/);
  assert.match(watchTable(found, { areas: [{ name: '=1+1', region: [0, 0, 1, 1] }] }), /'=1\+1:/);
});
test('places are read strictly, for watching and for marking', () => {
  assert.match(String(readPlaces({ areas: [{ name: 'x' }] }, region)), /needs its place/);
  assert.match(String(readPlaces({ areas: Array.from({ length: 25 }, () => ({ region: [0, 0, 1, 1] })) }, region)), /up to 24/);
  const same = readPlaces({ areas: [{ name: 'A', region: [0, 0, 1, 1] }, { name: 'A', region: [0, 0, 1, 1] }] }, region); assert.ok(typeof same !== 'string' && new Set(same.areas!.map(one => one.name)).size === 2);
  const { requests } = readVideoRequests('```xroga-video\n{"requests":[{"tool":"watch","video":"V1","areas":[{"name":"Till","region":[0,0,0.5,1]}]}]}\n```');
  assert.deepEqual((requests[0] as { areas?: unknown }).areas, [{ name: 'Till', region: [0, 0, 0.5, 1] }]);
  assert.equal(edit({ parts: [{ video: 'V1' }], mark: { lines: [{ line: [0, 0, 1, 1] }] } }).mark!.lines![0]!.name, 'line 1');
});

test('a background is taken out of moving video, and see-through is refused where a format cannot carry it', () => {
  assert.deepEqual(edit({ parts: [{ video: 'V1' }], cutout: true, background: '#00FF00' }).cutout, {});
  assert.equal(edit({ parts: [{ video: 'V1' }], cutout: true, background: 'transparent', format: 'awebp', name: 'me.awebp' }).name, 'me.awebp');
  assert.match(String(readEdit({ parts: [{ video: 'V1' }], cutout: true, background: 'transparent', format: 'mp4' }, read)), /webm, apng and awebp/);
  assert.match(String(readEdit({ parts: [{ video: 'V1' }], cutout: { region: [0, 0, 1, 1] } }, read)), /leave region out/);
  assert.match(String(readEdit({ parts: [{ video: 'V1' }], cutout: true, format: 'mp3' }, read)), /not from sound/);
});
test('a rough cut-out follows the fine edge of the full picture and does not flicker', () => {
  const W = 256, H = 64, w = 32, h = 8, bright = (x: number) => x < 131 ? 220 : 30, picture = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }, small = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }, rough = new Float32Array(w * h);
  for (let i = 0; i < W * H; i += 1) picture.data.fill(bright(i % W), i * 4, i * 4 + 3);
  for (let i = 0; i < w * h; i += 1) { small.data.fill(bright((i % w) * 8 + 4), i * 4, i * 4 + 3); rough[i] = i % w < 15 ? 255 : i % w < 18 ? 128 : 0; }
  const alpha = refined(picture, small, rough), at = (x: number) => alpha[30 * W + x]!;
  assert.equal(at(20), 255); assert.equal(at(240), 0); assert.ok(at(128) - at(134) > 60, `${at(128)} ${at(134)}`);
  const calm = calmed(Float32Array.of(110, 255), Float32Array.of(100, 0)); assert.ok(calm[0]! < 106); assert.equal(calm[1], 255);
});

test('a moving webp has the parts of the format, its see-through mark and joined still moments', () => {
  const still = (body: number[], name = 'VP8L') => { const size = body.length, bytes = [...'RIFF'].map(l => l.charCodeAt(0)).concat([4 + 8 + size + size % 2, 0, 0, 0], [...`WEBP${name}`].map(l => l.charCodeAt(0)), [size, 0, 0, 0], body, size % 2 ? [0] : []); return Uint8Array.from(bytes); };
  assert.equal(insideWebp(still([1, 2, 3])).body.length, 12); assert.throws(() => insideWebp(new Uint8Array(40)));
  const writer = awebpWriter(300, 200, 10); writer.add(still([1, 2, 3])); writer.add(still([1, 2, 3])); writer.add(still([9, 9]));
  return writer.end().arrayBuffer().then(buffer => { const bytes = new Uint8Array(buffer), view = new DataView(buffer), text = Buffer.from(bytes).toString('latin1'); assert.equal(view.getUint32(4, true), bytes.length - 8); assert.equal(bytes[20], 0x12); assert.equal(text.split('ANMF').length - 1, 2); const first = text.indexOf('ANMF'); assert.equal(view.getUint16(first + 8 + 12, true), 200); });
});
test('the computer agent can hand in a colour table', async () => {
  const seen: unknown[] = [], file = new File([cube(2, (r, g, b) => [r, g, b])], 'agent.cube');
  const { takenIn } = await import('./texts'); await takenIn(file);
  const answer = await runMediaTool({ requests: [{ tool: 'edit', parts: [{ video: 'V1' }], look: { lut: 'agent.cube' } }] }, {}, new AbortController().signal, { add: async () => [], look: async () => ({ notes: [], files: [] }), make: async edits => { seen.push(...edits); return { files: [], failed: [] }; }, fileOf: () => undefined });
  assert.equal(answer.ok !== undefined, true); assert.equal((seen[0] as EditRequest).more.lut?.name, 'agent.cube');
});
test('a known length turns movement into speed, and a wrong one is refused', () => {
  // 0.1 of a 200-wide picture a second, where 0.5 of the width is 10 m: 2 m a second.
  const path = Array.from({ length: 40 }, (_unused, i) => ({ time: i / 10, box: [0.1 + i * 0.01, 0.4, 0.1, 0.2] as Region })), movers = [{ id: 1, from: 0, to: 4, path }], scale = { line: [0, 0.5, 0.5, 0.5] as [number, number, number, number], metres: 10 };
  const one = speeds({ movers, width: 200, height: 100 }, scale).get(1)!; assert.ok(Math.abs(one.usual - 7.2) < 0.05, String(one.usual)); assert.ok(Math.abs(one.top - 7.2) < 0.05);
  assert.match(String(readPlaces({ scale: { line: [0, 0, 0, 0], metres: 3 } }, region)), /how many metres/);
  assert.equal((readPlaces({ scale: { line: [0, 0, 1, 0], meters: 3 } }, region) as { scale?: { metres: number } }).scale?.metres, 3);
});
test('comb lines go, and a calm or finely drawn picture stays as it is', () => {
  const W = 40, H = 20, make = (value: (x: number, y: number) => number) => { const data = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) data.fill(value(x, y), (y * W + x) * 4, (y * W + x) * 4 + 3); return { data, width: W, height: H }; };
  const moving = make((x, y) => x >= (y % 2 ? 24 : 12) ? 220 : 20); oneMoment(moving); for (let y = 2; y < H - 2; y += 1) assert.equal(moving.data[(y * W + 18) * 4], 220);
  const calm = make((x, y) => x * 4 + y * 3), before = calm.data.slice(); oneMoment(calm); assert.deepEqual(calm.data, before);
  assert.equal(edit({ parts: [{ video: 'V1' }], deinterlace: true }).deinterlace, true);
});
test('a thing as bright as the ground behind it is seen by its colour', () => {
  const W = 80, H = 40, frame = (time: number) => { const data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i += 1) { const x = i % W, y = (i - x) / W, on = x >= time * 10 && x < time * 10 + 9 && y > 15 && y < 24; data.set(on ? [225, 60, 90, 255] : [112, 113, 114, 255], i * 4); } return data; };
  const grey = (data: ArrayLike<number>) => ({ data: Float32Array.from({ length: W * H }, (_unused, i) => 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!), width: W, height: H }), times = Array.from({ length: 60 }, (_unused, i) => i / 10), all = times.map(frame);
  const count = (colour: boolean) => { const tints = all.map(tintsOf), watch = createWatch(emptyScene(all.map(grey)), W, H, {}, colour ? [0, 1].map(c => emptyScene(tints.map(one => ({ data: one[c]!, width: W, height: H })))) : []); times.forEach((time, i) => watch.see(grey(all[i]!), time, colour ? tints[i] : [])); return watch.end().movers.length; };
  assert.equal(count(true), 1); assert.equal(count(false), 0);
});
test('an attached subtitle file is written in another format without any video', async () => {
  const { makeFile } = await import('./render'); keepText('film.ass', '[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,One, two');
  const asked = edit({ tool: 'edit', name: 'film.vtt', format: 'vtt', lines: 'film.ass' }), made = await makeFile(asked, { fileOf: () => undefined } as never);
  assert.equal(made.file.name, 'film.vtt'); assert.match(await made.file.text(), /^WEBVTT[\s\S]*00:00:01\.000 --> 00:00:02\.000\nOne, two/);
  assert.match(String(readEdit({ format: 'vtt', lines: 'gone.ass' }, read)), /names no part|not attached/);
});
test('a moving webp stays moving when it is put into an app', async () => {
  const { moves } = await import('@/lib/browserBuilder/assetMaker'), still = (last: number) => Uint8Array.from([...'RIFF'].map(l => l.charCodeAt(0)).concat([14, 0, 0, 0], [...'WEBPVP8L'].map(l => l.charCodeAt(0)), [2, 0, 0, 0, 1, last]));
  const writer = awebpWriter(8, 8, 5); writer.add(still(1)); writer.add(still(2));
  assert.equal(await moves(new File([writer.end()], 'a.webp', { type: 'image/webp' })), true); assert.equal(await moves(new File([still(1)], 'b.webp', { type: 'image/webp' })), false);
});
