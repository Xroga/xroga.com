import assert from 'node:assert/strict';
import test from 'node:test';
import { answerSkillGuidance, skillCatalog, skillGuidance } from './builderSkills.js';

test('the planner is offered the proven libraries and the writer gets their real calls when picked', () => {
  assert.match(skillCatalog(), /^- proven-3d-libraries: /m);
  const given = skillGuidance(['proven-3d-libraries']);
  for (const call of ['new Tree()', 'Terrain({', 'Manifold.cube', 'N8AOPostPass', 'BatchedRenderer', 'computeBoundsTree', 'MeshoptSimplifier', 'RAPIER.init()', 'URDFLoader']) assert.ok(given.includes(call), call);
});

test('a request for a forest or mountain game brings the libraries without the planner naming them', () => {
  assert.match(answerSkillGuidance('make a 3D driving game through a forest with trees, mountains, fire and smoke', 6, true), /@dgreenheck\/ez-tree/);
});

test('a chat question about games is not told that imports are filled in for it', () => {
  assert.doesNotMatch(answerSkillGuidance('how do I animate a character in a 3D game with three.js', 6, false), /ez-tree/);
});
