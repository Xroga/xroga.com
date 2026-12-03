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
