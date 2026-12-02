import { describe, expect, it } from 'vitest';
import type { Result } from '@src/browser-control';
import { Guards } from '../guards';

const changed = () =>
  ({ ok: true, text: '', receipt: { action: 'x', mechanism: 'pointer', dispatched: true, effect: { verdict: 'changed', signals: ['request: GET'] } } }) as unknown as Result;
const click = (g: Guards, ref: string) => g.record('click', { target: { ref } }, changed(), false);

const clickNamed = (g: Guards, name: string) => g.record('click', { target: { role: 'tab', name } }, changed(), false);

describe('the revisit guard', () => {
  it('counts controls named by role and name as well as by ref', () => {
    const g = new Guards();
    const verdicts: Array<string | undefined> = [];
    for (let round = 0; round < 3; round++) for (const name of ['A', 'B', 'C']) verdicts.push(clickNamed(g, name).nudge);
    expect(verdicts.find(Boolean)).toMatch(/same 3 controls 3 times each/);
  });

  it('tells an agent that cycles through the same four tabs to answer from what it saw', () => {
    const g = new Guards();
    const verdicts: Array<string | undefined> = [];
    for (let round = 0; round < 3; round++) for (const ref of ['t1', 't2', 't3', 't4']) verdicts.push(click(g, ref).nudge);
    const nudge = verdicts.find(Boolean);
    expect(nudge).toMatch(/same 4 controls 3 times each/);
    expect(nudge).toMatch(/Answer now/);
  });

  it('does not nudge a walk through the tabs once, nor one control pressed again and again (Next)', () => {
    const g = new Guards();
    for (const ref of ['t1', 't2', 't3', 't4']) expect(click(g, ref).nudge).toBeUndefined();
    const h = new Guards();
    // The ordinary repeat guard may speak here; the revisit guard must not.
    for (let i = 0; i < 12; i++) expect(click(h, 'next').nudge ?? '').not.toMatch(/times each/);
  });
});
