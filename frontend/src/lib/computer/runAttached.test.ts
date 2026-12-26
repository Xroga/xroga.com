import assert from 'node:assert/strict';
import test from 'node:test';

/** The whole path of one message: the browser store, the agent loop and the calls to the computer, with both ends played here. */
test('a picture sent with "use my Blender" reaches the agent, the program is already found, and the picture is put on the computer', async () => {
  const kept = new Map<string, string>();
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  define('window', { location: { origin: 'https://xroga.test' }, setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true });
  define('document', { cookie: '', visibilityState: 'visible', documentElement: { dataset: {} }, addEventListener() {}, removeEventListener() {} });
  define('navigator', { onLine: true });
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'sb_publishable_test_key';
  process.env.NEXT_PUBLIC_XROGA_AUTH_PROJECT_REF = 'local-disposable';   // no real project is ever asked
  const tools: Array<{ tool: string; args: Record<string, unknown> }> = [], steps: Array<{ attached?: Array<{ name: string }>; computer: string; picture?: string; turns: Array<{ result: string }> }> = [];
  const png = `data:image/png;base64,${Buffer.alloc(300, 5).toString('base64')}`;
  const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  // Timers of the sign-in client must not keep the test running.
  const every = globalThis.setInterval;
  define('setInterval', ((...given: Parameters<typeof setInterval>) => { const timer = every(...given); timer.unref?.(); return timer; }) as typeof setInterval);
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('data:')) return real(input, init);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith('/api/computer/step')) {
      steps.push(body);
      return json(steps.length === 1 ? { say: 'x', tool: 'save_attached', args: { name: 'sofa.png' } }
        : steps.length === 2 ? { say: 'x', tool: 'see', args: { path: 'C:\\out\\render.png' } } : { done: 'Made it in Blender.', status: 'complete' });
    }
    if (url.endsWith('/mode') || url.endsWith('/update')) return json({ ok: true, result: {} });
    if (url.endsWith('/tool')) {
      tools.push(body);
      if (body.tool === 'info') return json({ ok: true, result: { system: 'Windows', mode: 'auto' } });
      if (body.tool === 'map') return json({ ok: true, result: { programs: [{ name: 'Blender', at: 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\' }, { name: 'Paint', at: '' }] } });
      if (body.tool === 'see') return json({ ok: true, result: { width: 9, image: 'data:image/jpeg;base64,AAAA' } });
      return json({ ok: true, result: { path: body.args.path } });
    }
    return json({ devices: [] });
  }) as typeof fetch;
  try {
    const { computer } = await import('./store');
    assert.equal(await computer.check(), true);
    const answer = await computer.run('use my blender app to make this furniture design', [], new AbortController().signal, () => undefined, undefined, undefined,
      { attached: { files: [{ url: png, mimeType: 'image/png', name: 'sofa.png' }] } });
    assert.match(answer!, /Made it in Blender/);
    assert.ok(steps.length >= 3 && steps.every(step => step.attached?.[0]?.name === 'sofa.png'));
    assert.match(steps[0]!.computer, /Blender in C:/);
    assert.equal(tools.find(call => call.tool === 'write')!.args.path, '~/Downloads/Xroga/sofa.png');
    // A connect window from before this change sends the screen: that is refused, never passed on as the file.
    assert.match(steps[2]!.turns.at(-1)!.result, /cannot open a picture file yet/);
    assert.equal(steps[2]!.picture, undefined);
    // The update that follows a task is not waited for.
  } finally { globalThis.fetch = real; define('setInterval', every); }
});

// The sign-in client keeps a channel open that would hold a finished test run for half a minute.
test.after(() => { setTimeout(() => process.exit(), 50); });
