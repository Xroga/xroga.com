import { describe, expect, it } from 'vitest';
import { HostPacer, siteOf } from '../core/host-pacer';

describe('HostPacer', () => {
  it('never delays a site that has not pushed back', () => {
    const p = new HostPacer(() => 1000);
    expect([p.reserve('a.com'), p.reserve('a.com'), p.reserve('a.com')]).toEqual([0, 0, 0]);
  });
  it('spaces only the site that pushed back, up to a ceiling, and stops after successes', () => {
    const p = new HostPacer(() => 0);
    p.penalize('a.com');
    expect([p.reserve('a.com'), p.reserve('a.com')]).toEqual([0, 500]);
    expect(p.reserve('b.com')).toBe(0);
    for (let i = 0; i < 10; i++) p.penalize('a.com');
    expect(p.gap('a.com')).toBe(4000);
    for (let i = 0; i < 20; i++) p.reward('a.com');
    expect(p.gap('a.com')).toBe(0);
    expect(p.reserve('a.com')).toBe(0);
  });
  it('groups subdomains into one site', () => {
    expect(siteOf('www.example.com')).toBe('example.com');
    expect(siteOf('a.b.example.co.uk')).toBe('example.co.uk');
    expect(siteOf('example.com')).toBe('example.com');
    expect(siteOf('10.0.0.1')).toBe('10.0.0.1');
  });
});
