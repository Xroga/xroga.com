import { describe, expect, it } from 'vitest';
import { detectChallenge } from '../challenge';

describe('blocked by status (from the navigate line)', () => {
  it('treats 401, 403 and 429 on the main document as a block, and 404 or 200 as no block', () => {
    for (const status of [401, 403, 429]) {
      const c = detectChallenge({ title: 'Access denied', text: `navigate · tab 3 · url · network idle · HTTP ${status} (access restriction: the site refused this visit.)` });
      expect(c?.kind).toBe('block');
    }
    expect(detectChallenge({ title: 'Not found', text: 'navigate · tab 3 · url · network idle · HTTP 404 (resource unavailable: the page does not exist.)' })).toBeNull();
    expect(detectChallenge({ title: 'Shop', text: 'navigate · tab 3 · url · network idle' })).toBeNull();
  });
  it('knows the Imperva block page', () => {
    expect(detectChallenge({ title: '', text: 'Request unsuccessful. Incapsula incident ID: 123-456' })?.vendor).toBe('Imperva');
  });
});
