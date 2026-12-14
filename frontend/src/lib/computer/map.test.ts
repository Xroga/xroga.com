import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { describeMap, rememberMap } from './map';

test('the short map stays short and says there is more', () => {
  rememberMap({ projects: Array.from({ length: 60 }, (_, i) => `C:\\Users\\a\\code\\project-${i}`), programs: [{ name: 'Git' }, { name: 'VS Code' }] });
  assert.match(describeMap(), /project-0.*and \d+ more/s);
  assert.match(describeMap(), /Git, VS Code/);
  assert.ok(describeMap().length < 800);
  rememberMap(undefined);
  assert.equal(describeMap(), '');
});

test('the Windows helper maps a project and finds it by name', { skip: process.platform !== 'win32' }, () => {
  const home = mkdtempSync(join(tmpdir(), 'xmap-'));
  try {
    mkdirSync(join(home, 'Work', 'shop-site', 'node_modules', 'inner'), { recursive: true });
    writeFileSync(join(home, 'Work', 'shop-site', 'package.json'), '{}');
    const helper = fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url));
    const run = `$e = $null; $ast = [Management.Automation.Language.Parser]::ParseFile('${helper.replace(/'/g, "''")}', [ref]$null, [ref]$e)
. ([scriptblock]::Create($ast.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'Get-ComputerMap' }, $true).Extent.Text))
$env:USERPROFILE = '${home.replace(/'/g, "''")}'
Get-ComputerMap 'shop' | ConvertTo-Json -Depth 4`;
    const found = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', run], { encoding: 'utf8', timeout: 90_000 })) as { projects: string[] };
    assert.ok(found.projects.some(path => path.endsWith(join('Work', 'shop-site'))), JSON.stringify(found.projects));
    assert.ok(!found.projects.some(path => path.includes('node_modules')));
  } finally { rmSync(home, { recursive: true, force: true }); }
});
