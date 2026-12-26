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
