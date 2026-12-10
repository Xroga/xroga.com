import { describe, expect, it } from 'vitest';
import { drawnParts, outlinePaths, pathLength, slicePath } from '../shape-draw';

describe('shapes that draw themselves', () => {
  it('rectangle outline has the perimeter and starts at the top-left', () => {
    const [p] = outlinePaths('rect', 10, 20, 100, 50);
    expect(p![0]).toEqual([10, 20]);
    expect(pathLength(p!)).toBeCloseTo(300, 6);
  });
  it('ellipse outline approaches its circumference', () => {
    const [p] = outlinePaths('ellipse', 0, 0, 100, 100);
    expect(pathLength(p!)).toBeGreaterThan(Math.PI * 100 * 0.999);
    expect(p![0]![1]).toBeCloseTo(0, 6);
  });
  it('a slice cuts exactly at the fractions', () => {
    const line = [[0, 0], [100, 0]] as const;
    expect(slicePath(line, 0, 0.25)).toEqual([[0, 0], [25, 0]]);
    expect(slicePath(line, 0.5, 1)).toEqual([[50, 0], [100, 0]]);
    expect(slicePath(line, 0.5, 0.5)).toEqual([]);
  });
  it('drawn so far grows with the fraction and is whole at 1', () => {
    const paths = outlinePaths('rect', 0, 0, 100, 100);
    const len = (f: number) => drawnParts(paths, f).reduce((s, p) => s + pathLength(p), 0);
    expect(len(0)).toBe(0);
    expect(len(0.5)).toBeCloseTo(200, 6);
    expect(len(1)).toBeCloseTo(400, 6);
  });
  it('a passing flash is a fifth of the outline and gone at the ends', () => {
    const paths = outlinePaths('rect', 0, 0, 100, 100);
    const len = (f: number) => drawnParts(paths, f, true).reduce((s, p) => s + pathLength(p), 0);
    expect(len(0)).toBe(0);
    expect(len(0.5)).toBeCloseTo(80, 6);
    expect(len(1)).toBeLessThan(1e-6);
  });
  it('an arrow has a shaft and a head, drawn in order over their total length', () => {
    const paths = outlinePaths('arrow', 0, 0, 200, 0);
    expect(paths).toHaveLength(2);
    const all = drawnParts(paths, 1);
    expect(all).toHaveLength(2);
    expect(drawnParts(paths, 0.4)).toHaveLength(1);
  });
});
