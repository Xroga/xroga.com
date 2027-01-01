import assert from 'node:assert/strict';
import test from 'node:test';
import { designDirection } from './designDirection.js';

test('the same words give the same direction, and different builds are spread widely', () => {
  assert.equal(designDirection('a bakery site'), designDirection('a bakery site'));
  assert.match(designDirection('a bakery site', true), /layout: .*motion: .*depth: /);
  assert.doesNotMatch(designDirection('a bakery site', true), /calm/);
  assert.ok(new Set(Array.from({ length: 200 }, (_, i) => designDirection(`person-${i}\na bakery site`, true))).size > 190);
  const all = new Set(Array.from({ length: 200 }, (_, i) => designDirection(`a bakery site ${i}`)));
  assert.ok(all.size > 190, `${all.size}`);
});

test('a new website is planned at once; a game, a change and words that ask for hard thinking are thought about', async () => {
  const { builderStepLimits } = await import('./browserBuilderStep.js');
  const plan = (request: string, more: object = {}) => builderStepLimits({ step: 'plan', request, ...more } as never).reasoningMode;
  const site = 'Build a cinematic one page website for a luxury watch brand with motion effects';
  assert.equal(plan(site), 'none');
  assert.notEqual(plan('Make a 3D racing game'), 'none');
  assert.notEqual(plan(site, { files: { 'index.html': '<p></p>' } }), 'none');
  assert.notEqual(plan(site + '. Use high effort.'), 'none');
});

test('the writer is told what will be tried, before it writes', async () => {
  const { builderStepMessages } = await import('./browserBuilderStep.js');
  const asked = (more: object) => builderStepMessages({ step: 'write', request: 'Build a cafe website', plan: ['one page'], ...more } as never)
    .map((message) => String(message.content)).join('\n');
  assert.match(asked({}), /pass that the first time/);
  assert.match(asked({ files: { 'index.html': '<p></p>' } }), /pass that the first time/);
  assert.doesNotMatch(asked({ shell: true }), /pass that the first time/);
});
