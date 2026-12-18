import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = readFileSync(fileURLToPath(new URL('../../../public/connect/winusb.ps1', import.meta.url)), 'utf8');
const write = script.slice(script.indexOf('function Write-Installer'), script.indexOf("switch ($Mode)"));
const at = (text: string) => { const i = write.indexOf(text); assert.ok(i >= 0, text); return i; };

test('a built installer is kept after a failed write and reused, never when it holds Wi-Fi passwords', () => {
  const mark = at('Set-Content -LiteralPath (Join-Path $work '); assert.ok(mark > at('Copy-Item -LiteralPath $from'), 'the marker comes only after everything is built');
  assert.ok(mark < at('Erasing disk'), 'and before the stick is touched');
  assert.match(write, /\$cached = \(-not \$Wifi\)/);
  assert.match(write, /\(\$finished -or \$Wifi\)/);
  assert.ok(at('$finished = $true') > at('Test-Drive $letter'));
});

test('the big image is packed lightly only when the stick has room', () => {
  assert.match(write, /\$d\.Size -ge 14GB\) \{ 'Fast' \} else \{ 'Max' \}/);
});

test('a read-only drive can be traced to Windows or to the stick itself, without changing anything', () => {
  assert.match(script, /'WriteLock' \{ Show-WriteLock \}/);
  const helper = script.slice(script.indexOf('function Initialize-Wp'), script.indexOf('# Lifts every lock'));
  const lock = script.slice(script.indexOf('function Show-WriteLock'), script.indexOf("switch ($Mode)"));
  assert.match(helper, /MODE SENSE|0x1A/);
  assert.doesNotMatch(helper + lock, /Set-Disk|Clear-Disk|Format-Volume|Remove-Item|0x2A/);
});

test('Unlock only lifts settings, asks the drive after each step and never erases', () => {
  const unlock = script.slice(script.indexOf('function Show-Unlock'), script.indexOf('# Wipes the drive and rebuilds it'));
  assert.match(unlock, /if \(\$Fix\)/);
  assert.match(unlock, /pnputil/);
  assert.match(unlock, /AFTER RESTARTING THE DEVICE/);
  assert.doesNotMatch(unlock, /Clear-Disk|Format-Volume|Remove-Item|'clean'|\bclean\b/);
  assert.match(script, /'Unlock' \{ Show-Unlock \}/);
});

test('Reformat is gated like any erase, tries wipe and rebuild, and tests writing afterwards', () => {
  const body = script.slice(script.indexOf('function Show-Reformat'), script.indexOf('# Who is making a drive read-only'));
  assert.match(body, /Get-Target -AllowLocked/);
  assert.match(body, /Clear-Disk/);
  assert.match(body, /xroga-write-test\.txt/);
  assert.match(script, /'Reformat' \{ Show-Reformat \}/);
  assert.match(script, /if \(-not \$Erase\) \{ Stop-With/);
  assert.match(script, /\$d\.IsBoot -or \$d\.IsSystem/);
});

test('a write stops at once, and says so, when the stick locks itself mid-job', () => {
  const watched = script.slice(script.indexOf('function Copy-Watched'), script.indexOf('function Get-GB'));
  assert.match(watched, /IsReadOnly/);
  assert.match(watched, /return 'locked'/);
  assert.match(script, /\$result -eq 'locked'/);
});
test('nothing in the tool ever turns write protection on', () => {
  assert.doesNotMatch(script, /IsReadOnly \$true/);
  assert.doesNotMatch(script, /attributes disk set readonly/i);
  assert.doesNotMatch(script, /WriteProtect -Value 1/);
});

test('Reformat tries a quick pass and then a deep pass before blaming the stick', () => {
  const body = script.slice(script.indexOf('function Show-Reformat'), script.indexOf('# Who is making a drive read-only'));
  assert.match(body, /clean all/);
  assert.match(body, /-Full/);
  assert.match(body, /& \$pass \$false/);
  assert.match(body, /& \$pass \$true/);
  assert.match(body, /another USB port/);
});

test('a locked stick is proven usable for installing by reading only, never writing to it', () => {
  const body = script.slice(script.indexOf('function Test-ReadOnlyInstaller'), script.indexOf('# Second way to boot the stick virtually'));
  assert.match(body, /Export-Image/);
  assert.match(body, /DestinationImageFile:\$copy/);
  assert.doesNotMatch(body, /Set-Content|Out-File|Add-Content|Clear-Disk|Format-Volume|\/Apply-Image|Copy-Item/);
  assert.match(script, /'VerifyImage' \{ Test-ReadOnlyInstaller \}/);
});

test('a stick that stays locked after Reformat is checked for installing by reading, automatically', () => {
  const body = script.slice(script.indexOf('function Show-Reformat'), script.indexOf('# Who is making a drive read-only'));
  assert.match(body, /Test-ReadOnlyInstaller/);
  assert.match(body, /sources\\boot\.wim/);
});

test('BootTest boots the stick in a virtual computer, read only, and cleans up', () => {
  const body = script.slice(script.indexOf('function Test-BootWithQemu'), script.indexOf('# Who is making a drive read-only'));
  assert.match(body, /readonly=on/);
  assert.match(body, /New-VM/);
  assert.match(body, /Remove-VM/);
  assert.match(body, /IsOffline \$false/);
  assert.match(script, /'BootTest' \{ Test-BootInVirtualComputer \}/);
  assert.doesNotMatch(body, /Clear-Disk|Format-Volume|Set-Content|\/Apply-Image/);
});

test('the read-only installer check also reads what a real computer firmware needs', () => {
  const body = script.slice(script.indexOf('function Test-ReadOnlyInstaller'), script.indexOf('# Second way to boot the stick virtually'));
  assert.match(body, /Get-AuthenticodeSignature/);
  assert.match(body, /FAT32/);
  assert.match(body, /4GB/);
  assert.doesNotMatch(body, /Set-Content|Out-File|Add-Content|Clear-Disk|Format-Volume|Copy-Item/);
});
