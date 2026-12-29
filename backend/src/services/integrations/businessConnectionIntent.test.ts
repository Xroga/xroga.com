import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionNamedApps, connectionSearchTerms } from './businessConnectionIntent.js';

test('the reported Gmail request is routed to connection discovery', () => {
  const terms = connectionSearchTerms('we want to send an automatic email with the help of xroga from gmail we want to connect it now so give me an connect of gmail so we then connect it now');
  assert.ok(terms?.includes('gmail'));
});

for (const [request, expected] of [
  ['Please connect my Slack account', 'slack'],
  ['Link Notion to Xroga', 'notion'],
  ['Authorize Google Sheets so we can add rows', 'google sheets'],
  ['Use Canva and connect it first', 'canva'],
  ['Connect to Cal.com now', 'cal.com'],
] as const) {
  test(`connection discovery recognizes ${expected}`, () => {
    assert.ok(connectionSearchTerms(request)?.includes(expected));
  });
}

test('ordinary app actions do not turn into connection requests', () => {
  assert.equal(connectionSearchTerms('Send an email from Gmail to Alice'), null);
  assert.equal(connectionSearchTerms('Find contacts in my CRM and add them to Sheets'), null);
  assert.equal(connectionSearchTerms('Do not connect my Slack account'), null);
  assert.equal(connectionSearchTerms('Find the official NASA Artemis II mission page and give its title and source link.'), null);
  assert.equal(connectionSearchTerms('Give me a link to the official Gmail help page.'), null);
  assert.equal(connectionSearchTerms('Top 10 best AI companies in 2026; link each official site, explain the ranking, and cite reliable dated sources.'), null);
  assert.equal(connectionSearchTerms('Link the official account recovery page in the answer.'), null);
  assert.equal(connectionSearchTerms('Compare database products and link their documentation.'), null);
  assert.equal(connectionSearchTerms('Link to the official Xroga website.'), null);
});

test('explicit link commands still reach app connection discovery', () => {
  assert.ok(connectionSearchTerms('Link Gmail to my Xroga account')?.includes('gmail'));
  assert.ok(connectionSearchTerms('Please link my Slack account')?.includes('slack'));
  assert.ok(connectionSearchTerms('Link my Slack account so I can set up a workflow')?.includes('slack'));
  assert.ok(connectionSearchTerms('Link Github with Xroga')?.includes('github'));
  assert.equal(connectionSearchTerms('Compare release notes and link them; then connect my Slack account')?.[0], 'slack');
});

test('the named connection target outranks an app mentioned in the task context', () => {
  assert.equal(connectionSearchTerms('Read my Gmail, then connect Google Calendar so we can schedule a meeting')?.[0], 'google calendar');
});

test('connect in passing inside a long message is not a connection request', () => {
  const paragraph = 'Our platform helps small bakeries connect with their customers. Many owners already run their orders through Gmail and talk to staff on Slack, '
    + 'and some of them told us the hardest part is staying in touch after a sale. Write a friendly 200-word homepage introduction for the platform.';
  assert.equal(connectionSearchTerms(paragraph), null);
  assert.equal(connectionSearchTerms('I want to connect with my audience on Instagram more often. Give me five post ideas.'), null);
  assert.equal(connectionSearchTerms('Our mission is to connect people with Slack-style tools. Summarize that in one line.'), null);
});

test('the connection target comes from the asking sentence, not from apps named elsewhere', () => {
  const terms = connectionSearchTerms('Last year we tried Notion and Trello for planning and both were fine. Please connect my Slack account.');
  assert.equal(terms?.[0], 'slack');
  assert.ok(!terms?.includes('notion'));
  assert.ok(!terms?.includes('trello'));
});

test('every app named in one request is found, and a single app or a purpose is not taken for a list', () => {
  assert.deepEqual(connectionNamedApps('Connect Gmail, Slack, Notion, Google Sheets, Trello, Asana and Linear so I can plan my week and send reports'), ['gmail', 'slack', 'notion', 'google sheets', 'trello', 'asana', 'linear']);
  assert.deepEqual(connectionNamedApps('connect my gmail and slack'), ['gmail', 'slack']);
  assert.deepEqual(connectionNamedApps('Connect Gmail to send and read mail'), []);
  assert.deepEqual(connectionNamedApps('We connect with customers and partners'), []);
});
