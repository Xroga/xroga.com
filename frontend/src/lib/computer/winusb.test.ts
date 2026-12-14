import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the USB tool’s messages never become part of what a function returns', () => {
  const script = readFileSync(new URL('../../../public/connect/winusb.ps1', import.meta.url), 'utf8');
  for (const name of ['Say', 'Stop-With']) {
    const line = script.split('\n').find(row => row.startsWith(`function ${name}(`));
    assert.match(line ?? '', /\[Console\]::Out\.WriteLine/, name);
  }
});
