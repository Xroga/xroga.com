import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { scrubDeep } from '../text';

// A screenshot goes to the model as an image_url part whose url is a data URL. Scrubbing a request for credential-shaped text must never touch those bytes.
const png = (size: number) => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), randomBytes(size)]).toString('base64');

describe('scrubDeep and screenshots', () => {
  it('leaves the data URL of an image part exactly as it was, strict or not', () => {
    for (const size of [2_000, 60_000, 160_000]) {
      const url = `data:image/png;base64,${png(size)}`;
      const messages = [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image_url', image_url: { url } }] }];
      for (const strict of [false, true]) {
        const out = scrubDeep(messages, strict) as typeof messages;
        expect((out[0]!.content[1] as { image_url: { url: string } }).image_url.url === url, `size ${size} strict ${strict}`).toBe(true);
      }
    }
  });
});
