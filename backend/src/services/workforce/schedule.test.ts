import assert from 'node:assert/strict';
import test from 'node:test';
import { nextRun, parseSchedule } from './schedule.js';

const after = Date.parse('2027-01-02T12:00:00Z'); // a Saturday
const next = (value: unknown, tz = 'UTC', from = after) => {
  const at = nextRun(parseSchedule(value), tz, from);
  return at === null ? null : new Date(at).toISOString().slice(0, 16);
};

test('intervals, several times a day and chosen weekdays', () => {
  assert.equal(next({ kind: 'every', minutes: 120 }), '2027-01-02T14:00');
  assert.equal(next({ kind: 'daily', times: ['18:00', '09:00', '14:00'] }), '2027-01-02T14:00');
  assert.equal(next({ kind: 'daily', time: '09:00' }), '2027-01-03T09:00');
  assert.equal(next({ kind: 'daily', times: ['09:00'], days: [1, 2, 3, 4, 5] }), '2027-01-04T09:00');
});

test('monthly, quarterly, yearly and the nth weekday', () => {
  assert.equal(next({ kind: 'monthly', time: '10:00', day: -1 }), '2027-01-31T10:00');
  assert.equal(next({ kind: 'monthly', time: '10:00', day: 31, months: [2] }), '2027-02-28T10:00');
  assert.equal(next({ kind: 'monthly', time: '10:00', week: 1, weekday: 1 }), '2027-01-04T10:00');
  assert.equal(next({ kind: 'monthly', time: '10:00', week: -1, weekday: 5 }), '2027-01-29T10:00');
  assert.equal(next({ kind: 'monthly', time: '10:00', day: 1, months: [1, 4, 7, 10] }), '2027-04-01T10:00');
  assert.equal(next({ kind: 'monthly', time: '10:00', day: 2, months: [1] }), '2028-01-02T10:00');
});

test('the time is the wall clock of the chosen zone, and an end date stops it', () => {
  assert.equal(next({ kind: 'daily', times: ['09:00'] }, 'Asia/Karachi'), '2027-01-03T04:00');
  assert.equal(next({ kind: 'daily', times: ['09:00'], until: '2027-01-02' }), null);
  assert.equal(next({ kind: 'daily', times: ['09:00'], until: '2027-01-03' }), '2027-01-03T09:00');
  assert.equal(next({ kind: 'once', at: '2027-01-01T00:00:00Z' }), null);
});

test('refuses what cannot run', () => {
  for (const bad of [null, { kind: 'every', minutes: 5 }, { kind: 'daily', times: ['25:00'] }, { kind: 'monthly', time: '09:00', day: 40 }, { kind: 'monthly', time: '09:00', week: 9, weekday: 1 }, { kind: 'daily', time: '09:00', until: 'soon' }]) {
    assert.throws(() => parseSchedule(bad));
  }
});
