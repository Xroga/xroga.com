import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writtenModels } from '../model3d/attached';
import { withHelpers } from './helpers';
import { XROGA_3D, XROGA_MOTION } from './helpers3d';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (part: { body: string; names: readonly string[] }, around: Record<string, unknown> = {}): any =>
  new Function(...Object.keys(around), `${part.body};return { ${part.names.join(', ')} };`)(...Object.values(around));

/** As much of a three.js mesh as the check reads. */
const box = (name: string, at: number[], size: number[]) => {
  const p: number[] = [], index = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) p.push(at[0]! + (x - 0.5) * size[0]!, at[1]! + (y - 0.5) * size[1]!, at[2]! + (z - 0.5) * size[2]!);
  const position = { count: 8, itemSize: 3, array: new Float32Array(p), getX: (i: number) => p[i * 3]!, getY: (i: number) => p[i * 3 + 1]!, getZ: (i: number) => p[i * 3 + 2]! };
  return { name, isMesh: true, visible: true, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, geometry: { attributes: { position }, index: { count: 36, array: index, getX: (i: number) => index[i]! }, getAttribute: () => position }, children: [] as unknown[] };
};
const scene = (...parts: Array<ReturnType<typeof box>>) => ({ children: parts, updateMatrixWorld() {}, updateWorldMatrix() {}, traverse(run: (item: unknown) => void) { run(this); parts.forEach(run); }, traverseVisible(run: (item: unknown) => void) { run(this); parts.forEach(run); }, getObjectByName: (name: string) => parts.find((part) => part.name === name) });

test('an app says which part of its model is missing, loose or of the wrong size, and how to mend it', () => {
  const heard: Error[] = [], { mustBeWhole, checkModel } = load(XROGA_3D, { reportError: (error: Error) => heard.push(error) });
  const seat = box('Seat', [0, 0.45, 0], [0.4, 0.04, 0.4]), leg = box('Leg', [0.1, 0.22, 0.1], [0.04, 0.44, 0.04]), back = box('Back', [0, 0.72, 0.19], [0.4, 0.5, 0.02]);
  assert.deepEqual([checkModel(scene(seat, leg, back), { joints: [['Leg', 'Seat'], ['Back', 'Seat']] }).problems, heard.length], [[], 0]);
  mustBeWhole(scene(seat, leg, box('Back', [0, 0.75, 0.19], [0.4, 0.5, 0.02])), { joints: [['Back', 'Seat'], ['Arm', 'Seat']], size: { height: 2 } });
  assert.match(heard[0]!.message, /Back does not touch Seat: the gap is 0\.03; move it by 0, -0\.03, 0/);
  assert.match(heard[0]!.message, /The part Arm is missing/);
  assert.match(heard[0]!.message, /The height is 1 and should be 2/);
});

test('a saved configuration names what the shop no longer has', () => {
  const { saveChoices, readChoices } = load(XROGA_3D);
  const text = saveChoices({ wood: 'walnut', cloth: 'red' }, { revision: 1, options: {} });
  assert.deepEqual(readChoices(text, { revision: 2, options: { cloth: ['red'], wood: ['oak'] } }), { choices: { cloth: 'red' }, missing: [{ option: 'wood', value: 'walnut' }], changed: true, readable: true });
  assert.equal(readChoices('%E0%A4%A', { revision: 1, options: {} }).readable, false);
  assert.deepEqual(readChoices(encodeURIComponent('{"r":1,"c":{"constructor":"x"}}'), { revision: 1, options: {} }).choices, {});
});

test('a link leaves out what is as usual, a price is worked out line by line, and steps can be undone', () => {
  const { saveChoices, readChoices, priceOf, history } = load(XROGA_3D), catalogue = { revision: 1, options: { wood: ['oak', 'walnut'], rush: ['yes', 'no'] }, defaults: { wood: 'oak', rush: 'no' }, prices: { base: 19_900, options: { wood: { walnut: 4_500 } }, percent: { rush: { yes: 15 } } } };
  const link = saveChoices({ wood: 'walnut', rush: 'no' }, catalogue);
  assert.doesNotMatch(link, /rush/);
  assert.deepEqual(readChoices(link, catalogue).choices, { wood: 'walnut', rush: 'no' });
  const cost = priceOf(catalogue, { wood: 'walnut', rush: 'yes', constructor: 'x' }, 2);
  assert.deepEqual([cost.lines.map((line: { amount: number }) => line.amount), cost.each, cost.total], [[19_900, 4_500, 3_660], 28_060, 56_120]);
  const steps = history({ a: 1 });
  steps.push({ a: 2 }); steps.push({ a: 2 }); steps.push({ a: 3 });
  assert.deepEqual([steps.undo(), steps.undo(), steps.canUndo, steps.redo()], [{ a: 2 }, { a: 1 }, false, { a: 2 }]);
  steps.push({ a: 9 });
  assert.deepEqual([steps.canRedo, steps.now], [false, { a: 9 }]);
});

test('a timeline shows the same picture at the same second, whatever came before', async () => {
  const { timeline } = load(XROGA_MOTION), it = { x: 0, deep: { y: 5 } };
  const line = timeline([{ target: it, to: { x: 10 }, for: 1, ease: 'linear' }, { target: it, at: 1, to: { x: 0, 'deep.y': 7 }, for: 1, ease: 'linear' }]);
  const at = (second: number) => { line.seek(second); return [it.x, it.deep.y]; };
  assert.equal(line.duration, 2);
  assert.deepEqual(at(0.5), [5, 5]);
  assert.deepEqual(at(1.5), [5, 6]);
  assert.deepEqual(at(9), [0, 7]);
  assert.deepEqual(at(0.5), [5, 5]);
  const seen: number[] = [];
  await line.frames(2, async (i: number) => { await new Promise((done) => setTimeout(done, 1)); seen.push(i, it.x); });
  assert.deepEqual(seen, [0, 0, 1, 5, 2, 10, 3, 5, 4, 0]);
});

test('playing ends at the exact last picture, and someone who asked for less motion gets it at once', async () => {
  let now = 0;
  const frame = (run: (at: number) => void) => setTimeout(() => run((now += 16)), 0), it = { x: 0 };
  await load(XROGA_MOTION, { requestAnimationFrame: frame }).timeline([{ target: it, to: { x: 3 }, for: 0.1 }]).play();
  assert.equal(it.x, 3);
  const calm = { x: 0 };
  await load(XROGA_MOTION, { matchMedia: () => ({ matches: true }), requestAnimationFrame: () => assert.fail('nothing should move') }).timeline([{ target: calm, to: { x: 3 } }]).play();
  assert.equal(calm.x, 3);
});

test('both files are added to a build that imports them, and to no other', () => {
  const files = withHelpers({ 'src/a.js': "import { openStage } from './xroga-3d.js'; import { timeline } from './xroga-motion.js';" });
  assert.match(files['src/xroga-3d.js']!, /export \{[^}]*openStage/);
  assert.match(files['src/xroga-motion.js']!, /export \{[^}]*timeline/);
  assert.deepEqual(Object.keys(withHelpers({ 'a.js': 'x()' })), ['a.js']);
});

test('a model file that a build wrote is read before the build is called finished', async () => {
  const cube = (y: number, first: number) => ['0 0 0', '1 0 0', '0 0 1'].map((p) => { const [a, b, c] = p.split(' '); return `v ${a} ${Number(b) + y} ${c}`; }).join('\n') + `\nf ${first} ${first + 1} ${first + 2}\n`;
  const good = await writtenModels({ 'a.obj': `o Base\n${cube(0, 1)}` });
  assert.deepEqual([good.failures, good.checked], [[], ['Read a.obj: 1 part, 1 triangles']]);
  const loose = await writtenModels({ 'b.obj': `o Base\n${cube(0, 1)}o Lid\n${cube(3, 4)}` });
  assert.match(loose.unchecked[0]!, /In b\.obj .* touches no other part/);
  assert.match((await writtenModels({ 'c.gltf': '{ "asset": ' })).failures[0]!, /c\.gltf is not a model that opens/);
  assert.match((await writtenModels({ 'd.obj': '# to do' })).failures[0]!, /holds no shapes/);
});
