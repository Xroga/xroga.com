import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runTask, type Reply } from './agent';

// Real programs, not stand-ins: a script that opens a program and ends used to be "running" until that program was closed.
test('a command is over when only a program it left open remains, and not while it still works', { skip: process.platform !== 'win32' }, () => {
  const file = fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)).replace(/'/g, "''");
  const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Start-Job-Here','Read-Job','Format-Argument','Get-LeftOpen','Test-Working'){ Invoke-Expression $f.Extent.Text } }
$types=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Add-Type' -and $n.Extent.Text -match '-Name Mouse'},$true)[0]; Invoke-Expression $types.Extent.Text
function Hide-Secrets($t){$t}
$dir=Join-Path $env:TEMP ('xroga-left-'+[guid]::NewGuid()); $null=New-Item -ItemType Directory $dir
Set-Content "$dir\\opens.ps1" '$i=New-Object Diagnostics.ProcessStartInfo("ping.exe","-n 45 127.0.0.1"); $i.UseShellExecute=$false; $null=[Diagnostics.Process]::Start($i); "made"'
$cases=[ordered]@{
  leaves="powershell -NoProfile -ExecutionPolicy Bypass -File '$dir\\opens.ps1' | Select-Object -Last 1"
  works='ping.exe -n 12 127.0.0.1 | Select-Object -Last 1'
  sleeps='Start-Sleep -Seconds 12; "slept"'
  busy='powershell -NoProfile -Command { $t=Get-Date; while(((Get-Date)-$t).TotalSeconds -lt 12){}; 1 } | Select-Object -Last 1'
  quick='"hello"'
}
try {
  $shell="$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"; $n=0; $jobs=[ordered]@{}; $r=@{}; $worked=@{}
  foreach($k in $cases.Keys){ $n++; $j=@{id=$n;out="$dir\\$n.out";err="$dir\\$n.err"}; Start-Job-Here $shell "-NoProfile -Command $(Format-Argument $cases[$k])" $dir $j; $jobs[$k]=$j }
  $from=Get-Date
  while(((Get-Date)-$from).TotalSeconds -lt 40 -and $r.Count -lt $jobs.Count){
    foreach($k in $jobs.Keys){ if(-not $r[$k]){ $a=Read-Job $jobs[$k]; if($a.running){ $worked[$k]=@($worked[$k])+[bool]$a.working }; if(-not $a.running){ $r[$k]=@{ at=[int]((Get-Date)-$from).TotalSeconds; exit=$a.exitCode; left=@($a.leftOpen | Where-Object { $_ }); note=[string]$a.note } } } }
    Start-Sleep -Milliseconds 500 }
  $r.worked=$worked; $r | ConvertTo-Json -Compress -Depth 4
} finally { foreach($j in $jobs.Values){ foreach($id in [Xroga.Mouse]::JobPrograms($j.group)){ Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }; $null=$j.process.WaitForExit(3000) }; Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.deepEqual(r.leaves?.left, ['PING.EXE'], ran.stderr + ran.stdout);
  assert.ok(r.leaves.at < 38, `said at ${r.leaves.at} s, while the program stayed open for 44 s`);
  assert.match(r.leaves.note, /command itself has finished/);
  for (const name of ['works', 'sleeps']) { assert.ok(r[name].at >= 10, `${name} ended at ${r[name].at} s`); assert.equal(r[name].exit, 0); }
  assert.equal(r.quick.exit, 0);
  // Neither says a word: only one of them is at work.
  assert.ok(r.worked.busy.slice(-6).every(Boolean), JSON.stringify(r.worked));
  assert.ok(!r.worked.sleeps.slice(-6).every(Boolean), JSON.stringify(r.worked));
});

test('the agent goes on when the command is over, though the program it opened is not closed', async () => {
  let asked = 0;
  const answer = await runTask({
    step: async (): Promise<Reply> => asked++ ? { done: 'ok', status: 'complete' } : { tool: 'run', args: { command: 'python build.py | select -last 3' } },
    tool: async () => ({ ok: true, result: { id: 1, running: false, exitCode: null, leftOpen: ['blender.exe'], output: 'saved' } }),
    approve: async () => true, onStep: () => undefined, pause: async () => { throw new Error('nothing to wait for'); },
  }, new AbortController().signal);
  assert.match(answer!, /ok/);
});

test('a silent command that is at work is waited out before its picture is looked at, and a server that only waits is not', async () => {
  for (const [working, next, soon] of [[true, { tool: 'see', args: { path: 'a.png' } }, false], [false, { tool: 'see', args: { path: 'a.png' } }, false], [false, { tool: 'see', args: { window: 'Site' } }, true]] as const) {
    let clock = 0, asked = 0, polls = 0, lookedAt = 0;
    await runTask({
      step: async (): Promise<Reply> => asked++ ? { done: 'ok', status: 'question' } : { tool: 'run', args: { command: 'render | select -last 12' }, next: [next] },
      tool: async name => {
        if (name === 'see') { lookedAt = clock; return { ok: true, result: 'seen' }; }
        if (name === 'output') polls += 1;
        return { ok: true, result: { id: 1, running: clock < 300_000, exitCode: clock < 300_000 ? null : 0, output: '', working } };
      },
      approve: async () => true, onStep: () => undefined, now: () => clock, pause: async ms => { clock += ms; },
    }, new AbortController().signal);
    assert.ok(polls > 0);
    assert.ok(soon ? lookedAt < 90_000 : lookedAt >= 300_000, `${working} ${JSON.stringify(next)}: looked at ${lookedAt}`);
  }
});
