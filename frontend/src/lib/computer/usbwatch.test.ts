import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = readFileSync(fileURLToPath(new URL('../../../public/connect/winusb.ps1', import.meta.url)), 'utf8');
const fn = script.slice(script.indexOf('function Copy-Watched'), script.indexOf('function Get-GB'));

const run = (code: string) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', code], { encoding: 'utf8', timeout: 120_000 }).trim();

test('a copy is stopped the moment the drive vanishes and finishes normally while it is there', { skip: process.platform !== 'win32', timeout: 150_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'xroga-watch-'));
  try {
    const from = join(dir, 'from'); const gone = join(dir, 'gone'); const ok = join(dir, 'ok');
    const out = run(`${fn}
      New-Item -ItemType Directory -Force '${from}','${gone}','${ok}' | Out-Null
      $b = New-Object byte[] (64MB); (New-Object Random).NextBytes($b)
      1..6 | ForEach-Object { [IO.File]::WriteAllBytes('${from}\\f' + $_, $b) }
      $r1 = Copy-Watched '${from}' '${ok}' { $true }
      $n = 0
      $r2 = Copy-Watched '${from}' '${gone}' { $script:n++; $script:n -lt 2 } 180 @('/IPG:300')
      "$r1 $r2"`);
    assert.equal(out, 'ok gone');
    assert.equal(existsSync(join(dir, 'ok', 'f6')), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a drive that is lost produces one plain instruction, not a retry', () => {
  assert.match(script, /different USB port/);
  assert.match(script, /without erasing or rebuilding/);
  assert.match(script, /Stop-Lost 'disconnected while it was being written'/);
});
