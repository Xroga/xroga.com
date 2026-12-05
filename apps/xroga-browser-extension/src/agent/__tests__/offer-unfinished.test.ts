import { describe, expect, it } from 'vitest';
import { offersUnfinishedWork } from '../loop';

describe('offersUnfinishedWork', () => {
  it('flags an offer to finish later', () => {
    expect(offersUnfinishedWork('The document is unsaved; say the word if you want it exported or saved.')).toBe(true);
    expect(offersUnfinishedWork('Want me to export it now?')).toBe(true);
  });
  it('lets a finished answer through', () => {
    expect(offersUnfinishedWork('Drew four shapes, moved the square, widened the rectangle and exported Graphic1.png.')).toBe(false);
  });
});
