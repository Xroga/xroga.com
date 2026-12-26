import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { describeCall } from './agent';
import { unchanged } from './proof';

const helper = (name: string) => fileURLToPath(new URL(`../../../public/connect/${name}`, import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';

test('reading a table is free on both helpers and changing a cell asks outside full access', () => {
  const script = `import sys\nsource=open(sys.argv[1],encoding='utf-8').read().rsplit('\\nmain()',1)[0]\nns={}; exec(compile(source,'unix.py','exec'),ns)\nout=[]\nfor mode in ('ask','auto','full'):\n    ns['STATE']['mode']=mode\n    out+=[ns['needs_approval']('table',{'window':'w'}), ns['needs_approval']('table',{'window':'w','row':1})]\nprint(''.join('1' if x else '0' for x in out))`;
  assert.equal(execFileSync(python, ['-c', script, helper('unix.py')], { encoding: 'utf8' }).trim(), '010100');
  assert.match(readFileSync(helper('windows.ps1'), 'utf8'), /if \(\$op -eq 'table'\) \{ return \(\$null -ne \$a\.row\) \}/);
});

test('a table read is described and recorded as a look, a cell change as a change', () => {
  assert.equal(describeCall('table', { window: 'Stock' }), 'Read the table in Stock');
  assert.equal(describeCall('table', { window: 'Stock', row: 2, column: 'Count', text: '12' }), 'Set row 2, column Count to "12" in Stock');
  const turn = (args: Record<string, unknown>) => [{ tool: 'table', args, result: '{}' }];
  assert.equal(unchanged(turn({ window: 'Stock' }), 'Saved to ~/x.txt'), true);
  assert.equal(unchanged(turn({ window: 'Stock', row: 1 }), 'done'), false);
});

test('a Store app is one window, and two windows with one title can still be told apart', () => {
  const helper = readFileSync(new URL('../../../public/connect/windows.ps1', import.meta.url), 'utf8');
  const part = (name: string) => { const from = helper.indexOf(`function ${name}`); return helper.slice(from, helper.indexOf('\n}', from)); };
  // Calculator, Settings and Photos hold same-named parts: listed as pop-ups they made every such app "several windows".
  assert.match(part('Get-Windows'), /ApplicationFrameWindow[\s\S]*\$info\.Name -cne \$frame/);
  assert.match(part('Find-Window'), /\(window \$number\)/);
  assert.match(part('Find-Window'), /NativeWindowHandle -eq \$number/);
});

test('work goes on behind the person’s windows, and only a step that needs the screen waits for them', () => {
  const script = readFileSync(helper('windows.ps1'), 'utf8').replace(/\r\n/g, '\n');
  const work = script.slice(script.indexOf('function Invoke-Work(')).slice(0, 1_500);
  assert.doesNotMatch(work, /Wait-ForPerson/, 'pressing a named button never waits for the mouse to be free');
  assert.match(script, /function Use-Front\(\$window, \[scriptblock\]\$do\) \{[\s\S]{0,120}Wait-ForPerson/);
  assert.match(script, /needsScreen = \$true/);
  assert.match(script, /PrintWindow\(\$handle, \$dc, 2\)/);
  assert.match(script, /Guard\(\$person, \$target/);
});

test('"Approve for me" lets ordinary work through, and still asks for what runs commands or cannot be taken back', { skip: process.platform !== 'win32' }, () => {
  const file = helper('windows.ps1');
  const body = `
$ast=[Management.Automation.Language.Parser]::ParseFile('${file.replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Test-NeedsApproval','Test-Harm','Format-Target','Get-Target','Test-Autostart','Get-Handle'){ Invoke-Expression $f.Extent.Text } }
$line=(Get-Content -LiteralPath '${file.replace(/'/g, "''")}' | Where-Object { $_ -like '$runsWhatIsTyped =*' -or $_ -like '$readOnlyCommand =*' -or $_ -like '$onlyWrites =*' -or $_ -like '$plainFiles =*' }); $line | ForEach-Object { Invoke-Expression $_ }
function Find-Window($t){ if($t -eq 'mine'){@{processId=$PID;element=@{Current=@{NativeWindowHandle=7}}}} elseif($t -eq 'script'){@{processId=$PID;element=@{Current=@{NativeWindowHandle=7;ClassName='wndclass_desked_gsk'}}}} elseif($t -eq 'shell'){@{processId=$PID;element=@{Current=@{NativeWindowHandle=9}}}} else {@{processId=$PID;element=@{Current=@{NativeWindowHandle=8}}}} }
$program='notepad'
function Get-Process { [pscustomobject]@{ProcessName=$script:program} }
$state=@{mode='auto';own=@{[long]7=$true;[long]9=$true};ownProcess=@();allowed=@{};hosts=@{'known.example'=$true};controls=@{}}
$q={param($op,$a) [bool](Test-NeedsApproval $op ([pscustomobject]$a))}
$r=@{}; Set-Content -LiteralPath (Join-Path $env:TEMP 'xroga-rule-test.txt') 'x'
$r.openApp=& $q 'open' @{target='calc.exe'}; $r.settings=& $q 'open' @{target='ms-settings:display'}
$r.openShell=& $q 'open' @{target='powershell.exe'}; $r.openArgs=& $q 'open' @{target='notes.exe';args='x'}
$r.openDownload=& $q 'open' @{target='C:\\Users\\a\\Downloads\\setup.exe'}; $r.openAddress=& $q 'open' @{target='https://a.example/?q=private'}
$r.openFile=& $q 'open' @{target=(Join-Path $env:TEMP 'xroga-rule-test.txt')}
$r.ownWindow=& $q 'click' @{window='mine';name='OK'}; $r.final=& $q 'click' @{window='mine';name='Send';final=$true}
$r.theirs=& $q 'click' @{window='theirs';name='OK'}; $state.allowed[[long]8]=$true; $r.theirsAllowed=& $q 'click' @{window='theirs';name='OK'}; $r.closeTheirs=& $q 'window' @{window='theirs';action='close'}
$r.see=& $q 'see' @{window='theirs'}; $r.delete=& $q 'delete' @{path='x'}; $r.run=& $q 'run' @{command='Remove-Item x'}; $r.runRead=& $q 'run' @{command='Get-Date'}
$r.openNetwork=& $q 'open' @{target='\\\\box\\share\\a.pdf'}; $r.openOddFile=& $q 'open' @{target='C:\\a\\x.settingcontent-ms'}; $r.openDotted=& $q 'open' @{target='C:\\a\\x.exe.'}
$r.openPadded=& $q 'open' @{target=' https://new.example/a.pdf'}; $r.openWww=& $q 'open' @{target='www.new.example/secret.pdf'}; $r.openBare=& $q 'open' @{target='new.example/secret.pdf'}; $r.openUnknown=& $q 'open' @{target='no-such-program-xroga'}; $r.openTasks=& $q 'open' @{target='C:\\Windows\\Tasks\\x.exe'}; $state.allowed=@{}; $r.keysWithId=& $q 'keys' @{window='theirs';id=5;keys='a'}; $r.openMissing=& $q 'open' @{target='C:\\none\\x.pdf'}
$r.altGroup=& $q 'keys' @{window='mine';keys='%(a{TAB})'}; $r.save=& $q 'keys' @{window='mine';keys='^s'}
$r.openNewSite=& $q 'open' @{target='https://new.example/secret'}; $r.openKnownSite=& $q 'open' @{target='https://known.example/page'}
$r.startMenu=& $q 'keys' @{window='mine';keys='^{ESC}'}; $r.goneControl=& $q 'click' @{window='mine';id=5}; $r.typeInOwn=& $q 'type' @{window='mine';text='x'}
$r.mouseSpareNames=& $q 'mouse' @{window='mine';id=5;names=@('x')}; $r.typeSpareMenu=& $q 'type' @{window='mine';id=5;menu='x';text='a'}; $r.clickNames=& $q 'click' @{window='mine';id=5;names=@('x')}
$program='winword'; $r.typeInWord=& $q 'type' @{window='mine';text='x'}; $state.allowed[[long]7]=$true; $r.typeInWordAllowed=& $q 'type' @{window='mine';text='x'}; $r.macroKeys=& $q 'keys' @{window='mine';keys='%{F11}'}; $r.scriptType=& $q 'type' @{window='script';text='x'}; $r.scriptKeys=& $q 'keys' @{window='script';keys='{F5}'}; $r.scriptClick=& $q 'click' @{window='script';name='Run'}; $r.scriptMouse=& $q 'mouse' @{window='script';x=1;y=1}; $r.scriptTable=& $q 'table' @{window='script';row=1;text='x'}; $r.wordClick=& $q 'click' @{window='mine';name='Bold'}; $state.allowed=@{}
$program='code'; $r.typeInEditor=& $q 'type' @{window='mine';text='x'}; $r.clickInEditor=& $q 'click' @{window='mine';name='x'}
$program='powershell'; $r.typeInShell=& $q 'type' @{window='shell';text='x'}
$state.mode='ask'; $r.askMode=& $q 'click' @{window='mine';name='OK'}; $state.mode='full'; $r.fullMode=& $q 'click' @{window='mine';name='Send';final=$true}
Remove-Item -LiteralPath (Join-Path $env:TEMP 'xroga-rule-test.txt')
$r | ConvertTo-Json -Compress`;
  const done = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `${body}\n\n`, encoding: 'utf8' });
  const said = JSON.parse(done.stdout.trim().split('\n').pop()!) as Record<string, boolean>;
  const asks = Object.keys(said).filter(name => said[name]).sort();
  assert.deepEqual(asks, ['altGroup', 'askMode', 'closeTheirs', 'delete', 'final', 'goneControl', 'keysWithId', 'macroKeys', 'mouseSpareNames', 'openAddress', 'openArgs', 'openBare', 'openDotted', 'openDownload', 'openMissing', 'openNetwork', 'openNewSite', 'openOddFile', 'openPadded', 'openShell', 'openTasks', 'openUnknown', 'openWww', 'run', 'scriptClick', 'scriptKeys', 'scriptMouse', 'scriptTable', 'scriptType', 'startMenu', 'theirs', 'typeInEditor', 'typeInShell', 'typeInWord', 'typeSpareMenu'], done.stderr);
});

test('a row of a long list that is not loaded yet is found by its name', { skip: process.platform !== 'win32' }, () => {
  // The window is far outside the screen and never takes the focus.
  const app = `Add-Type -AssemblyName PresentationFramework; $w=New-Object Windows.Window; $w.Title='xroga-long-list'; $w.Left=-9000; $w.Top=0; $w.Width=300; $w.Height=300; $w.ShowActivated=$false; $w.ShowInTaskbar=$false
$w.WindowStartupLocation='Manual'; $l=New-Object Windows.Controls.ListBox; 1..5000 | ForEach-Object { [void]$l.Items.Add("Customer $_") }; $w.Content=$l
$t=New-Object Windows.Threading.DispatcherTimer; $t.Interval=[TimeSpan]::FromSeconds(25); $t.add_Tick({ $w.Close() }); $t.Start(); [void]$w.ShowDialog()`;
  const body = `$app=Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-STA','-EncodedCommand','${Buffer.from(app, 'utf16le').toString('base64')}'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
$ast=[Management.Automation.Language.Parser]::ParseFile('${helper('windows.ps1').replace(/'/g, "''")}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Find-Control','Find-Unloaded','Invoke-Press'){ Invoke-Expression $f.Extent.Text } }
function Open-Chromium {}; function Show-Frame {}
$is=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,'xroga-long-list')
for($i=0;$i -lt 60 -and -not $e;$i++){ $e=[Windows.Automation.AutomationElement]::RootElement.FindFirst('Children',$is); Start-Sleep -Milliseconds 200 }
try {
  $row=Find-Control @{element=$e} 'Customer 4321' ''; $null=Invoke-Press $row
  $row.Current.Name + '|' + $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected
  try { $null=Find-Control @{element=$e} 'Customer 9999' ''; 'found' } catch { 'not there' }
} finally { Stop-Process -Id $app.Id -Force }`;
  const out = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(body, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(out.stdout.trim().replace(/\r/g, ''), 'Customer 4321|True\nnot there', out.stderr.slice(0, 600));
});
