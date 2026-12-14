import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlyBuild, onlyWords } from './semanticExecution';

const plan = (...requiredCapabilities: string[]) => ({ dispatch: 'build', goalContract: { requiredCapabilities, previewRequirement: 'REQUIRED' } }) as unknown as Parameters<typeof onlyBuild>[0];

test('only something to build goes straight to the builder', () => {
  assert.equal(onlyBuild(plan('software.implement', 'validation.run')), true);
  assert.equal(onlyBuild(plan('software.implement', 'computer.use')), false);
  assert.equal(onlyBuild(plan('software.implement', 'business.read')), false);
});

test('a connected computer is not asked about a message that only needs words', () => {
  const chat = (...needed: string[]) => ({ ...plan(...needed), dispatch: 'chat' }) as Parameters<typeof onlyWords>[0];
  assert.equal(onlyWords(chat('conversation.respond')), true);
  assert.equal(onlyWords(chat('conversation.respond', 'research.public-web')), true);
  assert.equal(onlyWords(chat('conversation.respond', 'computer.use')), false);
  assert.equal(onlyWords(chat('business.read')), false);
  assert.equal(onlyWords(plan('software.implement')), false);
});
