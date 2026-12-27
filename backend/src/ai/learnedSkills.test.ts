import assert from 'node:assert/strict';
import { test } from 'node:test';
import { habitGuidance, habitToKeep, takeLearned } from './learnedSkills.js';

test('a learn block is taken out of the reply and its habit read', () => {
  const read = takeLearned('Done.\n```learn\nGive their sites a dark theme.\n```\n```css path=a.css\nb{}\n```');
  assert.equal(read.learned, 'Give their sites a dark theme.');
  assert.doesNotMatch(read.text, /learn|dark theme/);
  assert.match(read.text, /path=a\.css/);
  assert.equal(takeLearned('No block here.').learned, undefined);
});

test('the device is given the habit to keep, with what it replaces, and never a secret', () => {
  assert.deepEqual(habitToKeep('```learn\nUse dark.\nreplaces: Use light.\n```'), { note: 'Use dark.', replaces: 'Use light.' });
  assert.equal(habitToKeep('```learn\nTheir password is hunter22\n```'), undefined);
  assert.equal(habitToKeep('nothing'), undefined);
});

test('habits from the device are guidance for one reply', () => {
  assert.equal(habitGuidance(), '');
  assert.match(habitGuidance(['Use dark.', 'Use  plain\nCSS.']), /- Use dark\.\n- Use plain CSS\./);
});
