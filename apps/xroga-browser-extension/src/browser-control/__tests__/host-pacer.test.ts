import { describe, expect, it } from 'vitest';
import { HostPacer, siteOf } from '../core/host-pacer';

describe('HostPacer', () => {
  it('spreads a burst on one site and never delays another', () => {
    let t = 1000;
    const p = new HostPacer(() => t);
    expect([p.reserve('a.com'), p.reserve('a.com'), p.reserve('a.com')]).toEqual([0, 120, 240]);
    expect(p.reserve('b.com')).toBe(0);
  });
  it('widens after push-back up to a ceiling and eases back after successes', () => {
    const p = new HostPacer(() => 0);
    for (let i = 0; i < 10; i++) p.penalize('a.com');
    expect(p.gap('a.com')).toBe(8000);
    for (let i = 0; i < 20; i++) p.reward('a.com');
    expect(p.gap('a.com')).toBe(120);
  });
  it('lets a quiet site start at once again', () => {
    let t = 0;
    const p = new HostPacer(() => t);
    p.reserve('a.com');
    t = 5000;
    expect(p.reserve('a.com')).toBe(0);
  });
  it('groups subdomains into one site', () => {
    expect(siteOf('www.example.com')).toBe('example.com');
    expect(siteOf('a.b.example.co.uk')).toBe('example.co.uk');
    expect(siteOf('example.com')).toBe('example.com');
    expect(siteOf('10.0.0.1')).toBe('10.0.0.1');
  });
});
