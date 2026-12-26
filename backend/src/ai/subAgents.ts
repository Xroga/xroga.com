/**
 * Sub-agent orchestration on the existing task graph (RFC: docs/xroga/rfc/sub-agents.md).
 *
 * This is an extension of `taskGraph.ts` / `taskGraphRunner.ts`, not a second orchestrator: the same
 * snapshot, states, checkpoint store, `readyTasks`, `propagateBlocked` and `recoverGraph` are used.
 * What it adds is what a parent agent needs: children added while the run is going, started the
 * moment their dependencies succeed (no fixed round size, no maximum child count), cancellation that
 * reaches a whole subtree, and a guard against a parent spawning itself forever.
 *
 * Model calls are made by the caller's `execute`, which must go through the tenant model reservation
 * as every other model call does. Nothing here reaches a provider.
 */
import {
  TaskGraphError,
  assertAcyclic,
  buildTaskGraph,
  type GraphTask,
  type TaskGraphSnapshot,
  type TaskSpec,
} from './taskGraph.js';
import {
  progressOf,
  propagateBlocked,
  readyTasks,
  recoverGraph,
  type CheckpointStore,
  type RunProgress,
  type TaskOutcome,
} from './taskGraphRunner.js';

/** A guard against runaway nesting, not a limit on how many children a parent may have. */
export const SUB_AGENT_MAX_DEPTH = 32;

export interface SubAgentSpec extends TaskSpec {
  prompt: string;
  /** Live web searches the part runs first, when it needs current facts. */
  search?: readonly string[];
}

export interface SubAgentContext {
  task: GraphTask;
  /** Aborted when this task or any ancestor is cancelled, or the whole run is. */
  signal: AbortSignal;
  /** Results of the tasks this one depends on, keyed by task id. */
  inputs: Record<string, string>;
  /**
   * Adds children of this task. Optionally adds a join task that depends on all of them, which is
   * how a parent collects their results. Returns the new ids.
   */
  spawn(children: readonly SubAgentSpec[], join?: { id: string; title: string; prompt: string }): Promise<string[]>;
}

export type SubAgentExecutor = (context: SubAgentContext) => Promise<TaskOutcome>;

const depthOf = (snapshot: TaskGraphSnapshot, task: GraphTask): number => {
  let depth = 0;
  for (let at: GraphTask | undefined = task; at?.parentId; depth += 1) {
    at = snapshot.tasks.find(candidate => candidate.id === at!.parentId);
    if (depth > SUB_AGENT_MAX_DEPTH + 1) break;
  }
  return depth;
};

const lineage = (snapshot: TaskGraphSnapshot, task: GraphTask): GraphTask[] => {
  const chain: GraphTask[] = [];
  for (let at: GraphTask | undefined = task; at && chain.length <= SUB_AGENT_MAX_DEPTH + 1; ) {
    chain.push(at);
    at = at.parentId ? snapshot.tasks.find(candidate => candidate.id === at!.parentId) : undefined;
  }
  return chain;
};

/** Adds children of `parent`. Rejects a duplicate id, an unknown dependency, a cycle, a repeat of an ancestor's own request, and over-deep nesting. */
export function addChildren(
  snapshot: TaskGraphSnapshot,
  parentId: string,
  children: readonly SubAgentSpec[],
  join?: { id: string; title: string; prompt: string },
): string[] {
  const parent = snapshot.tasks.find(task => task.id === parentId);
  if (!parent) throw new TaskGraphError('unknown_task', `No task "${parentId}" to add children to.`, parentId);
  if (depthOf(snapshot, parent) + 1 > SUB_AGENT_MAX_DEPTH) {
    throw new TaskGraphError('cycle', `Sub-agents are nested more than ${SUB_AGENT_MAX_DEPTH} deep under "${parentId}".`, parentId);
  }
  const ancestors = lineage(snapshot, parent);
  const ids = new Set(snapshot.tasks.map(task => task.id));
  const added: GraphTask[] = [];
  for (const spec of children) {
    if (ids.has(spec.id)) throw new TaskGraphError('duplicate_task_id', `Two tasks share the id "${spec.id}".`, spec.id);
    if (ancestors.some(ancestor => ancestor.prompt !== undefined && ancestor.prompt === spec.prompt)) {
      throw new TaskGraphError('cycle', `"${spec.id}" repeats the request of an agent above it, so it would spawn itself again.`, spec.id);
    }
    ids.add(spec.id);
    added.push({
      id: spec.id, title: spec.title, prompt: spec.prompt, parentId,
      dependsOn: [...(spec.dependsOn ?? [])], state: 'pending', attempts: 0, maxAttempts: spec.maxAttempts ?? 2, evidence: [],
      ...(spec.touches ? { touches: [...spec.touches] } : {}),
      ...(spec.search?.length ? { search: [...spec.search] } : {}),
    });
  }
  if (join) {
    if (ids.has(join.id)) throw new TaskGraphError('duplicate_task_id', `Two tasks share the id "${join.id}".`, join.id);
    added.push({
      id: join.id, title: join.title, prompt: join.prompt, parentId: parent.parentId ?? parentId,
      dependsOn: [parentId, ...children.map(child => child.id)], state: 'pending', attempts: 0, maxAttempts: 2, evidence: [],
      acceptsPartial: true,
    });
  }
  for (const task of added) {
    for (const dep of task.dependsOn) {
      if (!ids.has(dep)) throw new TaskGraphError('unknown_dependency', `Task "${task.id}" depends on "${dep}", which is not in the graph.`, task.id);
    }
  }
  assertAcyclic([...snapshot.tasks, ...added]);
  snapshot.tasks.push(...added);
  snapshot.revision += 1;
  return added.map(task => task.id);
}

const descendantsOf = (snapshot: TaskGraphSnapshot, rootId: string): GraphTask[] => {
  const found = new Set<string>([rootId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const task of snapshot.tasks) {
      // A task is below another when it was spawned by it or waits on it.
      if (!found.has(task.id) && ((task.parentId && found.has(task.parentId)) || task.dependsOn.some(dep => found.has(dep)))) { found.add(task.id); grew = true; }
    }
  }
  return snapshot.tasks.filter(task => found.has(task.id));
};

/**
 * What lets several server instances act as one run. The database row is the truth; a notification would only be a wake-up.
 * `beat` is called on a timer by whichever instance works the run: it keeps the claim alive, reports a provider wait, and returns
 * the cancellation epoch. `held: false` means another live worker owns the run, so this one must stop at once.
 */
export interface RunControl {
  beat(wait: { state: string; until: number } | null): Promise<{ held: boolean; generation: number }>;
  ack(generation: number): Promise<void>;
  release(): Promise<void>;
  /** Defaults to one second. */
  intervalMs?: number;
  /** Reports an active provider wait, or null. */
  providerWait?: () => { state: string; until: number } | null;
}

export interface SubAgentRunOptions {
  snapshot: TaskGraphSnapshot;
  store: CheckpointStore;
  execute: SubAgentExecutor;
  signal?: AbortSignal;
  control?: RunControl;
}

export class SubAgentRun {
  readonly snapshot: TaskGraphSnapshot;
  private readonly store: CheckpointStore;
  private readonly execute: SubAgentExecutor;
  private readonly controllers = new Map<string, AbortController>();
  private readonly inFlight = new Map<string, Promise<void>>();
  private saving: Promise<void> = Promise.resolve();
  private readonly outer?: AbortSignal;
  private readonly control?: RunControl;
  private seenGeneration = 0;
  /** True once another worker took the run: nothing more is dispatched or saved from here. */
  fenced = false;

  constructor(options: SubAgentRunOptions) {
    this.snapshot = options.snapshot;
    this.store = options.store;
    this.execute = options.execute;
    this.outer = options.signal;
    this.control = options.control;
  }

  static create(runId: string, root: SubAgentSpec, options: Omit<SubAgentRunOptions, 'snapshot'>): SubAgentRun {
    const snapshot = buildTaskGraph(runId, [root]);
    snapshot.tasks[0]!.prompt = root.prompt;
    return new SubAgentRun({ ...options, snapshot });
  }

  /** Loads a run saved earlier. A task that was running when the process died goes back to pending. */
  static async resume(runId: string, options: Omit<SubAgentRunOptions, 'snapshot'>): Promise<{ run: SubAgentRun; interrupted: string[] }> {
    const stored = await options.store.load(runId);
    if (!stored) throw new TaskGraphError('malformed_snapshot', `No persisted run "${runId}" to resume.`);
    const { snapshot, interrupted } = recoverGraph(stored);
    return { run: new SubAgentRun({ ...options, snapshot }), interrupted };
  }

  private checkpoint(): Promise<void> {
    this.saving = this.saving.then(() => this.fenced ? undefined : this.store.save(JSON.parse(JSON.stringify(this.snapshot)) as TaskGraphSnapshot));
    return this.saving;
  }

  /** Cancels a task and everything below it. Pending work is recorded as skipped; running work is aborted. */
  async cancel(taskId: string, reason = 'Cancelled.'): Promise<string[]> {
    const affected: string[] = [];
    for (const task of descendantsOf(this.snapshot, taskId)) {
      if (task.state === 'pending' || task.state === 'failed') { task.state = 'skipped'; task.detail = reason; affected.push(task.id); }
      else if (task.state === 'running') { this.controllers.get(task.id)?.abort(); affected.push(task.id); }
    }
    this.snapshot.revision += 1;
    await this.checkpoint();
    return affected;
  }

  private inputsFor(task: GraphTask): Record<string, string> {
    const inputs: Record<string, string> = {};
    for (const dep of task.dependsOn) {
      const done = this.snapshot.tasks.find(candidate => candidate.id === dep);
      const result = done?.evidence.filter(item => item.kind === 'result').map(item => item.detail).join('\n');
      if (done && result) inputs[dep] = result;
      else if (done && task.acceptsPartial) inputs[dep] = `(This part, "${done.title}", could not be finished: ${done.detail ?? 'no result'}. Say so plainly and give everything the other parts found.)`;
    }
    return inputs;
  }

  /** A combining task whose parent succeeded and whose parts have all ended, at least one of them with a result. */
  private partialReady(): GraphTask[] {
    const ended = (task: GraphTask) => task.state === 'succeeded' || task.state === 'blocked' || task.state === 'skipped' || (task.state === 'failed' && task.attempts >= task.maxAttempts);
    const byId = new Map(this.snapshot.tasks.map(task => [task.id, task]));
    return this.snapshot.tasks.filter(task => {
      // The shared blocking pass marks it blocked once a part has failed; it may still start while it has attempts left.
      if (!task.acceptsPartial || (task.state !== 'pending' && task.state !== 'blocked') || task.attempts >= task.maxAttempts) return false;
      const deps = task.dependsOn.map(id => byId.get(id)).filter((dep): dep is GraphTask => !!dep);
      const [parent, ...parts] = deps;
      return !!parent && parent.state === 'succeeded' && deps.every(ended) && parts.some(part => part.state === 'succeeded');
    });
  }

  private signalFor(task: GraphTask, controller: AbortController): AbortSignal {
    const signals = [controller.signal, ...(this.outer ? [this.outer] : [])];
    return AbortSignal.any(signals);
  }

  private start(task: GraphTask): Promise<void> {
    task.state = 'running'; task.attempts += 1; task.detail = undefined;
    this.snapshot.revision += 1;
    const controller = new AbortController();
    this.controllers.set(task.id, controller);
    const signal = this.signalFor(task, controller);
    const context: SubAgentContext = {
      task, signal, inputs: this.inputsFor(task),
      spawn: async (children, join) => {
        const ids = addChildren(this.snapshot, task.id, children, join);
        await this.checkpoint();
        return ids;
      },
    };
    return (async () => {
      await this.checkpoint();
      let outcome: TaskOutcome;
      try { outcome = await this.execute(context); }
      catch (error) { outcome = { state: 'failed', detail: error instanceof Error ? error.message : String(error) }; }
      if (task.state === 'skipped') { /* cancelled while running: keep the decision */ }
      else if (signal.aborted && outcome.state !== 'succeeded') { task.state = 'skipped'; task.detail = 'Cancelled.'; }
      else {
        task.state = outcome.state; task.detail = outcome.detail;
        if (outcome.evidence?.length) task.evidence.push(...outcome.evidence);
        if (task.state === 'succeeded' && !task.evidence.length) { task.state = 'failed'; task.detail = 'Reported success with no evidence; treated as a failure.'; }
        if (task.state === 'failed' && task.attempts >= task.maxAttempts) task.detail = `${task.detail ?? 'Failed.'} (${task.attempts} of ${task.maxAttempts} attempts used.)`;
      }
      this.controllers.delete(task.id);
      this.snapshot.revision += 1;
      await this.checkpoint();
    })();
  }

  /** Runs until nothing can start and nothing is running. Each task starts the moment its dependencies have succeeded. */
  async run(): Promise<{ snapshot: TaskGraphSnapshot; progress: RunProgress }> {
    const stopBeating = this.startControl();
    try { return await this.runLoop(); } finally { await stopBeating(); }
  }

  private startControl(): () => Promise<void> {
    const control = this.control;
    if (!control) return async () => {};
    let stopped = false;
    let busy: Promise<void> = Promise.resolve();
    const tick = () => {
      busy = busy.then(async () => {
        if (stopped || this.fenced) return;
        try {
          const state = await control.beat(control.providerWait?.() ?? null);
          if (!state.held) {
            // Another live worker owns this run. Stop everything here and record nothing more.
            this.fenced = true;
            for (const controller of this.controllers.values()) controller.abort();
            return;
          }
          if (state.generation > this.seenGeneration) {
            this.seenGeneration = state.generation;
            await this.cancel('root', 'Cancelled by the user.');
            await control.ack(state.generation);
          }
        } catch { /* the next beat tries again; the database stays the truth */ }
      });
    };
    tick();
    const timer = setInterval(tick, control.intervalMs ?? 1000);
    return async () => {
      stopped = true; clearInterval(timer);
      await busy.catch(() => undefined);
      if (!this.fenced) { await control.release().catch(() => undefined); }
    };
  }

  private async runLoop(): Promise<{ snapshot: TaskGraphSnapshot; progress: RunProgress }> {
    for (;;) {
      if (this.outer?.aborted || this.fenced) break;
      for (const task of readyTasks(this.snapshot)) {
        if (this.inFlight.has(task.id)) continue;
        const running = this.start(task).finally(() => { this.inFlight.delete(task.id); });
        this.inFlight.set(task.id, running);
      }
      if (!this.inFlight.size) {
        // Nothing else can run. Before giving up, mark what can never run and let a combining step use the parts that finished.
        propagateBlocked(this.snapshot);
        const partial = this.partialReady();
        if (!partial.length) break;
        for (const task of partial) {
          const running = this.start(task).finally(() => { this.inFlight.delete(task.id); });
          this.inFlight.set(task.id, running);
        }
      }
      await Promise.race(this.inFlight.values());
    }
    await Promise.all(this.inFlight.values());
    propagateBlocked(this.snapshot);
    this.snapshot.revision += 1;
    await this.checkpoint();
    return { snapshot: this.snapshot, progress: progressOf(this.snapshot) };
  }
}
