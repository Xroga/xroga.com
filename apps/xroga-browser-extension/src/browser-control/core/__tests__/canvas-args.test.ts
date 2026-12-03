import { describe, expect, it } from 'vitest';
import { CanvasArgsSchema } from '../../protocol/schemas';
import { repairCanvasArgs } from '../controller';

describe('canvas argument repair', () => {
  it('moves pixel values given as fractions to px and toPx', () => {
    const fixed = repairCanvasArgs({ action: 'drag', at: [640, 300], to: [700, 380], intent: 'draw a shape' });
    expect(CanvasArgsSchema.safeParse(fixed).success).toBe(true);
    expect(fixed).toMatchObject({ px: [640, 300], toPx: [700, 380] });
  });
  it('accepts x, y and from, and leaves real fractions alone', () => {
    expect(repairCanvasArgs({ action: 'click', x: 10, y: 20, intent: 'press a button' })).toMatchObject({ px: [10, 20] });
    expect(repairCanvasArgs({ action: 'drag', from: [5, 6], toX: 7, toY: 8, intent: 'drag it' })).toMatchObject({ px: [5, 6], toPx: [7, 8] });
    const frac = { action: 'click', at: [0.4, 0.5], intent: 'press a button' };
    expect(repairCanvasArgs(frac)).toEqual(frac);
  });
});
