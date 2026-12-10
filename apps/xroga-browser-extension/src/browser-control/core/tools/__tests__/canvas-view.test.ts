import { describe, expect, it } from 'vitest';
import { planView } from '../canvas-view';

describe('planView', () => {
  it('zooms in with Control held, one wheel click per event, at the given point', () => {
    const plan = planView('zoom', { x: 300, y: 200 }, undefined, 3);
    expect(plan).toHaveLength(3);
    for (const s of plan) expect(s).toEqual({ point: { x: 300, y: 200 }, dx: 0, dy: -100, ctrl: true });
  });
  it('zooms out with a positive wheel delta', () => {
    const plan = planView('zoom', { x: 10, y: 10 }, undefined, -2);
    expect(plan.map(s => s.dy)).toEqual([100, 100]);
  });
  it('caps zoom at 20 clicks and does nothing for zero', () => {
    expect(planView('zoom', { x: 1, y: 1 }, undefined, 99)).toHaveLength(20);
    expect(planView('zoom', { x: 1, y: 1 }, undefined, 0)).toHaveLength(0);
  });
  it('pans so that the content follows the pointer from start to end, without Control', () => {
    const plan = planView('pan', { x: 500, y: 400 }, { x: 300, y: 450 }, 0);
    const dx = plan.reduce((a, s) => a + s.dx, 0);
    const dy = plan.reduce((a, s) => a + s.dy, 0);
    expect(dx).toBeCloseTo(200);
    expect(dy).toBeCloseTo(-50);
    expect(plan.every(s => !s.ctrl)).toBe(true);
  });
  it('splits a long pan into steps of at most 400 pixels', () => {
    const plan = planView('pan', { x: 1500, y: 100 }, { x: 100, y: 100 }, 0);
    expect(plan.length).toBe(4);
    expect(Math.max(...plan.map(s => Math.abs(s.dx)))).toBeLessThanOrEqual(400);
  });
  it('a pan without an end does nothing', () => {
    expect(planView('pan', { x: 1, y: 1 }, undefined, 0)).toEqual([]);
  });
});
