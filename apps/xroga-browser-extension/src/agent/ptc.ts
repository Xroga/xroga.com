// run_code: programmatic tool calling (the design of DeepSeek Harness's tool-registry-ptc, MIT, written here for the extension). The model writes one
// async program that calls the run's tools as `await tools.name(args)`; loops, conditions, retries and parallel reads run in code with no model turn
// between them, and only what the program prints with inspect() goes back to the model. A hunt that read 40 sites, a sheet filled from 300 rows, a
// sweep over 25 searches: one turn instead of dozens. Every nested call takes the run's ordinary path (gate, permissions, approvals, journal), so a
// program can do nothing a direct call could not. In the extension the program runs in a sandboxed page (no extension APIs, no network, no cookies);
// its only way out is the tools.
import type { AgentTool } from './tools';

export const RUN_CODE = 'run_code';

/** Calls that must stay the model's own decision, never a step inside a program. */
export const NOT_IN_PROGRAM = new Set([RUN_CODE, 'done', 'ask_user', 'plan', 'load_tools', 'start_parallel_tasks']);

/** Independent reads at once (DeepSeek Harness's default maxParallelSubCalls). */
export const PARALLEL_READS = 10;
/** Runaway guard, not a work limit: a program that dispatches more than this many calls per minute is stopped as a likely endless loop (DSH: 1024/min). */
export const CALLS_PER_MINUTE = 1024;

export const RUN_CODE_TOOL: AgentTool = {
  name: RUN_CODE,
  source: 'agent',
  group: 'working',
  description:
    'Run a JavaScript program that calls your tools, so many steps take ONE turn: loops over items, retries, conditions, and independent reads at once. ' +
    'code is the body of an async function: call tools as await tools.name({...args}) (any tool you have, the same arguments). Each call resolves to { text, data }; ' +
    'a failed call throws (try/catch it and go on). Independent read-only calls may overlap under Promise.all (they run at once; changes run alone, in order). ' +
    'Only what you print with inspect(...values) comes back to you, so print just what you need. Use it whenever the next steps are known: read 30 sites, search 20 queries, ' +
    'fill rows, check every result. It cannot call done, ask_user or plan. ' +
    'Nothing is kept between programs: do a whole list in one. One form sent once per item (mail to many people) is submit_each, not a program.',
  parameters: {
    type: 'object',
    properties: {
      code: { type: 'string', minLength: 1, description: 'Body of an async function using tools.x(...) and inspect(...)' },
      description: { type: 'string', maxLength: 200, description: 'What the program does, in a few words' },
    },
    required: ['code'],
    additionalProperties: false,
  },
};

export interface ProgramRequest {
  code: string;
  /** The tools the program may call (the rest throw). */
  tools: string[];
  /** Runs one nested call; resolves with its value, rejects with its error text. */
  call: (name: string, args: unknown) => Promise<unknown>;
  signal: AbortSignal;
}
export interface ProgramResult {
  output: string;
  error?: string;
}
export type ProgramRunner = (request: ProgramRequest) => Promise<ProgramResult>;

/** Reads run together (up to `width`); a change waits for everything before it and runs alone, so changes keep their order. */
export class CallScheduler {
  #running = 0;
  #exclusive = false;
  #waiting: Array<{ read: boolean; go: () => void }> = [];
  constructor(private readonly width = PARALLEL_READS) {}

  run<T>(read: boolean, work: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const go = () => {
        this.#running++;
        if (!read) this.#exclusive = true;
        work().then(resolve, reject).finally(() => {
          this.#running--;
          if (!read) this.#exclusive = false;
          this.#pump();
        });
      };
      this.#waiting.push({ read, go });
      this.#pump();
    });
  }

  #pump(): void {
    while (this.#waiting.length && !this.#exclusive) {
      const next = this.#waiting[0]!;
      if (next.read ? this.#running >= this.width : this.#running > 0) return;
      this.#waiting.shift();
      next.go();
    }
  }
}

/** One value as the program printed it. */
export function show(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'text' in (value as object) && Object.keys(value as object).every(k => k === 'text' || k === 'data')) return String((value as { text: unknown }).text);
  try {
    return JSON.stringify(value, null, 1) ?? String(value);
  } catch {
    return String(value);
  }
}

/** The text the model reads back for a finished program. */
export function programText(result: ProgramResult, calls: number, failed: number): string {
  const head = `run_code · ${calls} tool call${calls === 1 ? '' : 's'}${failed ? `, ${failed} failed (caught or reported)` : ''}`;
  const body = result.output.trim() || (result.error ? '' : '(nothing printed: use inspect(...) to see values)');
  return [head, body, result.error ? `The program stopped with an error: ${result.error}` : ''].filter(Boolean).join('\n');
}

/**
 * Runs a program with the host's own JavaScript (the Node test runner, and the reference for the sandbox page, which runs the same body). Not used in
 * the extension's worker, where Manifest V3 forbids evaluating code.
 */
export const directRunner: ProgramRunner = async ({ code, tools, call, signal }) => {
  const lines: string[] = [];
  const inspect = (...values: unknown[]) => void lines.push(values.map(show).join(' '));
  const proxy = new Proxy({} as Record<string, (args?: unknown) => Promise<unknown>>, {
    get: (_t, name) => (args?: unknown) => {
      if (signal.aborted) return Promise.reject(new Error('stopped'));
      if (typeof name !== 'string' || !tools.includes(name)) return Promise.reject(new Error(`no tool is called ${String(name)} here`));
      return call(name, args ?? {});
    },
  });
  try {
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...a: unknown[]) => Promise<unknown>;
    const fn = new AsyncFunction('tools', 'inspect', 'console', code);
    const returned = await fn(proxy, inspect, { log: inspect, info: inspect, warn: inspect, error: inspect });
    if (returned !== undefined) inspect(returned);
    return { output: lines.join('\n') };
  } catch (error) {
    return { output: lines.join('\n'), error: error instanceof Error ? error.message : String(error) };
  }
};
