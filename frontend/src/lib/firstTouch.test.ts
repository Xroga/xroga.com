import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTouch } from './firstTouch';

test('a visit keeps the referring host, campaign tags and path, and nothing else from the address', () => {
  assert.deepEqual(readTouch('https://xroga.com/blog/agents?utm_source=news&utm_medium=email&utm_campaign=may&token=abc', 'https://www.google.com/search?q=secret'),
    { referrer: 'google.com', utmSource: 'news', utmMedium: 'email', utmCampaign: 'may', landing: '/blog/agents' });
});

test('Xroga itself and sign-in round trips are not sources', () => {
  for (const referrer of ['https://xroga.com/pricing', 'https://accounts.google.com/', 'https://abc.supabase.co/auth', 'not a url', '']) {
    assert.equal(readTouch('https://xroga.com/workspace', referrer).referrer, '', referrer);
  }
});
