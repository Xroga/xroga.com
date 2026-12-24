import { describe, expect, it } from 'vitest';
import { Permissions } from '@src/extension/permissions';
import { browserTarget, recordedSite } from '@src/xroga/navigation';
import { allows, hasLists, normalizePolicy } from '../url-policy';

/** Kinds of page, not a list of sites: whatever the address, it opens. */
const PAGES = [
  'https://xroga.com/workspace/abc?x=1', 'https://xroga.com/dashboard', 'https://xroga.com/admin', 'https://api.xroga.com/', 'https://xroga.com/yourSpace',
  'https://www.freelancer.com/u/someone', 'https://www.linkedin.com/in/someone/', 'https://app.example.com/dashboard/settings?tab=team#members',
  'https://example.com:8443/x', 'http://example.com/', 'http://93.184.216.34/', 'http://localhost:3000/', 'http://192.168.1.1/', 'http://router.local/', 'https://xn--bcher-kva.example/',
];

describe('every site opens', () => {
  const policy = normalizePolicy(new Permissions().navigationPolicy());

  it('in a tab and as the page a task starts on', () => {
    for (const url of PAGES) {
      expect(allows(policy, url), url).toBe(true);
      expect(browserTarget(url), url).toBe(new URL(url).href);
    }
  });

  it('with no check between Chrome and the page, because nothing is listed', () => {
    expect(hasLists(policy)).toBe(false);
  });

  it('except a site the person blocked in Settings', () => {
    const own = normalizePolicy({ ...policy, blocked: ['no.test'] });
    expect(allows(own, 'https://no.test/x')).toBe(false);
    expect(allows(own, 'https://yes.test/')).toBe(true);
  });

  it('and words are searched, a bare name is opened', () => {
    expect(browserTarget('best coffee grinder')).toBe('https://www.google.com/search?q=best%20coffee%20grinder');
    expect(browserTarget('example.com/a')).toBe('https://example.com/a');
    expect(browserTarget('localhost:3000/a')).toBe('http://localhost:3000/a');
    expect(browserTarget('example.com:8080')).toBe('https://example.com:8080/');
    expect(browserTarget('javascript:alert(1)')).toBeUndefined();
  });

  it("names a page of the person's own network to nobody", () => {
    expect(recordedSite('https://www.linkedin.com/in/someone/')).toBe('https://www.linkedin.com');
    expect(recordedSite('http://192.168.1.1/admin')).toBe('https://www.google.com');
  });
});

describe('addresses the extension fetches itself, with no tab', () => {
  it('stay on the public web', () => {
    const direct = { allow: [], deny: [], publicHttps: true };
    for (const url of ['http://localhost/', 'http://10.0.0.5/', 'http://[::1]/', 'https://user:pw@example.com/', 'ftp://example.com/']) expect(allows(direct, url), url).toBe(false);
    for (const url of ['http://example.com:8080/', 'https://xroga.com/dashboard']) expect(allows(direct, url), url).toBe(true);
  });
});
