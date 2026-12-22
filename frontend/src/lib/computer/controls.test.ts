import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { describeCall } from './agent';
import { unchanged } from './proof';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';

test('reading a table is free on both helpers and changing a cell asks outside full access', () => {
  const script = `import sys\nsource=open(sys.argv[1],encoding='utf-8').read().rsplit('\\nmain()',1)[0]\nns={}; exec(compile(source,'unix.py','exec'),ns)\nout=[]\nfor mode in ('ask','auto','full'):\n    ns['STATE']['mode']=mode\n    out+=[ns['needs_approval']('table',{'window':'w'}), ns['needs_approval']('table',{'window':'w','row':1})]\nprint(''.join('1' if x else '0' for x in out))`;
  assert.equal(execFileSync(python, ['-c', script, helper('unix.py')], { encoding: 'utf8' }).trim(), '010100');
  assert.match(readFileSync(helper('windows.ps1'), 'utf8'), /if \(\$op -eq 'table'\) \{ return \(\$null -ne \$a\.row\) \}/);
});

test('a table read is described and recorded as a look, a cell change as a change', () => {
  assert.equal(describeCall('table', { window: 'Stock' }), 'Read the table in Stock');
  assert.equal(describeCall('table', { window: 'Stock', row: 2, column: 'Count', text: '12' }), 'Set row 2, column Count to "12" in Stock');
  const turn = (args: Record<string, unknown>) => [{ tool: 'table', args, result: '{}' }];
  assert.equal(unchanged(turn({ window: 'Stock' }), 'Saved to ~/x.txt'), true);
  assert.equal(unchanged(turn({ window: 'Stock', row: 1 }), 'done'), false);
});

test('a Store app is one window, and two windows with one title can still be told apart', () => {
  const helper = readFileSync(new URL('../../../public/connect/windows.ps1', import.meta.url), 'utf8');
  const part = (name: string) => { const from = helper.indexOf(`function ${name}`); return helper.slice(from, helper.indexOf('\n}', from)); };
  // Calculator, Settings and Photos hold same-named parts: listed as pop-ups they made every such app "several windows".
  assert.match(part('Get-Windows'), /ApplicationFrameWindow[\s\S]*\$info\.Name -cne \$frame/);
  assert.match(part('Find-Window'), /\(window \$number\)/);
  assert.match(part('Find-Window'), /NativeWindowHandle -eq \$number/);
});
