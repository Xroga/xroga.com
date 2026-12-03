import { describe, expect, it } from 'vitest';
import { pixelPlace, rememberShot } from '../marks';

describe('pixel places', () => {
  it('turns a pixel read off the last screenshot into a place on the page', () => {
    const tab = {};
    expect(pixelPlace(tab, [10, 10])).toHaveProperty('reason');
    rememberShot(tab, 1000, 500);
    const p = pixelPlace(tab, [250, 125]);
    expect(p).toEqual({ at: [0.25, 0.25] });
    expect(pixelPlace(tab, [1200, 10])).toHaveProperty('reason');
  });
  it('maps a pixel of an enlarged region back to the page', () => {
    const tab = {};
    rememberShot(tab, 800, 400, [0.5, 0.5, 1, 1]);
    const p = pixelPlace(tab, [400, 200]) as { at: [number, number] };
    expect(p.at[0]).toBeCloseTo(0.75);
    expect(p.at[1]).toBeCloseTo(0.75);
  });
});

import { rememberMarks, snapToMark } from '../marks';

describe('snapping a press to the control it was aimed at', () => {
  it('moves a press inside a small control to its centre and leaves open space alone', () => {
    const tab = {};
    rememberMarks(tab, 'https://a.example/', [{ n: 1, x: 100, y: 100, w: 20, h: 20, cx: 110, cy: 110 }], 1000, 1000);
    const hit = snapToMark(tab, 'https://a.example/', [0.103, 0.118]);
    expect(hit?.mark).toBe(1);
    expect(hit?.at[0]).toBeCloseTo(0.11);
    expect(hit?.at[1]).toBeCloseTo(0.11);
    expect(snapToMark(tab, 'https://a.example/', [0.5, 0.5])).toBeUndefined();
    expect(snapToMark(tab, 'https://other.example/', [0.103, 0.118])).toBeUndefined();
  });
  it('never snaps into a large region such as a drawing area', () => {
    const tab = {};
    rememberMarks(tab, 'https://a.example/', [{ n: 1, x: 100, y: 100, w: 600, h: 600, cx: 400, cy: 400 }], 1000, 1000);
    expect(snapToMark(tab, 'https://a.example/', [0.3, 0.3])).toBeUndefined();
  });
});
