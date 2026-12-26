import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { readVideoRequests } from '@/lib/video/requests';
import { followUp, readDesign, readDesignRequest, type DesignRequest, type RawDesign } from './design';
import { pngWriter } from './png';

const made = (item: Record<string, unknown>) => { const read = readDesignRequest(item); assert.notEqual(typeof read, 'string', String(read)); return read as DesignRequest; };
const poster = { tool: 'design', name: 'poster.png', size: [1080, 1350], layers: [{ id: 'sky', type: 'rect', x: 0, y: 0, w: 1080, h: 1350, fill: '#112233' }, { id: 'title', type: 'text', text: 'Hello', x: 100, y: 100, w: 880, h: 200, size: 120, color: '#ffffff' }, { id: 'code', type: 'qr', text: 'https://example.com', x: 800, y: 1100, w: 200, h: 200 }] };

test('a change touches the named layer and leaves every other one exactly as it was', () => {
  const before = made(poster).raw, change = made({ tool: 'design', from: 'D1', change: [{ id: 'title', text: 'Bye' }, { id: 'sun', type: 'ellipse', x: 1, y: 1, w: 50, h: 50, fill: '#ffcc00', below: 'title' }] }), after = followUp(before, change) as RawDesign;
  assert.deepEqual(after.layers.map(layer => layer.id), ['sky', 'sun', 'title', 'code']);
  assert.deepEqual(after.layers[0], before.layers[0]); assert.deepEqual(after.layers[3], before.layers[2]);
  assert.deepEqual(after.layers[2], { ...before.layers[1], text: 'Bye' });
  assert.match(String(followUp(before, made({ tool: 'design', from: 'D1', change: [{ id: 'nothing', remove: true }] }))), /no layer "nothing"/);
});
test('another page shape keeps words and codes in proportion and fills the page behind them', () => {
  const after = readDesign(followUp(made(poster).raw, made({ tool: 'design', from: 'D1', size: [1920, 1080] })) as RawDesign);
  assert.ok(typeof after !== 'string');
  const [sky, title, code] = after.layers;
  assert.deepEqual([sky!.x, sky!.y, sky!.w, sky!.h], [0, 0, 1920, 1080]);
  assert.ok(Math.abs(code!.w - code!.h) < 0.01); assert.ok(title!.x >= 0 && title!.x + title!.w <= 1920);
});
test('named sizes are met, and what cannot be made is refused with the reason', () => {
  const size = (item: Record<string, unknown>) => { const read = readDesign(made({ ...poster, ...item }).raw); assert.ok(typeof read !== 'string'); return read.size.map(side => Math.round(side * read.scale)); };
  assert.deepEqual(size({ size: [1920, 1080], resolution: '4k' }), [3840, 2160]);
  assert.deepEqual(size({ size: [1080, 1920], resolution: '4k' }), [2160, 3840]);
  assert.deepEqual(size({ size: [1000, 1000], resolution: '4k' }), [4096, 4096]);
  assert.deepEqual(size({ size: [1920, 1080], resolution: '8k' }), [7680, 4320]);
  assert.match(String(readDesignRequest({ ...poster, resolution: 12000 })), /8192/);
  assert.match(String(readDesignRequest({ ...poster, layers: [{ type: 'hologram' }] })), /no known type/);
  assert.match(String(readDesignRequest({ ...poster, layers: [...poster.layers, poster.layers[0]] })), /two layers/);
});
test('style values cannot carry an address or markup into the page', () => {
  const read = readDesign(made({ ...poster, background: 'url(https://evil.example)', layers: [{ id: 't', type: 'text', text: 'x', font: "Inter&x=<'", color: 'red;}' }] }).raw);
  assert.ok(typeof read !== 'string' && read.layers[0]!.type === 'text');
  assert.equal(read.background, 'transparent'); assert.equal(read.layers[0]!.font, ''); assert.equal(read.layers[0]!.fill, '#111111');
});
test('one answer can make a voice and a picture and use both in a video', () => {
  const block = (requests: unknown[]) => '```xroga-video\n' + JSON.stringify({ requests }) + '\n```', { edits, refused } = readVideoRequests(block([
    { tool: 'speak', name: 'voice.m4a', text: 'Hello', language: 'hi', voice: 'M2' }, poster,
    { tool: 'edit', name: 'film.mp4', parts: [{ video: '@poster.png', seconds: 4 }], music: { video: '@voice.m4a', volume: 1 } },
    { tool: 'speak', text: 'Salam', language: 'ur' },
  ]))!;
  assert.deepEqual(edits.map(one => one.tool), ['speak', 'design', 'edit']);
  const film = edits[2]!; assert.ok(film.tool === 'edit'); assert.equal(film.parts[0]!.video, 'P@poster.png'); assert.equal(film.music!.video, 'V@voice.m4a');
  assert.match(String(refused), /not in ur/);
});
test('a PNG written in strips holds exactly the points it was given', async () => {
  const width = 37, height = 25, points = new Uint8ClampedArray(width * height * 4).map((_, i) => (i * 31 + (i >> 5) * 7) & 255), png = pngWriter(width, height, true);
  await png.add(points.slice(0, 10 * width * 4)); await png.add(points.slice(10 * width * 4));
  const file = Buffer.from(await (await png.end()).arrayBuffer()), data: Buffer[] = [];
  for (let at = 8; at < file.length; at += file.readUInt32BE(at) + 12) if (file.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(data)), wide = width * 4, out = new Uint8Array(wide * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < wide; x += 1) { const way = rows[y * (wide + 1)], from = way === 1 ? (x < 4 ? 0 : out[y * wide + x - 4]!) : y ? out[(y - 1) * wide + x]! : 0; out[y * wide + x] = rows[y * (wide + 1) + 1 + x]! + from; }
  assert.deepEqual(Buffer.from(out), Buffer.from(points));
});
