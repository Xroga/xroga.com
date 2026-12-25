import { DRAWN_BLOCKS, readableBlockLines } from './answerBlocks';
import { flowSteps } from './flowSteps';
import { citationMetadata } from './xrogaCitations';
import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlock, blockAmount } from './answerBlocks';

test('headline figures keep the label, the value and an optional note', () => {
  assert.deepEqual(answerBlock('stats', 'Startup cost: PKR 4,710,000 | includes contingency\nBreak-even: 4-8 months'), {
    kind: 'stats', items: [
      { label: 'Startup cost', value: 'PKR 4,710,000', note: 'includes contingency' },
      { label: 'Break-even', value: '4-8 months', note: '' },
    ],
  });
});

test('bars are drawn only for single non-negative amounts, in proportion to the largest', () => {
  assert.deepEqual(answerBlock('bars', '- Ads: Rs. 20,000 | Meta\nContent: Rs. 10,000'), {
    kind: 'bars', items: [
      { label: 'Ads', value: 'Rs. 20,000', note: 'Meta', share: 1 },
      { label: 'Content', value: 'Rs. 10,000', note: '', share: 0.5 },
    ],
  });
  // A range, a loss or a word cannot be drawn truthfully, so the text is shown as written.
  assert.equal(answerBlock('bars', 'Ads: 10,000-20,000\nContent: 5,000'), undefined);
  assert.equal(answerBlock('bars', 'Profit: -500\nSales: 900'), undefined);
  assert.equal(answerBlock('bars', 'Ads: varies\nContent: 5,000'), undefined);
  // Different scales or units on one axis would mislead.
  assert.equal(answerBlock('bars', 'Sales: $2M\nCosts: $500K'), undefined);
  assert.equal(answerBlock('bars', 'Share: 40%\nSpend: 5,000'), undefined);
});

test('amounts are read with common currency writing', () => {
  assert.equal(blockAmount('PKR 4,000/month'), 4000);
  assert.equal(blockAmount('₹ 1,50,000'), 150000);
  assert.equal(blockAmount('40%'), 40);
  assert.equal(blockAmount('2 to 3'), undefined);
});

test('cards group a name, a tag, a key figure, text and points', () => {
  assert.deepEqual(answerBlock('cards', '# Basic\n= PKR 4,000/month\nFor regular owners\n- 4 washes\n\n# Popular | Best value\n- Priority booking'), {
    kind: 'cards', cards: [
      { title: 'Basic', tag: '', figure: 'PKR 4,000/month', text: ['For regular owners'], points: ['4 washes'] },
      { title: 'Popular', tag: 'Best value', figure: '', text: [], points: ['Priority booking'] },
    ],
  });
  assert.equal(answerBlock('cards', 'no card names here\n- a'), undefined);
});

test('a timeline keeps clock times in the badge and splits the detail', () => {
  assert.deepEqual(answerBlock('timeline', '6:00 AM: Study | Hardest subject\nDay 2: Follow up'), {
    kind: 'timeline', items: [
      { when: '6:00 AM', title: 'Study', detail: 'Hardest subject' },
      { when: 'Day 2', title: 'Follow up', detail: '' },
    ],
  });
});

test('pictures are drawn only from resolved secure lines', () => {
  assert.deepEqual(answerBlock('pictures', 'https://cdn.example.com/a.png | Device Manager | https://www.example.com/help\npic-2: unresolved\nhttp://example.com/b.png | no | https://example.com\njavascript:alert(1) | no | https://example.com'), {
    kind: 'pictures', items: [{ url: 'https://cdn.example.com/a.png', caption: 'Device Manager', page: 'https://www.example.com/help', site: 'example.com' }],
  });
  assert.equal(answerBlock('pictures', 'pic-1: not resolved yet'), undefined);
});

test('a card keeps its own secure website for its logo and link', () => {
  const block = answerBlock('cards', '# Notion | Docs\n= Free plan\nhttps://www.notion.so\nAll-in-one notes.\n# Other\nhttp://insecure.example.com');
  assert.deepEqual(block?.kind === 'cards' && block.cards.map(card => [card.title, card.website, card.text]), [
    ['Notion', 'https://www.notion.so/', ['All-in-one notes.']], ['Other', undefined, ['http://insecure.example.com']],
  ]);
});

test('places keep an address and a secure website, and the map uses both name and address', () => {
  const block = answerBlock('places', '{store} Hafeez Centre | Main Boulevard, Gulberg, Lahore | computer market | https://hafeezcentre.pk\nShop | x | http://insecure.example.com');
  assert.deepEqual(block?.kind === 'places' && block.items.map(item => [item.name, item.address, item.note, item.website, item.map]), [
    ['Hafeez Centre', 'Main Boulevard, Gulberg, Lahore', 'computer market', 'https://hafeezcentre.pk/', 'https://www.google.com/maps/search/?api=1&query=Hafeez%20Centre%2C%20Main%20Boulevard%2C%20Gulberg%2C%20Lahore'],
    ['Shop', undefined, 'x', undefined, 'https://www.google.com/maps/search/?api=1&query=Shop'],
  ]);
});

test('places get a map link built from the name only', () => {
  assert.deepEqual(answerBlock('places', '- Baltit Fort, Karimabad | fort and museum\nhttps://evil.example.com | no'), {
    kind: 'places', items: [{ name: 'Baltit Fort, Karimabad', note: 'fort and museum', map: 'https://www.google.com/maps/search/?api=1&query=Baltit%20Fort%2C%20Karimabad', directions: 'https://www.google.com/maps/dir/?api=1&destination=Baltit%20Fort%2C%20Karimabad' }],
  });
});

test('charts need a type and at least two single amounts in one unit', () => {
  assert.deepEqual(answerBlock('chart', 'line | Monthly sales\nJan: Rs 12,000\nFeb: Rs 15,000'), {
    kind: 'chart', type: 'line', title: 'Monthly sales', points: [{ label: 'Jan', value: 'Rs 12,000', amount: 12000 }, { label: 'Feb', value: 'Rs 15,000', amount: 15000 }],
  });
  assert.equal(answerBlock('chart', 'donut\nA: 60%\nB: 40%')?.kind, 'chart');
  for (const bad of ['Jan: 1\nFeb: 2', 'pie3d\nA: 1\nB: 2', 'bar\nA: 1', 'bar\nA: -1\nB: 2', 'bar\nA: 1-3\nB: 2', 'bar\nA: 1K\nB: 2', 'bar\nA: 0\nB: 0']) assert.equal(answerBlock('chart', bad), undefined);
});

test('a card shows only a secure picture address', () => {
  const card = answerBlock('cards', '# Router\n@ https://cdn.example.com/r.png\n- fast\n# Cable\n@ pic-2\n@ javascript:alert(1)');
  assert.equal(card?.kind === 'cards' && card.cards[0]!.picture, 'https://cdn.example.com/r.png');
  assert.equal(card?.kind === 'cards' && card.cards[1]!.picture, undefined);
  assert.deepEqual(card?.kind === 'cards' && card.cards[1]!.text, []);
});

test('long bare numbers are grouped and written ones are untouched', () => {
  const block = answerBlock('chart', 'bar\nA: 300000\nB: 1520000');
  assert.deepEqual(block?.kind === 'chart' && block.points.map(point => [point.value, point.amount]), [['300,000', 300000], ['1,520,000', 1520000]]);
  const kept = answerBlock('stats', 'A: Rs 1,50,000\nYear: 2026');
  assert.deepEqual(kept?.kind === 'stats' && kept.items.map(item => item.value), ['Rs 1,50,000', '2026']);
});

test('other scripts work and unfinished or unknown blocks stay as text', () => {
  assert.equal(answerBlock('stats', 'قیمت: 500 روپے\nوقت: 2 دن')?.kind, 'stats');
  assert.equal(answerBlock('stats', 'just one sentence'), undefined);
  assert.equal(answerBlock('stats', 'Label: value\nand a loose sentence'), undefined);
  assert.equal(answerBlock('python', 'a: 1\nb: 2'), undefined);
  assert.equal(answerBlock(undefined, 'a: 1'), undefined);
});

test('a four-digit chart amount beside grouped ones is grouped too', () => {
  const block = answerBlock('chart', 'donut | Spend\nRent: 60000\nOther: 8000');
  assert.deepEqual(block?.kind === 'chart' && block.points.map(point => point.value), ['60,000', '8,000']);
});

test('a place keeps only a secure server picture, never shows it as text, and offers directions', () => {
  const block = answerBlock('places', 'Hagia Sophia | Sultanahmet, Istanbul | Go early | @ https://upload.wikimedia.org/a.jpg\nBalat | Fatih | Colour | @ http://evil.example.com/b.png');
  assert.ok(block?.kind === 'places');
  assert.deepEqual(block.items.map(item => [item.name, item.address, item.note, item.picture]), [
    ['Hagia Sophia', 'Sultanahmet, Istanbul', 'Go early', 'https://upload.wikimedia.org/a.jpg'], ['Balat', 'Fatih', 'Colour', undefined],
  ]);
  assert.match(block.items[0]!.directions, /maps\/dir\/\?api=1&destination=Hagia%20Sophia%2C%20Sultanahmet/);
});

test('a page title sent as a site name is not used as the chip label', () => {
  assert.equal(citationMetadata({ title: 'T', siteName: 'Helsinki in Summer: White Nights, Archipelago Secrets | RoamGuru' }, 'https://www.roamguru.com/x').site, 'roamguru.com');
  assert.equal(citationMetadata({ title: 'T', siteName: 'London Evening Standard' }, 'https://standard.co.uk/x').site, 'London Evening Standard');
});

test('evidence numbers are not shown as bare text inside a block', () => {
  const block = answerBlock('places', 'Hagia Sophia | Sultanahmet, Istanbul | Go early [1][3].');
  assert.equal(block?.kind === 'places' && block.items[0]!.note, 'Go early.');
});

test('a calculator with long units is drawn, and one bad line does not break it', () => {
  const block = answerBlock('calculator', 'users | Total users | 10,000 | users\nconv | Free-to-paid conversion | 3% | %\nprice | Price per paying user | $20 | USD per month\nbroken | No number | soon | x\n= paying | Paying customers | users * conv / 100 | customers\n= bad | Unknown | missing * 2 | USD\n= arr | ARR | paying * price * 12 | USD');
  assert.ok(block?.kind === 'calculator');
  assert.deepEqual(block.inputs.map(input => [input.name, input.value, input.unit]), [['users', 10000, 'users'], ['conv', 3, '%'], ['price', 20, 'USD per month']]);
  assert.deepEqual(block.results.map(result => result.name), ['paying', 'arr']);
});

test('a block that cannot be drawn reads as plain lines without its notation', () => {
  assert.deepEqual(readableBlockLines('users | Total users | many | people\n= x | Result | y * 2 | USD\n# {star} Name | tag\n@ pic-1'), ['Total users: many people', 'Result', 'Name · tag']);
  assert.ok(DRAWN_BLOCKS.has('calculator') && !DRAWN_BLOCKS.has('python'));
});

test('arrows written before a flow step are not shown as text', () => {
  assert.deepEqual(flowSteps('- > Eligibility check: verify cover\n-> Claim scrub\n2. -> Submit: send it').map(step => step.parts[0]), ['Eligibility check', 'Claim scrub', 'Submit']);
});

test('a place keeps each published score with its source, apart from its note', () => {
  const block = answerBlock('places', 'Hamdi Restaurant | Eminonu, Istanbul | Rooftop view over the Golden Horn | ★ 3.9 Google (8,277 reviews) | ★ 4.0/5 Tripadvisor | ★ great');
  assert.ok(block?.kind === 'places');
  assert.deepEqual([block.items[0]!.note, block.items[0]!.address, block.items[0]!.ratings], ['Rooftop view over the Golden Horn', 'Eminonu, Istanbul', [
    { score: '3.9', source: 'Google (8,277 reviews)' }, { score: '4.0/5', source: 'Tripadvisor' },
  ]]);
});

test('a Google Books cover is not drawn, even from a saved answer', () => {
  assert.equal(answerBlock('pictures', 'https://books.google.com.sg/books/content?id=a | Augustus | https://books.google.com.sg/books?id=a'), undefined);
});
