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
