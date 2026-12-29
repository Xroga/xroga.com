import { describe, expect, it, vi } from 'vitest';
import { findHiring } from '../prospects';

describe('find_hiring boards', () => {
  it('reads a Workday career site from its address', async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/External/jobs');
      expect(init?.method).toBe('POST');
      return new Response(JSON.stringify({ total: 2, jobPostings: [{ title: 'Web Developer', locationsText: 'London', externalPath: '/job/1' }] }), { status: 200 });
    });
    const out = await findHiring({ companies: ['https://acme.wd5.myworkdayjobs.com/en-US/External'] }, { signal: new AbortController().signal, fetch: fetch as never, wrap: t => t });
    expect(out.text).toContain('2 open on Workday');
    expect(out.text).toContain('https://acme.wd5.myworkdayjobs.com/en-US/External/job/1');
  });

  it('finds a SmartRecruiters board by name', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('smartrecruiters') ? new Response(JSON.stringify({ content: [{ id: '9', name: 'SEO Manager', location: { city: 'Austin', country: 'us' }, company: { identifier: 'acme' } }] }), { status: 200 }) : new Response('{}', { status: 404 }));
    const out = await findHiring({ companies: ['Acme'] }, { signal: new AbortController().signal, fetch: fetch as never, wrap: t => t });
    expect(out.text).toContain('SmartRecruiters');
    expect(out.text).toContain('https://jobs.smartrecruiters.com/acme/9');
  });
});
