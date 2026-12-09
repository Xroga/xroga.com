import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const helper = readFileSync(new URL('../../../public/connect/windows.ps1', import.meta.url), 'utf8');

test('an old PowerShell (Windows 7 and 8) is told what to install before anything else runs', () => {
  const guard = helper.indexOf('$PSVersionTable.PSVersion.Major -lt 5');
  assert.ok(guard > 0);
  assert.ok(guard < helper.indexOf('Add-Type -AssemblyName Microsoft.VisualBasic'));
  assert.match(helper, /Windows Management Framework 5\.1/);
  assert.match(helper, /Service Pack 1/);
});

test('the self check reports the Windows version, language and every antivirus product', () => {
  assert.match(helper, /'Windows version'/);
  assert.match(helper, /root\/SecurityCenter2 -ClassName AntiVirusProduct/);
  assert.match(helper, /'Antivirus products'/);
});

test('the local server refuses other websites, other hosts and wrong keys, and the key never reaches commands', () => {
  assert.match(helper, /\$headers\['host'\] -ne "127\.0\.0\.1:\$port"/);
  assert.match(helper, /\$origins -notcontains \$headers\['origin'\]/);
  assert.match(helper, /Test-Key/);
  assert.match(helper, /\$env:XROGA_KEY = \$null/);
  assert.match(helper, /Hide-Secrets/);
});

test('the helper stays plain ASCII so every Windows code page reads it', () => {
  assert.equal(/[^\x00-\x7F]/.test(helper), false);
});

const unix = readFileSync(new URL('../../../public/connect/unix.py', import.meta.url), 'utf8');

test('the Mac and Linux helper can take a picture, list screens, check itself and report hardware', () => {
  for (const needle of ["op == 'selfcheck'", "op == 'displays'", "op == 'see'", "op == 'windows'", "'hardware': hardware()", 'screencapture', 'data:image/jpeg;base64,']) assert.ok(unix.includes(needle), needle);
});

test('the Mac and Linux helper keeps the same safety rules as the Windows one', () => {
  assert.match(unix, /hmac\.compare_digest/);
  assert.match(unix, /origin not in ORIGINS/);
  assert.match(unix, /os\.environ\.pop\('XROGA_KEY'/);
  assert.match(unix, /if op in \('see', 'click', 'type', 'keys', 'mouse'\):\n\s+return mode == 'ask'/);
});

test('both helpers refuse archive entries that would land outside the target folder', () => {
  assert.match(helper, /Unsafe path in the archive/);
  assert.match(unix, /Unsafe path in the archive/);
  assert.match(unix, /does not exist yet or is empty/);
});

test('both helpers can append to a file so a large project is sent in pieces', () => {
  assert.match(helper, /\$a\.append -eq \$true/);
  assert.match(unix, /'ab' if a\.get\('append'\) is True/);
});
