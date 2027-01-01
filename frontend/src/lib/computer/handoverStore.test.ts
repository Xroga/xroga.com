import assert from 'node:assert/strict';
import test from 'node:test';

/** The page's own side of a hand-over: what it must remember for the work done while it was closed to be collected. */
test('a tab closed before the first step finished still collects what the computer did', async () => {
  const kept = new Map<string, string>();
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  define('window', { location: { origin: 'https://xroga.test' }, setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true });
  define('location', { origin: 'https://xroga.test' });
  define('document', { cookie: '', visibilityState: 'visible', documentElement: { dataset: {} }, addEventListener() {}, removeEventListener() {} });
  define('navigator', { onLine: true, locks: { request: async (_name: string, ...rest: unknown[]) => (rest.at(-1) as (lock: unknown) => unknown)({}) } });
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'sb_publishable_test_key';
  process.env.NEXT_PUBLIC_XROGA_AUTH_PROJECT_REF = 'local-disposable';
  const every = globalThis.setInterval;
  define('setInterval', ((...given: Parameters<typeof setInterval>) => { const timer = every(...given); timer.unref?.(); return timer; }) as typeof setInterval);
  const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  let stored = '', asked = 0;
  const keys: string[] = [], server: string[] = [];
  let toolTask: unknown;
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), body = init?.body ? JSON.parse(String(init.body)) : {};
    // The step never comes back: this page is gone before it does.
    if (url.endsWith('/api/computer/step')) { asked += 1; return new Promise<Response>((_, fail) => init!.signal?.addEventListener('abort', () => fail(new Error('gone')))); }
    if (url.endsWith('/api/computer/devices/task-key')) { server.push(`${init!.method} task-key ${body.system}`); return json({ id: 'dev-1', token: 'xrt_TASK' }); }
    if (url.includes('/api/computer/devices/')) { server.push(`${init!.method} ${url.split('/').at(-1)}`); return json({ ok: true }); }
    if (url.endsWith('/task')) {
      if (body.op === 'key') { keys.push(body.token); return json({ ok: true, result: { kept: true } }); }
      if (body.op === 'prepare') return json({ ok: true, result: { ready: true } });
      if (body.op === 'put') { stored = body.job; return json({ ok: true, result: { kept: true } }); }
      return json({ ok: true, result: { job: JSON.stringify({ ...JSON.parse(stored), state: 'done', answer: 'Finished while you were away.' }) } });
    }
    if (url.endsWith('/tool')) return json({ ok: true, result: body.tool === 'info' ? { system: 'Windows', mode: 'auto' } : {} });
    return json({ ok: true, result: {} });
  }) as typeof fetch;
  const first = new AbortController();
  try {
    const { computer } = await import('./store');
    // As in a real chat, where the task's notes are kept for the account.
    (await import('./checkpoint')).setCheckpointOwner('owner:chat', localStorage);
    assert.equal(await computer.check(), true);
    void computer.run('tidy my downloads folder', [], first.signal, () => undefined).catch(() => undefined);
    for (let at = 0; at < 100 && !(asked && stored); at += 1) await new Promise(done => setTimeout(done, 20));
    await new Promise(done => setTimeout(done, 50));
    // What the page finds when it is opened again.
    assert.equal(await computer.interrupted(), 'tidy my downloads folder');
    // The computer was given its own key, made for this account, never the sign-in.
    assert.deepEqual(keys, ['xrt_TASK']);
    assert.deepEqual(server, ['POST task-key Windows']);
    const answer = await computer.run('Continue where you stopped', [], new AbortController().signal, () => undefined);
    assert.equal(answer, 'Finished while you were away.');
    assert.equal(await computer.interrupted(), undefined);
    await computer.disconnect();
    await new Promise(done => setTimeout(done, 20));
    assert.equal(server.at(-1), 'DELETE dev-1', 'disconnecting removes the key on the server too');
  } finally { first.abort(); globalThis.fetch = real; define('setInterval', every); }
});

test.after(() => { setTimeout(() => process.exit(), 50); });
