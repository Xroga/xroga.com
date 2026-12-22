import assert from 'node:assert/strict';
import { test } from 'node:test';
import { condenseHistory, type HistoryTurn } from './chatCompaction.js';

const turn = (role: 'user' | 'assistant', content: string): HistoryTurn => ({ role, content });

test('a short chat goes through unchanged', () => {
  const h = [turn('user', 'hi'), turn('assistant', 'hello')];
  assert.deepEqual(condenseHistory(h), h);
});

test('a very long chat keeps how it began, one line per older turn, and the newest turns in full', () => {
  const h: HistoryTurn[] = [];
  for (let i = 0; i < 80; i += 1) { h.push(turn('user', i === 0 ? 'My shop is called Azure and Gold' : `question ${i} ${'x'.repeat(400)}`), turn('assistant', `answer ${i} ${'y'.repeat(400)}`)); }
  const out = condenseHistory(h, 4_000);
  assert.ok(out.length < h.length);
  assert.match(out[0]!.content, /Azure and Gold/);
  assert.equal(out[2]!.role, 'user');
  assert.equal(out.at(-1)!.content, h.at(-1)!.content);
  assert.ok(out.reduce((n, t) => n + t.content.length, 0) < 40_000);
});

test('a chat of ordinary length goes to the model word for word', () => {
  const h: HistoryTurn[] = [];
  for (let i = 0; i < 40; i += 1) h.push(turn('user', `question ${i} ${'x'.repeat(600)}`), turn('assistant', `answer ${i} ${'y'.repeat(1_500)}`));
  assert.deepEqual(condenseHistory(h), h);
});
