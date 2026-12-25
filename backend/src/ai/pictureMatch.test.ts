import assert from 'node:assert/strict';
import { test } from 'node:test';
import { namesSubject, notAPhoto } from './pictureMatch.js';
import { addSubjectPictures, namedPagePicture, resolvePictureBlocks, type PagePicture } from './answerPictures.js';

test('only a picture naming exactly the thing is accepted, for any kind of thing', () => {
  for (const [subject, words] of [['Infinix Hot 50', 'Infinix Hot 50 price in Pakistan'], ['Samsung Galaxy A07', 'Galaxy A07 in black'],
    ['Redmi 13', 'Xiaomi Redmi 13 review'], ['iPhone 17 Pro', 'Apple iPhone 17 Pro hands on'], ['Badshahi Mosque', 'The Badshahi Mosque at sunset'],
    ['Chicken biryani', 'Karachi style chicken biryani in a pot'], ['Menemen', 'Turkish menemen']] as const) assert.ok(namesSubject(subject, words), subject + ' | ' + words);
  for (const [subject, words] of [['Infinix Hot 50', 'Infinix Hot 9 Pro'], ['Infinix Hot 50', 'Infinix Hot 50 Pro Plus'], ['Redmi 13', 'Redmi Note 13 front'],
    ['Redmi 13', 'Redmi 13C colours'], ['iPhone 17', 'iPhone 17 Pro Max'], ['Poco C85', 'Poco C75 box'], ['Badshahi Mosque', 'Lahore Fort walls'],
    ['Vivo Y19s', 'Best phones under 40000'], ['Menemen', 'A long article about many breakfast foods in Turkey today']] as const) assert.ok(!namesSubject(subject, words), subject + ' | ' + words);
  assert.ok(notAPhoto('Screenshot of the Wikipedia app') && notAPhoto('Redmi 13 vs Hot 50') && !notAPhoto('Redmi 13 in blue'));
});

const picture = (url: string, about: string): PagePicture => ({ url, about, page: 'https://shop.example.com/p' });
const empty = async () => ({ bytes: Buffer.from('{}'), contentType: 'application/json', finalUrl: 'https://en.wikipedia.org/', statusCode: 200 });

test('a description is preferred to a cover picture, and a used picture is not repeated', () => {
  const list = [picture('https://a.example.com/cover.jpg', 'Cover picture: Poco C85 price'), picture('https://a.example.com/front.jpg', 'Poco C85 front view')];
  assert.equal(namedPagePicture('Poco C85', list)!.url, 'https://a.example.com/front.jpg');
  assert.equal(namedPagePicture('Poco C85', list, new Set(['https://a.example.com/front.jpg']))!.url, 'https://a.example.com/cover.jpg');
  assert.equal(namedPagePicture('Poco C85', [picture('https://a.example.com/Poco_C85_blue.jpg', 'Product photo here')])!.about, 'Product photo here');
});

test('every card gets its own photo from the searched pages, then from one search by name', async () => {
  const text = '```cards\n# Poco C85 | big screen\n= Rs 34000\n# Vivo Y19s | battery\n= Rs 36000\n# Tecno Spark 40\n- fast\n```';
  const asked: string[][] = [];
  const read = async (url: string) => url.startsWith('https://found.example.com')
    ? { bytes: Buffer.from('<img src="https://found.example.com/vivo.jpg" alt="Vivo Y19s phone">'), contentType: 'text/html', finalUrl: url, statusCode: 200 }
    : empty();
  const result = await addSubjectPictures(text, [], read, undefined, {
    candidates: Promise.resolve([picture('https://a.example.com/c85.jpg', 'Poco C85 price in Pakistan'), picture('https://a.example.com/hot9.jpg', 'Infinix Hot 9')]),
    search: async names => { asked.push(names); return ['https://found.example.com/vivo']; },
  });
  const shown = resolvePictureBlocks(result.answer, result.pictures);
  assert.match(shown, /# Poco C85 \| big screen\n@ https:\/\/a\.example\.com\/c85\.jpg/);
  assert.match(shown, /# Vivo Y19s \| battery\n@ https:\/\/found\.example\.com\/vivo\.jpg/);
  assert.doesNotMatch(shown, /hot9/);
  assert.deepEqual(asked, [['Vivo Y19s', 'Tecno Spark 40']]);
});

test('a failed or slow search leaves the answer as it is, and private numbers are never searched', async () => {
  const asked: string[] = [];
  const result = await addSubjectPictures('```cards\n# +92 300 1234567\nx\n# Poco C85\ny\n```', [], empty, undefined,
    { search: async names => { asked.push(...names); throw new Error('down'); } });
  assert.deepEqual(asked, ['Poco C85']);
  assert.match(result.answer, /# Poco C85\ny/);
});

test('a model is never shown with a page about its plainer version or a file about its parts', async () => {
  const wiki = { query: { pages: [{ title: 'Tecno Spark 20', thumbnail: { source: 'https://upload.wikimedia.org/spark20.jpg' } }] } };
  const commons = { query: { pages: [{ title: 'File:Baterai Vivo Y28 (2014) matot.jpg', index: 1, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/battery.jpg', mime: 'image/jpeg' }] }] } };
  const read = async (url: string) => ({ bytes: Buffer.from(JSON.stringify(url.includes('commons') ? commons : wiki)), contentType: 'application/json', finalUrl: url, statusCode: 200 });
  const result = await addSubjectPictures('```cards\n# Tecno Spark 20 Pro\nx\n# Vivo Y28\ny\n```', [], read);
  assert.equal(result.pictures.length, 0);
  assert.equal((await addSubjectPictures('```cards\n# Tecno Spark 20\nx\n```', [], read)).pictures.length, 1);
});

test('the product page photo wins, and an offer graphic is never a photo', async () => {
  const { ownPagePicture } = await import('./answerPictures.js');
  const list = [picture('https://a.example.com/offer.jpg', 'Itel A300 offer'), { url: 'https://shop.example.com/p.jpg', about: 'Cover picture: Buy online', page: 'https://shop.example.com/products/itel-a300' }];
  assert.equal(ownPagePicture('Itel A300', list)!.url, 'https://shop.example.com/p.jpg');
  assert.equal(namedPagePicture('Itel A300', [list[0]!]), undefined);
});

test('a question about searching is answered by the writer, and an unsearchable request says what to name', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('./universal/semanticRequestPlanner.ts', import.meta.url), 'utf8'), /Searching is the default, and you decide[^]*questions about what you are able to do/);
  assert.match(readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8'), /Yes, Xroga can search the web\. Which public topic/);
});

test('something made for a thing is not the thing', async () => {
  const { namesSubject } = await import('./pictureMatch.js');
  assert.equal(namesSubject('Galaxy S26 Ultra', '45W charger for Galaxy S26 Ultra'), false);
  assert.equal(namesSubject('iPhone 17', 'iPhone 17 silicone case'), false);
  assert.equal(namesSubject('iPhone 17', 'iPhone 17 in black'), true);
  assert.equal(namesSubject('Anker 313 Charger', 'Anker 313 Charger'), true);
});

test('each item takes the photo from its own page, even when the shop title mentions an offer', async () => {
  const { addSubjectPictures } = await import('./answerPictures.js');
  const read = async (url: string) => {
    if (!url.startsWith('https://shop.example.com/')) throw new Error('unavailable');
    const html = '<title>Buy Alpha Lamp | Best offer</title><meta property="og:image" content="https://cdn.example.com/alpha.jpg">';
    return { bytes: Buffer.from(html), contentType: 'text/html', finalUrl: url, statusCode: 200 };
  };
  const answer = '```cards\n# Alpha Lamp\n> Buy\nA desk lamp.\n```';
  const shown = await addSubjectPictures(answer, [], read as never, undefined, { ownPages: async () => ['https://shop.example.com/alpha-lamp'] });
  assert.equal(shown.pictures[0]?.url, 'https://cdn.example.com/alpha.jpg');
  assert.match(shown.answer, /@ pic-1/);
});

test('more than eight missing items are searched in batches', async () => {
  const { addSubjectPictures } = await import('./answerPictures.js');
  const batches: string[][] = [];
  const cards = Array.from({ length: 12 }, (_, i) => `# Item Number${i}x\nA thing.`).join('\n');
  await addSubjectPictures('```cards\n' + cards + '\n```', [], (async () => { throw new Error('none'); }) as never, undefined,
    { search: async names => { batches.push(names); return []; } });
  assert.deepEqual(batches.map(batch => batch.length), [8, 4]);
});

test('another country shop is not offered when the search shows the reader country', async () => {
  const { chooseLink, searchedCountry } = await import('./itemLinks.js');
  const local = ['https://a.pk/x', 'https://b.com.pk/y', 'https://c.pk/z'].map(url => ({ url, title: 'Shop' }));
  const pages = [{ url: 'https://anker.com.bd/products/anker-space-a40', title: 'Anker Space A40' }, { url: 'https://shop.pk/anker-space-a40', title: 'Anker Space A40' }, ...local];
  assert.equal(searchedCountry(pages), 'pk');
  assert.equal(chooseLink('Anker Space A40', pages, true)!.url, 'https://shop.pk/anker-space-a40');
  // Without enough agreement nothing is ruled out, and worldwide endings never count as a country.
  assert.equal(searchedCountry(pages.slice(0, 1)), '');
  assert.equal(chooseLink('Anker Space A40', pages.slice(0, 1), true)!.kind, 'official');
});
