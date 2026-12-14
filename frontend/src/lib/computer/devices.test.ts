import assert from 'node:assert/strict';
import test from 'node:test';
import { computersTool, type DeviceDeps } from './devices';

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
