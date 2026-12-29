import assert from 'node:assert/strict';
import test from 'node:test';
import { builderStepMessages, builderStepSchema } from './browserBuilderStep.js';
import { gameGuidance, motionGuidance, wantsGame } from './gameRoadmap.js';

test('a game gets a roadmap and the guides of its genre, and other work does not', () => {
  const shooter = gameGuidance('Make me a zombie shooter game with a smart boss in an open world');
  assert.match(shooter, /## game roadmap/);
  assert.match(shooter, /## guide: fps-shooter/);
  assert.match(shooter, /## guide: game-ai/);
  // Every part the request names brings its guide, not only the first few.
  for (const name of ['rpg', 'camera-systems', 'level-design', 'procedural-gen', 'performance-optimization']) assert.ok(shooter.includes(`## guide: ${name}`), name);
  assert.match(gameGuidance('ایک کار ریسنگ گیم بناؤ'), /## game roadmap/);
  assert.equal(gameGuidance('Build an invoice app for my shop'), '');
  assert.equal(wantsGame('A website for a gardening service'), false);
});

test('the plan and the first write of a game carry it, and so does every writer of a part', () => {
  const base = { attempt: '3f2b8c1e-9d4a-4e6b-8a1c-5d7e9f0a1b2c', request: 'Build a tower defense game', plan: ['Write the code'] };
  const text = (more: object) => String(builderStepMessages(builderStepSchema.parse({ ...base, ...more }))[1]!.content);
  assert.match(String(builderStepMessages(builderStepSchema.parse({ step: 'plan', attempt: base.attempt, request: base.request }))[1]!.content), /## game roadmap/);
  assert.match(text({ step: 'write' }), /## guide: tower-defense/);
  // A writer of linked files is a specialist too and builds from the same guides.
  assert.match(text({ step: 'write', part: { files: ['a.js'], others: ['index.html'], agreement: 'The page', first: false } }), /## guide: tower-defense/);
  // Any genre the planner names by meaning brings its sheet.
  assert.match(text({ step: 'write', skills: ['guide:genre-fighting', 'guide:threejs-scene-setup'] }), /## guide: genre-fighting[\s\S]*## guide: threejs-scene-setup/);
});

test('films and moving pages get direction rules; games and still tools do not', () => {
  assert.match(motionGuidance('Make a launch video for my app'), /## motion direction[\s\S]*## Never/);
  assert.match(motionGuidance('A 3D website for my studio'), /## motion direction/);
  assert.equal(motionGuidance('An animated racing game'), '');
  assert.equal(motionGuidance('A stock tracker for my shop'), '');
  assert.ok(motionGuidance('a film').length < 16_000);
});
