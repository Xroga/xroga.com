import assert from 'node:assert/strict';
import test from 'node:test';
import { runTask, type AgentDeps, type Reply, type ToolAnswer } from './agent';
import { fill, fillCall } from './program';

function run(replies: Reply[], tool: (name: string, args: Record<string, unknown>) => ToolAnswer, approve: AgentDeps['approve'] = async () => true) {
  const calls: Array<[string, Record<string, unknown>]> = [], shown: string[] = [];
  let asked = 0;
  const done = runTask({
    step: async turns => { asked += 1; shown.push(turns.map(turn => turn.result).join('\n')); return replies.shift()!; },
    tool: async (name, args, approved) => { const answer = tool(name, args); if (answer.needsApproval && !approved) return answer; calls.push([name, args]); return answer.needsApproval ? { ok: true, result: 'ok' } : answer; },
    approve, onStep: () => undefined, pause: async () => undefined,
  }, new AbortController().signal);
  return { done, calls, shown, asked: () => asked };
}

test('forty files are handled in one reply: each step uses what the step before it returned', async () => {
  const entries = Array.from({ length: 40 }, (_, i) => ({ path: `C:\\in\\${i}.txt` }));
  const r = run([
    { tool: 'list', args: { path: 'C:\\in' }, as: 'files', next: [
      { each: '{{files.entries}}', as: 'all', do: [{ tool: 'read', args: { path: '{{item.path}}' }, as: 'one' }, { tool: 'write', args: { path: 'C:\\out\\{{index}}.txt', text: '{{one.text}}!' }, as: 'saved' }] },
      { tool: 'write', args: { path: 'C:\\out\\summary.txt', text: '{{all}}' } }] },
    { done: 'ok', status: 'complete' },
  ], (name, args) => name === 'list' ? { ok: true, result: { entries } } : name === 'read' ? { ok: true, result: { text: `text of ${String(args.path)}` } } : { ok: true, result: { saved: args.path } });
  await r.done;
  assert.equal(r.asked(), 2);
  assert.equal(r.calls.length, 82);
  assert.deepEqual(r.calls[2], ['write', { path: 'C:\\out\\0.txt', text: 'text of C:\\in\\0.txt!' }]);
  assert.equal((r.calls.at(-1)![1].text as unknown[]).length, 40);
});

test('every step inside a program is asked about on its own, and a refusal leaves only that round', async () => {
  const asked: string[] = [];
  const r = run([
    { tool: 'info', next: [{ each: ['a', 'b', 'c'], do: [{ tool: 'delete', args: { path: '{{item}}' } }, { tool: 'mkdir', args: { path: '{{item}}' } }] }] },
    { done: 'ok', status: 'partial' },
  ], name => name === 'delete' ? { ok: false, needsApproval: true } : { ok: true, result: 'made' },
  async (_name, args) => { asked.push(String(args.path)); return args.path !== 'b'; });
  await r.done;
  assert.deepEqual(asked, ['a', 'b', 'c']);
  assert.deepEqual(r.calls.filter(([name]) => name === 'mkdir').map(([, args]) => args.path), ['a', 'c']);
});

test('a command that prints JSON or lines feeds a loop, and a wrong name stops before anything is done with it', async () => {
  const r = run([
    { tool: 'run', args: { command: 'x' }, as: 'got', next: [{ each: '{{got.output}}', do: [{ tool: 'read', args: { path: '{{item}}' } }] }] },
    { tool: 'info', next: [{ tool: 'delete', args: { path: '{{got.nothing}}' } }] },
    { done: 'ok', status: 'partial' },
  ], name => name === 'run' ? { ok: true, result: { exitCode: 0, output: 'one.txt\r\ntwo.txt\r\n' } } : { ok: true, result: 'r' });
  await r.done;
  assert.deepEqual(r.calls.filter(([name]) => name === 'read').map(([, args]) => args.path), ['one.txt', 'two.txt']);
  assert.ok(!r.calls.some(([name]) => name === 'delete'));
  assert.match(r.shown[2]!, /"got\.nothing" is not in the earlier results/);
});

test('braces of the person’s own templates are left alone', () => {
  assert.equal(fill('<h1>{{ title }}</h1>{{files.0}}', { files: ['a'] }), '<h1>{{ title }}</h1>a');
  assert.equal(fill('{{n}}', { n: 4 }), 4);
});

test('Stop ends a program between two of its steps', async () => {
  const stop = new AbortController();
  let done = 0;
  await assert.rejects(runTask({
    step: async () => ({ tool: 'info', next: [{ each: [1, 2, 3, 4], do: [{ tool: 'read', args: { path: '{{item}}' } }] }] }),
    tool: async name => { if (name === 'read' && ++done === 2) stop.abort(new Error('stopped')); return { ok: true, result: 'x' }; },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined,
  }, stop.signal));
  assert.equal(done, 2);
});

test('in a command a result is a value, whatever it is called', () => {
  const known = { item: "a'; Remove-Item x; '", n: 'plain name.txt' };
  assert.equal(fillCall('run', { command: 'type {{item}}' }, known).command, "type 'a''; Remove-Item x; '''");
  assert.equal(fillCall('run', { command: 'cat "{{item}}"' }, known, true).command, "cat 'a'\\''; Remove-Item x; '\\'''");
  assert.equal(fillCall('run', { command: 'type "C:\\in\\{{n}}"' }, known).command, 'type "C:\\in\\plain name.txt"');
  assert.throws(() => fillCall('run', { command: 'type "C:\\in\\{{item}}"' }, known), /would change the command/);
  assert.equal(fillCall('write', { text: '{{item}}' }, known).text, known.item);
});
