import { describe, expect, it } from 'vitest';
import { failedReadHint } from '../plugins';

describe('failedReadHint', () => {
  it('points a Hacker News page to its API', () => {
    expect(failedReadHint('https://news.ycombinator.com/item?id=1')).toMatch(/firebaseio/);
  });
  it('points a refused API to the browser', () => {
    expect(failedReadHint('https://api.github.com/repos/a/b', 403)).toMatch(/browser/);
    expect(failedReadHint('https://example.com/x', 403)).toMatch(/browser/);
  });
  it('never throws on a bad address', () => {
    expect(failedReadHint('not a url')).toMatch(/browser/);
  });
});
