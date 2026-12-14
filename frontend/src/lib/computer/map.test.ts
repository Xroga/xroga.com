import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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

test('a personal folder called Windows is still searched', () => {
  const source = readFileSync(fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)), 'utf8');
  const noise = /^\$script:noise = (.*)$/m.exec(source)![1]!;
  assert.match(noise, /'\/Windows'/);
  assert.doesNotMatch(noise, /'Windows'/);
});
