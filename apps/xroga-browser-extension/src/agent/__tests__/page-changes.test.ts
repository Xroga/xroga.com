import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkPage, diffLines, forgetPage, normalise, renderChange } from '../page-changes';

const store: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) } } });
});

describe('page changes', () => {
  it('ignores element references and spacing, and counts repeated lines', () => {
    expect(normalise('Price  [e12] $10\n\n  Stock [e13] in stock')).toEqual(['Price $10', 'Stock in stock']);
    expect(diffLines(['a', 'a', 'b'], ['a', 'c'])).toEqual({ added: ['c'], removed: ['a', 'b'] });
  });

  it('first check keeps the page, the second reports what changed, an identical third says unchanged', async () => {
    const first = await checkPage('https://shop.example/item#x', 'Price $10\nIn stock', true, 1000);
    expect(first.status).toBe('new');
    const second = await checkPage('https://shop.example/item', 'Price $12\nIn stock', true, 2000);
    expect(second.status).toBe('changed');
    expect(second.added).toEqual(['Price $12']);
    expect(second.removed).toEqual(['Price $10']);
    expect(renderChange('https://shop.example/item', second, true)).toContain('Removed:\n  Price $10');
    expect((await checkPage('https://shop.example/item', 'Price $12\nIn stock', true, 3000)).status).toBe('same');
  });

  it('keep false compares without replacing the kept copy, and forget removes it', async () => {
    await checkPage('https://a.example/', 'one', true, 1);
    await checkPage('https://a.example/', 'two', false, 2);
    expect((await checkPage('https://a.example/', 'one', false, 3)).status).toBe('same');
    expect(await forgetPage('https://a.example/')).toBe(1);
    expect((await checkPage('https://a.example/', 'one', true, 4)).status).toBe('new');
  });

  it('keeps at most 40 pages, dropping the oldest', async () => {
    for (let i = 0; i < 45; i++) await checkPage(`https://p.example/${i}`, `text ${i}`, true, i + 1);
    expect((await checkPage('https://p.example/0', 'text 0', false)).status).toBe('new');
    expect((await checkPage('https://p.example/44', 'text 44', false)).status).toBe('same');
  });
});
