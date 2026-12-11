import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlyBuild } from './semanticExecution';

const plan = (...requiredCapabilities: string[]) => ({ dispatch: 'build', goalContract: { requiredCapabilities, previewRequirement: 'REQUIRED' } }) as unknown as Parameters<typeof onlyBuild>[0];

test('only something to build goes straight to the builder', () => {
  assert.equal(onlyBuild(plan('software.implement', 'validation.run')), true);
  assert.equal(onlyBuild(plan('software.implement', 'computer.use')), false);
  assert.equal(onlyBuild(plan('software.implement', 'business.read')), false);
});
