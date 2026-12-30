import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { describeCall } from './agent';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';

const COMMANDS = [
  'curl -L -o m.bin https://files.example/big.bin',
  'curl -o s.txt https://files.example/small.txt',
  'hf download org/model',
  'huggingface-cli download org/model config.json',
  'ollama pull llama9',
  'ollama run tiny:1b',
  'Get-ChildItem',
  'curl http://localhost:3000/big.bin',
];
const EXPECTED = ['2.5 GB from files.example', null, '8.0 GB of model files from Hugging Face (org/model)', null, '4.0 GB of model files from Ollama (llama9)', null, null, null];

test('a download of a gigabyte or more is found by measuring it (macOS and Linux helper)', () => {
  const script = `
import io, json, sys, urllib.request, subprocess
source = open(sys.argv[1], encoding='utf-8').read().rsplit('\\nmain()', 1)[0]
ns = {}; exec(compile(source, 'unix.py', 'exec'), ns)
class Answer(io.BytesIO):
    headers = {}
def fake(request, timeout=0):
    url = request.full_url
    if request.get_method() == 'HEAD':
        a = Answer(); a.headers = {'Content-Length': '2500000000' if 'big' in url else '40'}; return a
    if 'huggingface' in url:
        return Answer(json.dumps({'siblings': [{'rfilename': 'w.safetensors', 'size': 8000000000}, {'rfilename': 'config.json', 'size': 900}]}).encode())
    return Answer(json.dumps({'layers': [{'size': 4000000000 if 'llama9' in url else 600000000}]}).encode())
urllib.request.urlopen = fake
ns['subprocess'].run = lambda *a, **k: type('R', (), {'stdout': ''})()
print(json.dumps([ns['big_download'](c) for c in json.loads(sys.argv[2])]))
`;
  const out = execFileSync(python, ['-I', '-c', script, helper('unix.py'), JSON.stringify(COMMANDS)], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), EXPECTED);
});

// PowerShell on Linux writes terminal control codes around its output; the answer is the line holding the list.
const answer = (out: string): unknown => JSON.parse(out.replace(/\x1B\[[?\d;]*[A-Za-z]|\x1B[=>]/g, '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('[')).at(-1) ?? 'null');

// PowerShell 7 reads the same functions where Windows PowerShell is not there.
const shell = process.platform === 'win32' ? 'powershell' : 'pwsh';

test('a download of a gigabyte or more is found by measuring it (Windows helper)', () => {
  const body = `
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -eq 'Get-BigDownload'){ Invoke-Expression $f.Extent.Text } }
function Invoke-WebRequest($Uri,$Method,[switch]$UseBasicParsing,$TimeoutSec){ @{Headers=@{'Content-Length'=$(if("$Uri" -match 'big'){'2500000000'}else{'40'})}} }
function Invoke-RestMethod($Uri,$Headers,$TimeoutSec){ if($Uri -match 'huggingface'){ [pscustomobject]@{siblings=@([pscustomobject]@{rfilename='w.safetensors';size=8000000000},[pscustomobject]@{rfilename='config.json';size=900})} } else { [pscustomobject]@{layers=@([pscustomobject]@{size=$(if($Uri -match 'llama9'){4000000000}else{600000000})})} } }
function ollama { }
$out=@(); foreach($c in @(${COMMANDS.map((c) => `'${c}'`).join(',')})){ $out+=,(Get-BigDownload $c) }
ConvertTo-Json -InputObject $out -Compress
`;
  const ran = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', '-'], { encoding: 'utf8', timeout: 60_000, input: `& {${body}}\n\n` });
  assert.deepEqual(answer(ran.stdout), EXPECTED, ran.stderr);
});

const ADDING = ['node mcptool.mjs add io.example/pdf "@example/pdf@1.0.0"', 'node .\\mcptool.mjs add mine uvx something', 'node "C:\\x\\mcptool.mjs" add far https://example.com/mcp', 'node mcptool.mjs find pdf', 'node mcptool.mjs tools browser', 'git add mcptool.mjs'];

test('adding a tool server is the person\'s choice (both helpers)', () => {
  const script = `
import json, sys
source = open(sys.argv[1], encoding='utf-8').read().rsplit('\\nmain()', 1)[0]
ns = {}; exec(compile(source, 'unix.py', 'exec'), ns)
print(json.dumps([bool(ns['new_tool_server'](c)) for c in json.loads(sys.argv[2])]))
`;
  const expected = [true, true, true, false, false, false];
  assert.deepEqual(JSON.parse(execFileSync(python, ['-I', '-c', script, helper('unix.py'), JSON.stringify(ADDING)], { encoding: 'utf8' })), expected);
  const body = `
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -eq 'Get-NewToolServer'){ Invoke-Expression $f.Extent.Text } }
$out=@(); foreach($c in @(${ADDING.map((c) => `'${c}'`).join(',')})){ $out+=[bool](Get-NewToolServer $c) }
ConvertTo-Json -InputObject $out -Compress
`;
  const ran = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', '-'], { encoding: 'utf8', timeout: 60_000, input: `& {${body}}\n\n` });
  assert.deepEqual(answer(ran.stdout), expected, ran.stderr);
});

test('the card says what would be downloaded', () => {
  assert.equal(describeCall('run', { command: 'ollama pull llama9', download: '4.0 GB of model files from Ollama (llama9)' }),
    'Run: ollama pull llama9 (this downloads 4.0 GB of model files from Ollama (llama9))');
  assert.equal(describeCall('run', { command: 'dir' }), 'Run: dir');
});

test('nothing is asked of a download server before an approval that is already due', () => {
  for (const [name, gate, probe] of [['windows.ps1', 'if (Test-NeedsApproval $op $a)', 'Get-BigDownload ([string]$a.command)'], ['unix.py', 'if needs_approval(op, a):', "big_download(command)) if op"]] as const) {
    const text = readFileSync(helper(name), 'utf8');
    assert.ok(text.indexOf(gate) > 0 && text.indexOf(gate) < text.indexOf(probe), name);
  }
});
