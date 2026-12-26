import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runTask, type Reply } from './agent';
import { steadily } from './files';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));

// Real servers and real programs on this computer; no stand-ins.
test('Windows: load is told, a second server of a project and a taken port are named, and a long job steps behind', { skip: process.platform !== 'win32' }, () => {
  const body = `
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
$want='Start-Job-Here','Read-Job','Format-Argument','Get-LeftOpen','Test-Working','Get-Standing','Set-FullSpeed','Get-Now','Get-Tight','Get-JobFolder','Get-Servers','Format-Server','Get-ServerNote'
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in $want){ Invoke-Expression $f.Extent.Text } }
$types=$ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Add-Type' -and $n.Extent.Text -match '-Name Mouse'},$true)[0]; Invoke-Expression $types.Extent.Text
function Hide-Secrets($t){$t}
$state=@{jobs=@{}}
$root=Join-Path $env:TEMP ('xroga-load-'+[guid]::NewGuid()); $dir="$root\\shop"; $else="$root\\other"; $null=New-Item -ItemType Directory $dir,$else
Set-Content "$dir\\serve.js" 'require("http").createServer((q,s)=>s.end("ok")).listen(+process.argv[2],"127.0.0.1",()=>console.log("up "+process.argv[2]))'
Copy-Item "$dir\\serve.js" "$else\\serve.js"
$shell="$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"; $state.n=0
function Begin($command,$cwd){ $state.n++; $n=$state.n; $j=@{id=$n;command=$command;cwd=$cwd;out="$root\\$n.out";err="$root\\$n.err"}; Start-Job-Here $shell "-NoProfile -Command $(Format-Argument $command)" $cwd $j; $state.jobs[$n]=$j; $j }
function Follow($j,$until,$most=20){ $from=Get-Date; $notes=@(); do { Start-Sleep -Milliseconds 400; $a=Read-Job $j; if($a.note){$notes+=$a.note} } while(-not (& $until $a) -and ((Get-Date)-$from).TotalSeconds -lt $most); @{last=$a;note=$notes -join ' '} }
function Rank($j){ @([Xroga.Mouse]::JobPrograms($j.group) | ForEach-Object { try { (Get-Process -Id $_).PriorityClass.ToString() } catch {} }) }
$r=[ordered]@{}
try {
  $null=Get-Now; Start-Sleep -Milliseconds 300; $r.now=Get-Now
  $r.roomy=[string](Get-Tight @(4000,8000,6000,9000)); $r.full=Get-Tight @(200,3900,5000,9000)
  # The person's own server, not one of ours.
  $port=20000+(Get-Random 20000)
  $i=New-Object Diagnostics.ProcessStartInfo('node.exe',"\`"$dir\\serve.js\`" $port"); $i.UseShellExecute=$false; $i.CreateNoWindow=$true; $i.RedirectStandardOutput=$true; $theirs=[Diagnostics.Process]::Start($i); $null=$theirs.StandardOutput.ReadLine()
  $two=Begin "node serve.js $($port+1)" $dir; $far=Begin "node serve.js $($port+2)" $else; $taken=Begin "node serve.js $port" $else
  $r.same=(Follow $two {param($a) $a.note}).note; $r.other=(Follow $far {param($a) $a.stands}); $r.taken=(Follow $taken {param($a) -not $a.running}); $r.port=$port; $r.theirs=$theirs.Id
  $moved=Begin "cd '$dir'; node serve.js $($port+3)" $env:USERPROFILE; $r.moved=(Follow $moved {param($a) $a.note}).note
  $busy=Begin '$t=Get-Date; while(((Get-Date)-$t).TotalSeconds -lt 60){}' $root
  $null=[Xroga.Mouse]::JobPrograms($busy.group); $r.before=@(Rank $busy); $r.back=[Xroga.Mouse]::StepBack($busy.group,$true); $r.behind=@(Rank $busy); $null=[Xroga.Mouse]::StepBack($busy.group,$false); $r.after=@(Rank $busy)
  $big=Begin '$x=New-Object byte[] 700MB; for($i=0;$i -lt $x.Length;$i+=4096){$x[$i]=1}; [Console]::Error.WriteLine("java.lang.OutOfMemoryError: out of memory"); exit 3' $root
  $r.big=(Follow $big {param($a) -not $a.running} 30).last
  $r | ConvertTo-Json -Compress -Depth 6
} finally { foreach($j in $state.jobs.Values){ foreach($id in [Xroga.Mouse]::JobPrograms($j.group)){ Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }; $null=$j.process.WaitForExit(3000) }; if($theirs){ $theirs.Kill(); $theirs.WaitForExit() }; Start-Sleep -Milliseconds 300; Remove-Item -Recurse -Force $root -ErrorAction SilentlyContinue }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 90_000 });
  const said = ran.stderr + ran.stdout, r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.ok(r.now?.freeMemoryMB > 0 && r.now.processorPercent >= 0 && r.now.processorPercent <= 100, said);
  assert.ok(!r.roomy);
  assert.match(r.full, /200 of 3900 MB/);
  assert.match(r.same, new RegExp(`served already by node\\.exe on port ${r.port} \\(process ${r.theirs}, .*may be the person's`), said);
  assert.match(r.other.last.stands, /listening/);
  assert.equal(r.other.note, '', 'another project is nobody\'s twin');
  assert.match(r.taken.note, new RegExp(`held by node\\.exe on port ${r.port} \\(process ${r.theirs}`), said);
  assert.match(r.moved, /started by your command 1/);
  assert.ok(r.back >= 1 && r.before.every((one: string) => one === 'Normal') && r.behind.every((one: string) => one === 'BelowNormal') && r.after.every((one: string) => one === 'Normal'), said);
  assert.ok(r.big.peakMemoryMB >= 690, said);
  assert.match(r.big.note, /Memory ran out/);
});

const linux = process.platform === 'win32' ? ['wsl', '-d', 'Ubuntu', '--', 'python3', '-'] : ['python3', '-'];
const there = spawnSync(linux[0]!, [...linux.slice(1)], { input: 'print(1)', encoding: 'utf8', timeout: 30_000 }).stdout?.trim() === '1';
test('Linux and Mac: the same is told', { skip: !there }, () => {
  const source = readFileSync(helper('unix.py'), 'utf8').split('\nmain()').slice(0, -1).join('\nmain()');
  const input = `import sys\nns={'__name__':'helper'}\nexec(compile(${JSON.stringify(source)},'unix.py','exec'),ns)\n` + `
import json,os,random,subprocess,tempfile,time,shutil
root=os.path.realpath(tempfile.mkdtemp()); shop,other=root+'/shop',root+'/other'; os.mkdir(shop); os.mkdir(other)
ns['WORK']=root; ns['STATE']['mode']='full'
call=lambda op,**a: ns['work'](op,a) if 'work' in ns else ns['do'](op,a)
serve='python3 -u -m http.server %d --bind 127.0.0.1'
port=random.randint(20000,40000); r={}
theirs=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1'],cwd=shop,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
def follow(first,until,most=25):
    a,notes,end=first,[first.get('note')],time.time()+most
    while not until(a) and time.time()<end:
        time.sleep(.5); a=ns['read_job'](ns['STATE']['jobs'][first['id']]); notes.append(a.get('note'))
    return a,' '.join(n for n in notes if n)
try:
    time.sleep(1); r['now']=ns['right_now'](); r['full']=ns['tight']((200,3900,True)); r['roomy']=ns['tight']((2000,3900,False))
    r['same']=follow(call('run',command=serve%(port+1),cwd=shop,waitMs=0),lambda a:a.get('note'))[1]
    far,r['other']=follow(call('run',command=serve%(port+2),cwd=other,waitMs=0),lambda a:a.get('stands')); r['stands']=far.get('stands')
    r['taken']=follow(call('run',command='echo "Error: listen EADDRINUSE: address already in use 127.0.0.1:%d"; exit 1'%port,cwd=other,waitMs=0),lambda a:not a['running'])[1]
    busy=call('run',command='while :; do :; done',cwd=other,waitMs=0); follow(busy,lambda a:ns['STATE']['jobs'][busy['id']].get('back')); r['nice']=os.getpriority(os.PRIO_PGRP,ns['STATE']['jobs'][busy['id']]['process'].pid)
    r['dead']=follow(call('run',command='exit 137',cwd=other,waitMs=0),lambda a:not a['running'])[1]
    r['stopped']=call('kill',id=busy['id']).get('note')
    r['port'],r['theirs']=port,theirs.pid
finally:
    for j in ns['STATE']['jobs'].values(): ns['stop_tree'](j)
    theirs.kill(); shutil.rmtree(root,ignore_errors=True)
print(json.dumps(r))
`;
  const ran = spawnSync(linux[0]!, linux.slice(1), { input, encoding: 'utf8', timeout: 110_000 });
  const said = ran.stderr + ran.stdout, r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.ok(r.now?.freeMemoryMB > 0, said);
  assert.match(r.full, /200 of 3900 MB/);
  assert.equal(r.roomy, null);
  assert.match(r.same, new RegExp(`served already by python3\\S* on port ${r.port} \\(process ${r.theirs}, .*may be the person's`), said);
  assert.match(r.stands, /listening/);
  assert.equal(r.other, '');
  assert.match(r.taken, new RegExp(`held by python3\\S* on port ${r.port}`), said);
  assert.equal(r.nice, 5);
  assert.match(r.dead, /Memory may have run out/);
  assert.equal(r.stopped, null, 'a command that was stopped did not run out of memory');
});

test('what is free changes every moment and never makes the whole history be read again', () => {
  const tell = steadily();
  let told = 0;
  const say = (free: number, load: number) => tell(`{"now":{"freeMemoryMB":${free},"processorPercent":${load}},"hardware":{"cores":4}}`, () => `told ${told += 1}`);
  assert.equal(say(900, 3), 'told 1');
  assert.equal(say(100, 99), 'told 1');
});

test('with memory nearly full the next command waits for the one before it; with room they run together', async () => {
  for (const [tight, most] of [['Memory is nearly full: 200 of 3900 MB free.', 1], [undefined, 2]] as const) {
    let asked = 0, open = 0, peak = 0;
    const polls = new Map<number, number>();
    const answer = await runTask({
      step: async (): Promise<Reply> => asked++ === 0
        ? { tool: 'run', args: { command: 'first' }, also: [{ tool: 'list', args: { path: 'C:\\a' }, after: [{ tool: 'run', args: { command: 'second' } }] }], next: [{ tool: 'list', args: { path: 'C:\\b' } }] }
        : { done: 'ok', status: 'complete' },
      tool: async (name, args) => {
        if (name === 'list') { await new Promise(done => setTimeout(done, 20)); return { ok: true, result: 'seen' }; }
        const id = args.command === 'first' ? 1 : args.command === 'second' ? 2 : Number(args.id);
        if (name === 'run') { open += 1; peak = Math.max(peak, open); polls.set(id, 0); }
        else polls.set(id, polls.get(id)! + 1);
        const running = polls.get(id)! < 40;
        if (!running) open -= 1;
        return { ok: true, result: { id, running, exitCode: running ? null : 0, output: '', working: running, ...(running && tight ? { tight } : {}) } };
      },
      approve: async () => true, onStep: () => undefined, pause: async () => { await new Promise(done => setTimeout(done, 1)); },
    }, new AbortController().signal);
    assert.match(answer!, /ok/);
    assert.equal(polls.size, 2, 'both commands were run');
    assert.equal(peak, most);
  }
});
