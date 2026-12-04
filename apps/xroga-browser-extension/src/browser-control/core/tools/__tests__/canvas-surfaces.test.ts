import { describe, expect, it } from 'vitest';
import { describeSurfaces, probeSurfaces } from '../canvas-surfaces';
import { CanvasArgsSchema } from '../../../protocol/schemas';

const box = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, width: w, height: h });
const el = (r: ReturnType<typeof box>, extra: Record<string, unknown> = {}) => ({ getBoundingClientRect: () => r, querySelectorAll: () => [], getAttribute: () => null, ...extra });

describe('canvas discovery', () => {
  it('finds a canvas and an SVG and adds frame offsets for a same-origin iframe', () => {
    const innerDoc = { querySelectorAll: (sel: string) => (sel === 'canvas' ? [{ ...el(box(10, 20, 500, 400)), width: 1000, height: 800 }] : []), body: {} };
    const frame = { ...el(box(100, 50, 600, 500)), contentWindow: { document: innerDoc, innerWidth: 600, innerHeight: 500 }, getAttribute: (n: string) => (n === 'title' ? 'editor' : null) };
    const doc = {
      querySelectorAll: (sel: string) => {
        if (sel === 'svg') return [{ ...el(box(0, 0, 300, 200)), querySelectorAll: () => [1, 2, 3] }];
        if (sel === 'iframe') return [frame];
        return [];
      },
    };
    const report = probeSurfaces({ document: doc, innerWidth: 1000, innerHeight: 700 } as unknown as Window);
    const canvas = report.surfaces.find(s => s.kind === 'canvas')!;
    expect(canvas.frame).toBe('editor');
    expect(canvas.rect.x).toBe(110);
    expect(canvas.rect.y).toBe(70);
    expect(report.surfaces.find(s => s.kind === 'svg')!.shapes).toBe(3);
    expect(describeSurfaces(report).join(' ')).toContain('surface 1');
  });
  it('says so when nothing is found', () => {
    expect(describeSurfaces({ viewport: { w: 1, h: 1 }, surfaces: [], primary: 0 })[0]).toContain('No canvas or SVG');
  });
  it('is a canvas action', () => {
    expect(CanvasArgsSchema.safeParse({ action: 'map' }).success).toBe(true);
  });
});
