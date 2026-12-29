import test from 'node:test';
import assert from 'node:assert/strict';
import { nextStepOf } from './nextStep';

test('the newest answer offers its next step', () => {
  assert.equal(nextStepOf([{ role: 'user', content: 'a game' }, { role: 'assistant', content: 'Built it.\n\n**Next step:** Add a night level' }]), 'Add a night level');
});

test('an older offer is not shown after the person writes again, and no line means no offer', () => {
  assert.equal(nextStepOf([{ role: 'assistant', content: 'Next step: Add sound' }, { role: 'user', content: 'no' }]), '');
  assert.equal(nextStepOf([{ role: 'assistant', content: 'The next step: is mentioned mid-sentence here' }]), '');
  assert.equal(nextStepOf([]), '');
});
