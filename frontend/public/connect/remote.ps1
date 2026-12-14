# Xroga: work on a second computer of yours on the same network, using Windows' own OpenSSH.
# Prepare  writes two files to take to the other computer: allow-xroga.cmd (run it there, as administrator, to let
#          THIS computer in) and stop-xroga.cmd (takes that access away again). No password is stored or sent: the other
#          computer gets this computer's public key.
# Wake     switches on a sleeping computer by its network card address (it must have Wake-on-LAN enabled).
# Nothing here reaches a computer whose owner has not run the file on it.
param(
  [ValidateSet('Prepare', 'Wake', 'Dashboard')][string]$Mode = 'Prepare',
  [string]$Out = '',
  [string]$List = '',
  [string]$Mac = ''
)
$ErrorActionPreference = 'Stop'

if ($Mode -eq 'Wake') {
  $bytes = @($Mac -split '[:-]' | Where-Object { $_ } | ForEach-Object { [Convert]::ToByte($_, 16) })
  if ($bytes.Count -ne 6) { Write-Output 'FAILED: give -Mac as AA-BB-CC-DD-EE-FF.'; exit 1 }
  $packet = [byte[]](@(0xFF) * 6 + $bytes * 16)
  $udp = New-Object Net.Sockets.UdpClient
  $udp.EnableBroadcast = $true
  [void]$udp.Send($packet, $packet.Length, '255.255.255.255', 9)
  $udp.Close()
  Write-Output 'DONE: wake signal sent. Give it a minute, then try to connect.'
  return
}

if (-not $Out) { $Out = [Environment]::GetFolderPath('Desktop') }
if (-not (Test-Path -LiteralPath $Out)) { Write-Output "FAILED: no such folder: $Out"; exit 1 }
$ssh = Join-Path $env:USERPROFILE '.ssh'
$key = Join-Path $ssh 'xroga_ed25519'

# The health of every computer in a list (one user@address per line), read-only, as one page to open.
if ($Mode -eq 'Dashboard') {
  if (-not $List -or -not (Test-Path -LiteralPath $List)) { Write-Output 'FAILED: give -List, a text file with one user@address per line (# for comments).'; exit 1 }
  $probe = '$o = Get-CimInstance Win32_OperatingSystem; $c = Get-CimInstance Win32_ComputerSystem; $d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID=''$env:SystemDrive''"; $av = Get-MpComputerStatus -ErrorAction SilentlyContinue; [pscustomobject]@{ name = $env:COMPUTERNAME; model = "$($c.Manufacturer) $($c.Model)"; windows = "$($o.Caption) ($($o.BuildNumber))"; memoryGB = [math]::Round($c.TotalPhysicalMemory / 1GB); memoryUsed = [math]::Round(100 - 100 * $o.FreePhysicalMemory / $o.TotalVisibleMemorySize); diskFreeGB = [math]::Round($d.FreeSpace / 1GB); diskFree = [math]::Round(100 * $d.FreeSpace / $d.Size); upDays = [math]::Round(((Get-Date) - $o.LastBootUpTime).TotalDays); restartWaiting = [bool](Test-Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired"); protection = $(if ($av) { [string]$av.RealTimeProtectionEnabled } else { "other" }); badDevices = @(Get-PnpDevice -PresentOnly -Status Error -ErrorAction SilentlyContinue).Count } | ConvertTo-Json -Compress'
  $rows = foreach ($target in @(Get-Content -LiteralPath $List | ForEach-Object { $_.Trim() } | Where-Object { $_ -and $_ -notmatch '^#' })) {
    $user, $address = $target -split '@', 2
    $reply = ''
    if ($address) { $reply = @($probe | & ssh.exe -i $key -o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=10 -l $user $address 'powershell -NoProfile -Command -') -join '' }
    $facts = try { $reply.Substring($reply.IndexOf('{')) | ConvertFrom-Json } catch { $null }
    $problems = @()
    if (-not $facts) { $problems = @('not reachable') }
    else {
      if ($facts.diskFree -lt 10) { $problems += 'disk nearly full' }
      if ($facts.memoryUsed -ge 90) { $problems += 'memory nearly full' }
      if ($facts.restartWaiting) { $problems += 'restart waiting' }
      if ($facts.protection -eq 'False') { $problems += 'virus protection off' }
      if ($facts.badDevices) { $problems += "$($facts.badDevices) device(s) with errors" }
      if ($facts.upDays -gt 30) { $problems += "not restarted for $($facts.upDays) days" }
    }
    [pscustomobject]@{ computer = $target; facts = $facts; problems = $problems }
  }
  $esc = { param($t) [Security.SecurityElement]::Escape([string]$t) }
  $html = @('<!doctype html><meta charset="utf-8"><title>Xroga: my computers</title>',
    '<style>body{font:14px system-ui,sans-serif;margin:24px;background:#0b0f17;color:#e6e9ef}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #222b3a}.bad{color:#ff8a80}.good{color:#7ee0a0}</style>',
    "<h1>My computers</h1><p>$(& $esc (Get-Date -Format 'yyyy-MM-dd HH:mm'))</p><table><tr><th>Computer</th><th>Model</th><th>Windows</th><th>Memory used</th><th>Disk free</th><th>Needs attention</th></tr>")
  foreach ($row in $rows) {
    $f = $row.facts
    $cells = @($(if ($f) { $f.name } else { $row.computer }), $f.model, $f.windows, $(if ($f) { "$($f.memoryUsed)% of $($f.memoryGB) GB" }), $(if ($f) { "$($f.diskFreeGB) GB ($($f.diskFree)%)" }))
    $state = if ($row.problems.Count) { '<td class="bad">' + (& $esc ($row.problems -join ', ')) } else { '<td class="good">nothing' }
    $html += '<tr>' + (($cells | ForEach-Object { "<td>$(& $esc $_)" }) -join '') + $state
    Write-Output ('{0}: {1}' -f $row.computer, $(if ($row.problems.Count) { $row.problems -join ', ' } else { 'nothing needs attention' }))
  }
  $page = Join-Path $Out 'xroga-computers.html'
  Set-Content -LiteralPath $page -Value ($html + '</table>') -Encoding UTF8
  Write-Output "DONE: $page"
  return
}
New-Item -ItemType Directory -Force -Path $ssh | Out-Null
if (-not (Test-Path -LiteralPath $key)) {
  # cmd keeps the empty passphrase argument, which Windows PowerShell would drop.
  cmd.exe /c "ssh-keygen -q -t ed25519 -N `"`" -C xroga -f `"$key`""
  if ($LASTEXITCODE) { Write-Output 'FAILED: this computer has no ssh-keygen. Add the Windows feature "OpenSSH Client".'; exit 1 }
}
$public = (Get-Content -LiteralPath "$key.pub" -TotalCount 1).Trim()

$allow = @"
@echo off
rem Lets one other computer (the one that made this file) run commands on this computer, on a private network only.
rem Undo it any time with stop-xroga.cmd.
net session >nul 2>&1 || (echo Right-click this file and choose "Run as administrator". & pause & exit /b 1)
echo This lets the computer "$env:COMPUTERNAME" control this computer over your home or office network.
choice /c YN /m "Allow it"
if errorlevel 2 exit /b 1
echo Turning on Windows' secure shell, this can take a few minutes...
set "HAD="
sc query sshd >nul 2>&1 && set HAD=1
dism /online /add-capability /capabilityname:OpenSSH.Server~~~~0.0.1.0 /quiet /norestart >nul
sc config sshd start= auto >nul
net start sshd >nul 2>&1
if not exist "%ProgramData%\ssh" mkdir "%ProgramData%\ssh"
findstr /c:"$public" "%ProgramData%\ssh\administrators_authorized_keys" >nul 2>&1 || (echo $public>>"%ProgramData%\ssh\administrators_authorized_keys")
icacls "%ProgramData%\ssh\administrators_authorized_keys" /inheritance:r /grant *S-1-5-32-544:F /grant *S-1-5-18:F >nul
netsh advfirewall firewall set rule name="OpenSSH-Server-In-TCP" new profile=private >nul
rem A shell turned on by this file takes the key only, never a password. One already set up keeps its own settings.
if not defined HAD powershell -NoProfile -Command "`$f = `$env:ProgramData + '\ssh\sshd_config'; Set-Content `$f (@('PasswordAuthentication no') + @(Get-Content `$f)) -Encoding Ascii; Restart-Service sshd"
choice /c YN /m "Also allow it from anywhere, through your own Tailscale private network"
if errorlevel 2 goto done
winget install --id Tailscale.Tailscale -e
rem Only what arrives through Tailscale's own connection, not every address in the range it uses.
netsh advfirewall firewall delete rule name="Xroga over Tailscale" >nul 2>&1
powershell -NoProfile -Command "`$null = New-NetFirewallRule -DisplayName 'Xroga over Tailscale' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 22 -InterfaceAlias Tailscale -RemoteAddress 100.64.0.0/10 -ErrorAction Stop" || echo Tailscale is not ready. Run this file again once it is installed and signed in.
echo Now sign in to Tailscale on this computer with your own account, the same one as on your other computer.
:done
echo.
echo DONE. Tell Xroga these:
echo    user: %USERNAME%
echo    computer: %COMPUTERNAME%
ipconfig | findstr /c:"IPv4"
getmac /fo table /nh
pause
"@
$stop = @"
@echo off
net session >nul 2>&1 || (echo Right-click this file and choose "Run as administrator". & pause & exit /b 1)
net stop sshd >nul 2>&1
netsh advfirewall firewall delete rule name="Xroga over Tailscale" >nul 2>&1
sc config sshd start= disabled >nul
schtasks /end /tn XrogaScreen >nul 2>&1
schtasks /delete /tn XrogaScreen /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq Xroga computer connection*" /t /f >nul 2>&1
del "%USERPROFILE%\xroga-screen.cmd" "%USERPROFILE%\xroga-windows.ps1" >nul 2>&1
if exist "%ProgramData%\ssh\administrators_authorized_keys" (
  findstr /v /c:"$public" "%ProgramData%\ssh\administrators_authorized_keys" > "%TEMP%\xroga-keys.tmp"
  copy /y "%TEMP%\xroga-keys.tmp" "%ProgramData%\ssh\administrators_authorized_keys" >nul
  del "%TEMP%\xroga-keys.tmp"
)
echo DONE: the other computer can no longer get in.
pause
"@
Set-Content -LiteralPath (Join-Path $Out 'allow-xroga.cmd') -Value ($allow -replace "`r?`n", "`r`n") -Encoding Ascii
Set-Content -LiteralPath (Join-Path $Out 'stop-xroga.cmd') -Value ($stop -replace "`r?`n", "`r`n") -Encoding Ascii
Write-Output "DONE: allow-xroga.cmd and stop-xroga.cmd are in $Out."
Write-Output 'Take them to the other computer (a USB stick works), right-click allow-xroga.cmd, Run as administrator, and tell me the user and address it shows.'
Write-Output "Then from here: ssh -i `"$key`" -o StrictHostKeyChecking=accept-new -o BatchMode=yes <user>@<address> `"<command>`"   and scp with the same -i for files."
