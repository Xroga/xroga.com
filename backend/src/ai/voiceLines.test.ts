import assert from 'node:assert/strict';
import test from 'node:test';
import { voiceLines } from './voiceLines.js';

test('timed lines keep the words, split long passages at word times and drop loops and silence', () => {
  const words = 'This passage is long enough that a reader could not follow it as one caption. It goes on with a second sentence that also has words.'.split(' ').map((word, i) => ({ word: (i ? ' ' : '') + word, start: i * 0.4, end: i * 0.4 + 0.35 }));
  const text = words.map(word => word.word).join('');
  const lines = voiceLines([{ start: 0, end: 10.4, text, words }, { start: 10.5, end: 11, text: ' Short. ' }, { start: 11, end: 12, text: 'la la la', compression_ratio: 3 },
    { start: 12, end: 13, text: 'Thanks for watching', no_speech_prob: 0.9, avg_logprob: -1.4 }], 14);
  assert.equal(lines.map(line => line.text).join(' '), `${text} Short.`);
  assert.ok(lines.length >= 3 && lines.every(line => line.text.length <= 84 && line.end - line.start <= 6.01), JSON.stringify(lines));
});

test('a receipt that does not fit its recording gives no times', () => {
  for (const bad of [undefined, 'x', [{ start: 0, end: 90, text: 'a' }], [{ start: 5, end: 6, text: 'a' }, { start: 1, end: 2, text: 'b' }], [{ start: 'a', end: 1, text: 'x' }]]) assert.deepEqual(voiceLines(bad, 10), []);
  // Words that do not match the passage are not trusted; the passage itself is kept.
  const whole = { start: 0, end: 9, text: 'exactly these words' };
  assert.deepEqual(voiceLines([{ ...whole, words: [{ word: 'other', start: 0, end: 1 }] }], 10), [whole]);
});
