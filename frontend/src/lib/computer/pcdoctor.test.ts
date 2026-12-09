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
