import assert from 'node:assert/strict';
import test from 'node:test';
import { createTerminalSession } from './terminalSession';

test('commands run on the computer, output builds up, and cd is remembered', async () => {
  const sent: Array<[string, Record<string, unknown>]> = [];
  const replies = [
    { ok: true, result: { id: 1, running: false, exitCode: 0, output: 'C:\\site\r\n' } },
    { ok: true, result: { id: 2, running: true, output: 'one' } },
    { ok: true, result: { id: 2, running: false, exitCode: 0, output: 'one\ntwo' } },
    { ok: false, error: 'No such command.' },
  ];
  const terminal = createTerminalSession(async (tool, args) => { sent.push([tool, args]); return replies.shift()!; }, () => true);
  await terminal.enter('cd site');
  assert.equal(terminal.state().cwd, 'C:\\site');
  await terminal.enter('npm test');
  assert.deepEqual(sent[1], ['run', { command: 'npm test', cwd: 'C:\\site' }]);
  assert.equal(terminal.state().entries[1]!.output, 'one\ntwo');
  await terminal.enter('nope');
  assert.equal(terminal.state().entries[2]!.exitCode, 1);
  assert.equal(terminal.state().running, false);
});
