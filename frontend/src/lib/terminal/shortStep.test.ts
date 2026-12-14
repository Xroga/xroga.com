import assert from 'node:assert/strict';
import test from 'node:test';
import { shortStep } from './shortStep';

test('a long command reads as one short line', () => {
  assert.equal(shortStep('Ran powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\\winusb.ps1 -Mode List'), 'Ran winusb.ps1 -Mode List');
  assert.equal(shortStep('Running Invoke-WebRequest https://xroga.com/connect/winusb.ps1 -OutFile $env:TEMP\\winusb.ps1'), 'Running Invoke-WebRequest winusb.ps1 -OutFile winusb.ps1');
  assert.equal(shortStep("Ran Get-ChildItem C:\\Users\\sam\\Downloads\\Xroga"), 'Ran Get-ChildItem Xroga');
  assert.ok(shortStep(`Ran ${'x'.repeat(300)}`).length <= 76);
});

test('a step that is not a command is left as written', () => {
  assert.equal(shortStep('Checking the drive'), 'Checking the drive');
  assert.equal(shortStep('Ran a command'), 'Ran a command');
});
