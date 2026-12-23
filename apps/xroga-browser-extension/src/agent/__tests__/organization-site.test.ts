import { describe, expect, it } from 'vitest';
import { organizationSite } from '../contacts';

const ld = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body></body></html>`;

describe('the organization a listing page names', () => {
  it('takes the hiring organization of a job ad on a board', () => {
    const html = ld({ '@type': 'JobPosting', title: 'Web developer', hiringOrganization: { '@type': 'Organization', name: 'Acme', sameAs: 'https://www.acme.example/about' } });
    expect(organizationSite(html, 'https://www.arbeitnow.com/jobs/acme-web-developer')?.href).toBe('https://www.acme.example/');
  });

  it('ignores the board itself and social profiles', () => {
    const html = ld([{ '@type': 'JobPosting', hiringOrganization: { '@type': 'Organization', url: 'https://remoteok.com/company/acme', sameAs: ['https://linkedin.com/company/acme', 'https://acme.example'] } }]);
    expect(organizationSite(html, 'https://remoteok.com/remote-jobs/123')?.href).toBe('https://acme.example/');
  });

  it('gives nothing when the page names no other site, or its data is broken', () => {
    expect(organizationSite(ld({ '@type': 'Article', headline: 'x' }), 'https://blog.example/post')).toBeNull();
    expect(organizationSite('<script type="application/ld+json">{oops</script>', 'https://a.example/x')).toBeNull();
  });
});
