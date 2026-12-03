import { describe, expect, it } from 'vitest';
import { designSpec, specFromArgs } from '../design-image';
import { normalizeSpec } from '../compose-spec';

const full = { kind: 'square', theme: 'navy', eyebrow: 'Custom software', headline: 'Off-the-shelf software is costing you more than you think', subline: 'We build the tool your business needs: fixed scope, milestone delivery.', points: ['Built around how your team works', 'Connects to the systems you already use'], cta: 'Message me to scope your build', footer: 'Fixed scope · Milestone delivery' };

describe('designSpec', () => {
  it('makes a composition the composer accepts, at the size of the kind', () => {
    for (const [kind, w, h] of [['square', 1080, 1080], ['link', 1200, 628], ['story', 1080, 1920], ['thumbnail', 1280, 720], ['banner', 1584, 396], ['portrait', 1080, 1350]] as const) {
      const made = designSpec({ ...full, kind });
      const n = normalizeSpec(made.spec);
      expect(n.ok, `${kind}: ${n.ok ? '' : n.errors.join('; ')}`).toBe(true);
      if (n.ok) expect([n.spec.width, n.spec.height, n.spec.format]).toEqual([w, h, 'png']);
    }
  });

  it('keeps every text inside the picture and above the button', () => {
    const made = designSpec(full, (t, px) => t.length * px * 0.46);
    const layers = (made.spec.clips as { layers: Record<string, unknown>[] }[])[0]!.layers;
    for (const l of layers.filter(x => x.type === 'title')) {
      const p = l.position as { x: number; y: number };
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(1);
    }
    expect(made.notes).toEqual([]);
  });

  it('leaves out what does not fit and says so, instead of drawing text over the button', () => {
    const made = designSpec({ kind: 'banner', headline: 'A very long headline that cannot possibly fit in a short wide banner without crowding', subline: 'And a supporting line', points: ['one', 'two', 'three', 'four'], cta: 'Go', footer: 'footer' });
    expect(made.notes.join(' ')).toMatch(/left out|long for this size/);
  });

  it('turns text colour to a readable one on a custom light background and rejects bad colours', () => {
    const made = designSpec({ headline: 'Hello', theme: { background: ['#FFFFFF', '#EEEEEE'], accent: 'not-a-colour' } });
    const titles = (made.spec.clips as { layers: Record<string, unknown>[] }[])[0]!.layers.filter(l => l.type === 'title');
    expect(titles[0]!.color).toBe('#0F172A');
    expect(normalizeSpec(made.spec).ok).toBe(true);
  });

  it('draws icons in a round tile and beside points, accepts only known names, and the composer takes the icon layer', () => {
    const made = designSpec({ headline: 'Hello', icon: 'rocket', points: [{ text: 'Fast', icon: 'zap' }, { text: 'Safe', icon: 'not-an-icon' }, 'Plain'] }, (t, px) => t.length * px * 0.46);
    const layers = (made.spec.clips as { layers: Record<string, unknown>[] }[])[0]!.layers;
    expect(layers.filter(l => l.type === 'icon').map(l => l.name)).toEqual(['rocket', 'zap']);
    expect(made.notes.join(' ')).toContain('not-an-icon');
    expect(normalizeSpec(made.spec).ok).toBe(true);
    const bad = normalizeSpec({ format: 'png', clips: [{ duration: 1, layers: [{ type: 'icon', name: 'nope' }] }] });
    expect(bad.ok).toBe(false);
  });

  it('specFromArgs builds the design when given, and passes a hand-written spec through', () => {
    expect((specFromArgs({ design: full }).spec as { format: string }).format).toBe('png');
    const own = { clips: [] };
    expect(specFromArgs({ spec: own }).spec).toBe(own);
  });
});
