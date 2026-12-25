import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_PRODUCT } from './helpersProduct';

/* eslint-disable @typescript-eslint/no-explicit-any */
const p: any = new Function(`${XROGA_PRODUCT.body};return { ${XROGA_PRODUCT.names.join(', ')}, below, chanceOf };`)();
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test('people are split evenly, stay where they are, and growing a test moves nobody', () => {
  const one = { name: 'price page', on: true, share: 0.2, versions: { control: 1, blue: 1 } }, ids = Array.from({ length: 20_000 }, (_, i) => `user-${i}`);
  const small = new Map(ids.map((id) => [id, p.versionFor(one, id)])), large = new Map(ids.map((id) => [id, p.versionFor({ ...one, share: 0.6 }, id)]));
  const inside = [...small.values()].filter((v) => v.counted);
  near(inside.length / ids.length, 0.2, 0.01);
  near(inside.filter((v) => v.version === 'blue').length / inside.length, 0.5, 0.03);
  assert.ok(ids.every((id) => !small.get(id).counted || large.get(id).version === small.get(id).version));
  assert.deepEqual([p.versionFor(one, '').counted, p.versionFor({ ...one, on: false }, 'a').version, p.versionFor({ ...one, always: { me: 'blue' } }, 'me')], [false, 'control', { version: 'blue', counted: false, why: 'chosen by hand' }]);
  assert.deepEqual([p.isOn({ name: 'f', on: true, share: 1 }, 'x'), p.isOn({ name: 'f', on: true, share: 0 }, 'x'), p.isOn({ name: 'f', on: false, always: { x: 'on' } }, 'x')], [true, false, true]);
});

test('only what happened after a person met the test counts, and nobody who saw both versions', () => {
  const e = (person: string, name: string, at: number, version?: string) => ({ person, name, at, version });
  const { versions, leftOut } = p.countTest([
    e('a', 'buy', 1), e('a', 'seen', 2, 'control'), e('b', 'seen', 1, 'blue'), e('b', 'buy', 5), e('b', 'buy', 6), e('c', 'seen', 1, 'control'), e('c', 'seen', 2, 'blue'), e('c', 'buy', 3), e('d', 'buy', 4), e('team', 'seen', 1, 'blue'), e('team', 'buy', 2), e('f', 'seen', 1, 'control'), e('f', 'buy', 999),
  ], { goal: 'buy', within: 100, skip: ['team'], versions: ['control', 'blue'] });
  assert.deepEqual(versions.map((v: any) => [v.name, v.people, v.hits, v.sum]), [['control', 2, 0, 0], ['blue', 1, 1, 2]]);
  assert.equal(leftOut.sawTwoVersions, 1);
});

test('the numbers agree with the tables', () => {
  near(p.below(1.96), 0.975, 1e-4); near(p.below(-1.2816), 0.1, 1e-4);
  near(p.chanceOf(3.841, 1), 0.05, 1e-4); near(p.chanceOf(10.828, 1), 0.001, 1e-5); near(p.chanceOf(5.991, 2), 0.05, 1e-4); near(p.chanceOf(2, 5), 0.8491, 1e-3);
  assert.equal(p.peopleNeeded(0.04, 0.1), 38_400);
  assert.equal(p.daysNeeded(38_400, 5_000), 21);
});

test('no winner too early, none when the split is wrong, and a real one with its doubt', () => {
  const versions = (n: number, a: number, b: number, m = n) => [{ name: 'control', people: n, hits: a }, { name: 'blue', people: m, hits: b }];
  const clear = p.compareVersions(versions(4_000, 400, 520)).compared[0];
  near(clear.change, 0.3, 1e-9);
  assert.ok(clear.verdict === 'better' && clear.low > 0.1 && clear.high < 0.5 && clear.better > 0.999);
  near(p.compareVersions(versions(1_000, 100, 130)).compared[0].better, 0.967, 0.002);
  assert.equal(p.compareVersions(versions(40, 4, 12)).compared[0].verdict, 'too early');
  assert.equal(p.compareVersions(versions(4_000, 400, 408)).compared[0].verdict, 'no clear difference');
  const wrong = p.compareVersions(versions(4_000, 400, 520, 4_600));
  assert.deepEqual([wrong.compared[0].verdict, wrong.ready], ['split is wrong', false]);
  const money = p.compareVersions([{ name: 'a', people: 500, sum: 5_000, squares: 100_000 }, { name: 'b', people: 500, sum: 6_000, squares: 130_000 }], { kind: 'amount' }).compared[0];
  near(money.change, 0.2, 1e-9);
  assert.ok(money.low < 0.2 && money.high > 0.2 && money.better > 0.99);
});

test('one fault is one group, whatever numbers and names are in it; two places in the code are two', () => {
  const at = (name: string, file: string, line: number) => `TypeError: x\n    at ${name} (https://shop.test/assets/${file}:${line}:9)\n    at run (node_modules/react/index.js:1:1)`;
  const groups = p.groupErrors([
    { name: 'TypeError', message: "Cannot read 'title' of order 1234", stack: at('showOrder', 'main-3f9a81c2.js', 10), person: 'a', at: 1 }, { name: 'TypeError', message: "Cannot read 'name' of order 99", stack: at('showOrder', 'main-77ab01ff.js', 14), person: 'b', at: 9 },
    { name: 'TypeError', message: "Cannot read 'title' of order 5", stack: at('showCart', 'main-3f9a81c2.js', 88), person: 'a', at: 5 }]);
  assert.deepEqual(groups.map((g: any) => [g.times, g.people, g.first, g.last]), [[2, 2, 1, 9], [1, 1, 5, 5]]);
});

test('survey scores come with how sure they are', () => {
  const nps = p.surveyScore([10, 9, 9, 8, 3, '10', 'x', null], 'recommend', 20);
  assert.deepEqual([Math.round(nps.score), nps.answers, nps.unusable, nps.answered], [50, 6, 2, 0.3]);
  assert.ok(nps.margin > 40);
  assert.deepEqual([p.surveyScore([5, 4, 1, 2], 'happy').score, p.surveyScore([], 'effort').score], [50, null]);
});

test('looking every day finds hardly any false winner with anytime, and real ones are still found', () => {
  let seed = 7;
  const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const run = (rates: number[], anytime: boolean) => { const v = rates.map((_, i) => ({ name: `v${i}`, people: 0, hits: 0 })); for (let day = 0; day < 30; day += 1) { v.forEach((one, i) => { for (let k = 0; k < 200; k += 1) { one.people += 1; if (next() < rates[i]!) one.hits += 1; } }); if (/better|worse/.test(p.compareVersions(v, { anytime, expect: 12_000 }).compared[0].verdict)) return 1; } return 0; };
  const share = (rates: number[], anytime: boolean) => { let n = 0; for (let i = 0; i < 300; i += 1) n += run(rates, anytime); return n / 300; };
  assert.ok(share([0.1, 0.1], false) > 0.25, 'a plain result looked at daily misleads');
  assert.ok(share([0.1, 0.1], true) <= 0.05);
  assert.ok(share([0.1, 0.13], true) > 0.8);
});

test('who is new, stayed, came back and stopped adds up, in the time zone asked for', () => {
  const at = (day: string) => `${day}T12:00:00Z`, rows = p.comeAndGo([{ person: 'a', at: at('2026-11-02') }, { person: 'a', at: at('2026-11-10') }, { person: 'a', at: at('2026-11-24') }, { person: 'b', at: at('2026-11-08') }, { person: 'old', at: at('2026-11-11') }], { now: at('2026-11-25'), made: (id: string) => (id === 'old' ? '2025-01-01' : undefined) });
  assert.deepEqual(rows.map((r: any) => [r.start, r.new, r.stayed, r.back, r.stopped, r.open]), [['2026-11-02', 2, 0, 0, 0, false], ['2026-11-09', 0, 1, 1, 1, false], ['2026-11-16', 0, 0, 0, 2, false], ['2026-11-23', 0, 0, 1, 0, true]]);
  assert.equal(p.comeAndGo([{ person: 'x', at: '2026-11-01T20:00:00Z' }], { by: 'day', zone: 'Asia/Karachi', now: '2026-11-02T12:00:00Z' })[0].start, '2026-11-02');
  assert.deepEqual(p.comeAndGo([{ person: 'x', at: '2025-12-31T10:00:00Z' }], { by: 'month', now: '2026-01-05' }).map((r: any) => [r.start, r.stopped]), [['2025-12-01', 0], ['2026-01-01', 1]]);
});

test('the ways between two steps are counted by visit, and a step twice running counts once', () => {
  const walk = (person: string, from: number, names: string[]) => names.map((name, i) => ({ person, at: from + i * 1_000, name }));
  const ways = p.waysThrough([...walk('a', 0, ['home', 'home', 'list', 'item', 'pay']), ...walk('b', 0, ['home', 'list', 'item', 'pay']), ...walk('c', 0, ['home', 'help']), ...walk('c', 4e6, ['item', 'home', 'pay'])], { from: 'home', to: 'pay' });
  assert.deepEqual(ways.ways, [{ steps: ['home', 'list', 'item', 'pay'], people: 2, times: 2 }, { steps: ['home', 'pay'], people: 1, times: 1 }]);
  assert.deepEqual([ways.visits, ways.reached, ways.links.length], [4, 3, 4]);
  assert.deepEqual(p.waysThrough(walk('a', 0, ['1', '2', '3', '4', '5', '6', '7', '8']), { to: '8', steps: 4 }).ways[0].steps, ['1', '2', '…', '8']);
});
test('a tour that was seen is not shown again, and taps are heard only outside private places', () => {
  const g = globalThis as any, was = { document: g.document, localStorage: g.localStorage, add: g.addEventListener, remove: g.removeEventListener, location: g.location, innerWidth: g.innerWidth };
  try {
    g.document = { activeElement: null, body: {} }; g.localStorage = { getItem: (key: string) => (key === 'tour:first' ? 'done' : null) }; assert.equal(p.tour([{ at: '#a' }], { name: 'first' }).shown, false);
    let hear: any; g.addEventListener = (_: string, f: any) => { hear = f; }; g.removeEventListener = () => { hear = undefined; }; Object.defineProperty(g, 'location', { value: { pathname: '/x' }, configurable: true }); g.innerWidth = 400;
    const got: any[] = [], stop = p.watchTaps((tap: any) => got.push(tap)), el = (own: boolean) => { const e: any = { tagName: 'BUTTON', id: '', parentElement: null, closest: (s: string) => (s === '[data-private]' ? (own ? e : null) : e), getBoundingClientRect: () => ({ left: 100, top: 0, width: 50, height: 20 }) }; return e; };
    hear({ target: el(false), clientX: 125, clientY: 5 }); hear({ target: el(true), clientX: 125, clientY: 5 }); assert.deepEqual(got, [{ page: '/x', path: 'button', x: 0.5, y: 0.25, wide: 400 }]); stop(); assert.equal(hear, undefined);
  } finally { Object.assign(g, { document: was.document, localStorage: was.localStorage, addEventListener: was.add, removeEventListener: was.remove, innerWidth: was.innerWidth }); Object.defineProperty(g, 'location', { value: was.location, configurable: true, writable: true }); }
});
