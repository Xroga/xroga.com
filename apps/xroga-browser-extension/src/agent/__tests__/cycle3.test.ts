import { describe, expect, it } from 'vitest';
import type { Result } from '@src/browser-control';
import { Guards } from '../guards';

const same = { ok: true, text: '', receipt: { effect: { verdict: 'none', signals: [] } } } as unknown as Result;

describe('a three-step cycle', () => {
  const run = (names: string[]) => {
    const g = new Guards();
    return names.map(n => g.record('hover', { target: { name: n } }, same, false));
  };
  it('is named once it has gone round a few times', () => {
    const said = run(Array.from({ length: 12 }, (_, i) => 'abc'[i % 3]!));
    expect(said.some(v => /repeating the same calls/.test(v.nudge ?? ''))).toBe(true);
    expect(said.every(v => !v.stop && !v.finish)).toBe(true);
  });
  it('is not seen in calls that keep moving on', () => {
    const said = run(Array.from({ length: 12 }, (_, i) => `item ${i}`));
    expect(said.some(v => /repeating the same calls/.test(v.nudge ?? ''))).toBe(false);
  });
});
