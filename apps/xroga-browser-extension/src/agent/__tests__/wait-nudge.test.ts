import { describe, expect, it } from 'vitest';
import type { Result } from '@src/browser-control';
import { Guards } from '../guards';

const ok = { ok: true, text: 'cells' } as unknown as Result;
describe('waiting with nothing done between', () => {
  it('is named at the fourth wait, looking in between, and never stops the run', () => {
    const g = new Guards();
    const said = [1, 2, 3, 4].map(n => {
      g.record('snapshot', { n }, ok, false);
      return g.record('wait', { timeoutMs: 1000 + n }, ok, false);
    });
    expect(said.slice(0, 3).every(v => v.nudge === undefined)).toBe(true);
    expect(said[3]!.nudge).toMatch(/waited 4 times/);
    expect(said[3]!.finish).toBeUndefined();
  });
  it('starts over after an action', () => {
    const g = new Guards();
    for (let i = 0; i < 3; i++) g.record('wait', { timeoutMs: i + 1 }, ok, false);
    g.record('click', { target: { ref: 'e1' } }, ok, false);
    expect(g.record('wait', { timeoutMs: 9 }, ok, false).nudge).toBeUndefined();
  });
});
