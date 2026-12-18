import assert from 'node:assert/strict';
import test from 'node:test';
import { answerSkillGuidance } from './builderSkills.js';

const picked = (question: string) => [...answerSkillGuidance(question).matchAll(/^## (.+)$/gm)].map((match) => match[1]!);

test('a question about building something gets the matching rules', () => {
  assert.ok(picked('How should I take payments for monthly subscription plans in my app?').includes('payments-and-billing'));
  assert.ok(picked('I want an online shop with a cart, orders, stock and cash on delivery').includes('online-store'));
});

test('ordinary questions get none', () => {
  for (const question of ['What is the weather in Dubai tomorrow?', 'Who won the match yesterday?', 'Give me a chicken biryani recipe', 'Explain how vaccines work', 'What is the price of gold today?', 'Plan a three day trip to Istanbul', 'Write a birthday message for my brother'])
    assert.deepEqual(picked(question), [], question);
});

test('a build that named no skills still gets the one that fits from a single strong word', () => {
  for (const [request, skill] of [['make a snake game I can play with arrow keys', 'games-and-animation'], ['a metronome with adjustable tempo', 'audio-and-sound'], ['a 3D viewer that spins a cube', 'three-d'], ['show my monthly sales as a bar chart', 'charts-and-reports']] as const) {
    assert.match(answerSkillGuidance(request, 3, true), new RegExp(`## ${skill}\\b`), request);
  }
  assert.equal(answerSkillGuidance('make a snake game', 3), '', 'a chat answer still needs two shared words');
});
