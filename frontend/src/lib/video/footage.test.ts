import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchFootage, findClips } from './footage';
import { planEdit } from './edits';
import { readVideoRequests } from './requests';

const page = (index: number, title: string, more: Record<string, unknown> = {}, licence = 'CC BY-SA 4.0') => ({ index, title: `File:${title}.webm`, videoinfo: [{ width: 1920, height: 1080, duration: 20, size: 9e7, url: `https://upload.wikimedia.org/${title}.webm`, mime: 'video/webm',
  extmetadata: { LicenseShortName: { value: licence }, Artist: { value: '<a href="x">Ana &amp; Bo</a>' } }, derivatives: [480, 720, 1080].map((tall) => ({ src: `https://upload.wikimedia.org/${title}.${tall}.webm`, transcodekey: `${tall}p.vp9.webm` })), ...more }] });
const answer = (...pages: unknown[]) => async (address: string) => (address.includes('/api.php') ? new Response(JSON.stringify({ query: { pages: Object.fromEntries(pages.map((one, at) => [at, one])) } })) : new Response('clip'));

test('the clip whose title names the thing comes first, only under a licence that allows changes, in a size that arrives quickly', async () => {
  const clips = await findClips('tiger walking', undefined, answer(page(1, 'London street', {}), page(2, 'Tiger'), page(3, 'Walking tiger', { duration: 100 }), page(4, 'Tiger walking', {}, 'Fair use'), page(5, 'Tiger walking slide', { duration: 0 })) as never);
  assert.deepEqual(clips.map((clip) => clip.title), ['Walking tiger', 'Tiger']);
  assert.match(clips[0]!.url, /\.480\.webm$/);
  assert.match(clips[1]!.url, /\.1080\.webm$/);
  assert.equal(clips[0]!.credit, '“Walking tiger” by Ana & Bo, CC BY-SA 4.0, Wikimedia Commons');
});

test('two searches never bring the same clip, and the same words again bring the next one', async () => {
  const given = new Set<string>(), get = answer(page(1, 'Tiger one'), page(2, 'Tiger two'), page(3, 'Tiger three')) as never;
  const first = await fetchFootage(['tiger', 'big tiger'], given, undefined, get), next = await fetchFootage(['tiger'], given, undefined, get), none = await fetchFootage(['tiger'], given, undefined, get);
  assert.deepEqual([...first.clips, ...next.clips].map((one) => one.clip.title), ['Tiger one', 'Tiger two', 'Tiger three']);
  assert.deepEqual(none, { clips: [], missed: ['tiger'] });
});

test('an answer can ask for footage without any video attached', () => {
  const { requests } = readVideoRequests('One moment.\n```xroga-video\n{"requests":[{"tool":"footage","find":["lion resting"," tiger ","tiger"]}]}\n```');
  assert.deepEqual(requests, [{ tool: 'footage', find: ['lion resting', 'tiger'] }]);
  const block = (body: string) => readVideoRequests('```xroga-video\n' + body + '\n```');
  assert.equal(block('{"requests":[{"tool":"footage",\u200b"find":["tiger",]},]}').requests.length, 1, 'an invisible character and spare commas are read over');
  const named = block('{"requests":[{"tool":"edit","name":"a.mp4","parts":[{"video":"V1","start":1,"end":5,"speed":2,"text":"TIGER","move":"zoom"},{"video":"V1","start":0,"end":3,"text":{"text":"LION","place":"top"}}]}]}').edits[0]!;
  const planned = planEdit(named, () => ({ duration: 9, width: 640, height: 360, fps: 25 }) as never).parts;
  assert.deepEqual(planned.map(part => [part.say?.text, part.say?.place, part.at, part.frames]), [['TIGER', 'bottom', 0, 50], ['LION', 'top', 2, 75]], 'a name belongs to its clip, whatever its speed');
  assert.equal(planned[0]!.move, 'in');
  assert.match(block('{"requests":[{"tool":').refused[0]!, /not readable as JSON.*write the whole block again/);
  assert.equal(block('{"requests":[{"tool":"edit","name":"a.mp4","parts":[{"video":"V1"},{"card":"","seconds":1}]}]}').edits[0]!.parts.length, 1);
});
