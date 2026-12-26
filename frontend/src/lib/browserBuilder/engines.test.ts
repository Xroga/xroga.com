import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { alignLayers, arrange, createDesign, findLayer, resize, readTokens, snap, toCss, tokensCss, tokenValue, toSvg, writeTokens, type Layer } from './engines/design';
import { createOffline, createSharedText, describeFile, joinChanges, makeRoom, moveInPieces, type Change, type Fields } from './engines/offline';
import { addPoint, flattenPath, joinLayers, joinShapes, layerPath, movePoint, readPath, toPrototype, writePath } from './engines/shapes';
import { HELPERS, withHelpers } from './helpers';
import { WORK_LIBRARIES } from './workLibraries';

const load = (name: string) => new Function(`${WORK_LIBRARIES[name]!.body}\nreturn { ${WORK_LIBRARIES[name]!.names.join(', ')} };`)() as Record<string, (...given: unknown[]) => { payment?: number; finish?: string; length?: number }>;

test('the packed libraries are the engines as they are now (run node scripts/xroga/pack-libraries.mjs)', async () => {
  const at = '../../../../scripts/xroga/pack-libraries.mjs';
  assert.equal(await ((await import(at)) as { upToDate(): Promise<boolean> }).upToDate(), true);
});

test('an app that imports a library gets it, as a module, for Node and for a plain page', () => {
  for (const name of Object.keys(WORK_LIBRARIES)) {
    const one = WORK_LIBRARIES[name]!.names[0]!;
    assert.match(withHelpers({ 'src/App.tsx': `import { ${one} } from './${name}.js';` })[`src/${name}.js`]!, /export \{/);
    assert.match(withHelpers({ 'server.js': `const { ${one} } = require('./${name}');` })[`${name}.js`]!, /module\.exports = \{/);
    assert.match(withHelpers({ 'index.html': `<script src="${name}.js"></script>` })[`${name}.js`]!, new RegExp(`window\\.${HELPERS[name]!.global} = `));
    assert.doesNotMatch(WORK_LIBRARIES[name]!.body, /^\s*import |\brequire\(|\bprocess\.|\bBuffer\./m, name);
  }
});

test('the skills name only what the libraries have', () => {
  const skills = ['builderSkills.ts', 'completeApps.ts'].map((name) => readFileSync(new URL(`../../../../backend/src/ai/${name}`, import.meta.url), 'utf8')).join('\n');
  for (const [name, { names }] of Object.entries(WORK_LIBRARIES)) {
    assert.ok(skills.includes(`./${name}.js`), `${name} is in no skill`);
    const known = names.filter((one) => skills.includes(one));
    assert.ok(known.length / names.length >= 0.6, `${name}: skills name only ${known.join(', ')}`);
  }
  const all = new Set(Object.values(HELPERS).flatMap((helper) => helper.names));
  for (const [, body] of skills.matchAll(/name: '(?:accounting-and-invoices|inventory-and-production|booking-and-appointments|project-planning|crm-and-sales|courses-and-quizzes|offline-first|design-editors|shop-counter|forms-and-surveys|data-checks|events-and-agendas|maintenance-and-vehicles|goals-and-rewards)'[^\n]*\n\s*body: '([^\n]*)'/g))
    for (const [, called] of body!.matchAll(/(?<![.\w])([a-z]+[A-Z]\w*)\(/g)) assert.ok(all.has(called!) || ['changeComponent', 'makeComponent', 'moveInto'].includes(called!), `${called} does not exist`);
});

test('packed libraries count the same as the engines', () => {
  assert.equal(load('xroga-books').loanPlan({ amount: 20000, yearlyRate: 7.5, months: 36, start: '2027-01-01' }).payment, 622.12);
  assert.equal(load('xroga-plan').schedule([{ id: 'a', days: 2 }, { id: 'b', after: ['a'] }], { start: '2027-01-08' }).finish, '2027-01-12');
  assert.equal(load('xroga-booking').freeTimes({ zone: 'UTC' }, { from: '2027-01-04', to: '2027-01-04', minutes: 60 }).length, 8);
});

const memory = (held?: unknown) => ({ held, read() { return this.held; }, write(value: unknown) { this.held = value; } });
function server() {
  const rows = new Map<string, { fields: Fields | null; version: number }>(), seen = new Map<string, number>(), log: Array<{ id: string; at: number }> = [];
  return { rows, down: false, lose: false, count: 0,
    async send(change: Change) {
      if (this.down) throw new Error('offline');
      if (!seen.has(change.key)) { const now = rows.get(change.id)?.version ?? 0; if (now !== change.version) return { again: true }; if (change.fields?.bad) return { error: 'not allowed' }; rows.set(change.id, { fields: change.fields, version: now + 1 }); seen.set(change.key, now + 1); log.push({ id: change.id, at: log.length + 1 }); this.count += 1; }
      if (this.lose) { this.lose = false; throw new Error('the answer was lost'); }
      return { ok: true, version: seen.get(change.key)! };
    },
    async pull(cursor: unknown) { if (this.down) throw new Error('offline'); const from = Number(cursor ?? 0); return { rows: [...new Set(log.slice(from).map((one) => one.id))].map((id) => ({ id, ...rows.get(id)! })), cursor: log.length }; } };
}

test('offline: changes are kept, survive a restart, are sent once, and quick edits are one message', async () => {
  const far = server(), store = memory(), open = () => createOffline({ store, send: (change) => far.send(change), pull: (cursor) => far.pull(cursor) });
  let app = await open(); far.down = true;
  const id = await app.add({ title: 'a' }); await app.change(id, { title: 'b' }); await app.change(id, { n: 1 });
  assert.equal(app.waiting(), 1); assert.deepEqual(await app.sync(), { sent: 0, left: 1 }); assert.equal(app.all()[0]!.waiting, true);
  app = await open(); assert.deepEqual(app.get(id), { title: 'b', n: 1 });
  far.down = false; far.lose = true; await app.sync(); await app.sync();
  assert.equal(far.count, 1); assert.equal(app.waiting(), 0); assert.deepEqual(far.rows.get(id)!.fields, { title: 'b', n: 1 });
  const gone = await app.add({ x: 1 }); await app.remove(gone); assert.equal(app.waiting(), 0); assert.equal(app.get(gone), undefined);
});

test('offline: two devices join their changes, a clash is shown, and a refusal blocks nothing', async () => {
  const far = server(), make = () => createOffline({ store: memory(), send: (change) => far.send(change), pull: (cursor) => far.pull(cursor) }), one = await make(), two = await make();
  const id = await one.add({ title: 'plan', done: false, note: '' }); await one.sync(); await two.sync();
  await one.change(id, { title: 'plan A' }); await two.change(id, { done: true }); await one.sync(); await two.sync(); await one.sync();
  assert.deepEqual(one.get(id), { title: 'plan A', done: true, note: '' }); assert.deepEqual(two.get(id), one.get(id)); assert.equal(two.clashes().length, 0);
  await one.change(id, { note: 'x' }); await two.change(id, { note: 'y' }); await one.sync(); await two.sync();
  assert.deepEqual(two.clashes().map(({ field, mine, theirs }) => [field, mine, theirs]), [['note', 'y', 'x']]); await two.settle(id, 'note', 'x'); await two.sync(); assert.equal(two.clashes().length, 0); assert.equal(far.rows.get(id)!.fields!.note, 'x');
  await two.add({ bad: true }); const good = await two.add({ fine: 1 }); await two.sync(); assert.equal(two.refused()[0]!.error, 'not allowed'); assert.ok(far.rows.has(good)); assert.equal(two.all().length, 2);
  await one.sync(); await one.remove(id); await one.sync(); await two.change(id, { note: 'late' }); await two.sync(); assert.equal(two.clashes().at(-1)!.theirs, null); assert.equal(far.rows.get(id)!.fields!.note, 'late');
  assert.deepEqual(joinChanges({ a: 1 }, { a: 1 }, {}), { fields: {}, clashes: [] });
});

test('offline: a change made while the last one is on its way is sent after it and not lost', async () => {
  const far = server(); let release = () => {}; const held = new Promise<void>((go) => { release = go; });
  const app = await createOffline({ store: memory(), async send(change) { await held; return far.send(change); } });
  const id = await app.add({ n: 1 }), going = app.sync(); await new Promise((go) => setTimeout(go, 5)); await app.change(id, { n: 2 }); release(); await going;
  assert.deepEqual(far.rows.get(id), { fields: { n: 2 }, version: 2 });
});

test('large files go on where they stopped and damaged pieces are fetched again', async () => {
  const file = new Blob([Uint8Array.from({ length: 2_500 }, (_, i) => i % 251)]), plan = await describeFile(file, 1_000), kept = new Map<number, ArrayBuffer>([[0, await file.slice(0, 1_000).arrayBuffer()]]);
  const asked: number[] = [];
  let broken = 0;
  await moveInPieces(plan, { has: () => kept.keys(), async take(index, from, to) { asked.push(index); if (index === 1 && !broken++) return new ArrayBuffer(1_000); return file.slice(from, to).arrayBuffer(); }, async put(index, bytes) { kept.set(index, bytes); }, pause: async () => {}, atOnce: 1 });
  assert.deepEqual(asked, [1, 1, 2]); assert.equal(await new Blob([kept.get(0)!, kept.get(1)!, kept.get(2)!]).arrayBuffer().then((all) => all.byteLength), 2_500);
  await assert.rejects(moveInPieces(plan, { has: () => [], take: async () => new ArrayBuffer(3), put: async () => {}, pause: async () => {}, tries: 2 }), /arrived damaged/);
  assert.deepEqual(makeRoom([{ id: 'a', size: 5, used: 1, pinned: true }, { id: 'b', size: 5, used: 3 }, { id: 'c', size: 5, used: 2 }], 5), { drop: ['c'], enough: true }); assert.equal(makeRoom([{ id: 'b', size: 5, used: 3 }], 9).enough, false);
});

const box = (id: string, x: number, y: number, w: number, h: number, more: Partial<Layer> = {}): Layer => ({ id, kind: 'box', x, y, w, h, ...more });
test('design: rows arrange, layers follow their board, and nothing jumps', () => {
  const row = arrange({ ...box('r', 0, 0, 300, 100), kind: 'board', flow: { gap: 10, padding: 20, align: 'center' }, children: [box('a', 0, 0, 50, 20), box('b', 0, 0, 10, 40, { growX: true }), box('c', 0, 0, 50, 60)] });
  assert.deepEqual(row.children!.map((one) => [one.x, one.y, one.w]), [[20, 40, 50], [80, 30, 140], [230, 20, 50]]);
  const hug = arrange({ ...box('h', 0, 0, 1, 1), kind: 'board', flow: { direction: 'column', gap: 5, padding: 10 }, hugX: true, hugY: true, children: [box('a', 0, 0, 80, 20), box('b', 0, 0, 40, 20)] }); assert.deepEqual([hug.w, hug.h], [100, 65]);
  const wrapped = arrange({ ...box('w', 0, 0, 100, 100), kind: 'board', flow: { gap: 10, wrap: true }, children: [1, 2, 3].map((n) => box(String(n), 0, 0, 45, 20)) }); assert.deepEqual(wrapped.children!.map((one) => [one.x, one.y]), [[0, 0], [55, 0], [0, 30]]);
  const board = resize({ ...box('b', 0, 0, 100, 100), kind: 'board', children: [box('end', 80, 0, 10, 10, { pinX: 'end' }), box('both', 10, 0, 80, 10, { pinX: 'both' }), box('mid', 45, 0, 10, 10, { pinX: 'center' }), box('scale', 50, 0, 20, 10, { pinX: 'scale' })] }, 200, 100); assert.deepEqual(board.children!.map((one) => [one.x, one.w]), [[180, 10], [10, 180], [95, 10], [100, 40]]);
  assert.deepEqual(alignLayers([box('a', 0, 0, 10, 10), box('b', 12, 0, 10, 10), box('c', 90, 0, 10, 10)], 'spread-x').map((one) => one.x), [0, 45, 90]); assert.deepEqual(snap({ x: 103, y: 50, w: 10, h: 10 }, [{ x: 0, y: 0, w: 100, h: 20 }]), { x: 100, y: 50, lines: [{ axis: 'x', at: 100 }] });
});

test('design: undo takes back a whole drag, groups stay in place, components follow except by hand', () => {
  const app = createDesign(); app.add(box('one', 10, 10, 20, 20, { fill: '#111' })); for (const x of [11, 12, 13]) app.change('one', { x }, 'drag'); app.done(); app.change('one', { x: 50 }, 'drag');
  app.undo(); assert.equal(app.get().layers[0]!.x, 13); app.undo(); assert.equal(app.get().layers[0]!.x, 10); app.redo(); assert.equal(app.get().layers[0]!.x, 13);
  app.add(box('two', 100, 40, 10, 10)); const group = app.group(['one', 'two']); assert.deepEqual([findLayer(app.get().layers, 'two')!.x, findLayer(app.get().layers, group)!.layer.w], [100, 97]); app.ungroup(group); assert.equal(findLayer(app.get().layers, 'two')!.layer.x, 100); assert.throws(() => app.moveInto('one', 'one'), /inside itself/);
  app.add({ kind: 'board', x: 0, y: 200, w: 100, h: 40, fill: 'red', children: [{ id: 'label', kind: 'text', x: 5, y: 5, w: 90, h: 20, text: 'Buy', fill: '#fff' }] } as Layer & { id: string }); const button = app.get().layers.at(-1)!.id; app.makeComponent(button, 'Button');
  const copy = app.place('Button', 300, 0), text = findLayer(app.get().layers, copy)!.layer.children![0]!.id; app.change(text, { text: 'Kaufen' });
  app.changeComponent('Button', (layer) => { layer.fill = 'blue'; layer.children![0]!.text = 'Order'; layer.children![0]!.size = 20; });
  const after = findLayer(app.get().layers, copy)!.layer; assert.deepEqual([after.fill, after.x, after.children![0]!.text, after.children![0]!.size, findLayer(app.get().layers, button)!.layer.children![0]!.text], ['blue', 300, 'Kaufen', 20, 'Order']);
  assert.equal(JSON.stringify(createDesign(JSON.parse(JSON.stringify(app.get()))).get()), JSON.stringify(app.get()));
});

test('design: shared values, themes, and safe pictures and CSS', () => {
  const design = { layers: [{ ...box('card', 5, 5, 100, 50, { fill: '{color.brand}', radius: 8, name: 'My Card' }), kind: 'board' as const, flow: { gap: 4 }, children: [{ id: 't', kind: 'text' as const, x: 0, y: 0, w: 50, h: 20, text: '<script>خوش</script>', fill: '#000' }, { id: 'i', kind: 'image' as const, x: 0, y: 0, w: 5, h: 5, src: 'javascript:alert(1)' }] }], tokens: { 'color.base': '#00f', 'color.brand': '{color.base}', space: 8, 'space.big': '{space} * 2' }, themes: { dark: { 'color.base': '#99f' } }, components: {} };
  assert.equal(tokenValue(design, '{space.big}'), 16); assert.throws(() => tokenValue({ tokens: { a: '{b}', b: '{a}' } }, '{a}'), /cannot stand for itself/); assert.throws(() => tokenValue(design, '{nope}'), /no “nope”/);
  const svg = toSvg(design, 'card'); assert.match(svg, /fill="#00f"/); assert.doesNotMatch(svg, /<script|javascript:/); assert.match(svg, /خوش/); assert.match(toCss(design, 'card'), /\.my-card \{[\s\S]*display: flex[\s\S]*background: var\(--color-brand\)/); assert.match(tokensCss(design), /data-theme="dark"[\s\S]*--color-brand: #99f/);
});

const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
const area = (d: string) => Math.abs(flattenPath(readPath(d), 0.01).reduce((sum, ring) => sum + ring.reduce((all, [x, y], index) => { const [a, b] = ring[(index + 1) % ring.length]!; return all + (x * b - a * y) / 2; }, 0), 0));

test('a board in columns and rows is measured as CSS measures it, and written as CSS', () => {
  const cell = (id: string, more: Partial<Layer> = {}): Layer => ({ id, kind: 'box', x: 0, y: 0, w: 10, h: 20, ...more }), board = arrange({ id: 'b', kind: 'board', x: 0, y: 0, w: 320, h: 200, grid: { columns: [100, '1fr', '2fr'], rows: [40, 'auto'], gap: 10 }, children: [cell('head', { cell: { column: 1, row: 1, across: 3 } }), cell('one'), cell('two', { h: 50 }), cell('three')] });
  assert.deepEqual(board.children!.map(({ id, x, y, w, h }) => [id, x, y, w, h]), [['head', 0, 0, 320, 40], ['one', 0, 50, 100, 50], ['two', 110, 50, 66.667, 50], ['three', 186.667, 50, 133.333, 50]]);
  const design = { layers: [{ id: 'b', kind: 'board' as const, x: 0, y: 0, w: 300, h: 100, grid: { columns: ['1fr', 80], areas: ['main side'] }, children: [cell('s', { cell: { area: 'side' } })] }] }, css = toCss(design, 'b');
  assert.match(css, /display: grid/); assert.match(css, /grid-template-columns: 1fr 80px/); assert.match(css, /grid-template-areas: "main side"/); assert.match(toCss(design, 's'), /grid-area: side/); assert.equal(arrange(design.layers[0]!).children![0]!.x, 220);
});

test('paths are read, changed and written without losing their shape', () => {
  assert.equal(writePath(readPath('m10 10h20v20h-20z')), 'M10 10L30 10L30 30L10 30Z');
  assert.ok(Math.abs(area(layerPath({ id: 'e', kind: 'ellipse', x: 0, y: 0, w: 100, h: 50 })) - Math.PI * 50 * 25) < 5);
  assert.ok(Math.abs(area('M0 0Q50 100 100 0Z') - 100 * 100 / 3) < 5); assert.equal(readPath('M0 0a5 5 0 0110 0')[0]!.points.at(-1)!.x, 10);
  const curve = readPath('M0 0C0 50 100 50 100 0Z'), more = addPoint(curve, 0, 0); assert.equal(more[0]!.points.length, 3); assert.deepEqual(more[0]!.points[1], { x: 50, y: 37.5, in: [25, 37.5], out: [75, 37.5] }); assert.ok(Math.abs(area(writePath(more)) - 3000) < 1.5);
  const moved = movePoint(more, 0, 1, { x: 50, y: 60 }, 'out', true); assert.ok(moved[0]!.points[1]!.in);
  assert.throws(() => readPath('M0 0L5'), /not complete/); assert.throws(() => readPath('M0 0X5 5'), /not/);
});

test('shapes join: what two have together and what they share is what both hold, also when edges lie on each other', () => {
  const square = 'M0 0H10V10H0Z', beside = 'M10 0H20V10H10Z', inner = 'M2 2H8V8H2Z';
  assert.equal(area(joinShapes(square, beside, 'union')), 200); assert.equal(readPath(joinShapes(square, beside, 'union'))[0]!.points.length, 4); assert.equal(joinShapes(square, beside, 'intersect'), '');
  assert.equal(area(joinShapes(square, inner, 'subtract')), 64); assert.equal(joinShapes(square, square, 'subtract'), ''); assert.equal(area(joinShapes(square, square, 'union')), 100);
  const next = dice(7);
  for (let round = 0; round < 60; round += 1) {
    const shape = () => { const cx = 40 + next() * 30, cy = 40 + next() * 30, count = 3 + Math.floor(next() * 9); return `M${Array.from({ length: count }, (_, index) => { const turn = index / count * 2 * Math.PI, far = 10 + next() * 35; return `${(cx + Math.cos(turn) * far).toFixed(3)} ${(cy + Math.sin(turn) * far).toFixed(3)}`; }).join('L')}Z`; }, a = shape(), b = shape(), of = (how: Parameters<typeof joinShapes>[2]) => area(joinShapes(a, b, how));
    assert.ok(Math.abs(of('union') + of('intersect') - area(a) - area(b)) < 0.2, `${round}: ${a} ${b}`); assert.ok(Math.abs(of('subtract') + of('intersect') - area(a)) < 0.2, String(round)); assert.ok(Math.abs(of('exclude') + of('intersect') - of('union')) < 0.2, String(round));
  }
  const joined = joinLayers([{ id: 'a', kind: 'box', x: 10, y: 10, w: 20, h: 20, fill: 'red' }, { id: 'b', kind: 'ellipse', x: 20, y: 10, w: 20, h: 20 }], 'union', 'new'); assert.deepEqual([joined.x, joined.y, Math.round(joined.w), joined.h, joined.fill], [10, 10, 30, 20, 'red']);
  const turned = joinLayers([{ id: 'a', kind: 'box', x: 0, y: 0, w: 20, h: 10, turn: 90 }, { id: 'b', kind: 'box', x: 5, y: -5, w: 10, h: 10 }], 'union', 'n'); assert.deepEqual([turned.x, turned.y, turned.w, turned.h], [5, -5, 10, 20]);
  const star = joinLayers([{ id: 'a', kind: 'box', x: 0, y: 0, w: 10, h: 10 }, { id: 'b', kind: 'box', x: 0, y: 0, w: 10, h: 10, turn: 45 }], 'intersect', 's'); assert.ok(Math.abs(area(star.d!) - 200 * (Math.SQRT2 - 1)) < 0.05);
});

test('a prototype is one page, reports links that lead nowhere and cannot be broken by its texts', () => {
  const board = (id: string, children: Layer[]): Layer => ({ id, name: id, kind: 'board', x: 0, y: 0, w: 300, h: 500, children }), design = { layers: [board('home', [{ id: 'go', kind: 'text', x: 10, y: 10, w: 80, h: 30, text: '</script><b>Weiter' }]), board('next', []), board('lost', [])] };
  const { page, problems } = toPrototype(design, [{ from: 'go', to: 'next' }, { from: 'next', do: 'back' }, { from: 'go', to: 'nowhere' }, { from: 'x', to: 'next' }, { from: 'go', do: 'address', to: 'javascript:alert(1)' }]);
  assert.equal(problems.length, 4); assert.ok(problems.some((one) => one.includes('“lost”'))); assert.equal(page.match(/<\/script>/g)!.length, 1); assert.doesNotMatch(page, /javascript:|<b>/); assert.match(page, /aria-label="&#60;/);
  assert.throws(() => toPrototype({ layers: [] }, []), /needs a board/);
});

test('a text several people write ends the same for all, in any order, and loses nothing', () => {
  const next = dice(21), words = ['سلام ', 'नमस्ते ', '你好', 'hello ', '👋🏽', 'x'];
  for (let round = 0; round < 25; round += 1) {
    const people = ['a', 'b', 'c'].map((name) => createSharedText(name)), sent: Array<ReturnType<(typeof people)[0]['ops']>[number]> = [];
    for (let step = 0; step < 30; step += 1) { const one = people[Math.floor(next() * 3)]!, letters = [...one.text()], at = Math.floor(next() * (letters.length + 1)); letters.splice(at, next() < 0.4 ? Math.floor(next() * 4) : 0, ...(next() < 0.8 ? [...words[Math.floor(next() * words.length)]!] : [])); sent.push(...one.set(letters.join(''))); assert.equal(one.text(), letters.join('')); if (next() < 0.3) people[Math.floor(next() * 3)]!.apply([...sent].sort(() => next() - 0.5).slice(0, 5)); }
    for (const one of people) one.apply([...sent].sort(() => next() - 0.5)); assert.equal(people[1]!.text(), people[0]!.text(), String(round)); assert.equal(people[2]!.text(), people[0]!.text(), String(round)); assert.equal(createSharedText('d', people[0]!.ops().reverse()).text(), people[0]!.text());
  }
  const one = createSharedText('one'), two = createSharedText('two'); two.apply(one.set('Hello world')); const mark = one.markAt(5); one.apply(two.set('Oh, Hello world')); assert.equal(one.placeOf(mark), 9);
  const first = one.set('Oh, Hello big world'), second = two.set('Oh, Hello world!'); one.apply(second); two.apply(first); assert.equal(one.text(), 'Oh, Hello big world!'); assert.equal(two.text(), one.text());
  const long = createSharedText('long'), began = Date.now(); long.set('word '.repeat(20_000)); long.set('word '.repeat(10_000) + 'new ' + 'word '.repeat(10_000)); assert.ok(Date.now() - began < 3_000);
});

test('shadows, blends, corners, masks and cropped pictures come out as SVG and as CSS', () => {
  const layers: Layer[] = [{ id: 'g', kind: 'group', x: 0, y: 0, w: 100, h: 100, mask: true, children: [{ id: 'm', kind: 'ellipse', x: 0, y: 0, w: 100, h: 100, fill: '#000' }, { id: 'p', kind: 'image', x: 0, y: 0, w: 100, h: 100, src: 'https://x.example/a.png', crop: { x: 0.25, y: 0, w: 0.5, h: 1 } }] },
    { id: 'card', kind: 'box', x: 10, y: 10, w: 80, h: 40, corners: [10, 0, 200, 5], blend: { turn: 90, stops: [{ at: 0, color: '{brand}' }, { at: 1, color: '"><script>' }] }, shadows: [{ y: 4, blur: 8, color: '#0004' }, { inside: true, blur: 2 }], glass: 10 }], design = { layers, tokens: { brand: '#0af' }, components: {} };
  const svg = toSvg(design), css = toCss(design, 'card');
  for (const part of [/<mask id="c\d+"/, /mask="url\(#c\d+\)"/, /<linearGradient[^>]*x1="0" y1="20" x2="80" y2="20"/, /stop-color="#0af"/, /<filter /, /flood-color="#0004"/, /operator="in"/, /x="-50" y="0" width="200" height="100"/]) assert.match(svg, part);
  assert.doesNotMatch(svg, /<script>/); assert.doesNotMatch(svg, /NaN|undefined/); for (const [, id] of svg.matchAll(/url\(#(\w+)\)/g)) assert.ok(svg.includes(`id="${id}"`), id); assert.equal(new Set(Array.from(svg.matchAll(/ id="(\w+)"/g), (one) => one[1])).size, svg.match(/ id="/g)!.length);
  assert.match(css, /background: linear-gradient\(90deg, var\(--brand\) 0%/); assert.match(css, /box-shadow: 0px 4px 8px 0px #0004, inset 0px 0px 2px 0px rgba\(0,0,0,0\.25\)/); assert.match(css, /border-radius: 10px 0px 200px 5px/); assert.match(css, /backdrop-filter: blur\(5px\)/);
});
test('a design token file of another tool is read, and one written here reads back the same', () => {
  const read = readTokens(JSON.stringify({ light: { color: { $type: 'color', brand: { $value: '#0af' }, ink: { $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 } } }, space: { s: { $value: { value: 8, unit: 'px' }, $type: 'dimension' }, l: { $value: '{space.s} * 2', $type: 'dimension' } }, title: { $type: 'typography', $value: { fontSize: '20px', fontFamily: ['Inter', 'sans-serif'] } } }, dark: { color: { brand: { value: '#08c', type: 'color' } } }, $metadata: { tokenSetOrder: ['light', 'dark'] } }));
  assert.deepEqual(read.tokens, { 'color.brand': '#0af', 'color.ink': '#00000080', 'space.s': 8, 'space.l': '{space.s} * 2', 'title.fontSize': 20, 'title.fontFamily': 'Inter, sans-serif' }); assert.deepEqual(read.themes, { dark: { 'color.brand': '#08c' } });
  assert.equal(tokenValue({ tokens: read.tokens }, '{space.l}'), 16); const again = readTokens(writeTokens(read)); assert.deepEqual([again.tokens, again.themes], [read.tokens, read.themes]);
  assert.throws(() => readTokens('nope'), /not valid JSON/); assert.equal(({} as Record<string, unknown>).polluted, undefined); readTokens('{"__proto__":{"polluted":{"$value":"x"}}}'); assert.equal(({} as Record<string, unknown>).polluted, undefined);
});
test('packed: a form with rules runs in an app without anything else', () => {
  const forms = load('xroga-forms') as unknown as { formState(form: unknown, answers: unknown): { ready: boolean; answers: unknown; problems: Array<{ is: string }> } };
  const form = { fields: [{ id: 'pet', kind: 'yes or no' }, { id: 'name', required: true, show: { field: 'pet', test: 'is', value: 'true' } }, { id: 'konto', kind: 'iban' }] };
  assert.deepEqual(forms.formState(form, { pet: false, name: 'x' }).answers, { pet: false }); assert.deepEqual(forms.formState(form, { pet: true, konto: 'DE00' }).problems.map((one) => one.is), ['required', 'kind']);
});
