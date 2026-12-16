import { describe, expect, it } from 'vitest';
import { announcesOnly } from '../loop';

describe('a reply that only announces a plan', () => {
  it('is one that begins by saying what will be done', () => {
    expect(announcesOnly("I'll create the sheet and fill it.")).toBe(true);
    expect(announcesOnly('Sure. Let me check the page first.')).toBe(true);
  });
  it('is not an answer that offers to act once it is told what to do', () => {
    expect(announcesOnly('Tell me the task and the site and I\'ll do it here.')).toBe(false);
    expect(announcesOnly('I can fill forms. Let me know what you need.')).toBe(false);
    expect(announcesOnly(`${'I read pages and fill forms. '.repeat(20)}I'll do it here.`)).toBe(false);
  });
});
