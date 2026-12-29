// How long buyer-intent judging takes for one search's posts, by batch size and calls at once. Real model.
import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createModel, resolveProfile } from '@src/llm';
import { judgeIntent, type PostForJudge } from '@src/agent/intent-judge';
import { apiKey, MODEL } from './harness';

const KINDS = [
  'We need someone to rebuild our bakery website before January, budget 2k. DM me.',
  'I offer WordPress development, 10 years of experience, hire me.',
  'Anyone recommend a good Google Ads agency for a dental practice in Leeds?',
  'Our current SEO agency has done nothing in 6 months, looking to switch.',
  'Hiring: full-time marketing manager, London office.',
  'Just launched our new coffee shop in Austin! Come visit.',
  'Thoughts on the new iPhone camera?',
  'Our Shopify checkout is broken since the update, need help asap.',
];
const posts: PostForJudge[] = Array.from({ length: 200 }, (_, i) => ({ source: ['bluesky', 'lemmy', 'hackernews', 'mastodon'][i % 4]!, title: `Post ${i}`, text: `${KINDS[i % KINDS.length]} (${i}) ${'Some more context about the business and the situation. '.repeat(3)}` }));

it.skipIf(!apiKey())('judge speed by shape', async () => {
  const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 4096 });
  const model = { ref: { providerId: 'z', model: MODEL }, chat, profile: resolveProfile({ kind: 'openai-compatible', modelName: MODEL }), reasoning: 'none' } as never;
  const offer = 'Web development and digital marketing agency: websites, SEO, Google Ads, social media.';
  const out: Record<string, { ms: number; judged: number }> = {};
  for (const [name, shape] of [['25', { batch: 25 }], ['10', { batch: 10 }]] as Array<[string, { batch: number }]>) {
    const t0 = Date.now();
    const v = await judgeIntent(model, offer, posts, AbortSignal.timeout(300_000), shape);
    out[name] = { ms: Date.now() - t0, judged: v.filter(Boolean).length };
    console.log('JUDGE', name, JSON.stringify(out[name]));
  }
  writeFileSync('live/results/judge-speed.json', JSON.stringify(out, null, 1));
  expect(Object.keys(out).length).toBeGreaterThan(0);
}, 1_200_000);
