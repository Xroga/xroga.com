import { describe, expect, it } from 'vitest';
import { plainLabel } from '../resolve';

describe('plainLabel', () => {
  it('ignores case and a keyboard shortcut hint', () => {
    expect(plainLabel('Name box (Ctrl + J)')).toBe(plainLabel('Name Box'));
    expect(plainLabel('Bold (⌘B)')).toBe('bold');
  });
  it('keeps a count or a note that is part of the name', () => {
    expect(plainLabel('Drafts (4)')).toBe('drafts (4)');
    expect(plainLabel('Delete (permanently)')).toBe('delete (permanently)');
  });
});
