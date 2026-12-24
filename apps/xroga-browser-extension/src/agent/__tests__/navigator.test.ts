import { describe, expect, it } from 'vitest';
import { BATCH_RULE, lookAhead } from '../navigator';

const nav = (h: string, i = 0) => ({ toolName: 'navigate', input: { url: `https://${h}/p/${i}` } });
describe('navigator (any task, any user)', () => {
  it('is quiet for too few calls and for varied sources', () => {
    expect(lookAhead([nav('a.com'), nav('a.com', 1)])).toBe('');
    expect(lookAhead([nav('a.com'), nav('b.com'), nav('c.com'), nav('a.com', 2), nav('b.com', 2), nav('c.com', 2)])).toBe('');
  });
  it('names the one or two sources a run has stayed on, whatever the task is', () => {
    const calls = [1, 2, 3, 4, 5].map(i => nav('www.example-shop.com', i));
    const text = lookAhead(calls);
    expect(text).toContain('example-shop.com');
    expect(text).toContain('other kinds of source');
    expect(lookAhead([...calls, { toolName: 'web_search', input: { query: 'site:other.org thing' } }].slice(0, 5))).toContain('example-shop.com');
  });
  it('the batch rule is for every run and names no topic', () => {
    expect(BATCH_RULE).toMatch(/together in one reply/);
    expect(BATCH_RULE).not.toMatch(/client|\blead|reddit|linkedin|\bads\b/i);
  });
});

import { WORKER_RULE } from '../navigator';
describe('worker rule', () => {
  it('leaves the choice to the model and names no topic or phrase the person must say', () => {
    expect(WORKER_RULE).toMatch(/never have to ask/);
    expect(WORKER_RULE).toMatch(/start_parallel_tasks/);
    expect(WORKER_RULE).not.toMatch(/client|\blead|reddit|linkedin|\bads\b/i);
  });
});
