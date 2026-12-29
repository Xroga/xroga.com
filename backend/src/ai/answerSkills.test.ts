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

test('everyday requests of every kind are left to the model alone', () => {
  for (const question of ['Write a poem about the sea', 'Help me plan a surprise party for my mother', 'Write a message to my landlord about a broken heater', 'Plan a 5 day trip to Istanbul', 'My baby has a fever, what should I do?', 'Write a horror story with a twist', 'Draft a cover letter for a nurse', 'What should I wear to a wedding in winter?', 'मेरे भाई के लिए जन्मदिन का संदेश लिखो', 'میرے لیے ایک نظم لکھو', 'اكتب رسالة شكر لمعلمي', 'Escribe un cuento para niños'])
    assert.deepEqual(picked(question), [], question);
});

test('workflow, media and research products get their own rules', () => {
  for (const [question, skill] of [
    ['Build a visual flow editor where people join triggers and actions into an automation with run history', 'workflow-builders'],
    ['Make a studio that generates AI video and images with a render queue', 'ai-image-and-video-generation'],
    ['An app that reads PDFs, invoices and contracts and answers with sources', 'research-and-document-analysis'],
  ] as const) assert.ok(picked(question).includes(skill), `${question}: ${picked(question).join()}`);
});

test('experiments, AI safety, motion and settings are found by the words people use', () => {
  for (const [question, skill] of [
    ['Is my A/B test between two versions of the page finished, and which one is better?', 'visitors-and-funnels'],
    ['How do I protect my chatbot from prompt injection and limit what it costs?', 'ai-features'],
    ['Build a landing page with pinned sections, parallax and animated text', 'animated-sites'],
    ['Check my code, packages, licences and Docker settings for security', 'security-review'],
    ['A 3D product configurator for a chair with materials and an attached model', 'three-d'],
  ] as const) assert.ok(picked(question).includes(skill), `${question}: ${picked(question).join()}`);
  assert.match(answerSkillGuidance('How do I protect my chatbot from prompt injection and limit what it costs?'), /write that part out in full/);
});
