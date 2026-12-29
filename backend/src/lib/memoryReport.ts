/**
 * Says where the server's memory is held. Node samples one allocation in every 256 KB at almost no cost; once the heap
 * is large, the code locations still holding the most are logged, so a slow build-up can be traced before it ends the
 * process. Only file names, function names, line numbers and sizes are logged, never a value that was stored.
 */
import { Session } from 'node:inspector';
import { getHeapStatistics } from 'node:v8';

const SAMPLE_EVERY_BYTES = 256 * 1024;
const LOOK_EVERY_MS = 10 * 60_000;
/** Below this the heap is at its ordinary size and only the totals are worth a line. */
export const NAME_HOLDERS_ABOVE_BYTES = 220 * 1024 * 1024;
const MB = 1024 * 1024;

export interface SampledNode {
  callFrame: { functionName: string; url: string; lineNumber: number };
  selfSize: number;
  children: SampledNode[];
}

/** The locations holding the most, largest first. A location reached by several call paths is counted once. */
export function largestHolders(head: SampledNode, most = 15): string[] {
  const held = new Map<string, number>();
  const open: SampledNode[] = [head];
  while (open.length) {
    const node = open.pop()!;
    open.push(...node.children);
    if (!node.selfSize) continue;
    const { functionName, url, lineNumber } = node.callFrame;
    const where = `${functionName || '(anonymous)'} ${url.replace(/^.*\/(?=(?:dist|node_modules)\/)/, '') || '(native)'}:${lineNumber + 1}`;
    held.set(where, (held.get(where) ?? 0) + node.selfSize);
  }
  return [...held].sort((a, b) => b[1] - a[1]).slice(0, most).map(([where, size]) => `${(size / MB).toFixed(1)} MB ${where}`);
}

/** Starts sampling and logs on a timer that never keeps the process alive. A failure here must not affect serving. */
export function startMemoryReport(): () => void {
  try {
    const session = new Session();
    session.connect();
    session.post('HeapProfiler.enable');
    session.post('HeapProfiler.startSampling', { samplingInterval: SAMPLE_EVERY_BYTES });
    const timer = setInterval(() => {
      const use = process.memoryUsage();
      const totals = {
        heapUsedMb: Math.round(use.heapUsed / MB), heapLimitMb: Math.round(getHeapStatistics().heap_size_limit / MB),
        rssMb: Math.round(use.rss / MB), externalMb: Math.round(use.external / MB), uptimeMinutes: Math.round(process.uptime() / 60),
      };
      if (use.heapUsed < NAME_HOLDERS_ABOVE_BYTES) { console.log('[memory]', JSON.stringify(totals)); return; }
      session.post('HeapProfiler.getSamplingProfile', (error, result) => {
        const holders = error ? [] : largestHolders((result as { profile: { head: SampledNode } }).profile.head);
        console.warn('[memory]', JSON.stringify({ ...totals, holders }));
      });
    }, LOOK_EVERY_MS);
    timer.unref();
    return () => { clearInterval(timer); session.disconnect(); };
  } catch (error) {
    console.warn('[memory] report unavailable:', error instanceof Error ? error.message : 'unknown');
    return () => undefined;
  }
}
