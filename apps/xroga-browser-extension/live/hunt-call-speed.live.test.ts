// One full find_opportunities call as a hunt makes it: every source, real buyer-intent judging. Real model and network.
import { it, expect } from 'vitest';
import { createModel, resolveProfile } from '@src/llm';
import { findOpportunities, resetOpportunityCache } from '@src/agent/opportunities';
import { judgeIntent } from '@src/agent/intent-judge';
import { apiKey, MODEL } from './harness';

it.skipIf(!apiKey())('one judged search', async () => {
  const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 4096 });
  const model = { ref: { providerId: 'z', model: MODEL }, chat, profile: resolveProfile({ kind: 'openai-compatible', modelName: MODEL }), reasoning: 'none' } as never;
  const times: number[] = [];
  for (let r = 0; r < Number(process.env.ROUNDS ?? 3); r++) {
    resetOpportunityCache();
    const t0 = Date.now();
    const out = await findOpportunities(
      { queries: ['need a website', 'looking for web developer', 'need seo help'], offer: 'Web development and digital marketing agency: websites, SEO, Google Ads, social media.', perSource: 100, brief: true },
      { signal: AbortSignal.timeout(300_000), wrap: t => t, fetch: (u, i) => fetch(u, i), judge: (offer, posts) => judgeIntent(model, offer, posts) },
    );
    times.push(Date.now() - t0);
    console.log('CALL', times.at(-1), 'ms ·', out.text.split('\n').slice(0, 3).join(' | ').slice(0, 300));
  }
  expect(times.length).toBeGreaterThan(0);
}, 1_200_000);
