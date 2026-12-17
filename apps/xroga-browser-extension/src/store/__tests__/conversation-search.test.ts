import { describe, expect, it } from 'vitest';
import { clearSearchCache, rankDocs, searchConversations } from '../conversation-search';
import type { Conversation } from '../types';

const doc = (id: string, title: string, body = '', updatedAt = '2026-01-01') => ({ id, title, body, updatedAt });

describe('conversation search', () => {
  it('ranks the title over the body, whole words over parts, and needs every word', () => {
    const r = rankDocs([doc('body', 'Notes', 'the supplier sent an invoice'), doc('title', 'Supplier invoice check'), doc('one', 'Invoice only')], 'supplier invoice');
    expect(r.map(d => d.id)).toEqual(['title', 'body']);
  });
  it('finds a start of a word and a one-letter typo, but not an unrelated word', () => {
    expect(rankDocs([doc('a', 'Quarterly report')], 'quart').map(d => d.id)).toEqual(['a']);
    expect(rankDocs([doc('a', 'Quarterly report')], 'quaterly').map(d => d.id)).toEqual(['a']);
    expect(rankDocs([doc('a', 'Quarterly report')], 'budget')).toEqual([]);
  });
  it('an empty query lists the newest first', () => {
    expect(rankDocs([doc('old', 'a', '', '2026-01-01'), doc('new', 'b', '', '2026-02-01')], '  ').map(d => d.id)).toEqual(['new', 'old']);
  });
  it('searches what was said, not the agent notes, and keeps the answer cached by update time', async () => {
    clearSearchCache();
    const conv = (id: string, updatedAt: string) => ({ id, title: 'Untitled', updatedAt }) as Conversation;
    let reads = 0;
    const entries = async (id: string) => {
      reads++;
      return [
        { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: id === 'a' ? 'compare the Dubai tow prices' : 'something else' }] } },
        { type: 'message', appOwned: { kind: 'header' }, message: { role: 'user', parts: [{ type: 'text', text: 'Dubai note from the app' }] } },
      ];
    };
    const all = [conv('a', '1'), conv('b', '1')];
    expect((await searchConversations(all, 'dubai', entries)).map(c => c.id)).toEqual(['a']);
    await searchConversations(all, 'prices', entries);
    expect(reads).toBe(2);
  });
});
