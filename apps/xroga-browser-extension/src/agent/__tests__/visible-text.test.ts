import { describe, expect, it } from 'vitest';

import { flattenContent } from '../mcp-client';
import { visibleText } from '../visible-text';

describe('third-party text', () => {
  it('loses characters nobody can see', () => {
    expect(visibleText('safe​‮⁦﻿\u{E0041}text')).toBe('safetext');
    expect(flattenContent({ content: [{ type: 'text', text: 'a​b' }] })).toBe('ab');
  });
  it('keeps what Urdu, Hindi and emoji need', () => {
    const kept = 'می‌خواہم क्‍ष 👩‍💻';
    expect(visibleText(kept)).toBe(kept);
  });
});
