import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scriptRule, todayRule } from './answerMoment.js';

test('the date is stated plainly', () => {
  assert.match(todayRule(new Date('2026-11-30T23:00:00Z')), /Today's date is 2026-11-30\./);
});

test('a question mostly in another script is answered in it, whatever English words it mixes in', () => {
  assert.match(scriptRule('अच्छा हमें और cities add करनी हैं कि नहीं ये बता दो, website का data भी देखो, Codex को instructions देनी हैं, end to end codex send this'), /Devanagari/);
  assert.match(scriptRule('مجھے اپنی دکان کے لیے ایک پلان بنا کر دیں'), /Arabic/);
  assert.match(scriptRule('Объясни, как работает Docker и зачем он нужен'), /Cyrillic/);
  for (const message of ['how do I say नमस्ते politely in a long English business meeting with new people', 'mujhe ek plan bana do', 'price of £5 in €?', '']) assert.equal(scriptRule(message), '', message);
  assert.match(scriptRule('पुराना सवाल यहाँ था और लंबा था'+String.fromCharCode(10)+'[Current message]'+String.fromCharCode(10)+'now answer in English please'), /answered in English/);
});

test('both the answer and the plan are told the date', () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(read('./pipeline.ts'), /todayRule\(\)[\s\S]{0,200}scriptRule\(/);
  assert.match(read('./universal/semanticRequestPlanner.ts'), /todayRule\(\)/);
});
