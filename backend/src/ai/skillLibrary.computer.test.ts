import assert from 'node:assert/strict';
import test from 'node:test';
import { findSkills, lookUpSkill, readSkill } from './skillLibrary.js';

test('published methods are found by plain words, and a place outside a repository is never read', async () => {
  assert.ok(findSkills('time series forecasting').length);
  assert.ok(findSkills('design a poster').length);
  let asked = '';
  const get = (async (url: string) => { asked = url; return new Response('---\nname: x\n---\nDo it well.'); }) as unknown as typeof fetch;
  assert.match(await lookUpSkill('time series forecasting', get), /Published skills for[\s\S]+Do it well\./);
  assert.match(asked, /^https:\/\/raw\.githubusercontent\.com\//);
  asked = '';
  assert.equal(await readSkill('owner/../secret', get), '');
  assert.equal(await readSkill('http://127.0.0.1/x', get), '');
  assert.equal(asked, '');
});

test('every method about as close as the best is read, not only the first, and the best one is never crowded out', async () => {
  const read: string[] = [];
  const get = (async (url: string) => { read.push(url); return new Response('Method body.'); }) as unknown as typeof fetch;
  const found = findSkills('security review of code'), text = await lookUpSkill('security review of code', get);
  assert.ok(found.length > 8, 'no fixed number of names');
  for (const one of found) assert.ok(text.includes(one.place), one.place);
  assert.ok(read.length > 1, 'more than one method is read');
  assert.ok(read.length < found.length, 'a weaker match is named and can be opened');
  const long = (async () => new Response('x'.repeat(119_000))) as unknown as typeof fetch;
  assert.ok((await lookUpSkill('security review of code', long)).length < 400_000);
});
