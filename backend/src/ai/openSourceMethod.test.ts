import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderStepMessages, builderStepSchema } from './browserBuilderStep.js';

const attempt = '00000000-0000-4000-8000-000000000000';
const asked = (request: string) => builderStepMessages(builderStepSchema.parse({ step: 'write', attempt, request, plan: [] }))[1]!.content as string;

test('a request that names a repository is given the method for using it', () => {
  assert.match(asked('Build my site with https://github.com/owner/name'), /parts to build with/);
  assert.match(asked('Use gitlab.com/group/project in my game'), /parts to build with/);
});
