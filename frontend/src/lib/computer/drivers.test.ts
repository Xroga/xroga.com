import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../../public/connect/pcdoctor.ps1', import.meta.url));

test('driver cleanup never picks a boot-critical driver', () => {
  assert.match(readFileSync(script, 'utf8'), /Where-Object BootCritical/);
});

test('older catalog drivers and install results are named', { skip: process.platform !== 'win32' }, () => {
  // Only the two pure functions are loaded; nothing on this computer is read or changed.
  const run = `
$e = $null; $ast = [Management.Automation.Language.Parser]::ParseFile('${script.replace(/'/g, "''")}', [ref]$null, [ref]$e)
foreach ($n in 'Test-CatalogOlder', 'Get-InstallVerdict') { . ([scriptblock]::Create($ast.Find({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $n }, $true).Extent.Text)) }
"$(Test-CatalogOlder '3/1/2020' ([datetime]'2024-05-01'))"
"$(Test-CatalogOlder '6/1/2025' ([datetime]'2024-05-01'))"
"$(Test-CatalogOlder 'unknown' ([datetime]'2024-05-01'))"
"$(Test-CatalogOlder '3/1/2020' $null)"
Get-InstallVerdict 3010
Get-InstallVerdict 259
"errors=$($e.Count)"`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', run], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.deepEqual(out.slice(0, 4), ['True', 'False', 'False', 'False']);
  assert.match(out[4], /restart/);
  assert.match(out[5], /Nothing changed/);
  assert.equal(out[6], 'errors=0');
});
