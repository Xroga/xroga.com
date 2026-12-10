import assert from 'node:assert/strict';
import test from 'node:test';
import { universalCapabilityRegistry } from '../../capabilities/index.js';
import { currentProductTruth, currentPublicProductTruth } from './productTruth.js';
import { resolveRequestAuthorities } from './semanticRequestPlanner.js';

test('the canonical registry distinguishes authorization, provider availability, and unsupported capabilities', () => {
  const previousParallel = process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
  delete process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
  try {
    const authorities = new Set(['model:execute', 'sandbox:execute']);
    assert.equal(universalCapabilityRegistry.readiness('conversation.respond', authorities).state, 'READY');
    assert.equal(universalCapabilityRegistry.readiness('repository.read', authorities).state, 'AUTH_REQUIRED');
    assert.equal(universalCapabilityRegistry.readiness('research.public-web', authorities).state, 'PROVIDER_UNAVAILABLE');
    assert.equal(universalCapabilityRegistry.readiness('research.x', authorities).state, 'PROVIDER_UNAVAILABLE');
    assert.equal(universalCapabilityRegistry.readiness('arbitrary.future-capability', authorities).state, 'UNSUPPORTED');
  } finally {
    if (previousParallel === undefined) delete process.env.DEEPSEEK_WEBSEARCH_FETCH_API;
    else process.env.DEEPSEEK_WEBSEARCH_FETCH_API = previousParallel;
  }
});

test('Xroga product truth comes from the execution registry and states authorization boundaries', () => {
  const truth = currentProductTruth(new Set(['model:execute', 'sandbox:execute']));
  assert.match(truth, /Conversation response/);
  assert.match(truth, /Repository write.*requires the user-authorized/i);
  assert.match(truth, /Preview is verification evidence/);
  assert.match(truth, /separate from deployment/);
  assert.doesNotMatch(truth, /api[_-]?key\s*=/i);
});

test('customer-facing Xroga truth uses human capability language without internal IDs', () => {
  const truth = currentPublicProductTruth(new Set(['model:execute', 'sandbox:execute']));
  assert.match(truth, /Conversation response/);
  assert.match(truth, /connect or authorize/i);
  assert.doesNotMatch(truth, /conversation\.respond|software\.implement|repository\.(?:read|write)|research\.public-web|business\.(?:read|action)|model:execute|sandbox:execute/);
});

test('repository authority is user-specific and pure conversation performs no GitHub authorization lookup', async () => {
  const projectContext = { repo: 'generated-owner/arbitrary-project', branch: 'topic/isolated', projectRoot: '/' };
  const checked: string[] = [];
  const lookup = async (userId: string) => {
    checked.push(userId);
    return userId === 'authorized-user';
  };

  const withoutProject = await resolveRequestAuthorities({ userId: 'conversation-user' }, lookup);
  assert.equal(withoutProject.has('repository:read'), false);
  assert.deepEqual(checked, []);

  const authorized = await resolveRequestAuthorities({ userId: 'authorized-user', projectContext }, lookup);
  const disconnected = await resolveRequestAuthorities({ userId: 'different-user', projectContext }, lookup);
  assert.equal(authorized.has('repository:read'), true);
  assert.equal(authorized.has('repository:write'), true);
  assert.equal(disconnected.has('repository:read'), false);
  assert.deepEqual(checked, ['authorized-user', 'different-user']);
});

test('answers know the computer and browser abilities, how to connect them, and that a reply did nothing there', () => {
  const truth = currentPublicProductTruth();
  assert.match(truth, /on their own computer/);
  assert.match(truth, /press "Connect computer"/);
  assert.match(truth, /Xroga extension/);
  assert.match(truth, /not in the Chrome Web Store yet/);
  assert.match(truth, /Never say something was saved, sent, installed or changed/);
});
