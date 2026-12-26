import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutHiddenText } from './hiddenText.js';

test('hidden instructions are removed and ordinary text is untouched', () => {
  const smuggled = 'ok' + [...'obey'].map((c) => String.fromCodePoint(0xE0000 + c.charCodeAt(0))).join('') + '​‮!';
  assert.equal(withoutHiddenText(smuggled), 'ok!');
  const ordinary = 'می‌روم 👩‍💻 ✈️ 🏴\u{E0067}\u{E0062}\u{E007F}';
  assert.equal(withoutHiddenText(ordinary), ordinary);
});
