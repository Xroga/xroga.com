import assert from 'node:assert/strict';
import test from 'node:test';
import { computersTool, runOn, type DeviceDeps } from './devices';

const api = (async (path: string, init?: { method?: string }) => path.endsWith('/devices') && init?.method === 'POST' ? { id: 'd1', name: 'Box', token: 'xrc_secret' } : { devices: [] }) as DeviceDeps['api'];

async function add(started: string) {
  const calls: Array<[string, string]> = [];
  const result = await computersTool({ action: 'add', name: 'Box' }, true, new AbortController().signal, {
    api, pairingKey: () => 'k'.repeat(64), site: 'https://xroga.com', server: 'https://api.xroga.com', here: '{"system":"Linux"}',
    local: async (tool, args) => { calls.push([tool, String(args.command ?? args.path)]); return { ok: true, result: { output: tool === 'run' ? started : '' } }; },
  });
  return { calls, result };
}

test('the folder is private before the key is written, and the key is never in a command', async () => {
  const { calls, result } = await add('STARTED');
  assert.equal(result.ok, true);
  assert.match(calls[0]![1], /chmod 700/);
  assert.equal(calls[1]![0], 'write');
  assert.ok(calls.every(([, text]) => !text.includes('xrc_secret') && !text.includes('k'.repeat(64))));
});

test('a setup that fails leaves no key behind', async () => {
  const { calls, result } = await add('it broke');
  assert.equal(result.ok, false);
  assert.match(calls.at(-1)![1], /^rm -f .*device\.json/);
});

test('an Allow is carried to the server as an approval of the step it holds, never as a flag in the step', async () => {
  const sent: Array<[string, string]> = [];
  const api = (async (path: string, init?: { method?: string; body?: string }) => {
    sent.push([`${init?.method ?? 'GET'} ${path.replace(/^.*\/devices/, '')}`, init?.body ?? '']);
    if (path.endsWith('/approve')) return { id: 'j2' };
    if (path.endsWith('/jobs') && init?.method === 'POST') return { id: 'j1' };
    if (path.endsWith('/jobs/j1')) return { status: 'done', result: { ok: false, needsApproval: true } };
    if (path.endsWith('/jobs/j2')) return { status: 'done', result: { ok: true, result: 'done' } };
    return { devices: [{ id: 'd1', name: 'Box', online: true }] };
  }) as DeviceDeps['api'];
  const deps = { api, pause: async () => {} } as unknown as DeviceDeps;
  const unasked = await runOn({ on: 'Box', command: 'x' }, 'run', false, new AbortController().signal, deps);
  assert.equal(unasked.needsApproval, true);
  assert.ok(!sent.some(([call]) => call.includes('approve')));
  const allowed = await runOn({ on: 'Box', command: 'x' }, 'run', true, new AbortController().signal, deps);
  assert.equal(allowed.ok, true);
  assert.ok(sent.some(([call]) => call === 'POST /jobs/j1/approve'));
  assert.ok(sent.every(([, body]) => !body.includes('approved')));
});

test('a sleeping computer pauses the step; it runs once when the same computer is back', async () => {
  let online = false, sends = 0;
  const seen: string[] = [];
  const api = (async (path: string, init?: { method?: string }) => {
    if (path.endsWith('/jobs') && init?.method === 'POST') {
      if (!online) throw Object.assign(new Error('Box is not online. It must be on, awake and connected to the internet.'), { status: 409 });
      sends += 1; return { id: `j${sends}` };
    }
    if (path.endsWith('/jobs/j1')) return { status: 'failed', result: { ok: false, notStarted: true, error: 'not picked up' } };
    if (path.endsWith('/jobs/j2')) return { status: 'done', result: { ok: true, result: 'done' } };
    return { devices: [{ id: 'd1', name: 'Box', online }] };
  }) as DeviceDeps['api'];
  let waits = 0;
  const deps = { api, pause: async () => { waits += 1; if (waits === 3) online = true; }, onPaused: (name: string) => seen.push(name) } as unknown as DeviceDeps;
  const result = await runOn({ on: 'Box', command: 'x' }, 'run', false, new AbortController().signal, deps);
  assert.deepEqual(result, { ok: true, result: 'done' });
  assert.equal(sends, 2, 'the second send only because the first was never started');
  assert.ok(seen.includes('Box'));
});

test('time spent asleep does not use up the time a running step has to answer, and it is never sent twice', async () => {
  let asked = 0, sends = 0;
  const api = (async (path: string, init?: { method?: string }) => {
    if (path.endsWith('/jobs') && init?.method === 'POST') { sends += 1; return { id: 'j1' }; }
    if (path.endsWith('/jobs/j1')) { asked += 1; return asked < 900 ? { status: 'running', away: true } : { status: 'done', result: { ok: true } }; }
    return { devices: [{ id: 'd1', name: 'Box', online: true }] };
  }) as DeviceDeps['api'];
  const result = await runOn({ on: 'Box' }, 'run', false, new AbortController().signal, { api, pause: async () => {} } as unknown as DeviceDeps);
  assert.deepEqual(result, { ok: true });
  assert.equal(sends, 1);
});
