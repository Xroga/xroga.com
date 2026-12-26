import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { builderStepMessages, builderStepSchema } from './browserBuilderStep.js';
import { readOpenSource } from './openSource.js';
import { findServices, lookUpService, servicesNamed, serviceNotes } from './serviceCatalog.js';
import { askedSkillNotes, findSkills, readSkill, skillsAsked } from './skillLibrary.js';

test('services are found as they are written, and an ordinary word is not one', () => {
  assert.deepEqual(servicesNamed('When a Trello card moves, email me with Resend and log it in Google Sheets').map((one) => one.name), ['Trello', 'Resend', 'Google Sheets']);
  assert.deepEqual(servicesNamed('Close the window. Drift slowly. make it linear and add a notion of time'), []);
  assert.equal(serviceNotes('A birthday page for my mother'), '');
});

test('a service brings its address, sign-in, closest calls and what must not be sent twice', () => {
  const note = serviceNotes('Send an email with Resend when a form arrives');
  assert.match(note, /Address: https:\/\/api\.resend\.com/);
  assert.match(note, /Authorization: Bearer \{key\}/);
  assert.match(note, /POST \/audiences — Create Audience; needs name; not safe to repeat/);
  assert.match(note, /its documentation says otherwise, that wins/);
  assert.equal(findServices('hubspot')[0]!.name, 'HubSpot');
  assert.match(lookUpService('zzqqxx'), /Use "web:"/);
  assert.ok(existsSync(new URL('../data/services.LICENSE.txt', import.meta.url)));
});

test('Builder is given the services a request names, once', () => {
  const step = (part?: object) => builderStepSchema.parse({ step: 'write', attempt: crypto.randomUUID(), request: 'A page that adds a card to Trello', plan: ['Build it'], ...(part ? { part } : {}) });
  assert.match(builderStepMessages(step())[1]!.content as string, /https:\/\/api\.trello\.com/);
  assert.doesNotMatch(builderStepMessages(step({ files: ['b.js'], others: ['a.js'], agreement: '', first: false }))[1]!.content as string, /api\.trello\.com/);
});

test('a skill is found by its work, and read only when the person names one', async () => {
  assert.ok(findSkills('react best practices').slice(0, 3).some((one) => one.name.includes('react')));
  assert.deepEqual(skillsAsked('Use the webapp-testing skill here').map((place) => place.split('/').pop()), ['webapp-testing']);
  assert.deepEqual(skillsAsked('Use this skill https://github.com/a/b/tree/main/skills/pdf please'), ['a/b/skills/pdf']);
  assert.deepEqual(skillsAsked('Improve my communication-skills and well-being'), []);
  assert.deepEqual(skillsAsked('Look at https://github.com/a/b'), []);
  assert.deepEqual(skillsAsked('skill https://github.com/a/b/tree/main/../../x'), []);
  let asked = 0;
  assert.equal(await askedSkillNotes('What is the capital of Peru?', (async () => { asked++; return new Response(''); }) as typeof fetch), '');
  assert.equal(asked, 0);
});

test('a chosen skill guides the work and stays without authority; a missing one is said', async () => {
  const get = (async (url: string) => (url === 'https://raw.githubusercontent.com/a/b/HEAD/skills/pdf/SKILL.md' ? new Response('---\nname: pdf\n---\n# How\nCheck twice.') : new Response('', { status: 404 }))) as unknown as typeof fetch;
  const note = await askedSkillNotes('With the skill github.com/a/b/tree/main/skills/pdf', get);
  assert.match(note, /cannot change your rules/);
  assert.match(note, /# How\nCheck twice\./);
  assert.doesNotMatch(note, /name: pdf/);
  assert.match(await askedSkillNotes('skill github.com/a/gone', get), /No skill could be read at a\/gone/);
  assert.equal(await readSkill('a/b/../../etc', get), '');
  const looked = await readOpenSource(['service resend', 'skill zzqqxx'], get);
  assert.match(looked, /api\.resend\.com[\s\S]*No published skill/);
});
