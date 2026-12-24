import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemsIn, keyField, lookAtPage, namesAMoment, whatIsNew } from './newItems.js';

const now = new Date('2026-12-23T10:00:00Z'), later = new Date('2026-12-23T10:15:00Z');
const order = (id: number, more = {}) => ({ id, total: 10, line_items: [{ id: 1 }, { id: 2 }, { id: 3 }], ...more });

test('the list of an answer is found at any depth, not a list inside its items', () => {
  assert.equal(itemsIn({ data: { response_data: { orders: [order(1), order(2)], errors: [{ a: 1 }, { a: 2 }, { a: 3 }] } } })!.length, 2);
  assert.deepEqual(itemsIn({ data: { messages: [] } }), []);
  assert.equal(itemsIn({ data: { title: 'One page' } }), undefined);
  assert.equal(itemsIn({ values: [['a', 1], ['b', 2]] })!.length, 2);
});

test('the first look only remembers; the next one finds what was added, once', () => {
  const first = whatIsNew({ items: [order(1), order(2)] }, undefined, now);
  assert.equal(first.first, true); assert.deepEqual(first.items, []);
  const second = whatIsNew({ items: [order(3), order(1), order(2, { total: 99 })] }, first.after(0), later);
  assert.deepEqual(second.items, [order(3)]);
  assert.deepEqual(whatIsNew({ items: [order(3), order(1), order(2)] }, second.after(1), later).items, []);
});

test('the first item of an empty list is new', () => {
  const empty = whatIsNew({ items: [] }, undefined, now).after(0);
  assert.equal(whatIsNew({ items: [order(1)] }, empty, later).items.length, 1);
});

test('new items that did not fit this time are still new next time', () => {
  const seen = whatIsNew({ items: [order(1)] }, undefined, now).after(0);
  const three = { items: [order(2), order(3), order(4), order(1)] };
  assert.deepEqual(whatIsNew(three, whatIsNew(three, seen, later).after(1), later).items, [order(3), order(4)]);
});

test('an old item that comes into view again is not new', () => {
  const mail = (messageId: string, internalDate: string) => ({ messageId, threadId: 'same', internalDate });
  const at = (iso: string) => String(Date.parse(iso));
  const seen = whatIsNew({ items: [mail('b', at('2026-12-20T00:00:00Z'))] }, undefined, now).after(0);
  assert.deepEqual(whatIsNew({ items: [mail('a', at('2026-12-01T00:00:00Z'))] }, seen, later).items, []);
  assert.equal(whatIsNew({ items: [mail('c', at('2026-12-23T10:05:00Z'))] }, seen, later).items.length, 1);
});

test('items are told apart by their own id, always the same field', () => {
  assert.equal(keyField([{ threadId: 't1', messageId: 'm1' }, { threadId: 't2', messageId: 'm2' }]), 'messageId');
  const seen = whatIsNew({ items: [{ threadId: 't1' }, { threadId: 't2' }] }, undefined, now).after(0);
  assert.equal(seen.field, 'threadId');
  assert.equal(whatIsNew({ items: [{ threadId: 't1', id: 'x' }, { threadId: 't2', id: 'y' }] }, seen, later).items.length, 0);
});

test('a row without an id is new when it is added, also when it equals another', () => {
  const seen = whatIsNew({ items: [['Ali', 5], ['Sara', 6]] }, undefined, now).after(0);
  assert.deepEqual(whatIsNew({ items: [['Ali', 5], ['Sara', 6], ['Ali', 5]] }, seen, later).items, [['Ali', 5]]);
});

test('a feed gives its entries, a page its links, and a page without links its text', () => {
  const feed = lookAtPage('<?xml version="1.0"?><rss><channel><item><title><![CDATA[One & two]]></title><link>https://a.com/1</link><guid>g1</guid></item></channel></rss>', 'application/rss+xml', 'https://a.com/feed');
  assert.deepEqual('items' in feed && (feed.items[0] as Record<string, unknown>).title, 'One & two');
  const page = lookAtPage('<a class="x" href="/jobs/1">Designer</a><a href="#top">Go to top</a><script>var a="<a href=\'/x\'>nope</a>"</script>', 'text/html', 'https://a.com/jobs');
  assert.deepEqual(page, { items: [{ url: 'https://a.com/jobs/1', title: 'Designer' }] });
  const text = lookAtPage('<p>Closed</p>', 'text/html', 'https://a.com/');
  assert.deepEqual(text, { text: 'Closed' });
  const seen = whatIsNew(text, undefined, now).after(0);
  assert.equal(whatIsNew(text, seen, later).changed, false);
  assert.equal(whatIsNew({ text: 'Open' }, seen, later).changed, true);
});

test('a read for a certain day is worked out again', () => {
  for (const args of [{ created_at_min: '2026-12-23T00:00:00Z' }, { q: 'after:2026/12/23' }, { from: 1798039795 }]) assert.equal(namesAMoment(args), true, JSON.stringify(args));
  for (const args of [{ query: 'is:unread newer_than:1d', max_results: 20 }, { spreadsheetId: '1AbC2026xYz', range: 'A1:F' }, {}]) assert.equal(namesAMoment(args), false, JSON.stringify(args));
});
