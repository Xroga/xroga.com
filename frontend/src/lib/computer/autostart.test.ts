import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const helperPath = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));

/** In the default mode a file that will later run by itself is asked about; an ordinary file is not. */
test('Windows helper: writing where programs start by themselves needs Allow', { skip: process.platform !== 'win32' }, () => {
  const script = `
$ast = [Management.Automation.Language.Parser]::ParseFile('${helperPath('windows.ps1')}', [ref]$null, [ref]$null)
foreach ($f in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $true)) {
  if ($f.Name -in 'Get-RealPath', 'Resolve-Safe', 'Test-Autostart', 'Test-NeedsApproval') { Invoke-Expression $f.Extent.Text }
}
foreach ($line in $ast.Extent.Text -split "\`n") { if ($line -match '^\\$(secretPaths|readOnlyCommand|autostartPaths) =') { Invoke-Expression $line } }
$state = @{ mode = 'auto' }
$a = { param($op, $path, $to) [bool](Test-NeedsApproval $op ([pscustomobject]@{ path = $path; to = $to })) }
@(
  (& $a 'write' '~\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\x.bat')
  (& $a 'write' '~\\Documents\\WindowsPowerShell\\Microsoft.PowerShell_profile.ps1')
  (& $a 'edit' '~\\Documents\\PowerShell\\profile.ps1')
  (& $a 'copy' '~\\x.bat' '~\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\x.bat')
  (& $a 'write' '~\\project\\.git\\hooks\\pre-commit')
  (& $a 'write' '~\\Documents\\notes.txt')
  (& $a 'move' '~\\Downloads\\a.pdf' '~\\Documents\\a.pdf')
) -join ','
`;
  const dir = mkdtempSync(join(tmpdir(), 'xroga-autostart-'));
  try {
    writeFileSync(join(dir, 't.ps1'), script);
    const out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 't.ps1')], { encoding: 'utf8' });
    assert.equal(out.trim(), 'True,True,True,True,True,False,False');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Mac and Linux helper: writing where programs start by themselves needs Allow', () => {
  const script = `
import ast, json, os, re, sys
tree = ast.parse(open(sys.argv[1], encoding='utf-8').read())
env = {'os': os, 're': re, 'HOME': '/home/u', 'STATE': {'mode': 'auto'}}
for node in tree.body:
    names = [t.id for t in getattr(node, 'targets', []) if isinstance(t, ast.Name)]
    if (isinstance(node, ast.FunctionDef) and node.name in ('needs_approval', 'autostart')) or set(names) & {'READ_ONLY', 'AUTOSTART'}:
        exec(compile(ast.Module([node], []), 'h', 'exec'), env)
ask = env['needs_approval']
print(json.dumps([ask('write', {'path': p}) for p in ('~/.bashrc', '/home/u/.zshrc', '~/Library/LaunchAgents/x.plist', '~/.config/autostart/x.desktop', 'p/.git/hooks/pre-commit', '~/notes.txt')] + [ask('copy', {'path': '~/a', 'to': '~/.profile'})]))
`;
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const out = execFileSync(python, ['-c', script, helperPath('unix.py')], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [true, true, true, true, true, false, true]);
});

test('Mac and Linux helper: screen pictures, mouse and keys ask unless the mode is full, as on Windows', () => {
  const script = `
import ast, json, os, re, sys
tree = ast.parse(open(sys.argv[1], encoding='utf-8').read())
env = {'os': os, 're': re, 'HOME': '/home/u', 'STATE': {'mode': 'auto'}}
for node in tree.body:
    names = [t.id for t in getattr(node, 'targets', []) if isinstance(t, ast.Name)]
    if (isinstance(node, ast.FunctionDef) and node.name in ('needs_approval', 'autostart')) or set(names) & {'READ_ONLY', 'AUTOSTART'}:
        exec(compile(ast.Module([node], []), 'h', 'exec'), env)
asked = [env['needs_approval'](op, {}) for op in ('see', 'click', 'type', 'keys', 'mouse')]
env['STATE']['mode'] = 'full'
print(json.dumps(asked + [env['needs_approval']('type', {})]))
`;
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const out = execFileSync(python, ['-c', script, helperPath('unix.py')], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [true, true, true, true, true, false]);
});
