/**
 * Runs a user's goal as a parent agent that plans sub-agents, runs them together, and joins their results.
 * Built on `subAgents.ts` (the task graph). Every model call is reserved against the caller's own account.
 */
import { chatCompletion, estimateMessageTokens, type ChatMessage } from './openaiCompat.js';
import { withTenantModelReservation, type BoundModelDispatch, type TenantModelScope } from './tenantModelDispatch.js';
import { SubAgentRun, type SubAgentExecutor, type SubAgentSpec } from './subAgents.js';
import type { CheckpointStore } from './taskGraphRunner.js';
import type { TaskGraphSnapshot } from './taskGraph.js';
import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import type { TenantContext } from '../security/tenantContext.js';

/** Saves the graph in `sub_agent_runs`. Every read and write is bound to the run's owner. */
export class DbCheckpointStore implements CheckpointStore {
  constructor(private readonly context: TenantContext) {}

  async save(snapshot: TaskGraphSnapshot): Promise<void> {
    const db = getTenantSupabaseAdmin(this.context);
    const row = { revision: snapshot.revision, snapshot, updated_at: new Date().toISOString() };
    const updated = await db.from('sub_agent_runs').update(row).eq('run_id', snapshot.runId).eq('tenant_id', this.context.tenantId).eq('user_id', this.context.userId).select('run_id');
    if (updated.error) throw new Error('Sub-agent run could not be saved.');
    if (updated.data?.length) return;
    const inserted = await db.from('sub_agent_runs').insert({ run_id: snapshot.runId, tenant_id: this.context.tenantId, user_id: this.context.userId, ...row });
    if (inserted.error) throw new Error('Sub-agent run could not be saved.');
  }

  async load(runId: string): Promise<TaskGraphSnapshot | null> {
    const db = getTenantSupabaseAdmin(this.context);
    const found = await db.from('sub_agent_runs').select('snapshot').eq('run_id', runId).eq('tenant_id', this.context.tenantId).eq('user_id', this.context.userId).maybeSingle();
    if (found.error) throw new Error('Sub-agent run could not be read.');
    return (found.data?.snapshot as TaskGraphSnapshot | undefined) ?? null;
  }
}

const MAX_OUT = 4000;
async function ask(scope: TenantModelScope, system: string, user: string, json: boolean): Promise<string> {
  const messages: ChatMessage[] = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const execute = (dispatch: BoundModelDispatch) => chatCompletion('deepseek_v4_1_flash_1017', dispatch.payload.messages as ChatMessage[], {
    maxTokens: MAX_OUT, temperature: 0.3, json, credentialOverride: dispatch.credentialOverride, beforeDispatch: dispatch.beforeDispatch,
  });
  const result = await withTenantModelReservation({
    scope, modelId: 'deepseek_v4_1_flash_1017', payload: { messages },
    estimatedInputTokens: estimateMessageTokens(messages), maximumOutputTokens: MAX_OUT, purpose: 'complexity', execute,
  });
  return result.text;
}

const PLAN_SYSTEM = 'You split a goal into independent parts that separate agents can work on at the same time. Reply with JSON only: {"tasks":[{"id":"short-id","title":"what it covers","prompt":"a complete instruction an agent can follow without seeing anything else","dependsOn":["ids of tasks whose results it needs"]}]}. Use as many tasks as the goal truly needs, and only add dependsOn where one part needs another part\'s result.';

/** Turns the planner's JSON into specs with safe, unique ids. Anything unusable is dropped; nothing usable means no plan. */
export function parsePlan(text: string): SubAgentSpec[] {
  let value: unknown;
  try { value = JSON.parse(text); } catch { const start = text.indexOf('{'), end = text.lastIndexOf('}'); try { value = JSON.parse(text.slice(start, end + 1)); } catch { return []; } }
  const raw = (value as { tasks?: unknown })?.tasks;
  if (!Array.isArray(raw)) return [];
  const idOf = new Map<string, string>();
  const clean = raw.filter((item): item is { id: unknown; title?: unknown; prompt?: unknown; dependsOn?: unknown } => !!item && typeof item === 'object');
  clean.forEach((item, index) => { if (typeof item.id === 'string' && !idOf.has(item.id)) idOf.set(item.id, `sa${index + 1}-${item.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || 'task'}`); });
  const specs: SubAgentSpec[] = [];
  const used = new Set<string>();
  for (const item of clean) {
    if (typeof item.id !== 'string' || typeof item.prompt !== 'string' || !item.prompt.trim()) continue;
    const id = idOf.get(item.id)!;
    if (used.has(id)) continue;
    used.add(id);
    const dependsOn = (Array.isArray(item.dependsOn) ? item.dependsOn : []).map(dep => typeof dep === 'string' ? idOf.get(dep) : undefined).filter((dep): dep is string => !!dep && dep !== id);
    specs.push({ id, title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 120) : item.id, prompt: item.prompt.trim(), dependsOn });
  }
  return specs;
}

export function modelExecutor(scope: TenantModelScope, goal: string): SubAgentExecutor {
  return async ctx => {
    if (ctx.task.id === 'root') {
      const specs = parsePlan(await ask(scope, PLAN_SYSTEM, goal, true));
      if (!specs.length) return { state: 'failed', detail: 'The goal could not be split into parts.' };
      await ctx.spawn(specs, { id: 'join', title: 'Combine the results', prompt: `Combine the results into one answer to: ${goal}` });
      return { state: 'succeeded', evidence: [{ kind: 'result', detail: `Planned ${specs.length} parts.` }] };
    }
    if (ctx.task.id === 'join') {
      const parts = Object.entries(ctx.inputs).filter(([id]) => id !== 'root').map(([id, text]) => `### ${id}\n${text}`).join('\n\n');
      const text = await ask(scope, 'You combine the results of several agents into one clear, complete answer for the person who asked. Do not mention the agents.', `Goal: ${goal}\n\nResults:\n${parts}`, false);
      return { state: 'succeeded', evidence: [{ kind: 'result', detail: text }] };
    }
    const earlier = Object.entries(ctx.inputs).map(([id, text]) => `### ${id}\n${text}`).join('\n\n');
    const text = await ask(scope, `You are one of several agents working on a larger goal: ${goal}\nDo only your part, fully and accurately.`, earlier ? `${ctx.task.prompt}\n\nResults you may use:\n${earlier}` : ctx.task.prompt ?? ctx.task.title, false);
    return { state: 'succeeded', evidence: [{ kind: 'result', detail: text }] };
  };
}

/** Runs of this process that can still be cancelled while they work. */
export const activeSubAgentRuns = new Map<string, SubAgentRun>();

export function createSubAgentRun(runId: string, context: TenantContext, scope: TenantModelScope, goal: string, signal?: AbortSignal): SubAgentRun {
  return SubAgentRun.create(runId, { id: 'root', title: 'Plan the work', prompt: goal }, { store: new DbCheckpointStore(context), execute: modelExecutor(scope, goal), signal });
}

export function summarize(snapshot: TaskGraphSnapshot) {
  const join = snapshot.tasks.find(task => task.id === 'join');
  const answer = join?.state === 'succeeded' ? join.evidence.filter(item => item.kind === 'result').map(item => item.detail).join('\n') : undefined;
  return {
    runId: snapshot.runId, revision: snapshot.revision,
    status: snapshot.tasks.some(task => task.state === 'running') ? 'running' : answer ? 'succeeded' : snapshot.tasks.some(task => task.state === 'pending') ? 'incomplete' : 'failed',
    answer,
    tasks: snapshot.tasks.map(task => ({ id: task.id, title: task.title, parentId: task.parentId, dependsOn: task.dependsOn, state: task.state, attempts: task.attempts, detail: task.detail })),
  };
}
