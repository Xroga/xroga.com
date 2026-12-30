import assert from 'node:assert/strict';
import test from 'node:test';
import { askedSkillNotes, findSkills, savedSkill, skillsAsked } from './skillLibrary.js';

const known = findSkills('frontend-design')[0]!;
const block = (...notes: string[]) => `The person's own saved notes:\n${notes.map((note) => `- ${note}`).join('\n')}`;

test('a favourite skill from Memory comes along for the work its note names', async () => {
  const notes = block('My shop is called Ray', `Use the skill ${known.name} for landing pages`);
  const chosen = savedSkill('Make a landing page for my shop', notes);
  assert.deepEqual(skillsAsked(chosen), [known.place]);
  const read = await askedSkillNotes(chosen, (async () => new Response('Work boldly')) as unknown as typeof fetch);
  assert.match(read, /Work boldly/);
  assert.equal(savedSkill('what is the capital of France', notes), 'what is the capital of France');
});

test('a note without a subject holds for builds only; what the message names wins', () => {
  const notes = block(`always use the skill ${known.name}`);
  assert.deepEqual(skillsAsked(savedSkill('a chess game', notes, true)), [known.place]);
  assert.equal(savedSkill('a chess game', notes), 'a chess game');
  const own = 'use the skill at https://github.com/someone/skills/tree/main/chess';
  assert.equal(savedSkill(own, notes, true), own);
  assert.equal(savedSkill('a chess game', '', true), 'a chess game');
});

test('an address and another language work too', () => {
  const notes = block('लैंडिंग पेज के लिए यह स्किल: https://github.com/someone/skills/tree/main/page');
  assert.deepEqual(skillsAsked(savedSkill('मेरी दुकान का लैंडिंग पेज बनाओ', notes)), ['someone/skills/page']);
});

test('every saved skill that fits comes along, not only the closest', () => {
  const other = 'https://github.com/someone/skills/tree/main/landing';
  const notes = block(`Use the skill ${known.name} for landing pages`, `also this skill for landing pages: ${other}`, 'the skill https://github.com/someone/skills/tree/main/tax for tax returns');
  assert.deepEqual(skillsAsked(savedSkill('Make a landing page for my shop', notes)).sort(), [known.place, 'someone/skills/landing'].sort());
});
