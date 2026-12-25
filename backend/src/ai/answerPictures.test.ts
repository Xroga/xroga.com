import { researchSynthesisPrompt } from './prompts.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addSubjectPictures, collectPictures, pagePictures, pictureInstruction, resolvePictureBlocks } from './answerPictures.js';

const page = 'https://support.example.com/fix/network';
const html = `<html><head><title>Fix a network adapter</title>
<meta property="og:image" content="/img/hero.jpg"></head><body>
<img src="/logo.png" alt="Company logo image" width="400">
<img src="/img/device-manager.png" alt="Device Manager with Network adapters expanded" width="800" height="500">
<img data-src="https://cdn.example.com/step2.webp?w=900&amp;v=2" alt="Right-click the adapter &amp; choose Update driver">
<img src="/img/tiny.png" alt="A very small decoration" width="40">
<img src="/img/noalt.png">
<img src="/img/brand.png" alt="Microsoft">
<img src="http://insecure.example.com/a.png" alt="An insecure picture address">
<img src="https://127.0.0.1/a.png" alt="A private network address picture">
<img src="/img/chart.svg" alt="A vector drawing of the network">
</body></html>`;

test('only described, large, public https pictures are taken from a page', () => {
  assert.deepEqual(pagePictures(html, page).map(picture => [picture.url, picture.about]), [
    ['https://support.example.com/img/device-manager.png', 'Device Manager with Network adapters expanded'],
    ['https://cdn.example.com/step2.webp?w=900&v=2', 'Right-click the adapter & choose Update driver'],
    ['https://support.example.com/img/hero.jpg', 'Cover picture: Fix a network adapter'],
  ]);
});

test('only the article\'s own pictures are taken, described by their heading when needed', () => {
  const article = `<html><head><title>Guide</title><meta property="og:image" content="/cover.jpg"></head><body>
  <header><img src="/top.jpg" alt="A header banner picture"></header>
  <article><h2>Open Device <b>Manager</b></h2><p>${'Steps. '.repeat(80)}</p><img data-lazy-src="/step1.png" src="data:image/gif;base64,AA" alt="">
  <a href="/other-story"><img src="/teaser.jpg" alt="Another story you may like"></a>
  <a href="/big.png"><img src="/zoom.png" alt="Network adapters list opened"></a>
  <img src="/rel.jpg" class="related-post" alt="Related article picture here"><img src="/icon.png" role="presentation"></article>
  <aside><img src="/side.jpg" alt="A sidebar story picture"></aside></body></html>`;
  assert.deepEqual(pagePictures(article, page).map(picture => [new URL(picture.url).pathname, picture.about]), [
    ['/step1.png', 'Open Device Manager'], ['/zoom.png', 'Network adapters list opened'], ['/cover.jpg', 'Cover picture: Guide'],
  ]);
  assert.deepEqual(pagePictures('<title>Fix a network adapter</title><meta property="og:image" content="/img/hero.jpg">', page).map(picture => picture.about),
    ['Cover picture: Fix a network adapter']);
});

test('a failing page is skipped and pictures get stable ids', async () => {
  const pictures = await collectPictures(['https://down.example.com/x', page], async url => {
    if (url.includes('down')) throw new Error('unavailable');
    return { bytes: Buffer.from(html), contentType: 'text/html; charset=utf-8', finalUrl: url, statusCode: 200 };
  });
  assert.deepEqual(pictures.map(picture => picture.id), ['pic-1', 'pic-2', 'pic-3']);
  assert.match(pictureInstruction(pictures), /pic-1: Device Manager/);
  assert.equal(pictureInstruction([]), '');
});

test('cards show only offered pictures', async () => {
  const pictures = pagePictures(html, page).map((picture, i) => ({ ...picture, id: 'pic-' + (i + 1) }));
  assert.equal(resolvePictureBlocks('```cards\n# A\n@ pic-1\n- x\n# B\n@ https://evil.example.com/t.png\n@ pic-99\n```\n@mention stays\n', pictures),
    '```cards\n# A\n@ https://support.example.com/img/device-manager.png\n- x\n# B\n```\n@mention stays\n');
  assert.equal(resolvePictureBlocks('```cards\n# A\n@ https://evil.example.com/t.png', []), '```cards\n# A\n');
});

test('private and insecure page addresses are refused before any connection', async () => {
  assert.deepEqual(await collectPictures(['https://127.0.0.1/a', 'https://localhost/a', 'http://example.com/a', 'https://10.0.0.8/a']), []);
});

test('only offered ids become pictures; typed addresses never survive', async () => {
  const pictures = pagePictures(html, page).map((picture, i) => ({ ...picture, id: 'pic-' + (i + 1) }));
  const answer = 'Step 1\n\n```pictures\npic-1: Open **Device Manager** | here\nhttps://evil.example.com/steal?x=1 | no\npic-9: unknown\npic-1: again\n```\n\nDone\n\n```pictures\nhttps://evil.example.com/p.png | x\n```\n';
  assert.equal(resolvePictureBlocks(answer, pictures),
    'Step 1\n\n```pictures\nhttps://support.example.com/img/device-manager.png | Open Device Manager here | ' + page + '\n```\n\nDone\n\n');
  assert.equal(resolvePictureBlocks('~~~~ Pictures\nhttps://evil.example.com/p.png | x\n~~~~', pictures), '');
  assert.equal(resolvePictureBlocks('```pictures\nhttps://evil.example.com/open | x', []), '');
  assert.equal(resolvePictureBlocks('Plain ```text``` stays', []), 'Plain ```text``` stays');
  assert.equal(resolvePictureBlocks('1. Step\n   ```pictures\n   pic-2: screen\n   ```\n2. Next', pictures),
    '1. Step\n   ```pictures\n   https://cdn.example.com/step2.webp?w=900&v=2 | screen | ' + page + '\n   ```\n2. Next');
});

test('named photos are added to cards and find lines only when the page clearly matches', async () => {
  const asked: string[] = [];
  const read = async (url: string) => {
    const query = new URL(url).searchParams.get('gsrsearch')!; asked.push(query);
    const title = query === 'Griffith Observatory' ? 'Griffith Observatory' : query === 'Jinko 585W panel' ? 'Solar cell efficiency' : query;
    return { bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title, fullurl: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title), thumbnail: { source: 'https://upload.wikimedia.org/' + encodeURIComponent(title) + '.jpg?x=1' } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const text = '```cards\n# Griffith Observatory | Must see\n= Free\n# Jinko 585W panel\n= Rs 24000\n```\n\n```pictures\nfind: Santa Monica Pier | The pier\nfind: secret@example.com | no\n```';
  const result = await addSubjectPictures(text, [], read);
  const shown = resolvePictureBlocks(result.answer, result.pictures);
  assert.match(shown, /# Griffith Observatory \| Must see\n@ https:\/\/upload\.wikimedia\.org\/Griffith%20Observatory\.jpg/);
  assert.doesNotMatch(shown, /Solar%20cell/);
  assert.match(shown, /Santa%20Monica%20Pier\.jpg \| The pier \| https:\/\/en\.wikipedia/);
  assert.ok(!asked.some(query => query.includes('@')));
});

test('picture lines written as plain text become a pictures block, and ordinary writing is left alone', () => {
  const pictures = [1, 2].map(i => ({ id: 'pic-' + i, url: 'https://upload.wikimedia.org/' + i + '.jpg', about: 'View ' + i, page: 'https://en.wikipedia.org/wiki/X' }));
  const shown = resolvePictureBlocks('Intro.\n\n{pictures} pic-1: The skyline pic-2: The old city pic-9: missing\n\nFind: the map in settings.', pictures);
  assert.match(shown, /```pictures\n.*1\.jpg \| The skyline \|.*\n.*2\.jpg \| The old city/);
  assert.doesNotMatch(shown, /\{pictures\}|pic-9/);
  assert.match(shown, /Find: the map in settings\./);
});

test('places and cards get photos, with better search words when the name is not enough', async () => {
  const asked: string[] = [];
  const read = async (url: string) => {
    const query = new URL(url).searchParams.get('gsrsearch')!; asked.push(query);
    const pages = query === 'Balat Istanbul'
      ? [{ index: 2, title: 'Balat, Fatih', fullurl: 'https://en.wikipedia.org/wiki/Balat', thumbnail: { source: 'https://upload.wikimedia.org/balat.jpg' } }, { index: 1, title: 'Balat Stadium Complex', thumbnail: { source: 'https://upload.wikimedia.org/wrong.jpg' } }]
      : [{ index: 1, title: query, fullurl: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(query), thumbnail: { source: 'https://upload.wikimedia.org/' + encodeURIComponent(query) + '.jpg' } }];
    return { bytes: Buffer.from(JSON.stringify({ query: { pages } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const text = '```places\n{landmark} Hagia Sophia | Sultanahmet, Istanbul | Go early\nBalat | Fatih, Istanbul | Colourful streets | @ find: Balat Istanbul\nTypo Place | Istanbul | x | @ https://evil.example.com/a.png\n```\n\n```cards\n# Menemen | Breakfast\n@ find: Menemen food\nEggs with tomato.\n```';
  const result = await addSubjectPictures(text, [], read);
  const shown = resolvePictureBlocks(result.answer, result.pictures);
  assert.match(shown, /Hagia Sophia \| Sultanahmet, Istanbul \| Go early \| @ https:\/\/upload\.wikimedia\.org\/Hagia%20Sophia\.jpg/);
  assert.match(shown, /Colourful streets \| @ https:\/\/upload\.wikimedia\.org\/balat\.jpg/);
  assert.match(shown, /# Menemen \| Breakfast\n@ https:\/\/upload\.wikimedia\.org\/Menemen%20food\.jpg\nEggs/);
  assert.doesNotMatch(shown, /evil\.example|find:|wrong\.jpg/);
  assert.equal(resolvePictureBlocks('```places\nA | B | C | @ https://evil.example.com/t.png\nD | E | @ pic-9\n```', []), '```places\nA | B | C\nD | E\n```');
});

test('a long guide gets a photo for every thing, not only the first ten', async () => {
  const read = async (url: string) => {
    const query = new URL(url).searchParams.get('gsrsearch')!;
    return { bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title: query, thumbnail: { source: 'https://upload.wikimedia.org/' + encodeURIComponent(query) + '.jpg' } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const text = '```cards\n' + Array.from({ length: 24 }, (_, i) => '# Sight Number ' + (i + 10) + '\nLine').join('\n') + '\n```';
  const result = await addSubjectPictures(text, [], read);
  assert.equal(result.pictures.length, 24);
});

test('near spellings match their page, and a logo is never a photo of the thing', async () => {
  const titles: Record<string, [string, string]> = { 'İskender kebab': ['İskender kebap', 'a.jpg'], 'Hünkar beğendi': ['Hünkârbeğendi', 'b.jpg'], 'Galata Tower': ['Galata Tower', 'Galata_Tower_logo.png'], 'Adana city': ['Adara', 'c.jpg'] };
  const read = async (url: string) => {
    const [title, file] = titles[new URL(url).searchParams.get('gsrsearch')!]!;
    return { bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title, thumbnail: { source: 'https://upload.wikimedia.org/' + file } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const result = await addSubjectPictures('```cards\n' + Object.keys(titles).map(name => '# ' + name + '\nx').join('\n') + '\n```', [], read);
  assert.deepEqual(result.pictures.map(picture => picture.url.split('/').pop()), ['a.jpg', 'b.jpg']);
});

test('a researched answer is told to show real things with photos, and a single-fact lookup is not', () => {
  assert.match(researchSynthesisPrompt('best places to visit', '[1] evidence'), /do not write them as a bullet list or a table/);
  assert.doesNotMatch(researchSynthesisPrompt('price now', '[1] evidence', true), /do not write them as a bullet list/);
});

test('a shared name is settled by what the answer says, and a logo lead picture gives way to a free photo', async () => {
  const read = async (url: string) => {
    const params = new URL(url).searchParams, query = params.get('gsrsearch')!;
    const page = (index: number, title: string, description: string, file: string) => ({ index, title, description, thumbnail: { source: 'https://upload.wikimedia.org/' + file } });
    const pages = query === 'Menemen'
      ? [page(1, 'Menemen', 'District and municipality in Izmir, Turkey', 'town.jpg'), page(2, 'Menemen (food)', 'Turkish tomato and egg dish', 'dish.jpg')]
      : [page(1, 'Galata Tower', 'Tower in Istanbul', params.get('pilicense') === 'free' ? 'tower.jpg' : 'Galata_Tower_logo.png')];
    return { bytes: Buffer.from(JSON.stringify({ query: { pages } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const result = await addSubjectPictures('```cards\n# Menemen | breakfast\n- Eggs scrambled with tomatoes\n```\n\n```places\nGalata Tower | Istanbul | View\n```', [], read);
  assert.deepEqual(result.pictures.map(picture => picture.url.split('/').pop()), ['dish.jpg', 'tower.jpg']);
});

test('a named photo replaces a page picture, and one page picture is never shown twice', async () => {
  const offered = [{ id: 'pic-1', url: 'https://site.example.com/huge.jpg', about: 'A breakfast table', page: 'https://site.example.com/a' }];
  const read = async (url: string) => {
    const query = new URL(url).searchParams.get('gsrsearch')!;
    const pages = query === 'Baklava' ? [{ title: 'Baklava', thumbnail: { source: 'https://upload.wikimedia.org/baklava.jpg' } }] : [];
    return { bytes: Buffer.from(JSON.stringify({ query: { pages } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const text = '```cards\n# Local Fish Roll\n@ pic-1\n- fish\n# Special Kebab Plate\n- meat\n@ pic-1\n# Baklava\n@ pic-1\n- sweet\n```';
  const result = await addSubjectPictures(text, offered, read);
  const shown = resolvePictureBlocks(result.answer, result.pictures);
  assert.equal(shown.split('huge.jpg').length - 1, 1);
  assert.match(shown, /# Local Fish Roll\n@ https:\/\/site\.example\.com\/huge\.jpg\n- fish\n# Special Kebab Plate\n- meat\n# Baklava\n@ https:\/\/upload\.wikimedia\.org\/baklava\.jpg\n- sweet/);
});

test('a general one-word page never illustrates a more specific name', async () => {
  const read = async (url: string) => ({ bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title: 'Ferry', description: 'Ship to carry people on water', thumbnail: { source: 'https://upload.wikimedia.org/newhaven.jpg' } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 });
  const shown = async (kind: string, line: string) => (await addSubjectPictures(['```' + kind, line, '```'].join(String.fromCharCode(10)), [], read)).pictures.length;
  assert.equal(await shown('places', 'Bosphorus ferry | Istanbul | Crossing'), 0);
  assert.equal(await shown('cards', '# Ferry'), 1);
});

test('ratings and opening hours are shown only when the sources state them', () => {
  assert.match(researchSynthesisPrompt('best places to visit', '[1] evidence'), /rating, opening hours or price, write it in that line.*never estimate or recall them/);
});

test('numbers that identify a person or account are never looked up', async () => {
  const asked: string[] = [];
  const read = async (url: string) => { asked.push(url); return { bytes: Buffer.from('{}'), contentType: 'application/json', finalUrl: url, statusCode: 200 }; };
  await addSubjectPictures(['```cards', '# +92 300 1234567', '# Card 4111 1111 1111 1111', '```'].join(String.fromCharCode(10)), [], read);
  assert.equal(asked.length, 0);
});

test('a product render named after the product is shown, and a wordmark or unrelated drawing is not', async () => {
  const files: Record<string, string> = { 'iPhone 17': 'e/e6/IPhone_17_Vector.svg/960px-IPhone_17_Vector.svg.png', 'Google Pixel': '8/88/Pixel_wordmark.svg/960px-Pixel_wordmark.svg.png', 'Menemen': '1/1a/Turkey_districts.svg/960px-Turkey_districts.svg.png' };
  const read = async (url: string) => {
    const query = new URL(url).searchParams.get('gsrsearch')!;
    return { bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title: query, thumbnail: { source: 'https://upload.wikimedia.org/' + files[query] } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 };
  };
  const result = await addSubjectPictures(['```cards', '# iPhone 17', '# Google Pixel', '# Menemen', '```'].join(String.fromCharCode(10)), [], read);
  assert.deepEqual(result.pictures.map(picture => picture.about), ['iPhone 17']);
});


test('a page filed under another meaning is not used for a thing the answer describes differently', async () => {
  const read = (description: string) => async (url: string) => ({ bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title: 'Memory cell (computing)', description, thumbnail: { source: 'https://upload.wikimedia.org/circuit.png' } }] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 });
  const text = '```pictures\nfind: Memory cell | Memory cells remember the germ for next time\n```';
  assert.equal((await addSubjectPictures(text, [], read('Part of computer memory'))).pictures.length, 0);
  const wanted = '```pictures\nfind: Memory cell | The computing circuit that stores one bit\n```';
  assert.equal((await addSubjectPictures(wanted, [], read('Circuit that stores one bit'))).pictures.length, 1);
});

test('a page about another model number is never used', async () => {
  const read = async () => ({ bytes: Buffer.from(JSON.stringify({ query: { pages: [{ title: 'Infinix Hot 9 Pro', thumbnail: { source: 'https://upload.wikimedia.org/hot9.png' } }] } })), contentType: 'application/json', finalUrl: 'https://en.wikipedia.org/', statusCode: 200 });
  assert.equal((await addSubjectPictures('```cards\n# Infinix Hot 50\nx\n```', [], read)).pictures.length, 0);
  assert.equal((await addSubjectPictures('```cards\n# Infinix Hot 9 Pro\nx\n```', [], read)).pictures.length, 1);
});

test('a picture asked for by name comes from the web’s pages when one shows it, before the reference site', async () => {
  const { addSubjectPictures } = await import('./answerPictures.js');
  const read = async (url: string) => ({ finalUrl: url, contentType: 'text/html', bytes: Buffer.from(url.includes('museum.example')
    ? '<article><img src="https://museum.example/colosseum.jpg" alt="The Colosseum in Rome at dawn" width="900"></article>' : '{}') });
  const shown = await addSubjectPictures('```pictures\nfind: Colosseum | The arena\n```', [], read as never, undefined, { search: async () => ['https://museum.example/rome'] });
  assert.equal(shown.pictures[0]?.url, 'https://museum.example/colosseum.jpg');
});

test('a Google Books cover is never offered, since a missing one still loads as a placeholder', () => {
  const html = '<meta property="og:image" content="https://books.google.com.sg/books/content?id=a&img=1"><title>The Roman Empire history</title>';
  assert.deepEqual(pagePictures(html, 'https://books.google.com.sg/books?id=a'), []);
});

test('a site’s own share image is no photo of the thing, and a page with the whole name comes before one with part of it', async () => {
  const lead = (image: string) => pagePictures(`<html><head><title>Shalimar Gardens</title><meta property="og:image" content="${image}"></head><body></body></html>`, new URL('https://www.trip.com/lahore/shalimar')).length;
  for (const generic of ['https://pages.trip.com/images/trip-og-image.png', 'https://trip.com/default-share.jpg', 'https://trip.com/og.png']) assert.equal(lead(generic), 0, generic);
  for (const real of ['https://trip.com/shalimar-og-image.jpg', 'https://trip.com/images/12345.jpg', 'https://trip.com/image.jpg']) assert.equal(lead(real), 1, real);
  const read = async (url: string) => ({ bytes: Buffer.from(JSON.stringify({ query: { pages: [
    { index: 1, title: 'Wazir Khan', description: 'Governor of the Mughal era', thumbnail: { source: 'https://upload.wikimedia.org/portrait.jpg' } },
    { index: 2, title: 'Wazir Khan Mosque', description: 'Mosque in Lahore, Pakistan', thumbnail: { source: 'https://upload.wikimedia.org/mosque.jpg' } },
  ] } })), contentType: 'application/json', finalUrl: url, statusCode: 200 });
  const result = await addSubjectPictures('```cards\n# Wazir Khan Mosque | mosque\n- The most heavily tiled mosque of the Mughal era\n```', [], read);
  assert.deepEqual(result.pictures.map(picture => picture.url.split('/').pop()), ['mosque.jpg']);
});
