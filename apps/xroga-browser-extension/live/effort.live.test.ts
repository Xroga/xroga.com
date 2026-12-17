// Does the reasoning setting change a turn's latency on DeepSeek V4.1 Flash 1017 through Zurelay? Interleaved, real model.
import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createModel, streamTurn, resolveProfile } from '@src/llm';
import { wireEffort } from '@src/llm/profiles';
import { apiKey, MODEL } from './harness';
const ROUNDS = Number(process.env.LIVE_ROUNDS ?? 4);
it.skipIf(!apiKey())('effort latency', async () => {
  const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 2048 });
  const profile = resolveProfile({ kind: 'openai-compatible', modelName: MODEL, overrides: { contextWindow: 32_000, maxOutput: 2_048 } });
  const wire = Object.fromEntries((['none', 'low', 'high'] as const).map(e => [e, wireEffort(profile, e)]));
  const variants: Record<string, string | undefined> = { unset: undefined, none: wire.none as string | undefined, low: wire.low as string | undefined, high: wire.high as string | undefined };
  const task = 'A shop lists a kettle at 49.90, a toaster at 31.50 and a blender at 72.00. Which two together cost closest to 100, and what is their total? Answer in one sentence.';
  const out: Record<string, { ms: number[]; reasoningChars: number[]; textChars: number[] }> = {};
  for (const k of Object.keys(variants)) out[k] = { ms: [], reasoningChars: [], textChars: [] };
  for (let r = 0; r < ROUNDS; r++) for (const [name, eff] of Object.entries(variants)) {
    const t0 = Date.now();
    const res = await streamTurn({ chat, system: 'You are a browser agent. Answer briefly.', messages: [{ role: 'user', content: [{ type: 'text', text: task }] }] as never, maxOutputTokens: 2048, reasoning: eff as never, signal: AbortSignal.timeout(120_000) });
    out[name]!.ms.push(Date.now() - t0);
    out[name]!.textChars.push((res as { text?: string }).text?.length ?? 0);
    out[name]!.reasoningChars.push(JSON.stringify((res as { reasoning?: unknown }).reasoning ?? '').length);
  }
  writeFileSync('live/results/effort.json', JSON.stringify({ wire, out }, null, 1));
  expect(true).toBe(true);
}, 900_000);
