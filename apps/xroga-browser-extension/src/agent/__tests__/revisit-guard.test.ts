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
    expect(verdicts.filter(Boolean).join(' | ')).toMatch(/same 3 controls 3 times each/);
  });

  it('tells an agent that cycles through the same four tabs to answer from what it saw', () => {
    const g = new Guards();
    const verdicts: Array<string | undefined> = [];
    for (let round = 0; round < 3; round++) for (const ref of ['t1', 't2', 't3', 't4']) verdicts.push(click(g, ref).nudge);
    const nudges = verdicts.filter(Boolean).join(' | ');
    expect(nudges).toMatch(/same 4 controls 3 times each/);
    expect(nudges).toMatch(/Answer now/);
  });

  it('does not nudge a walk through the tabs once, nor one control pressed again and again (Next)', () => {
    const g = new Guards();
    for (const ref of ['t1', 't2', 't3', 't4']) expect(click(g, ref).nudge ?? '').not.toMatch(/times each/);
    const h = new Guards();
    // The ordinary repeat guard may speak here; the revisit guard must not.
    for (let i = 0; i < 12; i++) expect(click(h, 'next').nudge ?? '').not.toMatch(/times each/);
  });
});

describe('the escape from an ignored loop', () => {
  it('offers only done after the third ignored warning, and not before', () => {
    const g = new Guards();
    const finishAt: number[] = [];
    let call = 0;
    for (let round = 0; round < 8; round++) for (const ref of ['t1', 't2', 't3', 't4']) { call++; if (click(g, ref).finish) finishAt.push(call); }
    expect(finishAt.length).toBeGreaterThan(0);
    expect(finishAt[0]).toBeGreaterThan(8);
  });
});

describe('the one-action-per-turn nudge', () => {
  it('knows a request with several steps from a single one', async () => {
    const { looksMultiStep } = await import('../loop');
    expect(looksMultiStep('Open https://excalidraw.com in this tab and draw a blue rectangle with a label, with an arrow to a second rectangle and then export nothing.')).toBe(true);
    expect(looksMultiStep('What is the title of https://example.com ?')).toBe(false);
  });
  it('asks for a batch after two actions in a row without a look, and not before', () => {
    const g = new Guards();
    const seen: Array<string | undefined> = [];
    for (let i = 1; i <= 2; i++) seen.push(g.record('canvas', { action: 'click', at: [0.1 * i, 0.2] }, changed(), false).nudge);
    expect(seen[0] ?? '').not.toMatch(/actions in a row/);
    expect(seen[1]).toMatch(/2 actions in a row, one per turn/);
  });
  it('starts over after a look', () => {
    const g = new Guards();
    g.record('click', { target: { ref: 'a1' } }, changed(), false);
    g.record('screenshot', {}, changed(), false);
    expect(g.record('click', { target: { ref: 'z' } }, changed(), false).nudge ?? '').not.toMatch(/actions in a row/);
  });
});
