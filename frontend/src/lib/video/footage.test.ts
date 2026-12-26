import assert from 'node:assert/strict';
import { test } from 'node:test';
import { continueInspection, describeRequest } from './continuation';
import { clipOf, creditOf, findFootage, footageAddress, footageClip, footageFile, footageUsed, freeToUse, rankOf } from './footage';
import { keepPicture, reservePicture, restorePicture, keptPicture } from './pictures';
import { readVideoRequests } from './requests';
import { createVideoSession } from './session';

const U = 'https://upload.wikimedia.org/wikipedia/commons/';
const page = (title: string, index: number, licence = 'CC BY 3.0', more: Record<string, unknown> = {}) => ({ title: `File:${title}.webm`, index, videoinfo: [{ width: 3840, height: 2160, duration: 30, url: `${U}a/${index}.webm`, mime: 'video/webm', descriptionurl: 'https://commons.wikimedia.org/wiki/File:X.webm', thumburl: `https://thumb.wikimedia.org/t/${index}.jpg?utm=1`,
  extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="x">Ann &amp; Bo</a>' } },
  derivatives: [{ src: `${U}t/${index}.480p.vp9.webm`, type: 'video/webm; codecs="vp9"', width: 854, height: 480, bandwidth: 1e6 }, { src: `${U}t/${index}.1080p.vp9.webm`, type: 'video/webm', width: 1920, height: 1080, bandwidth: 4e6 }, { src: `${U}t/${index}.2160p.vp9.webm`, type: 'video/webm', width: 3840, height: 2160, bandwidth: 2e7 }], ...more }] });

test('only works that bind nobody are offered', () => {
  for (const yes of ['Public domain', 'CC0', 'CC BY 4.0', 'CC BY 2.0 de']) assert.ok(freeToUse(yes), yes);
  for (const no of ['CC BY-SA 4.0', 'CC BY-NC 2.0', 'CC BY-ND 3.0', 'GFDL', '', 'Fair use']) assert.ok(!freeToUse(no), no);
});
test('a clip is taken in full HD at most, from the library’s own hosts only', () => {
  const clip = clipOf(page('Lion', 1), 'video')!;
  assert.deepEqual([clip.address, clip.width, clip.height, clip.by, clip.title, clip.thumbnail], [`${U}t/1.1080p.vp9.webm`, 1920, 1080, 'Ann & Bo', 'Lion', 'https://thumb.wikimedia.org/t/1.jpg']);
  assert.equal(clipOf(page('Lion', 1, 'CC BY-SA 4.0'), 'video'), undefined);
  assert.equal(clipOf(page('Lion', 1, 'CC0', { derivatives: [{ src: 'https://evil.example/x.webm', type: 'video/webm', height: 480, width: 854, bandwidth: 1 }] }), 'video'), undefined);
  assert.equal(clipOf(page('Long', 1, 'CC0', { duration: 6000 }), 'video')!.height, 480, 'a very long clip in its lighter copy');
  assert.ok(rankOf({ ...clip, seconds: 6000, height: 480 }, 0, 'video') > rankOf(clip, 6, 'video'));
});
test('an author given only as a footnote is credited by the page of the work', () => {
  const clip = clipOf(page('Giraffe', 1, 'CC BY 2.0', { extmetadata: { LicenseShortName: { value: 'CC BY 2.0' }, Artist: { value: '<a href="x">[1]</a>' } } }), 'video')!;
  assert.match(creditOf([{ ...clip, name: 'g.webm' }])[0]!, /"Giraffe" from https:\/\/commons\.wikimedia\.org\/wiki\/File:X\.webm \(CC BY 2\.0\)/);
});
test('the request is read, found in parts, chosen by name and credited', async t => {
  const { requests } = readVideoRequests('```xroga-video\n{"requests":[{"tool":"footage","find":["\\"Panthera leo\\"","  "],"most":2}]}\n```');
  assert.deepEqual(requests, [{ tool: 'footage', find: ['"Panthera leo"'], kind: 'video', most: 2 }]);
  assert.match(describeRequest(requests[0]!), /finding real film of/);
  const asked: URL[] = [], real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = (async (address: string, init?: RequestInit) => {
    const url = new URL(address); asked.push(url);
    assert.equal(init?.credentials, 'omit'); assert.equal(init?.referrerPolicy, 'no-referrer');
    if (url.hostname !== 'en.wikipedia.org') return new Response('', { status: 404 });
    return Response.json(url.searchParams.get('vistart') ? { query: { pages: [page('Second', 2)] } } : { query: { pages: [page('First', 1, 'CC BY-SA 4.0'), { title: 'File:Second.webm', index: 2 }] }, continue: { vistart: 'x', continue: '||' } });
  }) as typeof fetch;
  const request = requests[0]!; assert.ok(request.tool === 'footage');
  // Drawing the sheet needs a page; the finds are known by then.
  await findFootage(request).catch(() => undefined);
  assert.equal(asked.filter(url => url.hostname === 'en.wikipedia.org').length, 2);
  const clip = footageClip('panthera-leo-1.webm')!;
  assert.equal(clip.title, 'Second');
  const { edits } = readVideoRequests('```xroga-video\n{"requests":[{"tool":"edit","name":"lions.mp4","parts":[{"video":"@Panthera-leo-1.webm","start":1,"end":4}]}]}\n```');
  assert.deepEqual(footageUsed(edits[0]), [clip]);
  assert.match(creditOf([clip])[0]!, /"Second" by Ann & Bo \(CC BY 3\.0\)/);
  const before = asked.length, file = await footageFile(clip, false);
  assert.equal(footageAddress(file), clip.address);
  assert.equal(asked.length, before, 'nothing is loaded until the film needs it');
});
test('a busy library is asked again', async t => {
  const real = globalThis.fetch; let count = 0;
  t.after(() => { globalThis.fetch = real; }); t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.fetch = (async () => { count += 1; if (count === 1) { setImmediate(() => t.mock.timers.tick(2_000)); return new Response('', { status: 429 }); } return Response.json({ query: { pages: [] } }); }) as typeof fetch;
  const { notes } = await findFootage({ tool: 'footage', find: ['nothing here'], kind: 'video', most: 4 });
  assert.equal(count, 2); assert.match(notes[0]!, /No free real clips/);
});
test('finding comes first, the film in the next reply', async () => {
  const answers = ['Making it.\n```xroga-video\n{"requests":[{"tool":"edit","name":"zoo.mp4","parts":[{"video":"@a-1.webm"}]}]}\n```'];
  const out = await continueInspection({ response: 'Looking.\n```xroga-video\n{"requests":[{"tool":"footage","find":["Giraffa"]}]}\n```' }, {
    look: async () => ({ attachments: ['sheet'], notes: ['found'] }), make: async edits => ({ files: edits.map(edit => ({ name: edit.name })), failed: [] }), ask: async ({ attachments }) => { assert.deepEqual(attachments, ['sheet']); return { response: answers.shift()! }; } });
  assert.deepEqual(out.madeFiles, [{ name: 'zoo.mp4' }]);
});
test('files of an earlier visit come back under their own ids', () => {
  const session = createVideoSession(async () => { throw new Error('not read'); }), old = new File(['a'], 'old.mp4');
  session.restore('V7', old); session.restore('V7', new File(['b'], 'other.mp4'));
  assert.equal(session.find('V7')!.file, old);
  assert.equal(session.keep(new File(['c'], 'new.mp4')), 'V8');
  session.reserve('V20'); assert.equal(session.keep(new File(['d'], 'newer.mp4')), 'V21');
  const picture = new File(['p'], 'old.png'); restorePicture('P40', picture); reservePicture('P44');
  assert.equal(keptPicture('P40'), picture); assert.equal(keepPicture(new File(['q'], 'new.png')), 'P45');
});
test('made files are stored for this account only', async () => {
  const { USER_SCOPED_DATABASES } = await import('../userScopedCache'), { MADE_DATABASE, recallMade, storeMade } = await import('./made');
  assert.ok((USER_SCOPED_DATABASES as readonly string[]).includes(MADE_DATABASE));
  // Without a database nothing breaks: the file is only not there later.
  await storeMade([{ id: 'none', name: 'a.mp4', type: 'video/mp4', size: 1 }]);
  assert.equal(await recallMade({ id: 'none', name: 'a.mp4', type: 'video/mp4' }), undefined);
});
