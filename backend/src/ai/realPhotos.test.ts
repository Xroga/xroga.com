import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPhotos, photoSubjects, realPhotos } from './realPhotos.js';
import { builderStepMessages } from './browserBuilderStep.js';

const page = (title: string, width = 400, height = 250) => ({ title, thumbnail: { url: `//thumb.wikimedia.org/x/330px-${title.replace(/ /g, '_')}?a=1`, width, height } });
const library = (pages: unknown[], status = 200) => (async () => new Response(JSON.stringify({ pages }), { status })) as unknown as typeof fetch;
const now = () => AbortSignal.timeout(5_000);

test('the subjects come from the plan, or else from what the site is for', () => {
  assert.deepEqual(photoSubjects('anything', ['One page', 'Photos: wristwatch; watchmaker, leather strap; wristwatch']), ['wristwatch', 'watchmaker', 'leather strap']);
  assert.deepEqual(photoSubjects('Build a cinematic one page website for a luxury watch brand with gold particles', ['One page']), ['watch']);
  assert.deepEqual(photoSubjects('Make a website for my coffee shop', []), ['coffee']);
  assert.deepEqual(photoSubjects('Build something nice', []), []);
});

test('wide pictures of the subject lead, at full size, with their credit', async () => {
  const found = await findPhotos('swiss watch', now(), library([page('File:Tall watch.jpg', 200, 400), page('File:A street.jpg'), page('File:Gold watch.jpg')]));
  assert.deepEqual(found.map((photo) => photo.url), ['https://thumb.wikimedia.org/x/1920px-File:Gold_watch.jpg', 'https://thumb.wikimedia.org/x/1920px-File:A_street.jpg']);
  assert.equal(found[0]!.credit, 'https://commons.wikimedia.org/wiki/File%3AGold_watch.jpg');
});

test('a refused search leaves the writer its usual way, and is asked again next time', async () => {
  assert.equal(await realPhotos(['refused-thing'], now(), library([], 429)), '');
  assert.match(await realPhotos(['refused-thing'], now(), library([page('File:Thing.jpg')])), /1920px-File:Thing\.jpg/);
});

test('the writer is given the addresses in place of a search of its own', async () => {
  const photos = await realPhotos(['shoe'], now(), library([page('File:Red shoe.jpg')]));
  const asked = (seen: object) => builderStepMessages({ step: 'write', request: 'Build a website for my shoe shop', plan: ['one page'] } as never, seen)
    .map((message) => String(message.content)).join('\n');
  assert.match(asked({ photos }), /1920px-File:Red_shoe\.jpg/);
  assert.doesNotMatch(asked({ photos }), /async function findReal/);
  assert.match(asked({}), /async function findReal/);
});
