// The count a request asks for, read by the side call, with thinking sent off and with no thinking setting sent (providers that refuse it).
import { it, expect } from 'vitest';
import { createModel, resolveProfile } from '@src/llm';
import { askedCount } from '@src/agent/task-judge';
import { apiKey, MODEL } from './harness';

const REQ = 'I need 200 fresh clients for my web development and digital marketing agency: businesses or people in the USA and UK who posted in the last 5-6 days, each with an email.';
it.skipIf(!apiKey())('asked count with and without a thinking setting', async () => {
  const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 4096 });
  const base = { ref: { providerId: 'z', model: MODEL }, chat, profile: resolveProfile({ kind: 'openai-compatible', modelName: MODEL }), reasoning: 'none' };
  const sent = await askedCount(base as never, REQ, AbortSignal.timeout(120_000));
  const dropped = await askedCount({ ...base, reasoningDropped: true } as never, REQ, AbortSignal.timeout(120_000));
  console.log('ASKED', JSON.stringify({ sent, dropped }));
  expect(sent).toBe(200);
  expect(dropped).toBe(200);
}, 300_000);
