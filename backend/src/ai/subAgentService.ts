/**
 * Runs a user's goal as a parent agent that plans sub-agents, runs them together, and joins their results.
 * Built on `subAgents.ts` (the task graph). Every model call is reserved against the caller's own account.
 */
import { chatCompletion, estimateMessageTokens, type ChatMessage } from './openaiCompat.js';
import { withTenantModelReservation, type BoundModelDispatch, type TenantModelScope } from './tenantModelDispatch.js';
import { SubAgentRun, type RunControl, type SubAgentExecutor, type SubAgentSpec } from './subAgents.js';
import { randomUUID } from 'node:crypto';
import { providerSignals } from './providerPacing.js';
import type { CheckpointStore } from './taskGraphRunner.js';
import type { TaskGraphSnapshot } from './taskGraph.js';
import { getTenantSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { chatPresentationSystem } from './prompts.js';
import { gatherResearch, type ResearchSource } from './research.js';
import { isTerminalModelFailure, isTerminalModelFailure as isTerminal } from './providerRuntime.js';
import { SHORT_CALL_STALL_MS, stallRace } from '../workers/stallRace.js';
import type { TenantContext } from '../security/tenantContext.js';

/**
 * The database answers a beat with one row when the run exists and none when it does not exist yet (the first checkpoint
 * is written after the first beat). Only an existing row with held=false means another worker owns the run.
 */
export function interpretBeat(data: unknown): { held: boolean; generation: number } {
  const row = (Array.isArray(data) ? data[0] : data) as { held?: boolean; cancel_generation?: number } | null | undefined;
  if (!row) return { held: true, generation: 0 };
  return { held: row.held === true, generation: Number(row.cancel_generation ?? 0) };
}

/** Saves the graph in `sub_agent_runs`. Every read and write is bound to the run's owner and, once a worker holds the run, to that worker. */
export class DbCheckpointStore implements CheckpointStore {
  constructor(private readonly context: TenantContext, readonly workerId: string = randomUUID()) {}

  async save(snapshot: TaskGraphSnapshot): Promise<void> {
    const db = getTenantSupabaseAdmin(this.context);
    const row = { revision: snapshot.revision, snapshot, updated_at: new Date().toISOString() };
    const updated = await db.from('sub_agent_runs').update(row).eq('run_id', snapshot.runId).eq('tenant_id', this.context.tenantId).eq('user_id', this.context.userId)
      .or(`worker_id.is.null,worker_id.eq.${this.workerId}`).select('run_id');
    if (updated.error) throw new Error('Sub-agent run could not be saved.');
    if (updated.data?.length) return;
    const exists = await db.from('sub_agent_runs').select('run_id').eq('run_id', snapshot.runId).eq('tenant_id', this.context.tenantId).eq('user_id', this.context.userId).maybeSingle();
    if (exists.data) throw Object.assign(new Error('Another worker holds this run.'), { code: 'RUN_FENCED' });
    const inserted = await db.from('sub_agent_runs').insert({ run_id: snapshot.runId, tenant_id: this.context.tenantId, user_id: this.context.userId, ...row });
    if (inserted.error) throw new Error('Sub-agent run could not be saved.');
  }

  async load(runId: string): Promise<TaskGraphSnapshot | null> {
    return (await this.read(runId))?.snapshot ?? null;
  }

  /** The snapshot with the control columns, for the status route. */
  async read(runId: string): Promise<{ snapshot: TaskGraphSnapshot; cancelGeneration: number; cancelAck: number; waitState: string | null; waitUntil: string | null; heartbeatAt: string | null } | null> {
    const db = getTenantSupabaseAdmin(this.context);
    const found = await db.from('sub_agent_runs').select('snapshot,cancel_generation,cancel_ack_generation,wait_state,wait_until,heartbeat_at,worker_id').eq('run_id', runId).eq('tenant_id', this.context.tenantId).eq('user_id', this.context.userId).maybeSingle();
    if (found.error) throw new Error('Sub-agent run could not be read.');
    if (!found.data) return null;
    const d = found.data as Record<string, unknown>;
    return { snapshot: d.snapshot as TaskGraphSnapshot, cancelGeneration: Number(d.cancel_generation ?? 0), cancelAck: Number(d.cancel_ack_generation ?? 0), waitState: (d.wait_state as string | null) ?? null, waitUntil: (d.wait_until as string | null) ?? null, heartbeatAt: (d.heartbeat_at as string | null) ?? null };
  }

  /** Raises the cancellation epoch in the database. Every instance working the run sees it on its next beat. */
  async requestCancel(runId: string, reason: string): Promise<number | null> {
    const result = await getTenantSupabaseAdmin(this.context).rpc('sub_agent_request_cancel', { p_run: runId, p_tenant: this.context.tenantId, p_user: this.context.userId, p_reason: reason });
    if (result.error) throw new Error('Cancel could not be recorded.');
    return typeof result.data === 'number' ? result.data : null;
  }

  control(runId: string, providerWait?: RunControl['providerWait'], intervalMs?: number): RunControl {
    const db = () => getTenantSupabaseAdmin(this.context);
    const ids = { p_run: runId, p_tenant: this.context.tenantId, p_user: this.context.userId, p_worker: this.workerId };
    return {
      intervalMs, providerWait,
      beat: async wait => {
        const r = await db().rpc('sub_agent_beat', { ...ids, p_stale_seconds: 20, p_wait_state: wait?.state ?? null, p_wait_until: wait ? new Date(wait.until).toISOString() : null });
        if (r.error) throw new Error('beat failed');
        return interpretBeat(r.data);
      },
      ack: async generation => { await db().rpc('sub_agent_ack_cancel', { ...ids, p_generation: generation }); },
      release: async () => { await db().rpc('sub_agent_release', ids); },
    };
  }
}

// A part is written in full however long it needs; the reservation is settled from what was really used.
const MAX_OUT = 32_000;
export async function ask(scope: TenantModelScope, system: string, user: string, json: boolean, signal?: AbortSignal, short = false): Promise<string> {
  const messages: ChatMessage[] = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const once = async (raced?: AbortSignal) => (await withTenantModelReservation({
    scope, modelId: 'deepseek_v4_1_flash_1017', payload: { messages }, ...(short ? { raced } : {}),
    estimatedInputTokens: estimateMessageTokens(messages), maximumOutputTokens: MAX_OUT, purpose: 'complexity',
    execute: (dispatch: BoundModelDispatch) => chatCompletion('deepseek_v4_1_flash_1017', dispatch.payload.messages as ChatMessage[], {
      maxTokens: MAX_OUT, temperature: 0.3, json, signal: raced, credentialOverride: dispatch.credentialOverride, beforeDispatch: dispatch.beforeDispatch,
    }),
  })).text;
  // A short decision that is held is asked once more; a long piece of writing is only slow, so it is left to finish.
  return short ? stallRace((_copy, raced) => once(raced), signal ?? new AbortController().signal, SHORT_CALL_STALL_MS, isTerminalModelFailure) : once(signal);
}

const PLAN_SYSTEM = 'You split a goal into independent parts that separate agents can work on at the same time. Reply with JSON only: {"tasks":[{"id":"short-id","title":"what it covers","prompt":"a complete instruction an agent can follow without seeing anything else","dependsOn":["ids of tasks whose results it needs"]}]}. Use as many tasks as the goal truly needs, and only add dependsOn where one part needs another part\'s result. When a part needs current or checkable facts (prices, news, people, products, places, figures, anything that changes), add "search":["one to four web searches that find them"] to that part; leave it out for a part that only reasons or writes from what it is given.';

/** Turns the planner's JSON into specs with safe, unique ids. Anything unusable is dropped; nothing usable means no plan. */
export function parsePlan(text: string): SubAgentSpec[] {
  let value: unknown;
  try { value = JSON.parse(text); } catch { const start = text.indexOf('{'), end = text.lastIndexOf('}'); try { value = JSON.parse(text.slice(start, end + 1)); } catch { return []; } }
  const raw = (value as { tasks?: unknown })?.tasks;
  if (!Array.isArray(raw)) return [];
  const idOf = new Map<string, string>();
  const clean = raw.filter((item): item is { id: unknown; title?: unknown; prompt?: unknown; dependsOn?: unknown; search?: unknown } => !!item && typeof item === 'object');
  clean.forEach((item, index) => { if (typeof item.id === 'string' && !idOf.has(item.id)) idOf.set(item.id, `sa${index + 1}-${item.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || 'task'}`); });
  const specs: SubAgentSpec[] = [];
  const used = new Set<string>();
  for (const item of clean) {
    if (typeof item.id !== 'string' || typeof item.prompt !== 'string' || !item.prompt.trim()) continue;
    const id = idOf.get(item.id)!;
    if (used.has(id)) continue;
    used.add(id);
    const dependsOn = (Array.isArray(item.dependsOn) ? item.dependsOn : []).map(dep => typeof dep === 'string' ? idOf.get(dep) : undefined).filter((dep): dep is string => !!dep && dep !== id);
    const search = (Array.isArray(item.search) ? item.search : []).filter((query): query is string => typeof query === 'string' && !!query.trim()).map(query => query.trim().slice(0, 300)).slice(0, 6);
    specs.push({ id, title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 120) : item.id, prompt: item.prompt.trim(), dependsOn, ...(search.length ? { search } : {}) });
  }
  return specs;
}

export function modelExecutor(scope: TenantModelScope, goal: string): SubAgentExecutor {
  return async ctx => {
    if (ctx.task.id === 'root') {
      const specs = parsePlan(await ask(scope, PLAN_SYSTEM, goal, true, ctx.signal, true));
      if (!specs.length) return { state: 'failed', detail: 'The goal could not be split into parts.' };
      await ctx.spawn(specs, { id: 'join', title: 'Combine the results', prompt: `Combine the results into one answer to: ${goal}` });
      return { state: 'succeeded', evidence: [{ kind: 'result', detail: `Planned ${specs.length} parts.` }] };
    }
    if (ctx.task.id === 'join') {
      const parts = Object.entries(ctx.inputs).filter(([id]) => id !== 'root').map(([id, text]) => `### ${id}\n${text}`).join('\n\n');
      // The combined answer is presented like every Xroga answer, so it reads the same here as in chat.
      const text = await ask(scope, `You combine the results of several agents into one clear, complete answer for the person who asked. Keep every useful fact, figure and step from the results. Do not mention the agents.\n\n${chatPresentationSystem(goal)}`, `Goal: ${goal}\n\nResults:\n${parts}`, false, ctx.signal);
      return { state: 'succeeded', evidence: [{ kind: 'result', detail: text }] };
    }
    const earlier = Object.entries(ctx.inputs).map(([id, text]) => `### ${id}\n${text}`).join('\n\n');
    // A part that needs current facts searches first, all its searches at once, and writes from what was found.
    const found = ctx.task.search?.length ? await searchesFor(ctx.task.search, scope) : '';
    const asked = [ctx.task.prompt ?? ctx.task.title, earlier ? `Results you may use:\n${earlier}` : '', found].filter(Boolean).join('\n\n');
    const text = await ask(scope, `You are one of several agents working on a larger goal: ${goal}\nDo only your part, fully and accurately.${found ? ' Base current facts on the search results given, keep the link of each fact you use next to it as a markdown link, and say plainly what the results did not show. Never invent a figure or a link.' : ''}`, asked, false, ctx.signal);
    return { state: 'succeeded', evidence: [{ kind: 'result', detail: text }] };
  };
}

/** The searches of one part, run together; what came back is written out with its links for the part to use. */
export async function searchesFor(queries: readonly string[], scope: TenantModelScope, search: typeof gatherResearch = gatherResearch): Promise<string> {
  const results = await Promise.allSettled(queries.map(query => search(query, scope.userId, scope)));
  const seen = new Set<string>();
  const sources: ResearchSource[] = [];
  for (const result of results) {
    if (result.status === 'rejected') { if (isTerminal(result.reason)) throw result.reason; continue; }
    for (const source of result.value.sources) if (!seen.has(source.url)) { seen.add(source.url); sources.push(source); }
  }
  if (!sources.length) return `Live web search for this part found nothing usable (${queries.join('; ')}). Say so in one line and give what you know, with when it was last true.`;
  return `Live web search results (${queries.join('; ')}):\n` + sources.slice(0, 24).map((source, at) => `${at + 1}. [${source.title}](${source.url})\n${source.snippet.slice(0, 1_200)}`).join('\n\n');
}

/** Runs of this process that can still be cancelled while they work. */
export const activeSubAgentRuns = new Map<string, SubAgentRun>();

/** A provider wait is reported only while the provider's own signal is holding calls back. */
export const providerWaitNow = (): { state: string; until: number } | null =>
  providerSignals.cooldownUntil > Date.now() ? { state: 'waiting_for_provider', until: providerSignals.cooldownUntil } : null;

export function createSubAgentRun(runId: string, context: TenantContext, scope: TenantModelScope, goal: string, signal?: AbortSignal): SubAgentRun {
  const store = new DbCheckpointStore(context);
  return SubAgentRun.create(runId, { id: 'root', title: 'Plan the work', prompt: goal }, { store, execute: modelExecutor(scope, goal), signal, control: store.control(runId, providerWaitNow) });
}

export interface RunMeta { cancelGeneration: number; cancelAck: number; waitState: string | null; waitUntil: string | null }

export function summarize(snapshot: TaskGraphSnapshot, meta?: RunMeta) {
  const join = snapshot.tasks.find(task => task.id === 'join');
  const answer = join?.state === 'succeeded' ? join.evidence.filter(item => item.kind === 'result').map(item => item.detail).join('\n') : undefined;
  const running = snapshot.tasks.some(task => task.state === 'running');
  const cancelling = !!meta && meta.cancelGeneration > meta.cancelAck;
  const cancelled = !!meta && meta.cancelGeneration > 0 && !cancelling && !running && !answer;
  return {
    runId: snapshot.runId, revision: snapshot.revision,
    status: cancelling ? 'cancellation_requested' : cancelled ? 'cancelled' : running ? (meta?.waitState ?? 'running') : answer ? 'succeeded' : snapshot.tasks.some(task => task.state === 'pending') ? 'incomplete' : 'failed',
    waitUntil: meta?.waitState ? meta.waitUntil : undefined,
    answer,
    tasks: snapshot.tasks.map(task => ({ id: task.id, title: task.title, parentId: task.parentId, dependsOn: task.dependsOn, state: task.state, attempts: task.attempts, detail: task.detail })),
  };
}
