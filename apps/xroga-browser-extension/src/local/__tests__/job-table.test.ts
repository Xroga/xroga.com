import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { JobTable, LEGACY_JOBS_KEY, type LegacyStore } from '../job-table';

const legacy = (data: Record<string, unknown> = {}) => {
  const store: Record<string, unknown> = { ...data };
  const api: LegacyStore = { get: async k => ({ [k]: store[k] }), remove: async k => { delete store[k]; } };
  return { api, store };
};
let n = 0; const fresh = () => 'jobs-' + ++n + Math.random();
const job = (id: string, extra: object = {}) => ({ id, label: id, state: 'running', ...extra });

describe('job table', () => {
  it('saves and loads jobs, writing only what changed and deleting what was removed', async () => {
    const t = new JobTable<ReturnType<typeof job>>(legacy().api, fresh());
    await t.save({ a: job('a'), b: job('b') });
    expect(Object.keys(await t.load()).sort()).toEqual(['a', 'b']);
    await t.save({ a: job('a', { state: 'completed' }) });
    const now = await t.load();
    expect(Object.keys(now)).toEqual(['a']); expect(now.a.state).toBe('completed');
  });
  it('moves a table left by the earlier version, once, and removes the old copy', async () => {
    const l = legacy({ [LEGACY_JOBS_KEY]: { x: job('x'), y: job('y') } });
    const name = fresh();
    const t = new JobTable<ReturnType<typeof job>>(l.api, name);
    expect(Object.keys(await t.load()).sort()).toEqual(['x', 'y']);
    expect(l.store[LEGACY_JOBS_KEY]).toBeUndefined();
    expect(Object.keys(await new JobTable<ReturnType<typeof job>>(l.api, name).load()).sort()).toEqual(['x', 'y']);
  });
  it('keeps big jobs out of any key/value quota and clears on request', async () => {
    const t = new JobTable<ReturnType<typeof job>>(legacy().api, fresh());
    await t.save({ a: job('a', { result: 'r'.repeat(5_000_000) }) });
    expect((await t.load()).a).toMatchObject({ id: 'a' });
    await t.clear();
    expect(await t.load()).toEqual({});
  });
});
