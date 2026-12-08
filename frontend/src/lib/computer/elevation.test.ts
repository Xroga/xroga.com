import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const helper = fileURLToPath(new URL('../../../public/connect/unix.py', import.meta.url));
const python = ['python3', 'python'].find((name) => spawnSync(name, ['--version']).status === 0);

/** Takes the two functions out of the helper and runs them, without starting its server. */
const PROBE = `
import ast, json, re, shlex, shutil, sys
tree = ast.parse(open(sys.argv[1], encoding='utf-8').read())
wanted = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('elevated', 'needs_approval')
          or isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '') == 'READ_ONLY']
env = {'re': re, 'json': json, 'shlex': shlex, 'shutil': shutil, 'STATE': {'mode': 'auto'}, 'MAC': True}
exec(compile(ast.Module(wanted, []), 'helper', 'exec'), env)
mac = env['elevated']('echo "a" \\ b', "/Users/a b")
print(json.dumps({'mac': mac, 'admin': env['needs_approval']('run', {'command': 'whoami', 'admin': True}), 'plain': env['needs_approval']('run', {'command': 'whoami'})}))
`;

test('on a Mac an administrator command goes to the system password window and is always approved first', { skip: !python }, () => {
  const seen = JSON.parse(execFileSync(python!, ['-c', PROBE, helper], { encoding: 'utf8' }));
  assert.deepEqual(seen.mac.slice(0, 2), ['osascript', '-e']);
  assert.equal(seen.mac[2], `do shell script "cd '/Users/a b' && echo \\"a\\" \\\\ b" with administrator privileges`);
  assert.equal(seen.admin, true);
  assert.equal(seen.plain, false);
});
