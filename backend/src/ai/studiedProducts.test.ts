import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILDER_SKILLS, skillCatalog, skillGuidance } from './builderSkills.js';
import { PRODUCT_LESSONS, STUDIED_SKILLS } from './studiedProducts.js';

test('every lesson joins a skill that exists, and the new skills can be chosen', () => {
  for (const name of Object.keys(PRODUCT_LESSONS)) assert.ok(skillGuidance([name]).endsWith(PRODUCT_LESSONS[name]!), name);
  for (const skill of STUDIED_SKILLS) assert.match(skillCatalog(), new RegExp(`- ${skill.name}:`));
  assert.equal(new Set(BUILDER_SKILLS.map((skill) => skill.name)).size, BUILDER_SKILLS.length);
});
