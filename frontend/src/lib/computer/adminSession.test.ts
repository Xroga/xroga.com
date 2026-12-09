import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const helper = readFileSync(new URL('../../../public/connect/windows.ps1', import.meta.url), 'utf8');

test('Windows asks for administrator rights once per connection and keeps the worker private', () => {
  assert.match(helper, /function Start-AdminSession/);
  // The first administrator command asks; later ones in the same connection do not.
  assert.match(helper, /\$a\.admin -eq \$true\) -and -not \(Test-AdminSession\)/);
  // The worker is handed to Windows as text: no script file and no secret is ever written to disk or a command line.
  assert.match(helper, /-EncodedCommand/);
  assert.ok(!/admin-worker\.(ps1|json)/.test(helper));
  // A per-session secret is required on every request; it reaches the client through its input, never a command line.
  assert.match(helper, /RandomNumberGenerator\]::Create/);
  assert.match(helper, /\[string\]\$req\.secret -ne \[string\]\$c\.secret/);
  assert.ok(!/-Command[^
]*\$state\.admin\.secret/.test(helper));
  // Only this user may open the private pipe, and only a program this helper started is served.
  assert.match(helper, /PipeAccessRule\(\$sid, 'ReadWrite', 'Allow'\)/);
  assert.match(helper, /GetNamedPipeClientProcessId/);
  assert.match(helper, /ParentProcessId -eq \[uint32\]\$c\.parent/);
  // Commands travel over the pipe and run from a folder only administrators and SYSTEM can write.
  assert.match(helper, /S-1-5-32-544/);
  assert.match(helper, /\[IO\.Directory\]::CreateDirectory\(\$dir, \$security\)/);
  assert.match(helper, /ReparsePoint/);
  assert.match(helper, /\[IO\.File\]::WriteAllBytes\(\$file/);
  assert.ok(!/Set-Content -LiteralPath \$commandFile/.test(helper));
  // The worker ends with the connection, when its helper is gone, and after 30 idle minutes; the person is told.
  assert.match(helper, /Test-Parent/);
  assert.match(helper, /TotalMinutes -gt 30/);
  assert.match(helper, /Stop-AdminSession\r?\n\s*\$listener\.Stop\(\)/);
  assert.match(helper, /Administrator session started/);
  assert.match(helper, /Administrator session ended/);
});
