import { describe, expect, it } from 'vitest';
import { CanvasArgsSchema } from '../../../protocol/schemas';

describe('canvas compound steps', () => {
  it('accepts a drag that picks the tool and fills', () => {
    const r = CanvasArgsSchema.parse({ action: 'drag', px: [10, 10], toPx: [50, 50], tool: 'F6', fill: 'blue' });
    expect(r.tool).toBe('F6');
    expect(r.fill).toBe('blue');
  });
  it('accepts move, field and from', () => {
    expect(CanvasArgsSchema.safeParse({ action: 'move', from: [1, 2], toPx: [3, 4] }).success).toBe(true);
    expect(CanvasArgsSchema.safeParse({ action: 'field', px: [1, 2], text: '3' }).success).toBe(true);
  });
  it('accepts scan with a step', () => {
    expect(CanvasArgsSchema.safeParse({ action: 'scan', px: [10, 100], toPx: [10, 600], step: 28 }).success).toBe(true);
  });
});
