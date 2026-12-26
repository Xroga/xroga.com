import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { runTask, type AgentDeps, type Reply, type ToolAnswer } from './agent';
import { advance, fill, fillCall } from './program';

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
  const bad = "a'; Remove-Item x; '", known = { item: bad, sub: '$(calc)', n: 'plain name.txt', back: 'end\\' };
  const run = (command: string, posix = false, on?: string) => fillCall('run', { command, ...(on ? { on } : {}) }, known, posix).command;
  assert.equal(run('type {{item}}'), "type 'a''; Remove-Item x; '''");
  assert.equal(run('type "{{item}}"; b'), "type 'a''; Remove-Item x; '''; b");
  assert.equal(run('cat "{{item}}"', true), "cat 'a'\\''; Remove-Item x; '\\'''");
  assert.equal(run('type "C:\\in\\{{n}}"'), 'type "C:\\in\\plain name.txt"');
  assert.equal(run('type {{n}}'), "type 'plain name.txt'");
  assert.equal(run('echo {{other}} {{n}}'), "echo {{other}} 'plain name.txt'");
  // Inside other quotes, after a comment, a here-string or an escape, nothing that could end or escape them gets in.
  for (const command of ['echo "a {{item}} b"', 'echo "a {{sub}} b"', "echo 'a {{item}} b'", 'type "C:\\in\\{{item}}"', "# don't\necho \"it's {{sub}} y\"", "@'\n {{item}} \n'@", 'echo `" {{sub}} `"', 'python -c "print( {{sub}} )"', 'echo {{sub}}{{sub}}', 'type x{{item}}', 'echo "{{item}}{{sub}}"'])
    assert.throws(() => run(command), /would change the command/, command);
  assert.equal(run('echo \\" {{sub}}', true), "echo \\\" '$(calc)'");
  assert.throws(() => run('echo "\\" {{sub}} "', true), /would change the command/);
  assert.throws(() => run("echo $'it\\'s {{sub}} y'", true), /would change the command/);
  // Where the quotes cannot be told, a name with a space or a leading dash would become several arguments or an option.
  for (const command of ['# x\nrm {{n}}', 'd=$(date); rm {{n}}', 'd=${x}; rm {{n}}', 'rm x{{n}}', 'rm "a"{{n}}"b"', 'echo "hi {{back}}" {{item}}']) assert.throws(() => run(command, true), /would change the command/, command);
  assert.throws(() => run('type {{item}}', false, 'me@pc'), /another computer/);
  assert.equal(fillCall('write', { text: '{{item}}' }, known).text, bad);
});

test('PowerShell and bash read such a value as one plain argument', () => {
  const item = "it's $(1+1) `; \"q\" & | > typo\u2019s; 1+1 -Force\ntwo lines";
  if (process.platform === 'win32') {
    const command = String(fillCall('run', { command: '[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes({{item}}))' }, { item }).command);
    const out = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { encoding: 'utf8' }).stdout.trim();
    assert.equal(Buffer.from(out, 'base64').toString('utf16le'), item);
  }
  const bash = process.platform === 'win32' ? undefined : spawnSync('bash', ['-c', String(fillCall('run', { command: 'printf %s {{item}}' }, { item }, true).command)], { encoding: 'utf8' });
  if (bash) assert.equal(bash.stdout, item);
});

test('a loop takes any shape a result comes in', () => {
  const run = (output: string) => ({ id: 1, running: false, exitCode: 0, output });
  const rounds = (each: unknown, f: unknown) => {
    const done: unknown[] = [];
    for (let { call, rest } = advance([{ each, do: [{ tool: 'read', args: { path: '{{item}}' } }] }], { f }); call; { call, rest } = advance(rest, { f })) done.push(call.args!.path);
    return done;
  };
  assert.deepEqual(rounds('{{f}}', run('a.txt\r\nb.txt\r\n')), ['a.txt', 'b.txt']);
  assert.deepEqual(rounds('{{f.output}}', run('["a","b"]')), ['a', 'b']);
  assert.deepEqual(rounds('{{f}}', run('{"n":1}')), [{ n: 1 }]);
  assert.deepEqual(rounds('{{f}}', run('')), []);
  assert.deepEqual(rounds('{{f}}', { path: 'C:\\', total: 2, entries: ['a', 'b'] }), ['a', 'b']);
  assert.throws(() => rounds('{{f}}', { a: [1], b: [2] }), /several lists/);
  // The end of a line is no part of a path, and stays where it is in a file's own text.
  assert.equal(fillCall('run', { command: 'type {{f}}' }, { f: run('a b.txt\r\n') }).command, "type 'a b.txt'");
  assert.equal(fillCall('write', { text: '{{f.text}}' }, { f: { text: 'x\n' } }).text, 'x\n');
});
