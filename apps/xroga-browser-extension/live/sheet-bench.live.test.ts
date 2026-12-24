// The scripted part proves the benchmark itself (real loop and tools, formulas, scoring). A real model runs only when ZURELAY_API_KEY is set (it costs what the
// provider charges):  npx vitest run -c vitest.live.config.mts live/sheet-bench
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createModel, resolveProfile, ScriptedModel } from '@src/llm';
import { apiKey, MODEL } from './harness';
import { runTask, SHEET_TASKS, summarise, type RunModel, type RunResult } from './sheet-bench';

const script = (...calls: Array<[string, Record<string, unknown>]>): RunModel => ({
  ref: { providerId: 'p', model: 'm' },
  chat: new ScriptedModel([...calls, ['done', { outcome: 'success', summary: 'Done.' }] as [string, Record<string, unknown>]].map(([name, input], i) => ({ toolCalls: [{ name, input, id: `c${i}` }] }))).chat(),
  profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm', overrides: { contextWindow: 200_000, maxOutput: 4_000 } }),
  reasoning: 'none',
}) as never;
const task = (id: string) => SHEET_TASKS.find(t => t.id === id)!;

describe('sheet benchmark', () => {
  it('passes a right answer through the real loop and computes its formulas', async () => {
    const r = await runTask(task('sum-by-group'), script(['write_grid', { cell: 'E1', rows: [['Region', 'Total'], ['North', '=SUMIF(A2:A5,E2,C2:C5)'], ['South', '=SUMIF(A2:A5,E3,C2:C5)']] }]));
    expect(r.trajectory.map(t => `${t.name}:${t.status}`)).toContain('type:done');
    expect(r.wrong).toEqual([]);
  });
  it('fails a wrong answer and names the cell', async () => {
    const r = await runTask(task('keep-untouched'), script(['write_grid', { cell: 'C2', rows: [[95]] }]));
    expect(r.passed).toBe(false);
    expect(r.wrong.join(' ')).toContain('C3');
  });

  it.skipIf(!apiKey())('scores the real model', async () => {
    // XROGA_BENCH_NET=1: one line per model request (request size, time to the first byte, time to the last), to tell a slow service from a heavy prompt.
    const realFetch = globalThis.fetch;
    if (process.env.XROGA_BENCH_NET) {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        if (!url.includes('zurelay')) return realFetch(input, init);
        const started = Date.now();
        const kb = Math.round(String(init?.body ?? '').length / 1024);
        if (process.env.XROGA_BENCH_BREAKDOWN) {
          try {
            const body = JSON.parse(String(init?.body ?? '{}')) as { messages?: Array<{ role: string; content: unknown }>; tools?: Array<{ function?: { name?: string } }> };
            const size = (x: unknown) => JSON.stringify(x ?? '').length;
            const sys = (body.messages ?? []).filter(m => m.role === 'system').reduce((n, m) => n + size(m.content), 0);
            const rest = (body.messages ?? []).filter(m => m.role !== 'system').reduce((n, m) => n + size(m.content), 0);
            const tools = (body.tools ?? []).map(x => ({ n: x.function?.name ?? '?', c: size(x) })).sort((p, q) => q.c - p.c);
            const sysText = JSON.stringify((body.messages ?? []).filter(m => m.role === 'system').map(m => m.content)); const toolText = JSON.stringify(body.tools ?? []); const h = (x: string) => { let n = 0; for (let i = 0; i < x.length; i++) n = (n * 31 + x.charCodeAt(i)) | 0; return (n >>> 0).toString(16); };
            process.stdout.write(`  [hash] system ${h(sysText)} tools ${h(toolText)}\n`);
            process.stdout.write(`  [parts] system ${Math.round(sys / 1024)} KB, conversation ${Math.round(rest / 1024)} KB, tools ${tools.length} = ${Math.round(tools.reduce((n, x) => n + x.c, 0) / 1024)} KB; biggest ${tools.slice(0, 8).map(x => `${x.n} ${Math.round(x.c / 1024)}`).join(', ')}\n`);
          } catch { /* not JSON */ }
        }
        const res = await realFetch(input, init);
        const first = Date.now() - started;
        if (!res.body) return res;
        const [a, b] = res.body.tee();
        void (async () => { const r = b.getReader(); let bytes = 0; let tail = ''; const dec = new TextDecoder(); for (;;) { const x = await r.read(); if (x.done) break; bytes += x.value.length; tail = (tail + dec.decode(x.value, { stream: true })).slice(-1500); } const usage = /"prompt_tokens":(\d+)/.exec(tail)?.[1]; const hit = /"prompt_cache_hit_tokens":(\d+)/.exec(tail)?.[1] ?? /"cached_tokens":(\d+)/.exec(tail)?.[1]; process.stdout.write(`  [net] request ${kb} KB, first byte ${first} ms, done ${Date.now() - started} ms, answer ${Math.round(bytes / 1024)} KB, prompt tokens ${usage ?? '?'}, cached ${hit ?? '?'}\n`); })();
        return new Response(a, { status: res.status, headers: res.headers });
      }) as typeof fetch;
    }
    const effort = (process.env.XROGA_BENCH_EFFORT ?? 'none') as 'none';
    const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 2048 });
    const profile = resolveProfile({ kind: 'openai-compatible', modelName: MODEL, overrides: { contextWindow: 32_000, maxOutput: 2_048 } });
    const results: RunResult[] = [];
    const only = process.env.XROGA_BENCH_TASKS?.split(',');
    mkdirSync('live/results', { recursive: true });
    for (const t of SHEET_TASKS.filter(x => !only || only.includes(x.id))) {
      const r = await runTask(t, { ref: { providerId: 'live', model: MODEL }, chat, profile, reasoning: effort } as never)
        .catch((e: unknown): RunResult => ({ id: t.id, passed: false, wrong: [`the run crashed: ${String(e).slice(0, 200)}`], turns: 0, toolErrors: 0, ms: 0, end: 'crashed', trajectory: [] }));
      results.push(r);
      writeFileSync('live/results/sheet-bench.json', JSON.stringify({ model: MODEL, effort, at: new Date().toISOString(), results }, null, 1));
      process.stdout.write(`\n${summarise([r]).split('\n')[1]} [${r.end.slice(0, 120)}]\n`);
    }
    process.stdout.write(`\n${summarise(results)}\n`);
  });
});
