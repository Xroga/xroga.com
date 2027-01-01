import assert from 'node:assert/strict';
import test from 'node:test';
import { HABIT_ROOM, clearHabits, keepHabit, readHabits, removeHabit , keepLessons } from './deviceHabits';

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

test('what a build had to repair is kept as one note for later builds', () => {
  const kept = new Map<string, string>();
  const disk = { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, value: string) => { kept.set(name, value); }, removeItem: (name: string) => { kept.delete(name); } };
  keepLessons('a', ['The menu button does nothing\nWhere: app.js:3'], disk);
  keepLessons('a', ['An image at https://example.com/x.jpg did not load'], disk);
  const notes = readHabits('a', disk);
  assert.equal(notes.length, 1);
  assert.match(notes[0]!.text, /An image at did not load \| The menu button does nothing$/);
  assert.ok(notes[0]!.text.length <= 500);
});
