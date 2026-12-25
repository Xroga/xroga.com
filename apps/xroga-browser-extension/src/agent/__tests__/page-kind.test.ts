import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetKinds, learnKind, needsTab, sectionOf } from '../page-kind';

describe('learning which pages need a tab', () => {
  beforeEach(async () => { vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } } }); await forgetKinds(); });
  it('guesses only after equal results, still tries one in ten, and unlearns at once', async () => {
    const u = (n: number) => `https://www.app.example/t${n}/x`;
    expect(sectionOf(u(1))).toBe(sectionOf(u(29)));
    for (let i = 0; i < 2; i++) await learnKind(u(i), 'tab');
    expect(await needsTab(u(9))).toBe(false);
    await learnKind(u(3), 'tab');
    const asked = await Promise.all(Array.from({ length: 20 }, (_, i) => needsTab(u(i))));
    expect(asked.filter(x => !x)).toHaveLength(2);
    expect(await needsTab('https://app.example/blog/x')).toBe(false);
    await learnKind(u(4), 'plain');
    expect(await needsTab(u(5))).toBe(false);
  });
});
