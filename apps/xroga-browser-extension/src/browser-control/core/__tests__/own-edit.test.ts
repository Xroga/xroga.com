import { describe, expect, it } from 'vitest';
import { repairExpect } from '../controller';
import { KnownSet } from '../refs';

const shown = (row: number, digest: string) => ({ source: 'ax' as const, print: { role: 'button', name: 'Post', tag: '', text: '', nth: null, context: { backendNodeId: row, digest } } });

describe('a row the session wrote in', () => {
  it('moves only the refs of that row that were shown with the content before', () => {
    const known = new KnownSet();
    known.replace(1, [['a', shown(7, 'old')], ['b', shown(7, 'older')], ['c', shown(8, 'old')]]);
    known.ownEdit(1, 7, 'old', 'new');
    expect(['a', 'b', 'c'].map(r => known.shown(1, r)!.print.context!.digest)).toEqual(['new', 'older', 'old']);
  });
});

describe('an expected result written as a batch condition', () => {
  it('is read as the same expectation', () => {
    const of = (expectation: unknown) => (repairExpect({ target: {}, expect: expectation }) as { expect: unknown }).expect;
    expect(of({ for: 'text', value: 'Saved' })).toEqual({ text: 'Saved' });
    expect(of({ for: 'text_gone', value: 'Saving' })).toEqual({ textGone: 'Saving' });
    expect(of({ for: 'visible', role: 'dialog', name: 'Done' })).toEqual({ exists: { role: 'dialog', name: 'Done' } });
    expect(of({ for: 'hidden', role: 'dialog' })).toEqual({ count: { role: 'dialog', equals: 0 } });
    expect(of({ text: 'Saved' })).toEqual({ text: 'Saved' });
    expect(of({ for: 'magic', value: 'x' })).toEqual({ for: 'magic', value: 'x' });
  });
});
