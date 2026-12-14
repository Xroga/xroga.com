# Xroga: work on a second computer of yours on the same network, using Windows' own OpenSSH.
# Prepare  writes two files to take to the other computer: allow-xroga.cmd (run it there, as administrator, to let
#          THIS computer in) and stop-xroga.cmd (takes that access away again). No password is stored or sent: the other
#          computer gets this computer's public key.
# Wake     switches on a sleeping computer by its network card address (it must have Wake-on-LAN enabled).
# Nothing here reaches a computer whose owner has not run the file on it.
param(
  [ValidateSet('Prepare', 'Wake')][string]$Mode = 'Prepare',
  [string]$Out = '',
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
dism /online /add-capability /capabilityname:OpenSSH.Server~~~~0.0.1.0 /quiet /norestart >nul
sc config sshd start= auto >nul
net start sshd >nul 2>&1
if not exist "%ProgramData%\ssh" mkdir "%ProgramData%\ssh"
findstr /c:"$public" "%ProgramData%\ssh\administrators_authorized_keys" >nul 2>&1 || (echo $public>>"%ProgramData%\ssh\administrators_authorized_keys")
icacls "%ProgramData%\ssh\administrators_authorized_keys" /inheritance:r /grant *S-1-5-32-544:F /grant *S-1-5-18:F >nul
netsh advfirewall firewall set rule name="OpenSSH-Server-In-TCP" new profile=private >nul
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
