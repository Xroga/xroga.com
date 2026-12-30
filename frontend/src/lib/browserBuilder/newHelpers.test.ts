import { createContext, Script } from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HELPERS, COMPUTER_LIBRARIES, computerCopy, withHelpers } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (name: string) => { const helper = HELPERS[name]!; return new Function(`${helper.body}return { ${helper.names.join(', ')} };`)() as any; };
const image = load('xroga-image'), sound = load('xroga-soundlab'), tools = load('xroga-tools');

test('picture: size, turn, colour, masks, edges and layers', () => {
  const red = image.blankPicture(8, 8, [200, 20, 20, 255]);
  const big = image.resizePicture(red, 20, 12);
  assert.deepEqual([big.width, big.height, ...big.data.slice(0, 4)], [20, 12, 200, 20, 20, 255]);
  const square = image.blankPicture(12, 12, [0, 0, 0, 255]);
  const dot = image.paste(square, image.blankPicture(6, 6, [255, 255, 255, 255]), { x: 3, y: 3 });
  const edges = image.findEdges(dot);
  assert.equal(edges.data[0], 0);
  assert.ok(edges.data.some((v: number, i: number) => i % 4 === 0 && v === 255));
  assert.equal(edges.data[(6 * 12 + 6) * 4], 0);
  const turned = image.turnPicture(image.cropPicture(dot, { x: 0, y: 0, width: 12, height: 4 }), 1);
  assert.deepEqual([turned.width, turned.height], [4, 12]);
  const green = image.blankPicture(2, 1, [0, 255, 0, 255]);
  green.data.set([200, 20, 20, 255], 4);
  const keyed = image.cutOut(green, image.colourMask(green, [0, 255, 0]));
  assert.deepEqual([keyed.data[3], keyed.data[7]], [0, 255]);
  assert.equal(image.growMask(image.colourMask(dot, [255, 255, 255], 10, 1), 1).data[(2 * 12 + 4) * 4], 255);
  assert.equal(image.paste(red, image.blankPicture(8, 8, [128, 128, 128, 255]), { mode: 'multiply' }).data[0], 100);
  assert.equal(image.adjust(red, { saturation: -1 }).data[0], image.adjust(red, { saturation: -1 }).data[1]);
  assert.equal(image.matchColours(red, green, 1).width, 8);
  assert.equal(image.blurPicture(dot, 2).data[3], 255);
  assert.ok(image.sharpenPicture(dot, 1).data.length === dot.data.length);
  assert.equal(image.invertMask(square).data[0], 255);
  assert.deepEqual(image.paletteOf(red, 3), [[200, 20, 20]]);
  assert.equal(red.data[0], 200);
});

test('sound: join, mix, fade, level, speed, tone, notes and a readable WAV', () => {
  const tone = sound.music({ rate: 8000, tempo: 120, tracks: [{ notes: 'A4:2 - C5+E5' }] });
  assert.ok(Math.abs(sound.soundSeconds(tone) - 2.3) < 0.01);
  assert.equal(Math.round(sound.noteHertz('A4')), 440);
  const one = sound.cutSound(tone, 0, 1);
  assert.equal(sound.joinSounds([one, one], 0.25).channels[0].length, 14000);
  assert.equal(sound.mixSounds([{ sound: one }, { sound: one, at: 1 }]).channels[0].length, 16000);
  const loud = sound.loudness(one, -6);
  assert.ok(Math.abs(Math.max(...loud.channels[0].map(Math.abs)) - 0.501) < 0.01);
  assert.equal(sound.fade(one, { in: 0.5, out: 0.5 }).channels[0][0], 0);
  const fast = sound.changeSpeed(one, 2);
  assert.equal(fast.channels[0].length, 4000);
  const hertz = (c: Float32Array, rate: number) => c.reduce((n, v, i) => n + (i && v > 0 && c[i - 1]! <= 0 ? 1 : 0), 0) / (c.length / rate);
  assert.ok(Math.abs(hertz(fast.channels[0], 8000) - 440) < 25, String(hertz(fast.channels[0], 8000)));
  const silent = sound.joinSounds([sound.makeSound(8000, 1), one, sound.makeSound(8000, 1)]);
  assert.ok(sound.soundSeconds(sound.trimSilence(silent)) < 1.2);
  assert.ok(Math.max(...sound.toneFilter(one, 'high', 3000).channels[0].slice(2000, 3000)) < 0.05);
  assert.equal(sound.waveShape(one, 10).length, 10);
  const wav = sound.wavBytes(one);
  assert.deepEqual([String.fromCharCode(...wav.slice(0, 4)), wav.length], ['RIFF', 44 + 16000]);
  assert.equal(sound.wavBlob(one).type, 'audio/wav');
  assert.equal(sound.fitSound(one, 16000, 2).channels.length, 2);
});

test('tools: ZIP and Excel go out and come back, and damaged or unsafe archives are refused', async () => {
  const zip = await tools.zipFiles({ 'a.txt': 'hello '.repeat(100), 'dir/b.bin': new Uint8Array([1, 2, 3]) });
  const back = await tools.unzipFiles(zip);
  assert.equal(new TextDecoder().decode(back['a.txt']), 'hello '.repeat(100));
  assert.deepEqual([...back['dir/b.bin']], [1, 2, 3]);
  await assert.rejects(tools.unzipFiles(await tools.zipFiles({ '../x': 'no' })), /unsafe/);
  await assert.rejects(tools.unzipFiles(zip, 10), /more than/);
  await assert.rejects(tools.unzipFiles(new Uint8Array(40)), /not a ZIP/);
  const rows = [['Item', 'Total', 'Paid'], ['Tea <&>', 12.5, true], ['=1+1', null, false]];
  const book = await tools.readXlsx(await tools.makeXlsx({ 'Sales/2026': rows }));
  assert.deepEqual(book, { 'Sales 2026': rows });
  const doc = await tools.unzipFiles(await tools.makeDocx([{ heading: 'Report' }, 'One\ntwo', { list: ['a'] }, { table: [['x'], [1]] }]));
  assert.equal(tools.parseXml(new TextDecoder().decode(doc['word/document.xml'])).name, 'w:document');
  assert.equal(tools.parseXml('<a k="1&amp;2"><b><![CDATA[<x>]]></b></a>').children[0].text, '<x>');
  assert.throws(() => tools.parseXml('<a><b></a>'), /match/);
});

test('tools: signatures, tokens and totals', async () => {
  const mark = await tools.sign('key', 'body');
  assert.equal(await tools.signatureIsRight('key', 'body', `sha256=${mark}`), true);
  assert.equal(await tools.signatureIsRight('key', 'other', mark), false);
  assert.equal((await tools.fingerprint('abc')).slice(0, 16), 'ba7816bf8f01cfea');
  const token = await tools.makeToken({ sub: 'u1' }, 'secret', 60);
  assert.equal((await tools.readToken(token, 'secret')).sub, 'u1');
  await assert.rejects(tools.readToken(token, 'wrong'), /not signed/);
  await assert.rejects(tools.readToken(token, 'secret', Date.now() + 120000), /run out/);
  assert.deepEqual([...tools.fromBase64Url(tools.toBase64Url('hi'))], [104, 105]);
  assert.equal(tools.xmlText('<a>'), '&lt;a&gt;');
  const totals = tools.summarize([{ city: 'A', n: 2 }, { city: 'A', n: 4 }, { city: 'B', n: 1 }], { by: 'city', total: { sum: ['sum', 'n'], rows: ['count'] } });
  assert.deepEqual(totals, [{ city: 'A', sum: 6, rows: 2 }, { city: 'B', sum: 1, rows: 1 }]);
});

test('a build that imports them gets the files', () => {
  const out = withHelpers({ 'src/main.ts': "import { zipFiles } from './xroga-tools.js';\nimport { music } from './xroga-soundlab.js';\nimport { adjust } from './xroga-image.js';" });
  for (const name of ['tools', 'soundlab', 'image']) assert.match(out[`src/xroga-${name}.js`]!, /export \{ /);
});

test('node editor: boxes run in order, unchanged ones are not run again, circles are refused', async () => {
  const graph = load('xroga-graph');
  let ran = 0;
  const made = graph.createGraph({ types: {
    text: { outputs: ['text'], params: { value: 'a' }, run: (_: unknown, p: any) => { ran++; return { text: p.value }; } },
    upper: { inputs: ['in'], outputs: ['out'], run: (i: any) => { ran++; return { out: String(i.in).toUpperCase() }; } },
    bad: { inputs: ['in'], outputs: ['out'], run: () => { throw new Error('no'); } },
  } });
  const a = made.add('text'), b = made.add('upper'), c = made.add('bad'), d = made.add('upper');
  made.connect(a, 'text', b, 'in'); made.connect(b, 'out', c, 'in'); made.connect(c, 'out', d, 'in');
  assert.throws(() => made.connect(d, 'out', b, 'in'), /circle/);
  assert.throws(() => made.connect(a, 'nope', b, 'in'), /No output/);
  const first = await made.run();
  assert.equal(first[b].out, 'A');
  assert.deepEqual([first.errors[c], first.errors[d]], ['no', `Waiting on ${c}`]);
  await made.run();
  assert.equal(ran, 2);
  made.set(a, { value: 'z' });
  assert.equal((await made.run())[b].out, 'Z');
  const saved = made.save();
  made.load(saved);
  assert.deepEqual(made.save(), saved);
  made.remove(a);
  assert.equal(made.links.length, 2);
});

test('mesh: a cube is measured, mended, thinned and round-trips as STL', () => {
  const mesh = load('xroga-mesh');
  const corners = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
  const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const cube = mesh.meshFrom(corners, faces), report = mesh.meshReport(cube);
  assert.deepEqual([report.triangles, report.watertight, Math.round(report.volume), Math.round(report.area)], [12, true, 1, 6]);
  const back = mesh.weldMesh(mesh.readStl(mesh.writeStl(cube)));
  assert.deepEqual([back.positions.length / 3, mesh.meshReport(back).watertight], [8, true]);
  const open = mesh.meshFrom(corners, faces.slice(6));
  assert.equal(mesh.meshReport(open).holes, 1);
  const mended = mesh.meshReport(mesh.fillHoles(open));
  assert.deepEqual([mended.watertight, Math.round(mended.volume * 100) / 100], [true, 1]);
  const ground = mesh.terrainMesh(Array.from({ length: 1600 }, (_, i) => Math.sin(i / 90) * 0.1), 40, 40, 10, 10);
  const light = mesh.simplifyMesh(ground, 0.25);
  assert.ok(light.indices.length <= ground.indices.length * 0.25 && light.indices.length > ground.indices.length * 0.1, String(light.indices.length / ground.indices.length));
  assert.ok(mesh.meshNormals(ground)[1] > 0.9);
  assert.throws(() => mesh.readStl(new TextEncoder().encode('hello')), /not an STL/);
});

test('in-between frames move a thing instead of doubling it, and flicker is evened', () => {
  const frame = (x: number) => image.paste(image.blankPicture(64, 32, [0, 0, 0, 255]), image.blankPicture(8, 8, [255, 255, 255, 255]), { x, y: 12 });
  const middle = image.inbetween(frame(16), frame(24), 0.5);
  const at = (x: number) => middle.data[(16 * 64 + x) * 4];
  assert.ok(at(23) > 200 && at(17) < 60 && at(30) < 60, `${at(17)} ${at(23)} ${at(30)}`);
  const lights = [100, 160, 100].map((v) => image.blankPicture(4, 4, [v, v, v, 255]));
  assert.deepEqual(image.deflicker(lights).map((f: any) => f.data[0]), [120, 120, 120]);
});

test('video: scenes overlap by their change, keyframes ease, and the file starts as WebM', () => {
  const video = load('xroga-video');
  const movie = video.film([{ seconds: 2, draw: () => {} }, { seconds: 3, enter: 'fade', draw: () => {} }, { seconds: 1, enter: 'cut', draw: () => {} }]);
  assert.ok(Math.abs(movie.seconds - 5.4) < 1e-9);
  assert.equal(video.keyframes([[0, 0], [2, 10]], 1), 5);
  assert.deepEqual(video.keyframes([[0, { zoom: 1, x: 0 }], [4, { zoom: 3, x: 8 }]], 4), { zoom: 3, x: 8 });
  const file = video.writeWebm({ codec: 'V_VP8', width: 2, height: 2 }, null, [{ track: 1, time: 0, key: true, data: new Uint8Array([1, 2]) }], 1);
  assert.deepEqual([...file.slice(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
});

test('the copies the computer downloads are the ones builds get', () => {
  for (const name of COMPUTER_LIBRARIES) {
    const file = `xroga-${name}.js`;
    const made = computerCopy(name);
    assert.equal(readFileSync(new URL(`../../../public/connect/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), made.replace(/\r\n/g, '\n'), file);
  }
});

test('the computer can load several of its libraries into one page', () => {
  const window: Record<string, unknown> = {};
  const scope = createContext({ window, console, TextEncoder, TextDecoder, setTimeout, performance, crypto, URL, Blob, navigator: {}, addEventListener() {}, document: { createElement: () => ({ getContext: () => null }) } });
  for (const name of COMPUTER_LIBRARIES) new Script(computerCopy(name), { filename: `xroga-${name}.js` }).runInContext(scope);
  for (const name of ['xrogaGame', 'xrogaFilm', 'xrogaWorld', 'xrogaShape']) assert.ok(window[name], name);
});

test('splats are read from both file kinds, and a form checks what is typed', () => {
  const splat = load('xroga-splat'), app = load('xroga-app');
  const bytes = new Uint8Array(32), view = new DataView(bytes.buffer);
  [1, 2, 3, 0.5, 0.5, 0.5].forEach((v, i) => view.setFloat32(i * 4, v, true));
  bytes.set([255, 0, 0, 200, 255, 128, 128, 128], 24);
  const scene = splat.readSplats(bytes.buffer);
  assert.deepEqual([scene.count, ...scene.positions, scene.colours[0]], [1, 1, 2, 3, 255]);
  assert.ok(Math.abs(splat.splatSpread(scene)[0] - 0.246) < 0.01);
  const names = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
  const head = new TextEncoder().encode(`ply\nformat binary_little_endian 1.0\nelement vertex 1\n${names.map((n) => `property float ${n}`).join('\n')}\nend_header\n`);
  const body = new Float32Array([4, 5, 6, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
  const ply = splat.readSplats(new Uint8Array([...head, ...new Uint8Array(body.buffer)]));
  assert.deepEqual([...ply.positions, ...ply.scales, ply.colours[0], ply.colours[3]], [4, 5, 6, 1, 1, 1, 127, 127]);
  assert.throws(() => splat.readSplats(new Uint8Array(33)), /not a splat/);
  const fields = [app.appField('n', { type: 'number', min: 1 }), app.appField('ok', true), app.appField('kind', ['a', 'b'])];
  assert.deepEqual(app.appValues(fields, { n: '3', ok: false, kind: 'b' }), { values: { n: 3, ok: false, kind: 'b' } });
  assert.match(app.appValues(fields, { n: '0' }).problem, /at least 1/);
  assert.match(app.appValues(fields, { n: '' }).problem, /needed/);
  assert.equal(app.appCsv([{ a: '=1', b: 'x,y' }]), 'a,b\r\n\'=1,"x,y"');
});
