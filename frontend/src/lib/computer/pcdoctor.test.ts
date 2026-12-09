import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const script = readFileSync(join(process.cwd(), 'frontend/public/connect/pcdoctor.ps1'), 'utf8');

test('the PC Doctor script is plain ASCII so Windows PowerShell reads it the same everywhere', () => {
  assert.equal([...script].filter(ch => ch.charCodeAt(0) > 127).length, 0);
});

test('the PC Doctor script has every mode, never deletes drivers, and refuses admin work without admin', () => {
  for (const mode of ['Audit', 'Backup', 'Updates', 'Install', 'OldDrivers', 'Repair']) assert.ok(script.includes(`'${mode}'`), mode);
  for (const step of ['dism-restore', 'sfc', 'wu-reset', 'net-reset', 'spooler-clear', 'restart-device']) assert.ok(script.includes(`'${step}'`), step);
  assert.ok(!/Remove-WindowsDriver|delete-driver.*\/force/i.test(script), 'never force-remove a driver');
  assert.ok(script.indexOf('export-driver $v.Driver') < script.indexOf('delete-driver $v.Driver'), 'each package is exported before it is removed');
  for (const mode of ['Hardware', 'FindDriver', 'GetDriver', 'InstallInf', 'RemoveOld']) assert.ok(script.includes(`'${mode}'`), mode);
  assert.match(script, /REFUSED: .*without a valid/);
  assert.match(script, /NEEDS_ADMIN/);
  assert.match(script, /pnputil\.exe \/export-driver/);
  assert.match(script, /Checkpoint-Computer/);
});

test('the security and speed modes quarantine instead of deleting and never weaken Defender', () => {
  for (const mode of ['Threats', 'ScanPath', 'Quarantine', 'RestoreQuarantine', 'BlockNet', 'Slow', 'Clean', 'StartupOff', 'StartupOn']) assert.ok(script.includes(`'${mode}'`), mode);
  const quarantine = script.slice(script.indexOf('function Run-Quarantine'), script.indexOf('function Run-RestoreQuarantine'));
  assert.match(quarantine, /Move-Item -LiteralPath \$full/);
  assert.ok(!/Remove-Item -LiteralPath \$full/.test(quarantine), 'the file itself is never deleted');
  assert.ok(quarantine.includes('REFUSED: files inside C:\\Windows'));
  assert.ok(!/Set-MpPreference|Add-MpPreference|DisableRealtimeMonitoring\s*\$true|netsh advfirewall set .* off/i.test(script), 'Defender and the firewall are never weakened');
  assert.match(script, /AddDays\(-2\)/);
  const clean = script.slice(script.indexOf('function Get-CleanTargets'), script.indexOf('function Run-Clean'));
  for (const personal of ['Recycle', 'Downloads', 'Documents', 'Desktop', 'Pictures']) assert.ok(!clean.includes(personal) || personal === 'Downloads' && clean.includes('Windows Update downloads'), personal);
});

test('the threat hunt never excludes a program because of text in its command line', () => {
  assert.ok(!script.includes("-notmatch 'https://xroga"), 'no URL-fragment exclusion');
  assert.ok(!/-ne 'msmpeng\.exe'|-notmatch 'MsMpEng'/i.test(script), 'no name-only exclusion');
  assert.ok(script.includes('function Test-XrogaHelper'));
});
