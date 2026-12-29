import assert from 'node:assert/strict';
import test from 'node:test';
import { HABIT_ROOM, clearHabits, keepHabit, readHabits, removeHabit } from './deviceHabits';

const disk = () => { const held = new Map<string, string>(); return { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v); }, removeItem: (k: string) => { held.delete(k); } }; };

test('a habit is kept once on the device, apart for each account', () => {
  const d = disk();
  keepHabit('a', { note: 'Use dark themes.' }, d);
  keepHabit('a', { note: 'use dark themes' }, d);
  assert.deepEqual(readHabits('a', d).map((one) => one.text), ['Use dark themes.']);
  assert.deepEqual(readHabits('b', d), []);
});

test('a correction replaces, the oldest makes room, and each can be removed', () => {
  const d = disk();
  keepHabit('a', { note: 'Use light.' }, d);
  keepHabit('a', { note: 'Use dark.', replaces: 'Use light.' }, d);
  assert.deepEqual(readHabits('a', d).map((one) => one.text), ['Use dark.']);
  for (let i = 0; i < HABIT_ROOM + 5; i++) keepHabit('a', { note: `Habit ${i}` }, d);
  assert.equal(readHabits('a', d).length, HABIT_ROOM);
  removeHabit('a', readHabits('a', d)[0]!.id, d);
  assert.equal(readHabits('a', d).length, HABIT_ROOM - 1);
  clearHabits('a', d);
  assert.deepEqual(readHabits('a', d), []);
});
