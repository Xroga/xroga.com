import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addItemLinks, chooseLink, isOwnSite, linkNamedItems, namesAskingSite, namesNeedingOwnSite, itemSearchQueries, confirmNamedPages } from './itemLinks.js';

test('only a site registered under the item name is official', () => {
  for (const [name, host] of [['Samsung Galaxy A07', 'www.samsung.com'], ['Vivo Y19s', 'vivo.com.pk'], ['Infinix Hot 50', 'www.infinixmobility.com'],
    ['Tecno Spark 40', 'tecno-mobile.com'], ['Optimum Nutrition Gold Standard', 'www.optimumnutrition.com']] as const) assert.ok(isOwnSite(name, host), name + ' ' + host);
  for (const [name, host] of [['Samsung Galaxy A07', 'samsungdeals.pk'], ['Vivo Y19s', 'en.wikipedia.org'], ['Poco C85', 'poco-price.example.com'], ['Redmi 13', 'youtube.com']] as const)
    assert.ok(!isOwnSite(name, host), name + ' ' + host);
});

const pages = [
  { url: 'https://en.wikipedia.org/wiki/Redmi_13', title: 'Redmi 13' },
  { url: 'https://shop.example.com/redmi-13-price', title: 'Redmi 13 price' },
  { url: 'https://www.samsung.com/pk/smartphones/', title: 'Galaxy smartphones' },
];

test('a button goes to the page of exactly that item, the maker first, never a list or a front page', () => {
  const shop = [...pages, { url: 'https://www.samsung.com/pk/smartphones/compare/?product1=a', title: 'Compare Galaxy A07' },
    { url: 'https://blog.example.com/best-phones-under-40000', title: 'Best phones: Galaxy A07' },
    { url: 'https://daraz.example.com/products/samsung-galaxy-a07-128gb', title: 'Buy online' },
    { url: 'https://www.samsung.com/pk/smartphones/galaxy-a07/', title: 'Galaxy A07' }];
  assert.deepEqual(chooseLink('Samsung Galaxy A07', shop, false), { url: 'https://www.samsung.com/pk/smartphones/galaxy-a07/', kind: 'official' });
  assert.deepEqual(chooseLink('Samsung Galaxy A07', shop.slice(0, -1), false), { url: 'https://daraz.example.com/products/samsung-galaxy-a07-128gb', kind: 'page' });
  assert.equal(chooseLink('Samsung Galaxy S26', shop, false), undefined);
  assert.deepEqual(chooseLink('Redmi 13', pages, false), { url: 'https://shop.example.com/redmi-13-price', kind: 'page' });
  assert.deepEqual(chooseLink('Poco C85', pages, true), { url: 'https://www.google.com/search?q=Poco%20C85%20buy', kind: 'search' });
});

test('addresses written in the answer are removed and the server adds its own with the action words', () => {
  const text = ['```cards', '# Redmi 13 | camera', '= Rs 34000', '> Buy now | https://evil.example.com', 'https://evil.example.com/site', '- 108MP',
    '# Poco C85', '> Order | https://evil.example.com/x', '# Plan total', '= 5', '```'].join('\n');
  const result = addItemLinks(text, pages);
  assert.ok(!result.answer.includes('evil'));
  assert.ok(result.answer.includes('# Redmi 13 | camera\n> https://shop.example.com/redmi-13-price | Buy now | page\n= Rs 34000\n- 108MP'));
  assert.ok(result.answer.includes('# Poco C85\n> https://www.google.com/search?q=Poco%20C85%20Order | Order | search'));
  assert.ok(result.answer.includes('# Plan total\n= 5'));
  assert.equal(result.urls.length, 2);
});

test('private numbers are never put into a link, and text outside cards is untouched', () => {
  const text = '```cards\n# Card 4111 1111 1111 1111\n> Pay\n```\n\n> a quote https://example.com';
  const result = addItemLinks(text, pages);
  assert.equal(result.urls.length, 0);
  assert.ok(result.answer.includes('> a quote https://example.com'));
});

test('only items with a button and no own site are searched for, a few at a time', () => {
  const text = '```cards\n# Samsung Galaxy A07\n> Buy now\n# Redmi 13\n> Buy now\n# Poco C85\n- no button\n# Card 4111 1111 1111 1111\n> Pay\n```';
  assert.deepEqual(namesNeedingOwnSite(text, pages), ['Samsung Galaxy A07']);
  assert.equal(namesNeedingOwnSite('```cards\n' + Array.from({ length: 9 }, (_, i) => `# Item ${i}0\n> Buy`).join('\n') + '\n```', []).length, 9);
});

test('a company card keeps the website the writer gave when no page of its own was found, and drops it when the official page was', () => {
  const cards = '```cards\n# {database green} Acme Cloud | backend\nhttps://acmecloud.example/\nSome text.\n# {sparkles violet} Samsung | maker\nhttps://example.org/\n```';
  const none = addItemLinks(cards, []).answer;
  assert.match(none, /\nhttps:\/\/acmecloud\.example\/\n/);
  const official = addItemLinks(cards, [{ url: 'https://www.samsung.com/pk/', title: 'Samsung' }]).answer;
  assert.doesNotMatch(official, /https:\/\/example\.org\//);
  assert.match(official, /\nhttps:\/\/www\.samsung\.com\/pk\/\n/);
  assert.doesNotMatch(official, />/);
});

test('a company whose site the writer did not know is searched for, and only a site registered under its name is shown', () => {
  const cards = '```cards\n# {mail teal} Sendcorex | email delivery\n@ site\n# Day 1\nSee the old town.\n```';
  assert.deepEqual(namesAskingSite(cards, []), ['Sendcorex']);
  const found = addItemLinks(cards, [{ url: 'https://sendcorex.com/', title: 'Sendcorex email' }, { url: 'https://blog.example.com/sendcorex-review', title: 'Sendcorex review' }]);
  assert.match(found.answer, /\nhttps:\/\/sendcorex\.com\/\n/);
  assert.doesNotMatch(found.answer, /@ site/);
  const none = addItemLinks(cards, [{ url: 'https://blog.example.com/sendcorex-review', title: 'Sendcorex review' }]).answer;
  assert.doesNotMatch(none, /@ site|https:/);
  assert.deepEqual(namesAskingSite(cards, [{ url: 'https://sendcorex.com/', title: 'Sendcorex' }]), []);
});

test('a name that leads a list line or a table row opens the page found for it', () => {
  const pages = [
    { url: 'https://www.udemy.com/course/supabase-nextjs-bootcamp/', title: 'Supabase and Next.js Bootcamp | Udemy' },
    { url: 'https://supabase.com/', title: 'Supabase | The Postgres Development Platform' },
  ];
  const written = ['- **Supabase and Next.js Bootcamp** teaches auth.', '| **Supabase** | database |', '- **Pricing** is low.',
    '- **[Supabase](https://supabase.com/docs)** docs', 'We like **Supabase** here.', '```text', '- **Supabase** in code', '```'].join('\n');
  const { answer, urls } = linkNamedItems(written, pages);
  const lines = answer.split('\n');
  assert.equal(lines[0], '- **[Supabase and Next.js Bootcamp](https://www.udemy.com/course/supabase-nextjs-bootcamp/)** teaches auth.');
  assert.equal(lines[1], '| **[Supabase](https://supabase.com/)** | database |');
  assert.deepEqual(lines.slice(2), written.split('\n').slice(2));
  assert.equal(urls.length, 2);
});

test('a written link is approved only for a found page or the plain front page of the thing it names', () => {
  const written = ['Use [Next.js](https://nextjs.org/) and [the guide](https://docs.example.com/guide).',
    '[Supabase](https://evil.example.net/) [Stripe](https://stripe.com/?d=secret) [Vercel](https://vercel.com/a/b)'].join('\n');
  const { answer, urls } = linkNamedItems(written, [{ url: 'https://docs.example.com/guide', title: 'Guide' }]);
  assert.equal(answer, written);
  assert.deepEqual(urls, ['https://nextjs.org/', 'https://docs.example.com/guide']);
});

test('a company keeps its real website over a same-named mirror found by the search', () => {
  const pages = [{ url: 'https://supabase.org.cn/docs/guides/database/tables', title: 'Supabase tables' }];
  const { answer } = addItemLinks('```cards\n# Supabase | backend\nhttps://supabase.com/\n```', pages);
  assert.match(answer, /\nhttps:\/\/supabase\.com\/\n/);
  assert.doesNotMatch(answer, /org\.cn/);
});

test('ordinary terms in an explanation are not linked to pages that merely mention them', async () => {
  const { linkNamedItems } = await import('./itemLinks.js');
  const pages = [{ url: 'https://www.etsy.com/listing/crankshaft', title: 'Crankshaft' }, { url: 'https://shop.example.com/connecting-rod', title: 'Connecting rod' }];
  const answer = ['- **Crankshaft** turns.', '- **Connecting rod** links the piston.'].join(String.fromCharCode(10));
  assert.equal(linkNamedItems(answer, pages).answer, answer);
});

test('a button that names its site opens that site, not a blog about the item', () => {
  const pages = [{ url: 'https://pypi.org/project/crewai/', title: 'CrewAI' }, { url: 'https://github.com/crewAIInc/crewAI', title: 'CrewAI' }];
  const card = '```cards\n# CrewAI\n> View repo @ github.com\n```';
  assert.match(addItemLinks(card, pages).answer, /> https:\/\/github\.com\/crewAIInc\/crewAI \| View repo \| page/);
  assert.deepEqual(namesNeedingOwnSite(card, [pages[0]!]), ['CrewAI']);
  assert.match(addItemLinks(card, [pages[0]!]).answer, /google\.com\/search\?q=CrewAI%20site%3Agithub\.com \| View repo \| search/);
  assert.deepEqual(itemSearchQueries(card, ['CrewAI']), ['CrewAI github.com']);
});

test('on a named site the item\'s own page wins over its API and over files in other projects', () => {
  const card = '```cards\n# Haystack\n> View repo @ github.com\n```';
  const other = [{ url: 'https://api.github.com/repos/deepset-ai/haystack', title: 'Haystack' }, { url: 'https://github.com/someone/kit/blob/abc/docs/haystack.md', title: 'Haystack' }];
  assert.match(addItemLinks(card, other).answer, /google\.com\/search\?q=Haystack%20site%3Agithub\.com/);
  const own = [...other, { url: 'https://github.com/deepset-ai/haystack/releases', title: 'Haystack' }, { url: 'https://github.com/deepset-ai/haystack', title: 'Haystack' }];
  assert.match(addItemLinks(card, own).answer, /> https:\/\/github\.com\/deepset-ai\/haystack \|/);
});

test('a named path opens that page only, never a fork, and is searched when not found', () => {
  const card = '```cards\n# Scrapling\n> View repo @ github.com/D4Vinci/Scrapling\n```';
  const fork = { url: 'https://github.com/someone/Scrapling', title: 'Scrapling' };
  assert.match(addItemLinks(card, [fork]).answer, /google\.com\/search\?q=D4Vinci%2FScrapling%20github\.com \| View repo \| search/);
  assert.match(addItemLinks(card, [fork, { url: 'https://github.com/D4Vinci/Scrapling', title: 'x' }]).answer, /> https:\/\/github\.com\/D4Vinci\/Scrapling \| View repo \|/);
  assert.deepEqual(itemSearchQueries(card, ['Scrapling']), ['D4Vinci/Scrapling github.com']);
});

test('a deeper found page under the named path opens the front of that path', () => {
  const card = '```cards\n# Scrapy\n> View repo @ github.com/scrapy/scrapy\n```';
  const deep = [{ url: 'https://github.com/scrapy/scrapy/releases?after=1', title: 'Releases' }];
  assert.match(addItemLinks(card, deep).answer, /> https:\/\/github\.com\/scrapy\/scrapy \| View repo \|/);
});

test('a moved project under its own account is opened, a fork still is not', () => {
  const card = '```cards\n# Firecrawl\n> View repo @ github.com/mendableai/firecrawl\n```';
  assert.match(addItemLinks(card, [{ url: 'https://github.com/sub4biz/firecrawl', title: 'Firecrawl' }]).answer, /google\.com\/search/);
  assert.match(addItemLinks(card, [{ url: 'https://github.com/firecrawl/firecrawl', title: 'Firecrawl' }]).answer, /> https:\/\/github\.com\/firecrawl\/firecrawl \|/);
});

test('a named page is linked only after its site shows it exists, and only on a searched site', async () => {
  const card = (name: string, address: string) => '```cards\n# ' + name + '\n> View repo @ ' + address + '\n```';
  const searched = [{ url: 'https://github.com/other/thing', title: 'thing' }];
  const read: string[] = [];
  const ok = async (url: string) => { read.push(url); return { finalUrl: url }; };
  const found = await confirmNamedPages(card('ScrapeGraphAI', 'github.com/ScrapeGraphAI/Scrapegraph-ai'), searched, ok);
  assert.deepEqual(found.map(page => page.url), ['https://github.com/ScrapeGraphAI/Scrapegraph-ai']);
  assert.deepEqual(await confirmNamedPages(card('Playwright', 'github.com/microsoft/playwright'), searched, async () => { throw new Error('404'); }), []);
  read.length = 0;
  await confirmNamedPages(card('Playwright', 'elsewhere.example.com/microsoft/playwright'), searched, ok);
  await confirmNamedPages(card('Playwright', 'github.com/x/a-private-note'), searched, ok);
  assert.deepEqual(read, []);
});

test('a card address line stands in for a site the button does not name', () => {
  const card = '```cards\n# Scrapy\n> View repo\nhttps://github.com/scrapy/scrapy\n```';
  const pages = [{ url: 'https://scrapy.example-blog.com/post', title: 'Scrapy' }, { url: 'https://github.com/scrapy/scrapy', title: 'Scrapy' }];
  assert.match(addItemLinks(card, pages).answer, /> https:\/\/github\.com\/scrapy\/scrapy \| View repo \|/);
  assert.deepEqual(itemSearchQueries(card, ['Scrapy']), ['scrapy/scrapy github.com']);
});
