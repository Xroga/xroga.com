// The sandboxed page that runs run_code programs. A Manifest V3 sandbox page may evaluate code but has no extension APIs, no cookies and (by its
// content security policy) no network: the program's only way to do anything is a tool call, posted to the offscreen page that hosts this frame and
// run by the agent loop on its ordinary path. One frame per program; the host removes it to stop the program.
import { show } from '@src/agent/ptc';

interface RunMessage {
  type: 'run';
  code: string;
  tools: string[];
}
interface ResultMessage {
  type: 'result';
  seq: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let seq = 0;

class ToolCallError extends Error {
  constructor(
    readonly toolName: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolCallError';
  }
}

window.addEventListener('message', async event => {
  const data = event.data as RunMessage | ResultMessage | undefined;
  if (!data || event.source !== window.parent) return;
  if (data.type === 'result') {
    const p = pending.get(data.seq);
    if (!p) return;
    pending.delete(data.seq);
    if (data.ok) p.resolve(data.value);
    else p.reject(new ToolCallError(String(data.error ?? '').split(':')[0] ?? '', data.error ?? 'the call failed'));
    return;
  }
  if (data.type !== 'run') return;
  const lines: string[] = [];
  const inspect = (...values: unknown[]) => void lines.push(values.map(show).join(' '));
  const tools = new Proxy({} as Record<string, (args?: unknown) => Promise<unknown>>, {
    get: (_t, name) => (args?: unknown) => {
      if (typeof name !== 'string' || !data.tools.includes(name)) return Promise.reject(new ToolCallError(String(name), `no tool is called ${String(name)} here`));
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        window.parent.postMessage({ type: 'call', seq: id, name, args: args ?? {} }, '*');
      });
    },
  });
  let error: string | undefined;
  try {
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...a: unknown[]) => Promise<unknown>;
    const fn = new AsyncFunction('tools', 'inspect', 'console', 'ToolCallError', data.code);
    const returned = await fn(tools, inspect, { log: inspect, info: inspect, warn: inspect, error: inspect }, ToolCallError);
    if (returned !== undefined) inspect(returned);
  } catch (e) {
    error = e instanceof Error ? `${e.name === 'Error' ? '' : `${e.name}: `}${e.message}` : String(e);
  }
  window.parent.postMessage({ type: 'done', output: lines.join('\n'), ...(error ? { error } : {}) }, '*');
});

window.parent.postMessage({ type: 'ready' }, '*');
