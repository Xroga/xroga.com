import { describe, expect, it } from 'vitest';
import { dropRepeatedBlocks } from '../core/dedupe';

describe('dropRepeatedBlocks', () => {
  const box = 'Subscribe to our newsletter to get the best stories every single week, free.';
  it('keeps the first of a long repeated block and counts the rest', () => {
    const r = dropRepeatedBlocks(`Intro paragraph that is long enough to count as a real block of text here.\n\n${box}\n\nMiddle paragraph that is also long enough to be a real block on its own, yes.\n\n${box}`);
    expect(r.removed).toBe(1);
    expect(r.text.split(box).length - 1).toBe(1);
  });
  it('never drops short repeated lines', () => {
    const r = dropRepeatedBlocks('Read more\n\nRead more\n\n- item\n\n- item');
    expect(r.removed).toBe(0);
  });
  it('ignores case and spacing when comparing', () => {
    expect(dropRepeatedBlocks(`${box}\n\n${box.toUpperCase().replace(/ /g, '  ')}`).removed).toBe(1);
  });
});
