import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const helper = readFileSync(new URL('../../../public/connect/windows.ps1', import.meta.url), 'utf8');

test('Windows asks for administrator rights once per connection and keeps the worker private', () => {
  assert.match(helper, /function Start-AdminSession/);
  // The first administrator command asks; later ones in the same connection do not.
  assert.match(helper, /\$a\.admin -eq \$true\) -and -not \(Test-AdminSession\)/);
  // Only this user may open the pipe, and every request must carry the secret that lives only in memory.
  assert.match(helper, /PipeAccessRule\(\$sid, 'ReadWrite', 'Allow'\)/);
  assert.match(helper, /RNGCryptoServiceProvider/);
  assert.match(helper, /\$req\.secret -ne \$c\.secret/);
  // The secret goes to the command through its input, never on a command line.
  assert.ok(!/-Command[^\n]*\$state\.admin\.secret/.test(helper));
  assert.match(helper, /StandardInput\.WriteLine\(\$state\.admin\.secret\)/);
  // The worker ends with the connection: on quit, when its helper is gone, and in the helper's cleanup.
  assert.match(helper, /Test-Parent/);
  assert.match(helper, /Stop-AdminSession\r?\n\s*\$listener\.Stop\(\)/);
  assert.match(helper, /\{ quit = \$true \}/);
});
