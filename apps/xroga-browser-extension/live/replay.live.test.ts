// Replays a production-sized browser turn straight at the provider, to split provider time from the server's own overhead.
import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { agentSystemPrompt } from '@src/agent/prompt';
import { startingTools } from '@src/agent/tool-selection';
import { toolsForRun } from '@src/agent/tools';
import { apiKey, MODEL } from './harness';
it.skipIf(!apiKey())('replay', async () => {
  const full = toolsForRun({ pointAt: true, vision: true, localScreenshots: true, agentTools: [] });
  const { tools } = startingTools(full, 'Find the cheapest kettle and add it to the basket');
  const system = agentSystemPrompt({ tools: tools.map(t => t.name) });
  const page = Array.from({ length: 220 }, (_, i) => `[a${i}] link "Product ${i} kettle ${(i * 7) % 90 + 10}.${i % 100} EUR" in list item ${i}`).join('\n');
  const body = (n: number, variant: string) => ({
    model: MODEL, stream: false, max_tokens: 2048,
    thinking: { type: 'disabled' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: `Find the cheapest kettle and add it to the basket. (${variant})` },
      { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'c1', content: page.slice(0, n) }],
    tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
  });
  const rows: Array<{ size: number; hdr: number; total: number; inTok: number; cached: number; out: number }> = [];
  for (const size of [1000, 14000, 14000, 14000, 14000, 30000]) {
    const b = JSON.stringify(body(size, size === 30000 ? 'x' : 'same'));
    const t0 = performance.now();
    const res = await fetch('https://api.zurelay.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey()}` }, body: b, signal: AbortSignal.timeout(120_000) });
    const hdr = performance.now() - t0;
    const j = await res.json() as { usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } };
    rows.push({ size, hdr: Math.round(hdr), total: Math.round(performance.now() - t0), inTok: j.usage?.prompt_tokens ?? 0, cached: j.usage?.prompt_tokens_details?.cached_tokens ?? 0, out: j.usage?.completion_tokens ?? 0 });
  }
  writeFileSync('live/results/replay.json', JSON.stringify(rows, null, 1));
  expect(rows.length).toBe(6);
}, 600_000);
