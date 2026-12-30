import assert from 'node:assert/strict';
import test from 'node:test';
import { patience } from './browserCheck';

function clockwork() {
  const due: Array<() => void> = [];
  const page = { visibilityState: 'visible' };
  const view = { setTimeout: (run: () => void) => due.push(run), clearTimeout: () => {} };
  const pass = (seconds: number) => { for (let i = 0; i < seconds; i++) due.shift()?.(); };
  return { page: page as unknown as Document & { visibilityState: string }, view: view as unknown as Window, pass };
}

test('a test is given up only after its time in view, with nothing heard', () => {
  const { view, page, pass } = clockwork();
  let gone = 0;
  const clock = patience(view, page, 3_000, () => gone++);
  page.visibilityState = 'hidden';
  pass(100);
  assert.equal(gone, 0);
  page.visibilityState = 'visible';
  pass(2);
  clock.heard();
  pass(2);
  assert.equal(gone, 0);
  pass(1);
  assert.equal(gone, 1);
});

test('a test that keeps reporting and never finishes is given up after its whole allowance', () => {
  const { view, page, pass } = clockwork();
  let gone = 0;
  const clock = patience(view, page, 3_000, () => gone++, 10_000);
  for (let second = 0; second < 9; second++) { pass(1); clock.heard(); }
  assert.equal(gone, 0);
  pass(1);
  assert.equal(gone, 1);
});
