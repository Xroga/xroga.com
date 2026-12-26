import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runTask, type Reply } from './agent';

// Real programs, not stand-ins: a script that opens a program and ends used to be "running" until that program was closed.
test('a command is over when only a program it left open remains, and not while it still works', { skip: process.platform !== 'win32' }, () => {
  const file = fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)).replace(/'/g, "''");
  const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Start-Job-Here','Read-Job','Format-Argument','Get-LeftOpen','Test-Working','Get-Standing','Set-FullSpeed','Get-Tight','Get-JobFolder','Get-Servers','Format-Server','Get-ServerNote'){ Invoke-Expression $f.Extent.Text } }
$types=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Add-Type' -and $n.Extent.Text -match '-Name Mouse'},$true)[0]; Invoke-Expression $types.Extent.Text
function Hide-Secrets($t){$t}; $state=@{jobs=@{}}
$dir=Join-Path $env:TEMP ('xroga-left-'+[guid]::NewGuid()); $null=New-Item -ItemType Directory $dir
Set-Content "$dir\\opens.ps1" '$i=New-Object Diagnostics.ProcessStartInfo("ping.exe","-n 45 127.0.0.1"); $i.UseShellExecute=$false; $null=[Diagnostics.Process]::Start($i); "made"'
$cases=[ordered]@{
  leaves="powershell -NoProfile -ExecutionPolicy Bypass -File '$dir\\opens.ps1' | Select-Object -Last 1"
  works='ping.exe -n 12 127.0.0.1 | Select-Object -Last 1'
  sleeps='Start-Sleep -Seconds 12; "slept"'
  busy='powershell -NoProfile -Command { $t=Get-Date; while(((Get-Date)-$t).TotalSeconds -lt 12){}; 1 } | Select-Object -Last 1'
  server='$l=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,0); $l.Start(); Start-Sleep -Seconds 14'
  quick='"hello"'
}
try {
  $shell="$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"; $n=0; $jobs=[ordered]@{}; $r=@{}; $worked=@{}; $stood=@{}
  foreach($k in $cases.Keys){ $n++; $j=@{id=$n;out="$dir\\$n.out";err="$dir\\$n.err"}; Start-Job-Here $shell "-NoProfile -Command $(Format-Argument $cases[$k])" $dir $j; $jobs[$k]=$j }
  $from=Get-Date
  while(((Get-Date)-$from).TotalSeconds -lt 40 -and $r.Count -lt $jobs.Count){
    foreach($k in $jobs.Keys){ if(-not $r[$k]){ $a=Read-Job $jobs[$k]; if($a.running){ $worked[$k]=@($worked[$k])+[bool]$a.working; if($a.stands){ $stood[$k]=$a.stands } }; if(-not $a.running){ $r[$k]=@{ at=[int]((Get-Date)-$from).TotalSeconds; exit=$a.exitCode; left=@($a.leftOpen | Where-Object { $_ }); note=[string]$a.note } } } }
    Start-Sleep -Milliseconds 500 }
  $r.worked=$worked; $r.stood=$stood; $r | ConvertTo-Json -Compress -Depth 4
} finally { foreach($j in $jobs.Values){ foreach($id in [Xroga.Mouse]::JobPrograms($j.group)){ Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }; $null=$j.process.WaitForExit(3000) }; Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.deepEqual(r.leaves?.left, ['PING.EXE'], ran.stderr + ran.stdout);
  assert.ok(r.leaves.at < 38, `said at ${r.leaves.at} s, while the program stayed open for 44 s`);
  assert.match(r.leaves.note, /command itself has finished/);
  for (const name of ['works', 'sleeps']) { assert.ok(r[name].at >= 10, `${name} ended at ${r[name].at} s`); assert.equal(r[name].exit, 0); }
  assert.equal(r.quick.exit, 0);
  assert.match(r.stood?.server ?? '', /listening on port \d+/);
  assert.equal(r.stood.sleeps ?? r.stood.busy, undefined);
  // Neither says a word: only one of them is at work.
  // On a crowded computer it can go a moment without its turn.
  assert.ok(r.worked.busy.slice(-6).filter(Boolean).length >= 4, JSON.stringify(r.worked));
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

test('a silent command that is at work or waiting for another computer is waited out before the next step, and a server that is up is not', async () => {
  const file = { tool: 'see', args: { path: 'a.png' } }, use = { tool: 'run', args: { command: 'type rows.txt' } };
  // At work; waiting for a database; a server that is up: whatever step comes next.
  for (const [working, stands, next, soon] of [[true, , file, false], [false, , file, false], [false, , use, false], [false, 'is listening on port 3000', use, true]] as const) {
    let clock = 0, asked = 0, polls = 0, lookedAt = 0;
    await runTask({
      step: async (): Promise<Reply> => asked++ ? { done: 'ok', status: 'question' } : { tool: 'run', args: { command: 'render | select -last 12' }, next: [next] },
      tool: async (name, args) => {
        if (name === 'see' || args.command === 'type rows.txt') { lookedAt = clock; return { ok: true, result: 'seen' }; }
        if (name === 'output') polls += 1;
        return { ok: true, result: { id: 1, running: clock < 300_000, exitCode: clock < 300_000 ? null : 0, output: '', working, stands } };
      },
      approve: async () => true, onStep: () => undefined, now: () => clock, pause: async ms => { clock += ms; },
    }, new AbortController().signal);
    assert.ok(polls > 0);
    assert.ok(soon ? lookedAt < 10_000 : lookedAt >= 300_000, `${working} ${stands} ${JSON.stringify(next)}: looked at ${lookedAt}`);
  }
});

// Windows puts a program without a window in front on the slow cores: a render took 112 s that way and 51 s without.
test('what a command starts runs at full speed, a program begun later by its script too', { skip: process.platform !== 'win32' }, () => {
  const file = fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)).replace(/'/g, "''");
  const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Start-Job-Here','Read-Job','Format-Argument','Get-LeftOpen','Test-Working','Get-Standing','Set-FullSpeed','Get-Tight','Get-JobFolder','Get-Servers','Format-Server','Get-ServerNote'){ Invoke-Expression $f.Extent.Text } }
$types=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Add-Type' -and $n.Extent.Text -match '-Name Mouse'},$true)[0]; Invoke-Expression $types.Extent.Text
Add-Type -Namespace T -Name Q -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool GetProcessInformation(IntPtr p, int what, uint[] into, int size);'
function Hide-Secrets($t){$t}; $state=@{jobs=@{}}
$dir=Join-Path $env:TEMP ('xroga-speed-'+[guid]::NewGuid()); $null=New-Item -ItemType Directory $dir
$j=@{id=1;out="$dir\\1.out";err="$dir\\1.err"}
try {
  Start-Job-Here "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" '-NoProfile -Command "Start-Sleep 1; ping.exe -n 20 127.0.0.1"' $dir $j
  $r=@{}
  for($i=0;$i -lt 30 -and -not $r.PING;$i++){ Start-Sleep -Milliseconds 500; $null=Read-Job $j
    foreach($p in Get-Process -Id ([Xroga.Mouse]::JobPrograms($j.group)) -ErrorAction SilentlyContinue){ $s=[uint32[]](1,0,0); $null=[T.Q]::GetProcessInformation($p.Handle,4,$s,12); $r[$p.ProcessName.ToUpper()]="$($s[1]),$($s[2])" } }
  $r | ConvertTo-Json -Compress
} finally { foreach($id in [Xroga.Mouse]::JobPrograms($j.group)){ Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }; $null=$j.process.WaitForExit(3000); foreach($k in $j.sinks){ $k.Dispose() }; Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  // Controlled by us, and not slowed.
  assert.equal(r.POWERSHELL, '1,0', ran.stderr + ran.stdout);
  assert.equal(r.PING, '1,0', ran.stderr + ran.stdout);
});

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));

// Live run 2026-12-24: three tests that failed left three servers and three hidden browsers running for hours.
test('Windows: a command that fails and leaves programs running says so, and kill ends them; one that went well is left alone', { skip: process.platform !== 'win32' }, () => {
  const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
$want='Start-Job-Here','Read-Job','Format-Argument','Get-LeftOpen','Get-Behind','Test-Working','Get-Standing','Set-FullSpeed','Get-Tight','Get-JobFolder','Get-Servers','Format-Server','Get-ServerNote','Stop-Tree'
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in $want){ Invoke-Expression $f.Extent.Text } }
$types=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Add-Type' -and $n.Extent.Text -match '-Name Mouse'},$true)[0]; Invoke-Expression $types.Extent.Text
$clause=$ast.FindAll({param($n) $n -is [Management.Automation.Language.SwitchStatementAst]},$true) | ForEach-Object { $_.Clauses } | Where-Object { $_.Item1.Extent.Text -eq "'kill'" } | Select-Object -First 1
$kill=[scriptblock]::Create($clause.Item2.Extent.Text.Trim().TrimStart('{').TrimEnd('}'))
function Hide-Secrets($t){$t}; $state=@{jobs=@{}}
$dir=Join-Path $env:TEMP ('xroga-behind-'+[guid]::NewGuid()); $null=New-Item -ItemType Directory $dir
$start='$i=New-Object Diagnostics.ProcessStartInfo("ping.exe","-n 40 127.0.0.1"); $i.UseShellExecute=$true; $i.WindowStyle="Hidden"; $null=[Diagnostics.Process]::Start($i); '
try {
  $shell="$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"; $r=@{}; $n=0
  foreach($k in 'fails','works'){ $n++; $j=@{id=$n;out="$dir\\$n.out";err="$dir\\$n.err"}; Start-Job-Here $shell "-NoProfile -Command $(Format-Argument ($start + $(if($k -eq 'fails'){'exit 3'}else{'exit 0'})))" $dir $j; $state.jobs[$n]=$j }
  foreach($n in 1,2){ $j=$state.jobs[$n]; $null=$j.process.WaitForExit(20000); $said=Read-Job $j; $before=@(Get-Behind $j); $a=@{id=$n}; if($n -eq 1){ $null=& $kill; Start-Sleep -Milliseconds 500 }; $r["$n"]=@{exit=$said.exitCode; note=[string]$said.note; before=$before; after=@(Get-Behind $j | Where-Object {$_})} }
  $r | ConvertTo-Json -Compress -Depth 4
} finally { foreach($j in $state.jobs.Values){ foreach($id in [Xroga.Mouse]::JobPrograms($j.group)){ Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } }; Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.match(r['1']?.note ?? '', /left running what it had started: PING\. .*kill \{id:1\}/i, ran.stderr + ran.stdout);
  assert.deepEqual([r['1'].exit, r['1'].after], [3, []]);
  assert.doesNotMatch(r['2'].note, /left running/);
  assert.equal(r['2'].after.length, 1, 'a server started on purpose stays');
});

const linux = process.platform === 'win32' ? ['wsl', '-d', 'Ubuntu', '--', 'python3', '-'] : ['python3', '-'];
test('Mac and Linux: the same', { skip: spawnSync(linux[0]!, [...linux.slice(1, -1), '--version']).status !== 0 }, () => {
  const program = `
import base64, json, subprocess, tempfile, time
code = base64.b64decode('${Buffer.from(readFileSync(helper('unix.py'))).toString('base64')}').decode()
space = {'__name__': 'helper', '__file__': 'unix.py'}
exec(compile(code[:code.rindex('main()')], 'unix.py', 'exec'), space)
said = []
for number, end in ((1, 3), (2, 0)):
    out, err = tempfile.mkstemp()[1], tempfile.mkstemp()[1]
    job = {'id': number, 'out': out, 'err': err, 'process': subprocess.Popen(['sh', '-c', 'sleep 30 >/dev/null 2>&1 & exit %d' % end], start_new_session=True)}
    job['process'].wait(); read = space['read_job'](job); before = space['behind'](job)
    if number == 1: space['stop_tree'](job); time.sleep(.3)
    said.append({'exit': read['exitCode'], 'note': read.get('note', ''), 'before': before, 'after': space['behind'](job)})
    if number == 2: space['stop_tree'](job)
print(json.dumps(said))
`;
  const ran = spawnSync(linux[0]!, linux.slice(1), { input: program, encoding: 'utf8', timeout: 60_000 });
  const [fails, works] = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '[]');
  assert.match(fails?.note ?? '', /left running what it had started: sleep\. .*kill \{id:1\}/, ran.stderr);
  assert.deepEqual([fails.exit, fails.after], [3, []]);
  assert.doesNotMatch(works.note, /left running/);
  assert.deepEqual(works.after, ['sleep']);
});
