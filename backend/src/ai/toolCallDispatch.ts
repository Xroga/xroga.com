/**
 * Resource-aware ordering for tool calls that one model reply launches together (V12 10.3, V13 7.1).
 *
 * The software agent's SDK starts every tool call of a reply at once. That is right for reads, wrong for two
 * calls that touch the same file. Each call states what it touches (`ToolClaim`); a call waits only for EARLIER
 * calls of the same reply whose claims conflict with its own (same path or an ancestor/descendant path, and at
 * least one side writes). Everything else runs immediately. Arrival order is the model's order, so ordering
 * between conflicting calls is exactly what the model wrote.
 *
 * No fixed concurrency number lives here. A caller may pass `limit`, a function of live signals (see
 * `adaptiveToolConcurrency`); without one nothing is capped. Results and failures are the caller's: this module
 * only gates when `run` may start and always releases, so one failing call never blocks or discards another.
 */

export interface ToolClaim {
  /** Slash-separated resource path, e.g. `project/src/a.ts`. A shorter path covers everything beneath it. */
  readonly key: string;
  readonly mode: 'read' | 'write';
}

export interface ToolLockLoad {
  readonly active: number;
  readonly waiting: number;
}

interface Entry {
  readonly claims: readonly ToolClaim[];
  state: 'waiting' | 'active' | 'done';
  start(): void;
}

const segments = (key: string): string[] => key.split('/').filter(Boolean);

function overlaps(a: string, b: string): boolean {
  const left = segments(a);
  const right = segments(b);
  const shared = Math.min(left.length, right.length);
  for (let i = 0; i < shared; i += 1) if (left[i] !== right[i]) return false;
  return true;
}

function conflicts(a: readonly ToolClaim[], b: readonly ToolClaim[]): boolean {
  for (const x of a) for (const y of b) {
    if ((x.mode === 'write' || y.mode === 'write') && overlaps(x.key, y.key)) return true;
  }
  return false;
}

/** Normalises a model-supplied path into a claim key. Anything that escapes the project root claims the whole root. */
export function projectClaimKey(path: unknown): string {
  if (typeof path !== 'string' || !path.trim()) return 'project';
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) return 'project'; parts.pop(); continue; }
    parts.push(part.toLowerCase());
  }
  return parts.length ? `project/${parts.join('/')}` : 'project';
}

/**
 * What a software-agent tool touches. Reads of single files are shared; whole-tree reads cover the root; anything
 * that executes commands, branches, verifies or is not recognised claims the whole root for writing, so unknown
 * tools stay serialized by default.
 */
export function softwareToolClaims(toolName: string, input: unknown): readonly ToolClaim[] {
  const args = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  switch (toolName) {
    case 'project_read_files': {
      const paths = Array.isArray(args.paths) ? args.paths : [];
      return paths.length ? paths.map((path) => ({ key: projectClaimKey(path), mode: 'read' as const })) : [{ key: 'project', mode: 'read' }];
    }
    case 'project_list_files':
    case 'project_search':
    case 'git_diff':
      return [{ key: 'project', mode: 'read' }];
    case 'project_write_file':
    case 'project_delete_file':
      return [{ key: projectClaimKey(args.path), mode: 'write' }];
    case 'project_rename_file':
      return [{ key: projectClaimKey(args.fromPath), mode: 'write' }, { key: projectClaimKey(args.toPath), mode: 'write' }];
    default:
      return [{ key: 'project', mode: 'write' }];
  }
}

/**
 * Concurrency from live provider health. Healthy or unknown providers get no cap; a degraded one is halved against
 * what is waiting; an unavailable one runs one call at a time. Pure so the caller feeds it `getModelRuntimeHealth`.
 */
export function adaptiveToolConcurrency(
  health: { status: string; recentFailureRate?: number } | undefined,
  load: ToolLockLoad,
): number {
  if (!health) return Number.POSITIVE_INFINITY;
  if (health.status === 'unavailable' || health.status === 'circuit_open') return 1;
  if (health.status === 'degraded' || (health.recentFailureRate ?? 0) >= 0.5) {
    return Math.max(2, Math.ceil((load.active + load.waiting) / 2));
  }
  return Number.POSITIVE_INFINITY;
}

export class ToolResourceLock {
  private readonly entries: Entry[] = [];

  constructor(private readonly limit?: (load: ToolLockLoad) => number) {}

  /** Runs `run` once earlier conflicting calls have finished. Registration is synchronous, so call order is preserved. */
  run<T>(claims: readonly ToolClaim[], run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) { reject(signal.reason ?? new Error('Tool call aborted.')); return; }
      let entry: Entry;
      const finish = (): void => { entry.state = 'done'; this.drop(entry); this.pump(); };
      const onAbort = (): void => {
        if (entry.state !== 'waiting') return;
        finish();
        reject(signal?.reason ?? new Error('Tool call aborted.'));
      };
      entry = {
        claims,
        state: 'waiting',
        start: () => {
          entry.state = 'active';
          signal?.removeEventListener('abort', onAbort);
          let started: Promise<T>;
          try { started = run(); } catch (error) { started = Promise.reject(error); }
          started.then(resolve, reject).finally(finish);
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.entries.push(entry);
      this.pump();
    });
  }

  private drop(entry: Entry): void {
    const at = this.entries.indexOf(entry);
    if (at >= 0) this.entries.splice(at, 1);
  }

  /** Starts every waiting call that no earlier unfinished call conflicts with, within the adaptive limit. */
  private pump(): void {
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.state !== 'waiting') continue;
      if (this.entries.slice(0, i).some((earlier) => earlier.state !== 'done' && conflicts(earlier.claims, entry.claims))) continue;
      const active = this.entries.filter((e) => e.state === 'active').length;
      if (active > 0 && active >= (this.limit?.({ active, waiting: this.entries.length - active }) ?? Number.POSITIVE_INFINITY)) return;
      entry.start();
    }
  }
}
