import { describe, expect, it } from 'vitest';
import { MAX_AUTO, clearCutOff, markCutOff, takeToResume } from '../auto-resume';

const memory = () => {
  const data: Record<string, unknown> = {};
  return { get: async (k: string) => ({ [k]: data[k] }), set: async (i: Record<string, unknown>) => void Object.assign(data, i) };
};

describe('auto resume', () => {
  it('resumes a run that was cut off, once per cut-off', async () => {
    const s = memory();
    await markCutOff('c1', s);
    expect(await takeToResume(s)).toEqual(['c1']);
    expect(await takeToResume(s)).toEqual([]);
  });
  it('never resumes a run the person paused or stopped', async () => {
    const s = memory();
    await markCutOff('c1', s);
    await clearCutOff('c1', s);
    expect(await takeToResume(s)).toEqual([]);
  });
  it('gives up after a few resumes so a dropping connection cannot loop', async () => {
    const s = memory();
    for (let i = 0; i < MAX_AUTO; i++) {
      await markCutOff('c1', s);
      expect(await takeToResume(s)).toEqual(['c1']);
    }
    await markCutOff('c1', s);
    expect(await takeToResume(s)).toEqual([]);
  });
});

describe('long tasks are never given up on', () => {
  it('counts only quick repeated cuts: a run that held for ten minutes starts again', async () => {
    const { markCutOff, takeToResume, MAX_AUTO, STABLE_MS } = await import('../auto-resume');
    const data: Record<string, unknown> = {};
    const store = { get: async (k: string) => ({ [k]: data[k] }), set: async (i: Record<string, unknown>) => { Object.assign(data, i); } };
    let now = 1_000_000;
    for (let i = 0; i < MAX_AUTO; i++) { await markCutOff('c', store); expect(await takeToResume(store, now)).toEqual(['c']); now += 1000; }
    await markCutOff('c', store);
    expect(await takeToResume(store, now)).toEqual([]);
    await markCutOff('c', store);
    for (let i = 0; i < 20; i++) { now += STABLE_MS + 1; await markCutOff('c', store); expect(await takeToResume(store, now)).toEqual(['c']); }
  });
});

describe('takeOne (a run the worker restart cut off)', () => {
  const mem = () => { const d: Record<string, unknown> = {}; return { get: async (k: string) => ({ [k]: d[k] }), set: async (i: Record<string, unknown>) => { Object.assign(d, i); } }; };
  it('resumes only the marked conversation, and counts quick repeats up to the limit', async () => {
    const { markCutOff, takeOne, MAX_AUTO } = await import('../auto-resume');
    const store = mem();
    expect(await takeOne('a', store)).toBe(false);
    for (let i = 0; i < MAX_AUTO; i++) { await markCutOff('a', store); expect(await takeOne('a', store, 1000 + i)).toBe(true); }
    await markCutOff('a', store);
    expect(await takeOne('a', store, 2000)).toBe(false);
  });
});
