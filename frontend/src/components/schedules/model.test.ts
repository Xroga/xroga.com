import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byDay, changesFrom, formFor, matches, monthGrid, wallTime, type Task, reportsOf, comingUp, excerpt, timesAreValid } from './model';

const task = (change: Partial<Task> = {}): Task => ({ id: 'a', name: 'Report', task: 'Write the report', kinds: [], repeat: { kind: 'daily', time: '09:00', days: [1] }, when: 'every Monday at 09:00',
  timezone: 'Europe/London', condition: null, status: 'active', nextRunAt: null, lastRunAt: null, does: [], reads: [], upcoming: [], runs: [], ...change });

test('a month is shown in whole weeks that start on Monday', () => {
  const january = monthGrid(2027, 0);
  assert.equal(january.length, 35);
  assert.equal(january[0]!.getDay(), 1);
  assert.equal(january[4]!.getDate(), 1);
  assert.equal(monthGrid(2027, 1).length, 28);
});

test('renaming alone never sends a new time, and a new time is sent as the person set it', () => {
  const one = task();
  assert.deepEqual(changesFrom(one, formFor(one)), {});
  assert.deepEqual(changesFrom(one, { ...formFor(one), name: 'Weekly report' }), { name: 'Weekly report' });
  assert.deepEqual(changesFrom(one, { ...formFor(one), days: [2] }), { repeat: { kind: 'daily', time: '09:00', days: [2] } });
  const often = task({ repeat: { kind: 'every', minutes: 90 } });
  assert.deepEqual(changesFrom(often, formFor(often)), {});
  assert.deepEqual(changesFrom(often, { ...formFor(often), every: 2, unit: 'hours' }), { repeat: { kind: 'every', minutes: 120 } });
});

test('a one-time task is edited in its own time zone', () => {
  assert.equal(wallTime('2027-07-01T08:00:00.000Z', 'Europe/London'), '2027-07-01T09:00');
  assert.equal(formFor(task({ repeat: { kind: 'once', at: '2027-01-05T19:00:00.000Z' }, timezone: 'Asia/Karachi' })).local, '2027-01-06T00:00');
});

test('coming runs are grouped by day in order, and a failed last run asks for attention', () => {
  const days = byDay([task({ id: 'b', upcoming: ['2027-01-04T12:00:00.000Z'] }), task({ upcoming: ['2027-01-04T11:00:00.000Z', '2027-01-11T11:00:00.000Z'] })]);
  assert.equal(days.size, 2);
  assert.deepEqual([...days.values()][0]!.map((one) => one.task.id), ['a', 'b']);
  const failed = task({ runs: [{ at: '2027-01-04T09:00:00.000Z', status: 'running', answer: null }, { at: '2027-01-03T09:00:00.000Z', status: 'failed', answer: 'no' }] });
  assert.equal(matches(failed, 'attention'), true);
  assert.equal(matches(task({ status: 'paused' }), 'active'), false);
});

test('reports are newest first without empty checks, and what comes next is soonest first', () => {
  const run = (id: string, at: string, status: 'told' | 'quiet' | 'failed' | 'running') => ({ id, at, status, answer: `${id} text` });
  const tasks = [
    task({ id: 'a', nextRunAt: '2027-01-08T09:00:00Z', runs: [run('old', '2027-01-01T09:00:00Z', 'told'), run('none', '2027-01-02T09:00:00Z', 'quiet')] }),
    task({ id: 'b', nextRunAt: '2027-01-05T09:00:00Z', runs: [run('new', '2027-01-03T09:00:00Z', 'failed')] }),
    task({ id: 'c', status: 'paused', nextRunAt: null, runs: [] }),
  ];
  assert.deepEqual(reportsOf(tasks).map((one) => one.run.id), ['new', 'old']);
  assert.deepEqual(comingUp(tasks).map((one) => one.id), ['b', 'a']);
  assert.equal(excerpt('## Report\n**Asked:** [site](https://example.com)'), 'Report Asked: site');
});

test('a monthly task keeps everything that was not changed', () => {
  const monthly = task({ repeat: { kind: 'monthly', time: '09:00', weekday: 5, nth: -1, everyMonths: 3, start: '2027-01-02', left: 4 } });
  assert.deepEqual(changesFrom(monthly, formFor(monthly)), {});
  assert.deepEqual(changesFrom(monthly, { ...formFor(monthly), also: '18:00' }), { repeat: { kind: 'monthly', time: '09:00', also: ['18:00'], weekday: 5, nth: -1, everyMonths: 3, start: '2027-01-02', left: 4 } });
  assert.equal(timesAreValid('13:00, 25:00'), false);
});
