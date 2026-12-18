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

test('a language asked for earlier stays for the whole conversation until another is asked for', () => {
  const hindi = 'अच्छा मेरा ना यूएसए जाना है तो मुझे कोई अच्छी यूट्यूब की वीडियोस दो';
  const history = [
    { role: 'user', content: 'speak in english ' + hindi }, { role: 'assistant', content: 'Here are videos. Hindi mein jawab do is a phrase.' },
    { role: 'user', content: 'एक और सवाल' }, { role: 'assistant', content: 'Sure.' },
  ];
  assert.match(scriptRule(hindi, history), /answered in English, and that holds for the whole conversation/);
  assert.doesNotMatch(scriptRule(hindi, history), /Devanagari/);
  // The assistant's own words never set it, and a later request replaces it.
  assert.match(scriptRule(hindi, [{ role: 'assistant', content: 'reply in French' }]), /Devanagari/);
  assert.match(scriptRule('please reply in Urdu', history), /answered in Urdu/);
  assert.match(scriptRule(hindi, [...history, { role: 'user', content: 'ab hindi mein jawab do' }]), /answered in Hindi/);
  assert.match(scriptRule(hindi, history), /Roman Urdu or Hinglish/);
  assert.match(scriptRule(hindi), /Devanagari/);
});
