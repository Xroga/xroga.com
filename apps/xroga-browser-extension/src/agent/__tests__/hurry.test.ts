import { expect, it } from 'vitest';
import { createHurry } from '../subagents';

const after = <T,>(ms: number, v: T) => new Promise<T>(done => setTimeout(() => done(v), ms));

it('one stuck page does not hold a batch, and is named instead of lost', async () => {
  const hurry = createHurry(4, 50);
  const began = Date.now();
  const read = (ms: number) => { const p = Symbol(); hurry.begin(p); return hurry.within(p, () => after(ms, 'page'), s => `left out after ${s} s`); };
  const got = await Promise.all([read(20), read(30), read(40), read(60_000)]);
  expect(got.slice(0, 3)).toEqual(['page', 'page', 'page']);
  expect(got[3]).toMatch(/^left out after 5 s/);
  expect(Date.now() - began).toBeLessThan(7_000);
}, 10_000);

it('a page still waiting for its turn, or one of only two, is never dropped', async () => {
  const waiting = createHurry(3, 20);
  const quick = [Symbol(), Symbol()].map(p => { waiting.begin(p); return waiting.within(p, () => after(5, 'page'), () => 'left out'); });
  const queued = waiting.within(Symbol(), () => after(5_600, 'page'), () => 'left out');
  const two = createHurry(2, 20);
  const pair = [5, 5_600].map(ms => { const p = Symbol(); two.begin(p); return two.within(p, () => after(ms, 'page'), () => 'left out'); });
  expect(await Promise.all([...quick, queued, ...pair])).toEqual(Array(5).fill('page'));
}, 10_000);
