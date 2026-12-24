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

test('workflow, media and research products get their own rules', () => {
  for (const [question, skill] of [
    ['Build a visual flow editor where people join triggers and actions into an automation with run history', 'workflow-builders'],
    ['Make a studio that generates AI video and images with a render queue', 'ai-image-and-video-generation'],
    ['An app that reads PDFs, invoices and contracts and answers with sources', 'research-and-document-analysis'],
  ] as const) assert.ok(picked(question).includes(skill), `${question}: ${picked(question).join()}`);
});
