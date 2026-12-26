# Xroga internet access: lets you reach this computer from your own Xroga account, on any network.
# It only connects OUT to Xroga and asks "is there anything to do?". Nothing is opened on this computer.
# Each step is carried out by the Xroga computer connection here, with its own rules and its list of what it did.
# Close this window to stop it. -Remove takes it off this computer.
param([switch]$Install, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$folder = Join-Path $env:LOCALAPPDATA 'Xroga\cloud'
if ($env:XROGA_CLOUD_HOME) { $folder = $env:XROGA_CLOUD_HOME }
$config = Join-Path $folder 'device.json'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Xroga internet access.cmd'
$port = 47820
if ($env:XROGA_PORT) { $port = [int]$env:XROGA_PORT }

if ($Remove) {
  Remove-Item -LiteralPath $config, $startup -Force -ErrorAction SilentlyContinue
  Write-Host 'Internet access to this computer is off. A window that is still open closes by itself.'
  return
}
if ($Install) {
  if (-not (Test-Path -LiteralPath $config)) { Write-Host 'Ask Xroga to add this computer first.'; exit 2 }
  $start = "start `"Xroga internet access`" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  Set-Content -LiteralPath $startup -Encoding ASCII -Value @('@echo off', $start)
  Start-Process powershell.exe -WindowStyle Minimized -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`""
  Write-Host 'STARTED. This computer can now be reached from your Xroga account, and it starts again when you sign in.'
  return
}

$mine = New-Object Threading.Mutex($false, "Local\XrogaCloud$port")
try { if (-not $mine.WaitOne(0)) { Write-Host 'Xroga internet access is already running.'; return } } catch [Threading.AbandonedMutexException] { }
$host.UI.RawUI.WindowTitle = 'Xroga internet access'

function Read-Config { if (Test-Path -LiteralPath $config) { Get-Content -Raw -LiteralPath $config | ConvertFrom-Json } }
function Send-Json([string]$url, [string]$auth, [string]$body, [string]$origin, [int]$seconds) {
  $headers = @{ Authorization = "Bearer $auth" }
  if ($origin) { $headers.Origin = $origin }
  $reply = Invoke-WebRequest -UseBasicParsing -Method Post -Uri $url -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec $seconds
  [Text.Encoding]::UTF8.GetString($reply.RawContentStream.ToArray())
}

# The computer connection carries out each step. It is started again here when the computer has restarted.
function Start-Connection($now) {
  try { $probe = New-Object Net.Sockets.TcpClient; $probe.Connect('127.0.0.1', $port); $probe.Close(); return } catch { }
  $env:XROGA_KEY = $now.key
  # The helper is saved as a file and started from there, never piped into a shell.
  $dir = Join-Path $env:LOCALAPPDATA 'Xroga'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $file = Join-Path $dir 'connect.ps1'
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 "$($now.site)/connect/windows.ps1" -OutFile $file } catch { $env:XROGA_KEY = $null; return }
  Start-Process powershell.exe -WindowStyle Minimized -ArgumentList '-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', "`"$file`""
  $env:XROGA_KEY = $null
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    try { $probe = New-Object Net.Sockets.TcpClient; $probe.Connect('127.0.0.1', $port); $probe.Close(); return } catch { }
  }
}

$busyUntil = Get-Date
$wait = 8
Write-Host 'Xroga internet access is on. Close this window to stop it.' -ForegroundColor Green
while ($true) {
  $now = Read-Config
  if (-not $now) { Write-Host 'This computer was removed. Closing.'; return }
  try {
    $asked = Send-Json "$($now.server)/api/computer/agent/poll" $now.token '{}' '' 30 | ConvertFrom-Json
    $wait = 8
    if ($asked.job) {
      $job = $asked.job
      Write-Host "$(Get-Date -Format HH:mm:ss)  $($job.tool)"
      try {
        Start-Connection $now
        $step = @{ tool = $job.tool; args = $job.args; approved = [bool]$job.approved } | ConvertTo-Json -Depth 30 -Compress
        $result = Send-Json "http://127.0.0.1:$port/tool" $now.key $step $now.site 900
        if ($result -notmatch '^\s*\{\s*"') { throw 'The computer connection gave no answer.' }
      } catch {
        $result = @{ ok = $false; error = "This computer could not do it: $($_.Exception.Message)" } | ConvertTo-Json -Compress
      }
      $body = '{"id":"' + $job.id + '","result":' + $result + '}'
      for ($try = 1; $try -le 4; $try++) {
        try { $null = Send-Json "$($now.server)/api/computer/agent/result" $now.token $body '' 120; break }
        catch { Start-Sleep -Seconds (2 * $try) }
      }
      $busyUntil = (Get-Date).AddMinutes(3)
      continue
    }
  } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) {
      Remove-Item -LiteralPath $config, $startup -Force -ErrorAction SilentlyContinue
      Write-Host 'This computer was removed from Xroga. Internet access is off.' -ForegroundColor Yellow
      return
    }
    # No internet or a server pause: try again, a little later each time, not all computers at once.
    $wait = [Math]::Min(60, $wait * 2)
  }
  $pause = if ((Get-Date) -lt $busyUntil) { 1000 } else { $wait * 1000 + (Get-Random -Maximum 1500) }
  Start-Sleep -Milliseconds $pause
}
