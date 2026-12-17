import { describe, expect, it } from 'vitest';
import { KERNELS, convolve } from '../image-ops';
import { convolveOf } from '../image-spec';

const flat = (w: number, h: number, v: number) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([v, v, v, 255], i * 4);
  return px;
};

describe('convolve', () => {
  it('the identity kernel changes nothing', () => {
    const px = flat(4, 4, 90);
    px.set([200, 10, 30, 255], 5 * 4);
    const before = [...px];
    convolve(px, 4, 4, [[0, 0, 0], [0, 1, 0], [0, 0, 0]]);
    expect([...px]).toEqual(before);
  });

  it('a box kernel averages: one bright pixel spreads into its neighbours', () => {
    const px = flat(5, 5, 0);
    px.set([255, 255, 255, 255], 12 * 4);
    convolve(px, 5, 5, KERNELS.box!);
    expect(px[12 * 4]).toBe(28); // 255 / 9
    expect(px[11 * 4]).toBe(28);
    expect(px[0]).toBe(0);
  });

  it('edge finds the border of a shape and leaves a flat area black; transparency stays', () => {
    const px = flat(6, 6, 0);
    for (let y = 0; y < 6; y++) for (let x = 3; x < 6; x++) px.set([255, 255, 255, 200], (y * 6 + x) * 4);
    convolve(px, 6, 6, KERNELS.edge!);
    expect(px[(3 * 6 + 0) * 4]).toBe(0); // far from the edge
    expect(px[(3 * 6 + 5) * 4]).toBe(0); // inside the white part
    expect(px[(3 * 6 + 3) * 4]).toBeGreaterThan(200); // the white side of the border
    expect(px[(3 * 6 + 3) * 4 + 3]).toBe(200);
  });

  it('scale and offset: emboss with an offset lifts the flat grey', () => {
    const px = flat(4, 4, 100);
    convolve(px, 4, 4, KERNELS.emboss!, 1, 128);
    expect(px[5 * 4]).toBe(128 + 100); // the emboss kernel sums to 1
  });
});

describe('convolveOf', () => {
  it('reads a name, a kernel or an object, and refuses the rest', () => {
    expect(convolveOf('Edge')).toEqual({ kernel: KERNELS.edge, offset: 0 });
    expect(convolveOf([[0, 1, 0], [1, 1, 1], [0, 1, 0]])).toEqual({ kernel: [[0, 1, 0], [1, 1, 1], [0, 1, 0]], offset: 0 });
    expect(convolveOf({ kernel: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], scale: 9, offset: 300 })).toMatchObject({ scale: 9, offset: 255 });
    expect(convolveOf('nonsense')).toBeUndefined();
    expect(convolveOf([[1, 1], [1, 1]])).toBeUndefined();
    expect(convolveOf([[1, 1, 1], [1, 1], [1, 1, 1]])).toBeUndefined();
    expect(convolveOf({ kernel: Array.from({ length: 9 }, () => Array(9).fill(1)) })).toBeUndefined();
  });
});
