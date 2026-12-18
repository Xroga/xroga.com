import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVE_MODEL_IDS, BROWSER_OPERATOR_MODEL_ID, EXECUTABLE_MODEL_IDS, MODELS, resolveModelSpec } from '../ai/models.js';
import { assertModelEnabled } from '../ai/providerPolicy.js';
import { poolRoleFor } from '../ai/quota.js';
import { actualProviderCostMicroUsd } from '../ai/providerBudget.js';
import { browserTurnPolicy, classifyModelFailure } from './localBrowser.js';
import { validateZurelayRequest } from '../ai/zurelayWire.js';
import { reservationRoute } from '../ai/providerBudget.js';
import { providerReasoningControls } from '../ai/openaiCompat.js';

test('the Browser Operator model is 1214 on Zurelay and the Workspace model is unchanged', () => {
  assert.equal(BROWSER_OPERATOR_MODEL_ID, 'deepseek_v4_1_flash_1214');
  assert.equal(MODELS[BROWSER_OPERATOR_MODEL_ID].apiModel, 'deepseek-v4.1-flash-1214');
  assert.equal(MODELS[BROWSER_OPERATOR_MODEL_ID].provider, 'zurelay');
  assert.equal(MODELS[BROWSER_OPERATOR_MODEL_ID].secretKey, 'ZURELAY_API_KEY');
  assert.ok(EXECUTABLE_MODEL_IDS.includes(BROWSER_OPERATOR_MODEL_ID));
  // Workspace routers read ACTIVE_MODEL_IDS: 1214 is not offered to them, and 1017 stays the default there.
  assert.deepEqual([...ACTIVE_MODEL_IDS], ['deepseek_v4_1_flash_1017', 'claude_sonnet_5_5']);
  // The Workspace session already moved the shared 1017 id's API model to 1214; this branch leaves that alone.
  assert.equal(MODELS.deepseek_v4_1_flash_1017.provider, 'zurelay');
});

test('1214 accepts page images and is priced from the Zurelay page', () => {
  const spec = resolveModelSpec(BROWSER_OPERATOR_MODEL_ID, {});
  assert.ok(spec);
  assert.equal(spec.supportsImages, true);
  assert.equal(spec.contextWindow, 1_000_000);
  // 1M input, 1M cached, 1M output: 0.03 + 0.00074 + 0.12 dollars.
  assert.equal(actualProviderCostMicroUsd({ modelId: BROWSER_OPERATOR_MODEL_ID, inputTokens: 2_000_000, cachedInputTokens: 1_000_000, outputTokens: 1_000_000, reasoningTokens: 10 }), 30_000 + 740 + 120_000);
});

test('an operator override cannot point the Browser Operator at another model id', () => {
  assert.equal(resolveModelSpec(BROWSER_OPERATOR_MODEL_ID, { ZURELAY_BROWSER_OPERATOR_MODEL_ID: 'deepseek-v4.1-flash-1017' }), null);
});

test('1214 is allowed whatever the Workspace allow-list says, and bills the default pool', () => {
  const before = process.env.XROGA_ALLOWED_MODELS;
  process.env.XROGA_ALLOWED_MODELS = 'deepseek_v4_1_flash_1017,claude_sonnet_5_5';
  try { assert.doesNotThrow(() => assertModelEnabled(BROWSER_OPERATOR_MODEL_ID)); }
  finally { if (before === undefined) delete process.env.XROGA_ALLOWED_MODELS; else process.env.XROGA_ALLOWED_MODELS = before; }
  assert.equal(poolRoleFor(BROWSER_OPERATOR_MODEL_ID), 'deepseek_v4_1_flash_1017');
});

test('the wire check accepts the exact 1214 id and refuses routing fields', () => {
  const ok = { model: 'deepseek-v4.1-flash-1214', max_tokens: 1000, messages: [] };
  assert.doesNotThrow(() => validateZurelayRequest(ok, 'deepseek-v4.1-flash-1214'));
  assert.throws(() => validateZurelayRequest({ ...ok, models: ['deepseek-v4.1-flash-1017'] }, 'deepseek-v4.1-flash-1214'));
  assert.throws(() => validateZurelayRequest({ ...ok, fallback: true }, 'deepseek-v4.1-flash-1214'));
});

test('no turn policy leaves a low output ceiling: a plain turn has room for long answers', () => {
  for (const effort of ['none', 'high', 'max'] as const) assert.ok(browserTurnPolicy(effort, {}).maxTokens >= 32_000, effort);
});

test('model failures are classified, never swapped for another model', () => {
  assert.equal(classifyModelFailure(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }))?.reason, 'MODEL_TIMEOUT');
  assert.equal(classifyModelFailure(Object.assign(new Error('maximum context length is 1000000 tokens'), { status: 400 }))?.reason, 'MODEL_CONTEXT_EXCEEDED');
  assert.equal(classifyModelFailure(Object.assign(new Error('boom'), { status: 502 }))?.reason, 'MODEL_PROVIDER_ERROR');
  assert.equal(classifyModelFailure(Object.assign(new Error('slow down'), { status: 429 }))?.reason, 'MODEL_RATE_LIMITED');
  assert.equal(classifyModelFailure(new Error('ownership'), false), null);
  assert.equal(classifyModelFailure(Object.assign(new Error('x'), { status: 502 }), true), null, 'a cancelled request is not a model failure');
});

test('1214 thinks or does not think by the documented Zurelay controls, and Sonnet keeps none', () => {
  assert.deepEqual(providerReasoningControls('zurelay', 'none', BROWSER_OPERATOR_MODEL_ID), { thinking: { type: 'disabled' } });
  assert.deepEqual(providerReasoningControls('zurelay', 'high', BROWSER_OPERATOR_MODEL_ID), { reasoning_effort: 'high' });
  assert.deepEqual(providerReasoningControls('zurelay', 'none', 'claude_sonnet_5_5'), {});
});

test('the Operator books its provider reservation under the route the database admits', () => {
  assert.equal(reservationRoute(BROWSER_OPERATOR_MODEL_ID), 'deepseek_v4_1_flash_1017');
  assert.equal(reservationRoute('claude_sonnet_5_5'), 'claude_sonnet_5_5');
});
