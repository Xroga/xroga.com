import { describe, expect, it } from 'vitest';
import { fitDrawDrag } from '../canvas-fit';

const page = { x0: 0, y0: 0, x1: 1000, y1: 600 };

describe('fitDrawDrag', () => {
  it('keeps both ends inside the page', () => {
    const r = fitDrawDrag({ x: -50, y: 100 }, { x: 1200, y: 700 }, page);
    expect(r.start.x).toBeGreaterThanOrEqual(6);
    expect(r.end.x).toBeLessThanOrEqual(994);
    expect(r.end.y).toBeLessThanOrEqual(594);
  });
  it('makes a square exactly equal and inside', () => {
    const r = fitDrawDrag({ x: 900, y: 100 }, { x: 1100, y: 250 }, page, { square: true });
    expect(Math.abs(r.end.x - r.start.x)).toBe(Math.abs(r.end.y - r.start.y));
    expect(r.end.x).toBeLessThanOrEqual(994);
  });
  it('keeps direction when dragging up-left', () => {
    const r = fitDrawDrag({ x: 500, y: 400 }, { x: 400, y: 250 }, page, { square: true });
    expect(r.end.x).toBeLessThan(r.start.x);
    expect(r.end.y).toBeLessThan(r.start.y);
    expect(r.start.x - r.end.x).toBe(r.start.y - r.end.y);
  });
});
