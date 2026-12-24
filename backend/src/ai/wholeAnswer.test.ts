import assert from 'node:assert/strict';
import test from 'node:test';
import { DAMAGED, isWholeAnswer, readableAnswer } from './wholeAnswer.js';

const words = 'The game plays and all 21 checks pass. Fixing the model now.';
const edit = JSON.stringify({ path: 'C:\\g\\main.js', old: '  // body\n  const a = f({ b: 1 });\n', new: '  const c = [2];\n' });

test('answers as people get them are whole, in every shape Xroga writes', () => {
  for (const answer of [
    'Your site is ready: 3 pages, all links work.',
    '{=Done green}\n\n## What changed\n\n- The menu opens on a phone;\n- the form is checked;\n\n| Page | State |\n|---|---|\n| Home | ok |',
    'It is saved in C:\\Users\\me\\Documents\\new\\table.xlsx, next to C:\\temp\\results.',
    'Run it with:\n\n```powershell\nnode build.mjs; if ($?) { "ok" }\n```\n\nThen open `{"port": 3000}` in the settings.',
    'The area is $$\\frac{a}{b}$$ and \\nabla f is 0 (see note {1}).',
    'आपकी फ़ाइल तैयार है: 12 पंक्तियाँ, कोई ग़लती नहीं।',
    'He said: "It works." Prices: {low: 5, high: 9}.',
    'Let me know; I can also return the old one (yes/no).',
  ]) { assert.equal(isWholeAnswer(answer), true, answer); assert.equal(readableAnswer(answer), answer); }
});

test('no remains of an action are drawn, whatever was lost of it', () => {
  const whole = `{"say":"${words}","tool":"edit","args":${edit}}`;
  const raw = /"(?:old|new|path|args|tool)"\s*:|\\n|\}\}/;
  let kept = 0;
  // The beginning lost up to any place, with and without words before it, and the middle lost.
  for (let from = 1; from < whole.length - 12; from += 1) {
    for (const text of [whole.slice(from), `${words} ${whole.slice(from)}`, `${words}\n\n${whole.slice(from)}`]) {
      const shown = readableAnswer(text);
      assert.doesNotMatch(shown.replace(/```[\s\S]*?```|`[^`]*`/g, ''), raw, `${from}: ${text.slice(0, 80)} -> ${shown.slice(0, 200)}`);
      if (shown.includes(words)) kept += 1;
    }
  }
  assert.ok(kept > 200, `the words around it are kept: ${kept}`);
  assert.equal(readableAnswer(`${words}${edit}}`), `${words}\n\n${DAMAGED}`);
  // As the live one was: single backslashes in the path, so no reader of JSON would take it.
  assert.equal(readableAnswer(`${words}{"path": "C:\\Users\\hp\\main.js", "old": " a {\\n b", "new": " c"}}`), `${words}\n\n${DAMAGED}`);
});

test('data and code somebody is meant to see are put in a code box', () => {
  assert.equal(readableAnswer('Your settings are now {"theme":"dark"} for good.'), 'Your settings are now `{"theme":"dark"}` for good.');
  assert.equal(readableAnswer('Put this in the file:\n\nconst a = 1;\nconst b = f(a);\n\nThen save it.'), 'Put this in the file:\n\n```\nconst a = 1;\nconst b = f(a);\n```\n\nThen save it.');
  assert.match(readableAnswer('Here:\n<script>\nplay();\n</script>\n</body>\n</html>'), /^Here:\n```\n<script>[\s\S]*<\/html>\n```$/);
});

test('a very long answer is looked through at once', () => {
  const long = 'A line of an answer with (some) words, 12 numbers and "quotes".\n'.repeat(20_000), began = Date.now();
  assert.equal(readableAnswer(long), long);
  readableAnswer('{"a": '.repeat(3_000));
  assert.ok(Date.now() - began < 3_000, `${Date.now() - began} ms`);
});
