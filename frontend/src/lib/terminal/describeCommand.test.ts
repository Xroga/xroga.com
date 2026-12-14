import assert from 'node:assert/strict';
import test from 'node:test';
import { describeCommand } from './describeCommand';

const did = (command: string) => describeCommand(command).did;

test('each kind of work reads as itself', () => {
  assert.equal(did('winget install --id Git.Git -e --silent'), 'Installed Git.Git');
  assert.equal(did('npm install express'), 'Installed express');
  assert.equal(did('npm test'), 'Ran the tests');
  assert.equal(did('npm run build'), 'Built the project');
  assert.equal(did('Invoke-WebRequest https://example.com/a/tool.ps1 -OutFile $env:TEMP\\tool.ps1'), 'Downloaded tool.ps1');
  assert.equal(did("Set-Content -Path C:\\site\\index.html -Value '<h1>Hi</h1>'"), 'Edited index.html');
  assert.equal(did('New-Item -ItemType Directory -Force C:\\shop\\images'), 'Created images');
  assert.equal(did('Get-ChildItem C:\\Users\\sam\\Downloads -Filter *.iso'), 'Looked in Downloads');
  assert.equal(did('Get-Content package.json'), 'Read package.json');
  assert.equal(did('Get-Disk'), 'Checked the drives');
  assert.equal(did('git commit -am "done"'), 'Saved the changes to Git');
  assert.equal(did('Invoke-RestMethod https://example.com/api'), 'Read a web page');
  assert.equal(did('powershell -File $env:TEMP\\winusb.ps1 -Mode GetDrivers'), 'Ran winusb: get drivers');
});

test('the telling part of a long line wins, and no variable is shown as a name', () => {
  assert.equal(did("$d='C:\\x'; Get-ChildItem $d; Copy-Item $d\\a.inf E:\\drivers"), 'Copied a.inf');
  assert.equal(did('Get-ChildItem $d -Recurse'), 'Looked in the folders');
  assert.equal(did('ffprobe -i clip.mp4'), 'Ran ffprobe');
  assert.equal(describeCommand('npm test').failed, 'Run the tests did not work');
});

test('a command nobody listed still reads as words', () => {
  assert.equal(did('Get-AudioDevice -List'), 'Checked the audio device');
  assert.equal(did('Enable-ComputerRestore -Drive C:'), 'Turned on the computer restore');
});
