import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';
import {
  executeWithProviderFallback,
  getModelRuntimeHealth,
  normalizeProviderError,
  recordModelExecution,
  recordModelValidation,
  resetModelRuntimeHealth,
} from './providerRuntime.js';

describe('provider runtime health', () => {
  beforeEach(() => resetModelRuntimeHealth());

  it('does not retry invalid credentials, model IDs, or context overflow', () => {
    assert.equal(normalizeProviderError({ status: 401, message: 'invalid API key' }).retryable, false);
    assert.equal(normalizeProviderError({ status: 404, message: 'model not found' }).kind, 'invalid_model');
    assert.equal(normalizeProviderError(new Error('maximum context length exceeded')).retryable, false);
  });

  it('allows bounded retry for timeout, rate limit, and transient failures', () => {
    assert.equal(normalizeProviderError(new Error('request timed out')).retryable, true);
    assert.equal(normalizeProviderError({ status: 429, message: 'rate limit' }).kind, 'rate_limit');
    assert.equal(normalizeProviderError({ status: 503, message: 'unavailable' }).retryable, true);
  });

  it('keeps account capacity distinct from provider outages', () => {
    const pacing = normalizeProviderError(Object.assign(
      new Error("Today's unlocked AI capacity is fully in use."),
      { code: 'PAID_PROVIDER_CAPACITY_UNAVAILABLE' },
    ));
    const monthly = normalizeProviderError(Object.assign(
      new Error('Monthly AI credit exhausted — wait for the next rollover.'),
      { code: 'OUT_OF_TOKENS' },
    ));

    assert.equal(pacing.kind, 'capacity');
    assert.equal(pacing.retryable, false);
    assert.equal(monthly.kind, 'capacity');
    assert.equal(monthly.retryable, false);
  });

  it('stops the fallback chain immediately when shared account capacity is unavailable', async () => {
    const calls: string[] = [];

    await assert.rejects(
      executeWithProviderFallback({
        routes: ['deepseek_v4_1_flash_1017', 'glm_5_3_flash'],
        maximumAttemptsPerRoute: 1,
        execute: async (model) => {
          calls.push(model);
          throw Object.assign(
            new Error("Today's unlocked AI capacity is fully in use."),
            { code: 'PAID_PROVIDER_CAPACITY_UNAVAILABLE' },
          );
        },
      }),
      (error: unknown) => {
        const value = error as { code?: unknown; message?: unknown };
        assert.equal(value.code, 'CAPABILITY_TEMPORARILY_UNAVAILABLE');
        assert.match(String(value.message), /capacity/i);
        return true;
      },
    );

    assert.deepEqual(calls, ['deepseek_v4_1_flash_1017']);
  });

  it('opens a circuit after repeated failures and recovers after the window', () => {
    recordModelExecution('glm_5_3', { ok: false, latencyMs: 10, error: new Error('timeout') }, 1);
    recordModelExecution('glm_5_3', { ok: false, latencyMs: 10, error: new Error('timeout') }, 2);
    const opened = recordModelExecution('glm_5_3', { ok: false, latencyMs: 10, error: new Error('timeout') }, 3);
    assert.equal(opened.status, 'circuit_open');
    const recovered = getModelRuntimeHealth(
      'glm_5_3',
      new Date(opened.circuitOpenUntil || 0).getTime() + 1,
    );
    assert.equal(recovered.status, 'degraded');
  });

  it('tracks execution and validation history without prompt or secret content', () => {
    recordModelExecution('kimi_k3', { ok: true, latencyMs: 120 });
    recordModelValidation('kimi_k3', true);
    const value = getModelRuntimeHealth('kimi_k3');
    assert.equal(value.status, 'healthy');
    assert.equal(value.averageLatencyMs, 120);
    assert.equal(value.validationSuccessRate, 1);
    assert.equal('prompt' in value, false);
  });

  it('never retries or substitutes another model after a possibly charged rate-limit failure', async () => {
    const calls: string[] = [];
    await assert.rejects(executeWithProviderFallback({routes:['deepseek_v4_1_flash_1017','claude_sonnet_5_5'],maximumAttemptsPerRoute:3,
      execute:async model=>{calls.push(model);throw Object.assign(new Error('rate limit'),{status:429});}}),{code:'PROVIDER_UNAVAILABLE'});
    assert.deepEqual(calls,['deepseek_v4_1_flash_1017']);
  });

  it('does not duplicate health events when the provider transport records them', async () => {
    const result = await executeWithProviderFallback({
      routes: ['deepseek_v4_1_flash_1017'],
      maximumAttemptsPerRoute: 1,
      recordHealth: false,
      execute: async (model) => {
        recordModelExecution(model, { ok: false, latencyMs: 7, error: new Error('request timed out') });
        throw new Error('request timed out');
      },
    }).catch(() => null);

    assert.equal(result, null);
    const health = getModelRuntimeHealth('deepseek_v4_1_flash_1017');
    assert.equal(health.failures, 1);
    assert.equal(health.consecutiveFailures, 1);
    assert.equal(health.status, 'degraded');
  });

  it('does not retry authentication, invalid model, invalid request, or context failures', async () => {
    for (const error of [
      Object.assign(new Error('invalid API key'), { status: 401 }),
      new Error('model not found'), new Error('malformed invalid request'), new Error('maximum context length exceeded'),
    ]) {
      resetModelRuntimeHealth();
      let calls = 0;
      await assert.rejects(() => executeWithProviderFallback({
        routes: ['deepseek_v4_1_flash_1017'], maximumAttemptsPerRoute: 3, execute: async () => { calls += 1; throw error; },
      }));
      assert.equal(calls, 1);
    }
  });

  it('classifies timeout, opens the circuit, and reports all-provider failure safely', async () => {
    await assert.rejects(() => executeWithProviderFallback({
      routes: ['deepseek_v4_1_flash_1017'], timeoutMs: 5, maximumAttemptsPerRoute: 1,
      execute: async (_model, signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('timed out')), { once: true })),
    }), (error: unknown) => {
      const typed = error as { code?: string; message?: string; details?: { failures?: Array<{ kind?: string }> } };
      assert.equal(typed.code, 'PROVIDER_UNAVAILABLE');
      assert.match(typed.message ?? '', /route timed out/i);
      assert.deepEqual(typed.details?.failures?.map((failure) => failure.kind), ['timeout']);
      return true;
    });
    const health = getModelRuntimeHealth('deepseek_v4_1_flash_1017');
    assert.equal(health.lastFailureKind, 'timeout');
  });
});

describe('shared health', () => { it('a failure that belongs to one request never opens the shared circuit', () => {
  const stop = Object.assign(new Error('aborted'), { name: 'AbortError' });
  const credit = Object.assign(new Error('Monthly AI credit exhausted'), { code: 'OUT_OF_TOKENS' });
  const long = new Error('maximum context length exceeded');
  const bad = Object.assign(new Error('invalid request'), { status: 400 });
  for (const error of [stop, credit, long, bad]) {
    const health = recordModelExecution('glm_5_3', { ok: false, latencyMs: 10, error }, 5);
    assert.notEqual(health.status, 'circuit_open');
  }
  assert.notEqual(getModelRuntimeHealth('glm_5_3', 6).status, 'circuit_open');
});
});
