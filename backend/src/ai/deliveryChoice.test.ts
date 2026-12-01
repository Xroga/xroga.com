import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { wantsPublishing } from './deliveryChoice.js';

test('a plain build request publishes nothing', () => {
  for (const prompt of ['Build a simple one page todo website with add, delete and dark mode', 'Make a hosting company landing page', 'Build a GitHub profile viewer', 'A page that links to GitHub using the GitHub API',
    'Create a shipping calculator', 'Build it but do not deploy it', "Make a blog, don't push anything to GitHub"])
    assert.equal(wantsPublishing({ prompt }), false, prompt);
});

test('asking to publish, or choosing a destination, publishes', () => {
  for (const prompt of ['Build a portfolio and deploy it', 'make it live', 'Publish this site', 'push the code to my GitHub', 'put it on Vercel', 'اسے لائیو کر دو'])
    assert.equal(wantsPublishing({ prompt }), true, prompt);
  assert.equal(wantsPublishing({ prompt: 'change the colour', targetRepo: 'me/site' }), true);
  assert.equal(wantsPublishing({ prompt: 'change the colour', hostingProject: 'site' }), true);
});

test('the builder neither pushes nor deploys without that request', () => {
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /const shouldPush =\s+!previewOnly &&/);
  assert.match(pipeline, /const canDeployVercel =\s+!previewOnly &&/);
});
