import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchored, describeRepeat, nextRunAfter, parseRepeat, upcomingRuns, type Repeat } from './scheduleRepeat.js';

/** The next `count` runs after a moment, as the person's clock shows them (UTC unless said). */
function runs(repeat: Repeat, from: string, count: number, tz = 'UTC'): string[] {
  const out: string[] = [];
  let at: number | null = Date.parse(from);
  while (out.length < count) {
    at = nextRunAfter(repeat, tz, at!);
    if (at === null) break;
    out.push(new Date(at).toISOString().slice(0, 16));
  }
  return out;
}
const rule = (value: Record<string, unknown>) => parseRepeat(value);
// 2027-01-02 is a Saturday.
const NOW = '2027-01-02T12:00:00Z';

test('monthly: a date, the last day, a short month and the nth weekday', () => {
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: 1 }), NOW, 2), ['2027-02-01T09:00', '2027-03-01T09:00']);
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: -1 }), NOW, 3), ['2027-01-31T09:00', '2027-02-28T09:00', '2027-03-31T09:00']);
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: 31 }), NOW, 2), ['2027-01-31T09:00', '2027-02-28T09:00']);
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', weekday: 1, nth: 1 }), NOW, 2), ['2027-01-04T09:00', '2027-02-01T09:00']);
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '17:00', weekday: 5, nth: -1 }), NOW, 2), ['2027-01-29T17:00', '2027-02-26T17:00']);
});

test('quarterly and yearly count from their start', () => {
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: 1, everyMonths: 3, start: '2027-01-01' }), NOW, 2), ['2027-04-01T09:00', '2027-07-01T09:00']);
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: 5, everyMonths: 12, start: '2027-03-05' }), NOW, 2), ['2027-03-05T09:00', '2028-03-05T09:00']);
  const quarterly = anchored(rule({ kind: 'monthly', time: '09:00', date: 15, everyMonths: 3 }), 'UTC', Date.parse(NOW));
  assert.deepEqual(runs(quarterly, NOW, 2), ['2027-01-15T09:00', '2027-04-15T09:00']);
});

test('every other week, and several times a day', () => {
  const fortnight = anchored(rule({ kind: 'daily', time: '09:00', days: [1], everyWeeks: 2 }), 'UTC', Date.parse('2027-01-04T00:00:00Z'));
  assert.deepEqual(runs(fortnight, '2027-01-03T00:00:00Z', 3), ['2027-01-04T09:00', '2027-01-18T09:00', '2027-02-01T09:00']);
  assert.deepEqual(runs(rule({ kind: 'daily', time: '18:00', also: ['09:00', '13:00'] }), NOW, 4), ['2027-01-02T13:00', '2027-01-02T18:00', '2027-01-03T09:00', '2027-01-03T13:00']);
});

test('every N minutes only in working hours on weekdays', () => {
  const office = rule({ kind: 'every', minutes: 240, from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] });
  assert.deepEqual(runs(office, NOW, 4), ['2027-01-04T09:00', '2027-01-04T13:00', '2027-01-04T17:00', '2027-01-05T09:00']);
});

test('start, end and a number of runs', () => {
  assert.deepEqual(runs(rule({ kind: 'daily', time: '08:00', start: '2027-02-10', until: '2027-02-11' }), NOW, 5), ['2027-02-10T08:00', '2027-02-11T08:00']);
  assert.deepEqual(runs(rule({ kind: 'every', minutes: 60, until: '2027-01-02' }), '2027-01-02T22:30:00Z', 3), ['2027-01-02T23:30']);
  const three = rule({ kind: 'daily', time: '08:00', times: 3 });
  assert.equal((three as { left: number }).left, 3);
  assert.equal(upcomingRuns(three, 'UTC', '2027-01-03T08:00:00.000Z', Date.parse(NOW)).length, 3);
  assert.equal(nextRunAfter(rule({ kind: 'daily', time: '08:00', left: 0 }), 'UTC', Date.parse(NOW)), null);
});

test('a rule keeps the person’s clock across a daylight-saving change', () => {
  assert.deepEqual(runs(rule({ kind: 'monthly', time: '09:00', date: 1 }), '2027-03-02T00:00:00Z', 1, 'Europe/London'), ['2027-04-01T08:00']);
});

test('the words say exactly what will happen', () => {
  const say = (value: Record<string, unknown>) => describeRepeat(rule(value), 'UTC');
  assert.equal(say({ kind: 'monthly', time: '09:00', date: -1 }), 'every month on the last day at 09:00');
  assert.equal(say({ kind: 'monthly', time: '09:00', weekday: 1, nth: 1, everyMonths: 3 }), 'every 3 months on the 1st Monday at 09:00');
  assert.equal(say({ kind: 'monthly', time: '09:00', date: 5, everyMonths: 12, start: '2020-03-05' }), 'every year on the 5th of March at 09:00');
  assert.equal(say({ kind: 'daily', time: '09:00', also: ['18:00'], days: [1], everyWeeks: 2 }), 'every other week on Monday at 09:00 and 18:00');
  assert.equal(say({ kind: 'every', minutes: 120, from: '09:00', to: '17:00', days: [1, 5], times: 4 }), 'every 2 hours from 09:00 to 17:00 on Monday and Friday, 4 more times');
  assert.equal(say({ kind: 'daily', time: '09:00' }), 'every day at 09:00');
});

test('what cannot run is refused', () => {
  for (const bad of [{ kind: 'monthly', time: '09:00' }, { kind: 'daily', time: '9' }, { kind: 'every', minutes: 60, from: '17:00', to: '09:00' },
    { kind: 'daily', time: '09:00', start: '2027-02-30' }, { kind: 'daily', time: '09:00', start: '2027-02-02', until: '2027-02-01' }]) assert.throws(() => parseRepeat(bad));
});
