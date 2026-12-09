import assert from 'node:assert/strict';
import test from 'node:test';
import { iconForCommand, iconForFile, iconForTarget, isStepIcon, STEP_ICON_KEYS } from './stepIcons';
import { stepLabel } from '../computer/narration';

test('a command gets the picture of what it does, and an unknown one is a terminal', () => {
  assert.equal(iconForCommand('winget install --id Mozilla.Firefox'), 'package');
  assert.equal(iconForCommand('Get-MpComputerStatus'), 'shield');
  assert.equal(iconForCommand('pnputil /enum-drivers'), 'cpu');
  assert.equal(iconForCommand('ping 8.8.8.8'), 'network');
  assert.equal(iconForCommand('sfc /scannow'), 'wrench');
  assert.equal(iconForCommand('Get-Process | Sort CPU'), 'activity');
  assert.equal(iconForCommand('git status'), 'git-branch');
  assert.equal(iconForCommand('somethingelse --flag'), 'terminal');
});

test('files and things being opened are told apart by what they are', () => {
  assert.equal(iconForFile('C:/a/photo.JPG'), 'image');
  assert.equal(iconForFile('C:/a/store.ts'), 'file-code');
  assert.equal(iconForFile('C:/a/notes.txt'), 'file-text');
  assert.equal(iconForFile('C:/a/site.zip'), 'archive');
  assert.equal(iconForTarget('https://xroga.com'), 'globe');
  assert.equal(iconForTarget('C:/Users/me/Downloads/'), 'folder-open');
  assert.equal(iconForTarget('setup.exe'), 'app-window');
  assert.equal(iconForTarget('ms-settings:windowsupdate'), 'cog');
});

test('every computer tool names a picture that exists, so no step is left without one', () => {
  const tools = ['info', 'list', 'read', 'search', 'largest', 'duplicates', 'run', 'open', 'write', 'edit', 'mkdir', 'copy', 'move', 'zip', 'unzip', 'delete', 'see', 'screen', 'windows', 'ocr', 'look', 'record', 'displays', 'selfcheck', 'registry', 'processes', 'endprocess', 'click', 'type', 'keys', 'mouse', 'window', 'clipboard', 'input', 'wait', 'browser', 'save_build', 'unknown_future_tool'];
  for (const tool of tools) assert.ok(isStepIcon(stepLabel(tool, { path: 'C:/x/y.ts', command: 'dir', target: 'https://a.b' }).icon), tool);
  assert.ok(new Set(tools.map(tool => stepLabel(tool, { path: 'C:/x/y.ts' }).icon)).size >= 18);
  assert.equal(new Set(STEP_ICON_KEYS).size, STEP_ICON_KEYS.length);
});
