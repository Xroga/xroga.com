import assert from 'node:assert/strict';
import test from 'node:test';
import { requestedLanguage, scriptRule } from './answerMoment.js';

test('a language asked for by name wins over the script the message is typed in', () => {
  const hindi = 'speak in english अच्छा मेरा ना यूएसए जाना है तो मुझे कोई अच्छी यूट्यूब की वीडियोस दो';
  assert.equal(requestedLanguage(hindi), 'English');
  assert.match(scriptRule(hindi), /answered in English/);
  assert.doesNotMatch(scriptRule(hindi), /Devanagari/);
  assert.equal(requestedLanguage('मुझे अमेरिका की वीडियो दो, इंग्लिश में जवाब दो'), 'English');
  assert.equal(requestedLanguage('Please reply to me in Urdu'), 'Urdu');
  assert.equal(requestedLanguage('mujhe batao, english mein jawab do'), 'English');
  assert.equal(requestedLanguage('स्पीक इन इंग्लिश, मुझे वीडियो दो'), 'English');
  assert.equal(requestedLanguage('answer in French. Actually, reply in Spanish'), 'Spanish');
});

test('asking for something written in a language does not change the whole answer', () => {
  for (const prompt of ['Write an email in French to my client', 'How do I say hello in Spanish?', 'Find videos in Hindi about Karachi', 'मुझे अमेरिका की अच्छी वीडियो दो'])
    assert.equal(requestedLanguage(prompt), undefined, prompt);
  assert.match(scriptRule('मुझे अमेरिका घूमने की अच्छी जगहें बताओ'), /Devanagari/);
});
