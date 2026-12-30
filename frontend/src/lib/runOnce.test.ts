import test from 'node:test';
import assert from 'node:assert/strict';
import { claimCommand, commandKey } from './runOnce';

/** Stands in for the browser's lock manager. */
function locks() {
  const held = new Set<string>();
  return { request: async (name: string, _options: unknown, run: (lock: unknown) => unknown) => {
    if (held.has(name)) return run(null);
    held.add(name);
    try { return await run({ name }); } finally { held.delete(name); }
  } } as unknown as LockManager;
}

test('the same command is claimed once until its run is over', async () => {
  const all = locks();
  const key = commandKey('me', 'chat-1', 'Build me a landing page for my bakery');
  const first = await claimCommand(key, all);
  assert.ok(first);
  assert.equal(await claimCommand(commandKey('me', 'chat-2', '  build me a landing page   for my bakery '), all), null);
  first();
  await new Promise(resolve => setTimeout(resolve));
  assert.ok(await claimCommand(key, all));
});

test('a short reply is the same command only inside its own chat', () => {
  assert.notEqual(commandKey('me', 'chat-1', 'continue'), commandKey('me', 'chat-2', 'continue'));
  assert.equal(commandKey('me', 'chat-1', 'continue'), commandKey('me', 'chat-1', 'Continue'));
});

test('another file, or another person, is another command', () => {
  assert.notEqual(commandKey('me', 'c', 'summarise', ['a.pdf']), commandKey('me', 'c', 'summarise', ['b.pdf']));
  assert.notEqual(commandKey('me', 'c', 'summarise this long report for me'), commandKey('you', 'c', 'summarise this long report for me'));
});
