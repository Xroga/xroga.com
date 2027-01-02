import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SITE_PAGES, builderStepLimits, builderStepMessages, type BuilderStep } from './browserBuilderStep.js';

const attempt = '00000000-0000-4000-8000-000000000000';
const said = (step: BuilderStep) => String(builderStepMessages(step).at(-1)!.content);

test('a new website is planned as ten pages, whatever its subject or language', () => {
  for (const request of ['Make a website for my dental clinic', 'مجھے اپنی بیکری کی ویب سائٹ بنا کر دیں']) assert.ok(said({ step: 'plan', attempt, request }).includes(SITE_PAGES));
});

test('a change to a site and a game are not given the ten pages', () => {
  assert.ok(!said({ step: 'plan', attempt, request: 'Add a page', files: { 'index.html': '<!doctype html>' } }).includes(SITE_PAGES));
  assert.ok(!said({ step: 'plan', attempt, request: 'Make a 3D racing game' }).includes(SITE_PAGES));
});

test('a share of nothing but pages is written at once, one with the look is thought about', () => {
  const write = (files: string[]): BuilderStep => ({ step: 'write', attempt, request: 'Make a website for my bakery', plan: ['Write the site'], part: { files, others: [], agreement: 'Colours #111.', first: false } });
  assert.equal(builderStepLimits(write(['menu.html', 'about.html'])).reasoningMode, 'none');
  assert.equal(builderStepLimits(write(['styles.css'])).reasoningMode, 'high');
});
