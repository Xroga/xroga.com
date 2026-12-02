import { describe, expect, it } from 'vitest';
import { kindOf } from '../tools';

describe('tool kinds the repeated-screenshot check relies on', () => {
  it('reads do not count as a change of the screen, clicks and waits do', () => {
    for (const tool of ['screenshot', 'snapshot', 'find', 'read']) expect(kindOf(tool, {})).toBe('read');
    expect(kindOf('click', { target: { ref: 'a1' } })).not.toBe('read');
    expect(kindOf('wait', { ms: 500 })).not.toBe('read');
  });
});
