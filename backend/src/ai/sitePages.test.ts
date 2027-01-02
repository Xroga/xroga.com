import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESIGN_BRIEF, PLAN_COVERS, SITE_PAGES, SITE_PARTS, SITE_SUBJECT, builderStepLimits, builderStepMessages, readBuilderStep, type BuilderStep } from './browserBuilderStep.js';
import { showcaseSkills } from './builderSkills.js';

const attempt = '00000000-0000-4000-8000-000000000000';
const said = (step: BuilderStep) => String(builderStepMessages(step).at(-1)!.content);

test('a new website is planned as ten pages, whatever its subject or language', () => {
  for (const request of ['Make a website for my dental clinic', 'مجھے اپنی بیکری کی ویب سائٹ بنا کر دیں']) assert.ok(said({ step: 'plan', attempt, request }).includes(SITE_PAGES));
});

test('a change to a site and a game are not given the ten pages', () => {
  assert.ok(!said({ step: 'plan', attempt, request: 'Add a page', files: { 'index.html': '<!doctype html>' } }).includes(SITE_PAGES));
  assert.ok(!said({ step: 'plan', attempt, request: 'Make a 3D racing game' }).includes(SITE_PAGES));
});

test('every share of a website is written at once, however long the request', () => {
  const long = 'Build a 10-page 3D site for my clinic. ' + 'Every page must be rich and detailed. '.repeat(30);
  assert.ok(showcaseSkills(long).includes('award-website'));
  for (const files of [['styles.css'], ['menu.html', 'about.html']]) {
    assert.equal(builderStepLimits({ step: 'write', attempt, request: long, plan: ['Write the site'], part: { files, others: [], agreement: 'Colours #111.', first: false } }).reasoningMode, 'none');
  }
});

test('whoever writes a website is told what a finished one has', () => {
  assert.ok(said({ step: 'write', attempt, request: 'Make a website for my salon with a WhatsApp button', plan: ['Write the site'] }).includes(SITE_PARTS));
  assert.ok(!said({ step: 'write', attempt, request: 'Make a calculator app', plan: ['Write it'] }).includes(SITE_PARTS));
  assert.match(SITE_PARTS, /every section has something in motion/);
  assert.match(SITE_PARTS, /a full 360 degrees/);
  assert.ok(said({ step: 'plan', attempt, request: 'Make a website for my shoe shop' }).includes(DESIGN_BRIEF));
  assert.match(SITE_PARTS, /never wraps to a second line/);
  assert.match(SITE_PARTS, /plain single-colour boxes are not acceptable/);
  assert.ok(said({ step: 'plan', attempt, request: 'Make a website for my shoe shop' }).includes(SITE_SUBJECT));
  assert.ok(said({ step: 'write', attempt, request: 'Make a website for my bakery', plan: ['Write the site'] }).includes(SITE_SUBJECT));
  assert.ok(said({ step: 'plan', attempt, request: 'Make a website for my salon' }).includes(PLAN_COVERS));
  assert.ok(said({ step: 'write', attempt, request: 'Add a booking form', plan: ['Add it'], files: { 'index.html': '<h1>x</h1>' } }).includes(PLAN_COVERS));
});

test('an answer with commands to run is given to the person, a file without a name is asked again', () => {
  const answer = 'Run these:\n\n```bash\nnpm install\nnpm run build\n```\n\nThen upload the folder.';
  assert.deepEqual(readBuilderStep('write', answer), { question: answer });
  assert.equal(readBuilderStep('write', 'Here it is:\n\n```css\nbody { color: red }\n```'), undefined);
});
