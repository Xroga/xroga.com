import { describe, expect, it } from 'vitest';
import { asksToGoOn, hold, isHeld, release } from '../held-tasks';

const memory = () => {
  const data: Record<string, unknown> = {};
  return { get: async (k: string) => ({ [k]: data[k] }), set: async (items: Record<string, unknown>) => void Object.assign(data, items) };
};

describe('stopped tasks', () => {
  it('are held until released', async () => {
    const store = memory();
    await hold('a', store);
    expect(await isHeld('a', store)).toBe(true);
    await release('a', store);
    expect(await isHeld('a', store)).toBe(false);
  });
  it('are taken up again only when the words ask for it', () => {
    for (const text of ['continue', 'Resume the previous task', 'इसे जारी रखो']) expect(asksToGoOn(text)).toBe(true);
    for (const text of ['Open Gmail and reply to Sam', 'ایک نئی ویب سائٹ بناؤ', 'Find 10 jobs']) expect(asksToGoOn(text)).toBe(false);
  });
});
