import { beforeAll, describe, expect, it } from 'vitest';
import { scrubDeep, sendableDeep } from '../text';

// The server's own check, loaded when the test runs: a plain import would type-check the whole backend with the extension's settings.
const BACKEND = new URL('../../../../../../backend/src/', import.meta.url).href;
const SERVER = [`${BACKEND}routes/localBrowser.ts`, `${BACKEND}security/egress/dataClassification.ts`];
let checkDataBounded: (value: unknown) => void;
let classifyOutboundData: (value: unknown) => unknown;
beforeAll(async () => {
  ({ checkDataBounded } = await import(/* @vite-ignore */ SERVER[0]!));
  ({ classifyOutboundData } = await import(/* @vite-ignore */ SERVER[1]!));
}, 60_000);

const prepare = (value: string) => sendableDeep(scrubDeep(value, false));
const passes = (value: unknown) => {
  checkDataBounded(value);
  return true;
};

describe('what leaves the browser is accepted by the server check', () => {
  // A run paused on BROWSER_DATA_DENIED stayed paused: the same history was refused again on every Resume (2026-12-30).
  it('accepts a link that carried a secret-named parameter', () => {
    for (const link of ['https://site.com/p?token=abc', 'https://a.com/cb?client_secret=x&page=2#f', 'https://site.com/p?csrfToken=1 then more text']) {
      expect(() => passes([{ role: 'tool', content: link }])).toThrow();
      expect(passes([{ role: 'tool', content: prepare(link) }])).toBe(true);
    }
    expect(prepare('https://a.com/cb?client_secret=x&page=2')).toBe('https://a.com/cb?page=2');
  });

  it('accepts text with half an emoji', () => {
    for (const text of ['cut here \ud83d', '\ude00 and on']) {
      expect(() => classifyOutboundData([text])).toThrow();
      expect(passes([sendableDeep(text)])).toBe(true);
    }
  });

  it('accepts an emoji on any of the cuts the server makes in a long text', () => {
    for (const cut of [19_744, 20_000, 39_744, 40_000]) {
      const text = `${'a '.repeat(30_000).slice(0, cut - 1)}😀${'b '.repeat(200)}`;
      expect(() => passes([text])).toThrow();
      const sent = sendableDeep(text);
      expect(sent).toHaveLength(text.length);
      expect(passes([sent])).toBe(true);
    }
  });

  it('leaves ordinary text and whole emoji alone', () => {
    expect(sendableDeep({ content: 'Hello 😀 world', n: 2, list: ['x'] })).toEqual({ content: 'Hello 😀 world', n: 2, list: ['x'] });
  });
});
