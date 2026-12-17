# Xroga, first sign-in on a freshly installed Windows: install the waiting updates and drivers and the apps that were
# asked for, then say what is still missing. It is put on the installer USB by winusb.ps1. -CheckOnly changes nothing.
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = Join-Path $env:PUBLIC 'Desktop\Xroga setup.txt'
$task = 'Xroga setup'
function Say([string]$text) {
  $line = '{0:HH:mm:ss} {1}' -f (Get-Date), $text
  Write-Output $line
  if (-not $CheckOnly) { Add-Content -LiteralPath $log -Value $line -ErrorAction SilentlyContinue }
}
function Test-Online { try { $null = [Net.Dns]::GetHostEntry('download.windowsupdate.com'); $true } catch { $false } }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $CheckOnly -and -not $isAdmin) {
  Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`""
  return
}

# Drivers carried on the USB go in first, with no network: the Wi-Fi card and the rest of the hardware are set up before anything is downloaded.
# Setup already did this once; this repeats it for anything it missed and for a stick that was made by an older version.
if (-not $CheckOnly) {
  foreach ($letter in 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N') {
    $drivers = "${letter}:\xroga\drivers"
    if (Test-Path -LiteralPath $drivers) {
      Say "Installing the drivers from the USB ($drivers)."
      & pnputil.exe /add-driver "$drivers\*.inf" /subdirs /install | Out-Null
      Say "Drivers from the USB: done (code $LASTEXITCODE; 0 means all went in, 3010 means a restart finishes them)."
      break
    }
  }
}

# A Wi-Fi network put on the USB: join it, then remove the copy that holds the password.
if (-not $CheckOnly) {
  foreach ($profile in Get-ChildItem -LiteralPath $here -Filter '*.xml' -ErrorAction SilentlyContinue) {
    netsh.exe wlan add profile filename="$($profile.FullName)" user=all | Out-Null
    if (-not $LASTEXITCODE) { Say "Added the Wi-Fi network from the USB."; Remove-Item -LiteralPath $profile.FullName -Force; Start-Sleep -Seconds 15 }
  }
}

if (-not (Test-Online)) {
  if ($CheckOnly) { Say 'No internet.' }
  else {
    Say 'No internet yet. Connect to Wi-Fi (the icon by the clock) or plug in a cable; this carries on by itself.'
    while (-not (Test-Online)) { Start-Sleep -Seconds 10 }
  }
}

# A restart in the middle must not lose the rest of the work.
if (-not $CheckOnly) {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`""
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  # A task is held back on battery unless told otherwise, and most of these computers are laptops.
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force | Out-Null
  # The computer must not fall asleep halfway. This lasts only while this window is open.
  try {
    $awake = Add-Type -Name Awake -Namespace Xroga -PassThru -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
    $null = $awake::SetThreadExecutionState([uint32]'0x80000001')
  } catch {}
}

# Windows Update, which also carries the makers' drivers. It repeats because one round often uncovers the next, and
# stops when a round offers nothing new.
$session = New-Object -ComObject Microsoft.Update.Session
$seen = @{}
$restart = $false
while ($true) {
  Say 'Looking for updates and drivers.'
  try { $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0") }
  catch { Say "Windows Update could not be asked: $($_.Exception.Message)"; break }
  $new = @($found.Updates | Where-Object { -not $seen[$_.Identity.UpdateID] -and -not $_.InstallationBehavior.CanRequestUserInput })
  if (-not $new) { Say 'No more updates are waiting.'; break }
  if ($CheckOnly) { $new | ForEach-Object { Say "Waiting: $($_.Title)" }; break }
  $batch = New-Object -ComObject Microsoft.Update.UpdateColl
  foreach ($u in $new) {
    $seen[$u.Identity.UpdateID] = $true
    if (-not $u.EulaAccepted) { $u.AcceptEula() }
    $null = $batch.Add($u)
    Say "Installing: $($u.Title)"
  }
  try {
    $down = $session.CreateUpdateDownloader(); $down.Updates = $batch; $null = $down.Download()
    $inst = $session.CreateUpdateInstaller(); $inst.Updates = $batch
    $result = $inst.Install()
    for ($i = 0; $i -lt $batch.Count; $i++) { if ($result.GetUpdateResult($i).ResultCode -notin 2, 3) { Say "Did not install: $($batch.Item($i).Title)" } }
    if ($result.RebootRequired) { $restart = $true; break }
  } catch { Say "That round failed: $($_.Exception.Message)"; break }
}

if ($restart) {
  Say 'Restarting in 60 seconds to finish the updates. This carries on after you sign in.'
  shutdown.exe /r /t 60 | Out-Null
  return
}

$appsFile = Join-Path $here 'apps.txt'
$apps = @(if (Test-Path -LiteralPath $appsFile) { Get-Content -LiteralPath $appsFile | ForEach-Object Trim | Where-Object { $_ } })
if ($apps) {
  # winget is often not registered yet at the very first sign-in.
  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
    try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe } catch {}
  }
  if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
    foreach ($id in $apps) {
      if ($CheckOnly) { winget.exe show --id $id -e --accept-source-agreements | Out-Null; Say "$id $(if ($LASTEXITCODE) { 'was not found' } else { 'can be installed' })"; continue }
      Say "Installing $id."
      winget.exe install --id $id -e --silent --accept-source-agreements --accept-package-agreements | Out-Null
      if ($LASTEXITCODE) { Say "$id did not install (winget code $LASTEXITCODE)." }
    }
  } else { Say "The app installer is not ready, so these were not installed: $($apps -join ', ')." }
}

$doctor = Join-Path $here 'pcdoctor.ps1'
$tuneFile = Join-Path $here 'tune.txt'
function Ask-Doctor([string[]]$with) { powershell.exe -NoProfile -ExecutionPolicy Bypass -File $doctor @with | ForEach-Object { Say "$_" } }
if ((Test-Path -LiteralPath $tuneFile) -and (Test-Path -LiteralPath $doctor)) {
  $setup = "$(Get-Content -LiteralPath $tuneFile -TotalCount 1)".Trim()
  Say "Applying the $setup settings."
  if ($CheckOnly) { Ask-Doctor @('-Mode', 'Tune', '-Profile', $setup) } else { Ask-Doctor @('-Mode', 'Tune', '-Profile', $setup, '-Apply') }
}
# The last word on whether this computer is finished: activation, drivers, updates, protection, disk and network.
if (Test-Path -LiteralPath $doctor) { Say 'Final check:'; Ask-Doctor @('-Mode', 'Verify') }
$broken = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' })
if ($broken) { $broken | ForEach-Object { Say "Needs a driver or attention: $($_.FriendlyName) [$($_.InstanceId)]" } }
# Windows often encrypts a new laptop by itself. Without the recovery key the files can be lost after a repair.
$locked = try { "$((Get-BitLockerVolume -MountPoint $env:SystemDrive).ProtectionStatus)" -eq 'On' } catch { $false }
if ($locked) { Say "Drive $env:SystemDrive is encrypted (BitLocker). Keep its recovery key: aka.ms/myrecoverykey if you signed in with a Microsoft account, or Control Panel, BitLocker, 'Back up your recovery key'." }
if (-not $CheckOnly) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  Say 'Finished.'
}
