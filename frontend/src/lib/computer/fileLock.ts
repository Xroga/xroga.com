/**
 * Two conversations in one browser can drive the same computer. A file is changed by one of them at a
 * time: the other waits, says so, and goes on when the first has finished. The browser releases a lock by
 * itself when its tab closes, so a closed conversation never keeps a file.
 */
export interface Locks {
  request<T>(name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, run: (lock: unknown) => Promise<T>): Promise<T>;
}

const SENDS = /\b(git\s+push|deploy|publish|promote|update-traffic)\b/i;

export function changedPaths(tool: string, args: Record<string, unknown>): string[] {
  const named = tool === 'write' || tool === 'edit' || tool === 'delete' ? [args.path]
    : tool === 'move' ? [args.path, args.to] : tool === 'copy' || tool === 'zip' || tool === 'unzip' ? [args.to] : [];
  // Sending work out: one conversation at a time pushes, deploys or publishes from a folder.
  if (tool === 'run' && SENDS.test(String(args.command ?? ''))) named.push(`release:${String(args.cwd ?? '')}`);
  // Sorted, so two conversations always take the same files in the same order and cannot block each other.
  return [...new Set(named.flatMap(path => (typeof path === 'string' && path ? [path.replace(/\\/g, '/').toLowerCase()] : [])))].sort();
}

const browserLocks = (): Locks | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { locks?: Locks }).locks);

export async function whileHolding<T>(paths: string[], signal: AbortSignal, waiting: () => void, run: () => Promise<T>, locks = browserLocks()): Promise<T> {
  const [path, ...rest] = paths;
  if (!path || !locks) return run();
  const name = 'xroga-file:' + path;
  const next = () => whileHolding(rest, signal, waiting, run, locks);
  const now = await locks.request(name, { ifAvailable: true }, async lock => (lock ? { value: await next() } : null));
  if (now) return now.value;
  waiting();
  return locks.request(name, { signal }, next);
}
