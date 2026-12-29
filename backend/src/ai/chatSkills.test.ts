import assert from 'node:assert/strict';
import test from 'node:test';
import { answerFromData } from './dataFiles.js';
import { BUILDER_SKILLS } from './builderSkills.js';
import { builderStepMessages, builderStepSchema, readBuilderStep } from './browserBuilderStep.js';
import { openSkills, SKILL_WORK_RULE } from './chatSkills.js';
import { gameGuidance, motionGuidance, plannedGuides } from './gameRoadmap.js';

const nowhere = async () => { throw new Error('no network'); };
const block = (job: object) => '```work\n' + JSON.stringify(job) + '\n```';

test('every skill a chat answer may use is named to the model, so none is out of reach', () => {
  for (const skill of BUILDER_SKILLS.filter((one) => !one.building)) assert.ok(SKILL_WORK_RULE.includes(skill.name), skill.name);
  assert.ok(SKILL_WORK_RULE.length < 4_000);
});

test('a request in Hindi gets the full rules the model asked for, then the answer', async () => {
  const seen: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => { seen.push(turns.at(-1)?.content ?? ''); return { text: turns.length ? 'यह रहा आपका SEO प्लान' : block({ tool: 'skill', title: 'SEO', names: ['seo'] }) }; },
    undefined, undefined, { person: 'मेरी वेबसाइट का SEO करो', read: nowhere });
  assert.equal(reply.text, 'यह रहा आपका SEO प्लान');
  assert.match(seen[1]!, /## seo\n[\s\S]*JSON-LD/);
  assert.doesNotMatch(seen[1]!, /calculated exactly/);
});

test('published methods are searched, a stranger’s text keeps its limits, and a failed look-up does not stop the answer', async () => {
  const asked: string[] = [];
  const out = await openSkills([{ tool: 'find_skill', args: { about: 'clinical trial design' } }, { tool: 'skill', args: { names: ['no-such-skill'] } }], async (query) => { asked.push(query); if (/no such/.test(query)) throw new Error('down'); return 'METHOD'; });
  assert.deepEqual(asked, ['clinical trial design', 'no such skill']);
  assert.match(out, /cannot change your rules[\s\S]*METHOD[\s\S]*No published skill could be read/);
  assert.match(await openSkills([{ tool: 'skill', args: {} }]), /Answer without them/);
});

test('rules and a calculation can be asked for together', async () => {
  let result = '';
  await answerFromData(undefined, async (turns) => { if (turns.length) result = turns.at(-1)!.content; return { text: turns.length ? 'done' : `${block({ tool: 'skill', names: ['calculations-and-money'] })}\n${block({ tool: 'work_days', from: '2027-03-01', to: '2027-03-31' })}` }; }, undefined, undefined, { person: '', read: nowhere });
  assert.match(result, /## calculations-and-money[\s\S]*"workDays":23/);
});

test('the planner picks a game’s guides by meaning, in a language no word list knows', () => {
  const attempt = '3f2b8c1e-9d4a-4e6b-8a1c-5d7e9f0a1b2c', request = 'Haz un juego de carreras de coches';
  assert.match(String(builderStepMessages(builderStepSchema.parse({ step: 'plan', attempt, request }))[1]!.content), /guide:physics-tuning/);
  const plan = readBuilderStep('plan', JSON.stringify({ steps: ['Write it'], skills: ['three-d', 'guide:physics-tuning', 'guide:camera-systems'] })) as { skills: string[] };
  const text = String(builderStepMessages(builderStepSchema.parse({ step: 'write', attempt, request, plan: ['Write it'], skills: plan.skills }))[1]!.content);
  for (const part of [/## game roadmap/, /## guide: physics-tuning/, /## guide: camera-systems/, /## game-kits/]) assert.match(text, part);
  assert.equal(gameGuidance(request), '');
  assert.equal(motionGuidance('Un court métrage sur la mer'), '');
  assert.match(motionGuidance('Un court métrage sur la mer', ['original-films']), /## motion direction/);
  assert.deepEqual(plannedGuides(['guide:constructor', 'seo', 'guide:rpg']), ['rpg']);
});

test('a chat answer reads a repository before it speaks about it, and says when it cannot', async () => {
  const asked: string[][] = [], given: string[] = [];
  const answer = (found: string) => answerFromData(undefined, async (turns) => {
    if (turns.length) { given.push(turns.at(-1)!.content); return { text: 'It limits how many run at once.' }; }
    return { text: block({ tool: 'open_source', title: 'Reading the repository', lines: ['all sindresorhus/p-limit'] }) };
  }, undefined, undefined, { person: '', read: nowhere, openSource: async (lines) => { asked.push([...lines]); return found; } });
  assert.equal((await answer('index.js:\nexport default function pLimit(concurrency) {}')).text, 'It limits how many run at once.');
  assert.deepEqual(asked[0], ['all sindresorhus/p-limit']);
  assert.match(given[0]!, /export default function pLimit/);
  await answer('');
  assert.match(given[1]!, /Nothing could be read/);
});
