import { describe, expect, it } from 'vitest';
import { acceptedKinds, DIRECT_KINDS, qualifies, windowDays } from '../task-spec';

describe('task spec', () => {
  it('reads the window the person named, in their words', () => {
    expect(windowDays('Find 1,000 US and UK businesses that asked for a website during the last six days')).toBe(6);
    expect(windowDays('pichle chhe din')).toBe(6);
    expect(windowDays('over the past month')).toBe(31);
    expect(windowDays('posted in a week')).toBe(7);
    expect(windowDays('clients who posted in the last 6 days')).toBe(6);
    expect(windowDays('active in the last 5-6 days')).toBe(6);
    expect(windowDays('pichle 6 din me jinhon ne post kiya')).toBe(6);
    expect(windowDays('posted within 48 hours')).toBe(2);
    expect(windowDays('past 2 weeks')).toBe(14);
    expect(windowDays('posted this week')).toBe(7);
    expect(windowDays('find 200 clients for my agency')).toBeUndefined();
  });

  it('counts only the kinds the request asks for', () => {
    expect(acceptedKinds(undefined)).toEqual(DIRECT_KINDS);
    expect(acceptedKinds(['hiring_staff', 'nonsense'])).toEqual(['hiring_staff']);
    const job = { intent: 60, kind: 'hiring_staff' as const, reason: 'full-time role' };
    expect(qualifies(job, DIRECT_KINDS)).toBe(false);
    expect(qualifies(job, [...DIRECT_KINDS, 'hiring_staff'])).toBe(true);
    expect(qualifies(null, DIRECT_KINDS)).toBe(true);
  });
});
