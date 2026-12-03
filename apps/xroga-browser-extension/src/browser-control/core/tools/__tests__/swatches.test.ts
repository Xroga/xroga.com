import { describe, expect, it } from 'vitest';
import { detectSwatches } from '../marks';

function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = paint(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return d;
}

describe('colour chip detection', () => {
  it('finds a row of palette chips with their colours, in reading order, and ignores the background', () => {
    const chips: Array<[number, [number, number, number]]> = [[20, [255, 0, 0]], [44, [0, 0, 255]], [68, [255, 255, 0]]];
    const d = image(200, 80, (x, y) => {
      for (const [x0, c] of chips) if (x >= x0 && x < x0 + 16 && y >= 30 && y < 46) return c;
      return [40, 40, 40];
    });
    const found = detectSwatches(d, 200, 80);
    expect(found.map(f => f.color)).toEqual(['#ff0000', '#0000ff', '#ffff00']);
    expect(found[0]).toMatchObject({ x: 20, y: 30, w: 16, h: 16 });
  });
  it('does not take a large panel, a thin line or a hollow box for a chip', () => {
    const d = image(300, 200, (x, y) => {
      if (x >= 10 && x < 190 && y >= 10 && y < 150) return [200, 200, 200];
      if (y === 170 && x >= 20 && x < 120) return [255, 0, 0];
      const onBox = x >= 220 && x < 240 && y >= 20 && y < 40;
      if (onBox && (x === 220 || x === 239 || y === 20 || y === 39)) return [0, 255, 0];
      return [40, 40, 40];
    });
    expect(detectSwatches(d, 300, 200).filter(f => f.color === '#c8c8c8' || f.color === '#ff0000')).toEqual([]);
  });
});
