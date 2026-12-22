import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { describeCall } from './agent';

test('see opens a picture file itself, small enough to look at, without asking or touching the screen', { skip: process.platform !== 'win32' }, () => {
  const file = fileURLToPath(new URL('../../../public/connect/windows.ps1', import.meta.url)).replace(/'/g, "''");
  const body = `
$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing
$ast=[Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$null,[ref]$null)
foreach($f in $ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){ if($f.Name -in 'Get-PictureFile','Test-NeedsApproval'){ Invoke-Expression $f.Extent.Text } }
function Resolve-Safe($p){ if($p -match 'secret'){ throw 'This location holds passwords or keys' }; $p }
$dir=Join-Path $env:TEMP ('xroga-see-'+[guid]::NewGuid()); $null=New-Item -ItemType Directory $dir
try {
  $png=Join-Path $dir 'render.png'; $b=New-Object Drawing.Bitmap(2800,1400); $g=[Drawing.Graphics]::FromImage($b); $g.FillRectangle([Drawing.Brushes]::Red,1400,0,1400,1400); $g.Dispose(); $b.Save($png,[Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
  function Read-Back($shot){ $m=New-Object IO.MemoryStream(,[Convert]::FromBase64String(($shot.image -split ',')[1])); New-Object Drawing.Bitmap($m) }
  $r=@{}; $all=Get-PictureFile $png $null; $pic=Read-Back $all
  $r.size="$($all.width)x$($all.height) of $($all.fullWidth)x$($all.fullHeight)"; $r.path=$all.path -eq $png
  $left=$pic.GetPixel(100,300); $right=$pic.GetPixel(1300,300); $r.left="$($left.R -gt 240 -and $left.G -gt 240)"; $r.right="$($right.R -gt 240 -and $right.G -lt 20)"
  $part=Get-PictureFile $png @(700,0,100,100); $r.part="$($part.width)x$($part.height)"; $r.partRed=(Read-Back $part).GetPixel(50,50).G -lt 20
  Set-Content (Join-Path $dir 'a.txt') 'x'; try { Get-PictureFile (Join-Path $dir 'a.txt') $null; $r.text='opened' } catch { $r.text="$_" }
  try { Get-PictureFile (Join-Path $dir 'secret.png') $null; $r.secret='opened' } catch { $r.secret="$_" }
  $state=@{mode='ask'}; $r.asksFile=[bool](Test-NeedsApproval 'see' ([pscustomobject]@{path=$png})); $r.asksScreen=[bool](Test-NeedsApproval 'see' ([pscustomobject]@{}))
  Remove-Item $png; $r.released=-not (Test-Path $png)
  $r | ConvertTo-Json -Compress
} finally { Remove-Item -Recurse -Force $dir }`;
  const ran = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: `& {${body}\n}\n\n`, encoding: 'utf8', timeout: 60_000 });
  const r = JSON.parse(ran.stdout.trim().split('\n').at(-1) || '{}');
  assert.deepEqual({ ...r, text: /not a picture/.test(r.text), secret: /passwords/.test(r.secret) }, {
    size: '1400x700 of 2800x1400', path: true, left: 'True', right: 'True', part: '200x200', partRed: true,
    text: true, secret: true, asksFile: false, asksScreen: true, released: true,
  }, ran.stderr);
});

test('what is approved names the picture or the attached file', () => {
  assert.equal(describeCall('see', { path: '~/a.png' }), 'Look at the picture ~/a.png');
  assert.match(describeCall('save_attached', { name: 'sofa.png' }), /sofa\.png/);
});
