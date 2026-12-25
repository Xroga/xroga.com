import { describe, expect, it } from 'vitest';
import { withinReason } from '../side-turn';

const endless = (signal: AbortSignal) => new Promise<string>((_done, fail) => signal.addEventListener('abort', () => fail(new Error('ended'))));

describe('withinReason', () => {
  it('gives the answer when it comes in time', async () => {
    expect(await withinReason(1_000, undefined, async () => 'yes')).toBe('yes');
  });
  it('gives null when time is up, and ends the question', async () => {
    let ended = false;
    expect(await withinReason(20, undefined, signal => { signal.addEventListener('abort', () => (ended = true)); return endless(signal); })).toBeNull();
    expect(ended).toBe(true);
  });
  it('ends with the run', async () => {
    const run = new AbortController();
    const asked = withinReason(5_000, run.signal, endless);
    run.abort();
    await expect(asked).rejects.toThrow('ended');
  });
});
