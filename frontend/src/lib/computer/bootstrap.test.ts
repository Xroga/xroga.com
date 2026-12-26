import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { connectFile } from './store';

const dir = (name: string) => readFileSync(fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url)), 'utf8');
const key = 'b'.repeat(64);

test('the downloaded Windows file saves the helper and runs it as a file, with no remote-script pipe', () => {
  const lines = connectFile(key, 'https://xroga.com').split('\r\n').filter(Boolean);
  assert.deepEqual(lines.map(line => line.split(' ')[0]), ['@echo', 'title', 'set', 'set', 'if', 'curl.exe', 'if', 'powershell.exe']);
  const text = lines.join('\n');
  assert.doesNotMatch(text, /\b(iex|invoke-expression|irm|invoke-restmethod|downloadstring|-enc(odedcommand)?|-windowstyle\s+hidden|-command)\b/i);
  assert.doesNotMatch(text, /bypass/i);
  assert.match(text, /curl\.exe -fsS -o "%LOCALAPPDATA%\\Xroga\\connect\.ps1" "https:\/\/xroga\.com\/connect\/windows\.ps1"/);
  assert.match(text, /powershell\.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%LOCALAPPDATA%\\Xroga\\connect\.ps1"$/);
  assert.ok(Buffer.byteLength(connectFile(key, 'https://xroga.com')) < 1024, 'every byte stays reviewable');
});

test('no Windows helper file pipes a download into a shell or registers a browser launch through cmd.exe', () => {
  for (const name of ['windows.ps1', 'cloud.ps1']) {
    const text = dir(name);
    assert.doesNotMatch(text, /\|\s*iex\b/i, name);
    assert.doesNotMatch(text, /Invoke-Expression/i, name);
    assert.doesNotMatch(text, /Set-ItemProperty[^\n]*cmd\.exe/i, name);
    assert.doesNotMatch(text, /New-Item -Path "\$protocol/i, name);
  }
});
