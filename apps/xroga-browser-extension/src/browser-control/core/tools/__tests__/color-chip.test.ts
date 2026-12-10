import { describe, expect, it } from 'vitest';
import { colorCentre, parseColor, rememberMarks } from '../marks';

const chip = (n: number, x: number, color: string) => ({ n, x, y: 700, w: 20, h: 20, cx: x + 10, cy: 710, color }) as never;

describe('colour chips by colour', () => {
  it('parses hex and plain names', () => {
    expect(parseColor('#ff0000')).toEqual([255, 0, 0]);
    expect(parseColor('blue')).toEqual([0, 0, 255]);
    expect(parseColor('nonsense')).toBeUndefined();
  });

  it('finds the chip of the colour whatever its number, and survives a renumbering', () => {
    const tab = {};
    rememberMarks(tab, 'https://app/', [chip(112, 400, '#0000ff'), chip(113, 430, '#808080'), chip(116, 500, '#ff0000')], 1000, 800);
    const blue = colorCentre(tab, 'https://app/', 'blue');
    expect('at' in blue && blue.hex).toBe('#0000ff');
    // a later picture numbers everything differently and shows only a crop without the palette: the chips are still known
    rememberMarks(tab, 'https://app/', [{ n: 1, x: 10, y: 10, w: 50, h: 50, cx: 35, cy: 35 } as never], 1000, 800);
    const red = colorCentre(tab, 'https://app/', '#ff0000');
    expect('at' in red && red.at[0]).toBeCloseTo(0.51, 2);
  });

  it('refuses a colour with no chip near it and says which chips exist', () => {
    const tab = {};
    rememberMarks(tab, 'https://app/', [chip(1, 100, '#0000ff')], 1000, 800);
    const r = colorCentre(tab, 'https://app/', 'yellow');
    expect('reason' in r && r.reason).toContain('#0000ff');
  });
});
