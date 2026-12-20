import { describe, expect, it } from 'vitest';
import { CHALLENGE_PROBE } from '../core/tools/navigate';
import { detectChallenge } from '../../agent/challenge';

// The probe itself runs inside a page; it was checked against real pages in a browser (see docs/xroga/LOCAL_FIRST_STATUS.md). Here: it is valid code and names the vendors, and the navigate line it produces is understood by the loop.
describe('bot check recognised by page code', () => {
  it('is a self-contained expression that names the vendors it knows', () => {
    expect(() => new Function(`return ${CHALLENGE_PROBE}`)).not.toThrow();
    for (const vendor of ['Cloudflare', 'AWS WAF', 'Incapsula', 'DataDome', 'PerimeterX', 'reCAPTCHA', 'hCaptcha']) expect(CHALLENGE_PROBE).toContain(vendor);
  });
  it('the navigate line becomes a challenge the loop understands', () => {
    expect(detectChallenge({ title: 'Just a moment', text: 'navigate · tab 3 · url · load · bot check by page code (Cloudflare, person)' })).toMatchObject({ vendor: 'Cloudflare', kind: 'person' });
    expect(detectChallenge({ title: '', text: 'navigate · tab 3 · url · load · bot check by page code (Incapsula, block)' })).toMatchObject({ kind: 'block' });
  });
});
