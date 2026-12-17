import { describe, expect, it } from 'vitest';
import { decodeIcons, letterbox, newIcons } from '../icon-detect';

describe('icon detector decoding', () => {
  it('fits a wide picture into the square with padding above and below', () => {
    expect(letterbox(1280, 640)).toEqual({ w: 640, h: 320, dx: 0, dy: 160 });
    expect(letterbox(640, 640)).toEqual({ w: 640, h: 640, dx: 0, dy: 0 });
  });
  it('maps boxes back through the letterbox and keeps the stronger of two overlapping boxes', () => {
    const n = 4;
    const lb = letterbox(1280, 640); // image occupies y 160..480
    // box 0: centre (320, 320) size 64x64, score .9 ; box 1: almost the same, score .5 ; box 2: far away .8 ; box 3: below threshold
    const data = new Float32Array(5 * n);
    const set = (i: number, cx: number, cy: number, w: number, h: number, s: number) => { data[i] = cx; data[n + i] = cy; data[2 * n + i] = w; data[3 * n + i] = h; data[4 * n + i] = s; };
    set(0, 320, 320, 64, 64, 0.9);
    set(1, 324, 322, 64, 64, 0.5);
    set(2, 100, 200, 32, 32, 0.8);
    set(3, 500, 400, 32, 32, 0.05);
    const hits = decodeIcons(data, n, lb);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({ box: [0.45, 0.4, 0.55, 0.6], score: 0.9 });
    expect(hits[1]!.score).toBe(0.8);
  });
  it('drops detected boxes that a mark already covers', () => {
    const found = [{ box: [0.1, 0.1, 0.2, 0.2] as [number, number, number, number], score: 0.7 }, { box: [0.6, 0.6, 0.7, 0.7] as [number, number, number, number], score: 0.6 }];
    expect(newIcons(found, [{ box: [0.09, 0.09, 0.22, 0.22] }])).toEqual([found[1]]);
  });
});
