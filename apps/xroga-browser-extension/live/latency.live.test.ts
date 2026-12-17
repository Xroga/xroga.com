// Where does a turn's time go? The same simple question, sent with a tiny or our full system prompt, with no tools or our 26 tools. Real model.
import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createModel, streamTurn } from '@src/llm';
import { agentSystemPrompt } from '@src/agent/prompt';
import { startingTools } from '@src/agent/tool-selection';
import { toolsForRun } from '@src/agent/tools';
import { BATCH_TOOL } from '@src/agent/batch-plan';
import { SCRIPT_CONSOLE_TOOL } from '@src/agent/command-surface-adapter';
import { FIND_SKILL_TOOL, READ_SKILL_TOOL } from '@src/agent/skill-catalog';
import { MENU_PATH_TOOL } from '@src/agent/menu-path';
import { DELEGATE_TOOL } from '@src/agent/subagents';
import { CONFIRM_DOWNLOAD_TOOL } from '@src/agent/confirm-download';
import { SITE_ACTION_TOOL } from '@src/agent/site-actions';
import { PLAN_TOOL } from '@src/agent/task-plan';
import { HTTP_GET_TOOL } from '@src/xroga/plugins';
import { apiKey, MODEL } from './harness';

const ROUNDS = Number(process.env.LIVE_ROUNDS ?? 5);
it.skipIf(!apiKey())('latency by payload', async () => {
  const chat = createModel({ kind: 'openai-compatible', baseUrl: 'https://api.zurelay.com/v1', modelName: MODEL, apiKey: apiKey()!, maxOutputTokens: 512 });
  const full = toolsForRun({ pointAt: true, vision: true, localScreenshots: true, agentTools: [DELEGATE_TOOL, BATCH_TOOL, SCRIPT_CONSOLE_TOOL, MENU_PATH_TOOL, FIND_SKILL_TOOL, READ_SKILL_TOOL, CONFIRM_DOWNLOAD_TOOL, HTTP_GET_TOOL, SITE_ACTION_TOOL, PLAN_TOOL] });
  const { tools } = startingTools(full, 'What is the capital of Australia?');
  const defs = Object.fromEntries(tools.map(t => [t.name, { description: t.description, parameters: t.parameters }]));
  const tiny = { done: { description: 'Finish with the answer.', parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } } };
  const bigSystem = agentSystemPrompt({ tools: tools.map(t => t.name) });
  const variants: Record<string, { system: string; tools?: Record<string, never> | typeof defs | typeof tiny }> = {
    'tiny-system+tiny-tool': { system: 'You are a browser agent. Answer briefly, then call done.', tools: tiny },
    'tiny-system+26-tools': { system: 'You are a browser agent. Answer briefly, then call done.', tools: defs },
    'full-system+tiny-tool': { system: bigSystem, tools: tiny },
    'full-system+26-tools': { system: bigSystem, tools: defs },
  };
  const times: Record<string, number[]> = Object.fromEntries(Object.keys(variants).map(k => [k, []]));
  const firsts: Record<string, number[]> = Object.fromEntries(Object.keys(variants).map(k => [k, []]));
  for (let r = 0; r < ROUNDS; r++) {
    for (const [name, v] of Object.entries(variants)) {
      const t0 = Date.now();
      let first = 0;
      await streamTurn({
        chat, system: v.system, tools: v.tools as never, maxOutputTokens: 512, reasoning: undefined,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'What is the capital of Australia?' }] }] as never,
        onActivity: () => { if (!first) first = Date.now() - t0; },
        signal: AbortSignal.timeout(120_000),
      });
      times[name]!.push(Date.now() - t0); firsts[name]!.push(first);
    }
  }
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
  const out = Object.fromEntries(Object.keys(variants).map(k => [k, { totalMs: times[k], firstMs: firsts[k], medianTotal: med(times[k]!), medianFirst: med(firsts[k]!), chars: variants[k]!.system.length + JSON.stringify(variants[k]!.tools ?? {}).length }]));
  writeFileSync('live/results/latency.json', JSON.stringify(out, null, 1));
  expect(Object.keys(out).length).toBe(4);
}, 900_000);
