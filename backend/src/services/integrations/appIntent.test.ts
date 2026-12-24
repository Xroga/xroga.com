import assert from 'node:assert/strict';
import test from 'node:test';
import { intendedApps, wantsApp } from './appIntent.js';

const slack = ['slack', 'Slack'];
const gmail = ['gmail', 'Gmail'];

const LONG_PARAGRAPH = [
  'Our company started in a small garage in 2014, and for the first few years everything ran on paper notebooks and phone calls.',
  'As we grew past forty people we moved most of our internal chat to Slack, and customer email went through Gmail, which honestly changed how fast we could answer questions.',
  'Later we added a support desk, a wiki and a shared drive, and the founders still argue about whether all those tools made us better or just busier.',
  'None of that matters for today though.',
  'Write a warm 300-word welcome note for new hires that explains our values: honesty, curiosity and looking after each other.',
].join(' ');

test('a long paragraph that mentions Gmail or Slack in passing suggests no app', () => {
  assert.equal(wantsApp(LONG_PARAGRAPH, slack), false);
  assert.equal(wantsApp(LONG_PARAGRAPH, gmail), false);
  assert.deepEqual(intendedApps(LONG_PARAGRAPH, [slack, gmail], names => names), []);
});

test('an app named as the topic of the writing is not a request to use it', () => {
  assert.equal(wantsApp('Write an essay comparing Slack and Microsoft Teams for remote teams.', slack), false);
  assert.equal(wantsApp('Explain how Gmail spam filters work.', gmail), false);
  assert.equal(wantsApp('Make me a website like Slack but for gardeners.', slack), false);
  assert.equal(wantsApp('Our team uses Slack to send messages every day.', slack), false);
  assert.equal(wantsApp('Tell me about the history of Gmail.', gmail), false);
});

test('a request to work in the app is recognised', () => {
  assert.equal(wantsApp('send this to my Slack channel', slack), true);
  assert.equal(wantsApp('Can you check my Gmail for invoices from last week?', gmail), true);
  assert.equal(wantsApp('Please post the summary in Slack #general', slack), true);
  assert.equal(wantsApp('List three Google Sheets spreadsheets I own', ['googlesheets', 'Google Sheets']), true);
  assert.equal(wantsApp('Connect to Cal.com now', ['cal', 'Cal.com']), true);
  assert.equal(wantsApp('Write a thank-you note to my Slack team channel', slack), true);
});

test('a long paragraph followed by a real app request recognises only the requested app', () => {
  const message = `${LONG_PARAGRAPH} Then send that note to my Slack channel #new-hires.`;
  assert.deepEqual(intendedApps(message, [gmail, slack], names => names), [slack]);
});

test('a negated app is not the one wanted', () => {
  assert.deepEqual(intendedApps('Check my Slack messages, not Gmail.', [gmail, slack], names => names), [slack]);
});
