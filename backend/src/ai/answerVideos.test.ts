import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerVideos, resolveVideos, videoId, videoQueries } from './answerVideos.js';

const block = (line: string) => '```videos\n' + line + '\n```';

test('only real video addresses on the video site are read', () => {
  assert.equal(videoId('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk');
  assert.equal(videoId('https://youtu.be/abcdefghijk'), 'abcdefghijk');
  assert.equal(videoId('https://youtube.com.evil.example/watch?v=abcdefghijk'), undefined);
  assert.equal(videoId('http://youtube.com/watch?v=abcdefghijk'), undefined);
});

test('a found video about exactly the thing is shown, another model is not', () => {
  const pages = [
    { url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', title: 'Alpha Phone 12 review - YouTube' },
    { url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', title: 'Alpha Phone 11 review' },
  ];
  const shown = resolveVideos(block('find: Alpha Phone 12 review | Review'), pages);
  assert.match(shown, /watch\?v=aaaaaaaaaaa \| Alpha Phone 12 review \|/);
  assert.doesNotMatch(shown, /bbbbbbbbbbb/);
});

test('with nothing suitable the reader gets the search, and written addresses and private words are dropped', () => {
  assert.match(resolveVideos(block('find: Alpha Hotel room tour'), []), /youtube\.com\/results\?search_query=Alpha%20Hotel%20room%20tour/);
  assert.equal(resolveVideos(block('https://www.youtube.com/watch?v=ccccccccccc | Invented'), []), '');
  assert.deepEqual(videoQueries(block('find: call 0300 1234567')), []);
});

test('a finished block is searched once, restricted to the video site', async () => {
  const asked: string[][] = [];
  const videos = answerVideos(async (queries, _signal, found) => {
    asked.push(queries);
    found([{ url: 'https://youtu.be/ddddddddddd', title: 'Alpha Hotel tour' }]);
  });
  const answer = block('find: Alpha Hotel tour');
  videos.follow(answer);
  assert.match(await videos.finish(answer, []), /ddddddddddd/);
  assert.deepEqual(asked, [['Alpha Hotel tour site:youtube.com']]);
});

test('every wanted video is searched on its own', async () => {
  const asked: string[][] = [];
  const videos = answerVideos(async (queries) => { asked.push(queries); });
  videos.follow(block('find: Alpha Hotel tour\nfind: Beta Hotel review'));
  await videos.finish('', []);
  assert.deepEqual(asked, [['Alpha Hotel tour site:youtube.com'], ['Beta Hotel review site:youtube.com']]);
});

test('Xroga knows it can show videos and is told how', async () => {
  const { currentPublicProductTruth } = await import('./universal/productTruth.js');
  const { shownThingsRule } = await import('./nativeOpenUiPrompt.js');
  assert.match(currentPublicProductTruth(), /never say you cannot show or find videos/);
  assert.match(shownThingsRule, /code block marked videos/);
});

test('a clip that only happened there is not a review, and unmatched lines add no extra buttons', () => {
  const pages = [
    { url: 'https://youtu.be/eeeeeeeeeee', title: 'Walima at Alpha Hotel Lahore wedding vlog' },
    { url: 'https://youtu.be/fffffffffff', title: 'Alpha Hotel Lahore room tour' },
  ];
  const shown = resolveVideos('```videos\nfind: Alpha Hotel Lahore review | A\nfind: Alpha Hotel Lahore breakfast buffet video | B\n```', pages);
  assert.match(shown, /fffffffffff/);
  assert.doesNotMatch(shown, /eeeeeeeeeee|results\?search_query/);
});

test('a title that only says video is not a review, in any language', () => {
  const shown = resolveVideos('```videos\nfind: Alpha Phone 12 review\n```', [
    { url: 'https://youtu.be/ggggggggggg', title: 'Alpha Phone 12 新 video HD' },
    { url: 'https://youtu.be/hhhhhhhhhhh', title: 'Alpha Phone 12 review' },
  ]);
  assert.match(shown, /hhhhhhhhhhh/);
  assert.doesNotMatch(shown, /ggggggggggg/);
});

test('titles the reader can read come first, whatever their language', () => {
  const pages = [
    { url: 'https://youtu.be/iiiiiiiiiii', title: 'Alpha Phone 12 开箱 深度体验 review' },
    { url: 'https://youtu.be/jjjjjjjjjjj', title: 'Alpha Phone 12 review recenze telefonu' },
    { url: 'https://youtu.be/kkkkkkkkkkk', title: 'Alpha Phone 12 review after a month of use' },
  ];
  const ask = '```videos\nfind: Alpha Phone 12 review\n```';
  const english = resolveVideos('Here is how it holds up after a month of use.\n\n' + ask, pages);
  assert.doesNotMatch(english, /iiiiiiiiiii/);
  assert.ok(english.indexOf('kkkkkkkkkkk') >= 0 && english.indexOf('kkkkkkkkkkk') < english.indexOf('jjjjjjjjjjj'));
  const chinese = resolveVideos('这是这款手机的开箱和深度体验。\n\n' + ask, pages);
  assert.ok(chinese.indexOf('iiiiiiiiiii') >= 0);
  // With nothing else to show, a matching video in another script is still better than none.
  assert.match(resolveVideos('Here it is.\n\n' + ask, pages.slice(0, 1)), /iiiiiiiiiii/);
});

test('a reader who asks for videos gets up to four, the best match marked to watch first and the rest as next', () => {
  const pages = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee'].map((id, i) => ({
    url: 'https://www.youtube.com/watch?v=' + id, title: 'Alpha Phone 12 review part ' + (i + 1) }));
  const shown = resolveVideos(block('tags: Watch first | Also good\nfind: Alpha Phone 12 review | Review'), pages);
  assert.equal(shown.match(/youtube\.com\/watch/g)?.length, 4);
  assert.equal(shown.match(/ \| first$/gm)?.length, 1);
  assert.equal(shown.match(/ \| next$/gm)?.length, 3);
  assert.match(shown, /```videos\ntags: Watch first \| Also good\n/);
});
