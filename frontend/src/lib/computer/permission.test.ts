import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the computer is told only a permission the person is known to have chosen', async () => {
  const values = new Map<string, string>([['xroga-computer-key', 'k'.repeat(64)]]);
  Object.assign(globalThis, {
    localStorage: { getItem: (name: string) => values.get(name) ?? null, setItem: (name: string, value: string) => { values.set(name, value); }, removeItem: (name: string) => { values.delete(name); } },
    window: { location: { origin: 'https://xroga.test' } },
  });
  const sent: string[] = [];
  let reads = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const json = (body: object) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/mode')) sent.push((JSON.parse(String(init?.body)) as { mode: string }).mode);
    return json({ ok: true, result: { mode: 'ask' } });
  }) as typeof fetch;
  const { computer } = await import('./store');
  const { xrogaConnect } = await import('../xrogaConnect');
  // The first read fails, as it did in production.
  xrogaConnect.permissionPolicy.get = async () => { if (++reads === 1) throw new Error('unread'); return { ok: true, mode: 'no_ask' }; };
  assert.equal(await computer.check(), true);
  assert.deepEqual([computer.state().mode, computer.state().modeKnown, sent], ['ask', false, []]);
  await computer.loadMode();
  assert.deepEqual([computer.state().mode, computer.state().modeKnown, sent], ['full', true, ['full']]);
});
