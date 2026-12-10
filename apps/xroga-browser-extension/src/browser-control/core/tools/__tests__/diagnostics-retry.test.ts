import { describe, expect, it } from 'vitest';
import { isLateAnswer, retryLate } from '../diagnostics';

const noWait = () => Promise.resolve();

describe('retryLate', () => {
  it('recognises a missing answer but not an evicted body', () => {
    expect(isLateAnswer('Network.getResponseBody: no answer within 30000 ms')).toBe(true);
    expect(isLateAnswer('No resource with given identifier found')).toBe(false);
  });
  it('tries again after a late answer and returns the value', async () => {
    let n = 0;
    const got = await retryLate(async () => { n++; if (n < 3) throw new Error('no answer within 30000 ms'); return 'ok'; }, 3, noWait);
    expect(got).toBe('ok');
    expect(n).toBe(3);
  });
  it('gives up after the last try', async () => {
    let n = 0;
    await expect(retryLate(async () => { n++; throw new Error('no answer'); }, 3, noWait)).rejects.toThrow('no answer');
    expect(n).toBe(3);
  });
  it('does not retry an evicted body', async () => {
    let n = 0;
    await expect(retryLate(async () => { n++; throw new Error('No resource with given identifier'); }, 3, noWait)).rejects.toThrow();
    expect(n).toBe(1);
  });
});
