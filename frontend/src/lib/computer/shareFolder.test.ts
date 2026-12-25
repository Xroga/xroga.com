import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
const python = ['python3', 'python'].find(name => spawnSync(name, ['-c', 'print(1)'], { encoding: 'utf8' }).stdout?.trim() === '1');

function folder() {
  const root = mkdtempSync(join(tmpdir(), 'xroga-share-')), project = join(root, 'My Project');
  for (const dir of ['src', '.ssh', 'empty']) mkdirSync(join(project, dir), { recursive: true });
  mkdirSync(join(root, '.aws'));
  for (const [name, text] of [['src/a.txt', 'hello'], ['.ssh/config', 'k'], ['server.pem', 'k'], ['src/.npmrc', 'k']] as const) writeFileSync(join(project, name), text);
  writeFileSync(join(root, '.aws', 'credentials'), 'k');
  // A folder link that leads to keys under a harmless name.
  symlinkSync(join(root, '.aws'), join(project, 'notes'), 'junction');
  return { root, project };
}
const seen = (names: string[]) => names.map(name => name.replace(/\\/g, '/')).sort();

test('Windows: a shared folder goes without the keys in it, and they are named', { skip: process.platform !== 'win32' }, () => {
  const { root, project } = folder();
  try {
    const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { encoding: 'utf8', timeout: 60_000, input: `& {
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'New-ShareZip','Get-RealPath'){ Invoke-Expression $f.Extent.Text } }
Invoke-Expression $ast.FindAll({param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$secretPaths'},$true)[0].Extent.Text
$left=@(New-ShareZip '${project.replace(/'/g, "''")}' '${join(root, 'o.zip').replace(/'/g, "''")}')
$z=[IO.Compression.ZipFile]::OpenRead('${join(root, 'o.zip').replace(/'/g, "''")}'); $names=@($z.Entries|%{$_.FullName}); $z.Dispose()
@{left=$left;names=$names}|ConvertTo-Json -Compress
}\n\n` });
    const got = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
    assert.deepEqual(seen(got.names ?? []), ['empty/', 'src/', 'src/a.txt'], ran.stderr);
    assert.deepEqual(seen(got.left), ['.ssh', 'notes', 'server.pem', 'src/.npmrc']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Mac and Linux: the same, and start-up places are known in any letter case', { skip: !python }, () => {
  const { root, project } = folder();
  try {
    // The patterns are written for "/": on Windows the paths are handed to them that way.
    const ran = spawnSync(python!, ['-I', '-c', `
import ast, json, os, re, sys, tempfile, zipfile
src = open(sys.argv[1], encoding='utf-8').read()
ns = {'os': os, 're': re, 'tempfile': tempfile, 'WORK': sys.argv[3]}
for node in ast.parse(src).body:
    if isinstance(node, ast.FunctionDef) and node.name == 'share_folder' or isinstance(node, ast.Assign) and getattr(node.targets[0], 'id', '') in ('SECRET_PATHS', 'AUTOSTART'):
        exec(compile(ast.Module([node], []), 'x', 'exec'), ns)
class Slashed:
    def __init__(self, p): self.p = p
    def search(self, text): return self.p.search(text.replace(os.sep, '/'))
auto = ns['AUTOSTART']; ns['SECRET_PATHS'] = Slashed(ns['SECRET_PATHS'])
made, left = ns['share_folder'](sys.argv[2])
print(json.dumps({'names': zipfile.ZipFile(made).namelist(), 'left': left, 'auto': [bool(auto.search(p)) for p in ('/Users/a/library/launchagents/x', '/Users/a/.ZSHRC', '/Users/a/notes')]}))
`, helper('unix.py'), project, root], { encoding: 'utf8', timeout: 60_000 });
    const got = JSON.parse(ran.stdout || '{}');
    assert.deepEqual(seen(got.names ?? []), ['empty/', 'src/', 'src/a.txt'], ran.stderr);
    assert.deepEqual(seen(got.left), ['.ssh', 'notes', 'server.pem', 'src/.npmrc']);
    assert.deepEqual(got.auto, [true, true, false]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
