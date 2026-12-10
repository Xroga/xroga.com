import { describe, expect, it } from 'vitest';
import { trackProp } from '../track-props';

describe('trackProp', () => {
  it('waits for the asynchronous getter even when the plain property throws', async () => {
    const track = {
      get numberOfChannels(): number {
        throw new Error("'numberOfChannels' is deprecated and not available synchronously for this track. Use the preferred 'getNumberOfChannels()' instead.");
      },
      async getNumberOfChannels() {
        await new Promise(r => setTimeout(r, 5));
        return 2;
      },
    };
    expect(await trackProp<number>(track, 'numberOfChannels')).toBe(2);
  });
  it('falls back to the plain property when there is no getter, and to undefined when that throws', async () => {
    expect(await trackProp(({ codedWidth: 640 }), 'codedWidth')).toBe(640);
    const broken = { get sampleRate(): number { throw new Error('not loaded'); } };
    expect(await trackProp(broken, 'sampleRate')).toBeUndefined();
  });
  it('uses the plain property when the getter itself fails', async () => {
    const track = { codec: 'aac', async getCodec() { throw new Error('boom'); } };
    expect(await trackProp(track, 'codec')).toBe('aac');
  });
});
