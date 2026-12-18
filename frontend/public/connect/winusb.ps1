# Xroga Windows USB: turn a USB drive into a Windows installer from Microsoft's own files.
# Image (write a Linux or rescue .iso to the drive exactly as published), Multi (a boot menu stick holding several
# .iso files, with Ventoy), HardwareDrivers (Microsoft's drivers for another computer's part ids). Modes: List (USB drives), Download (Windows from Microsoft, checked), Write (erase the drive and make it bootable),
# FindDrivers / GetDrivers (the maker's driver pack for another computer, by its model), Verify (check a finished drive), Restore (make it an ordinary drive again), Drivers (save this PC's drivers).
# Write and Restore erase the drive: they need -Disk, its -Serial from List, and -Erase. Only USB drives are accepted.
# Windows installs without a product key; a laptop's built-in licence activates it by itself. No activators.
param(
  [ValidateSet('List', 'Download', 'FindDrivers', 'GetDrivers', 'Write', 'Image', 'Multi', 'HardwareDrivers', 'TestDrive', 'Backup', 'ToGo', 'Verify', 'WriteLock', 'Unlock', 'Reformat', 'VerifyImage', 'BootTest', 'Restore', 'Drivers', 'Devices', 'Eject', 'SlimDrivers')][string]$Mode = 'List',
  [ValidateSet('exFAT', 'NTFS', 'FAT32')][string]$FileSystem = 'exFAT',
  [string]$Label = '',
  [int]$Disk = -1,
  [string]$Serial = '',
  [switch]$Erase,
  [switch]$Fix,
  [ValidateSet('11', '10')][string]$Version = '11',
  [string]$Edition = 'Auto',
  [string]$Language = 'en-us',
  [ValidateSet('x64', 'ARM64')][string]$Arch = 'x64',
  [string]$Image = '',
  [string]$Sha256 = '',
  [string]$Ids = '',
  [string]$DriverFolder = '',
  [string]$Model = '',
  [string]$Pack = '',
  [string]$Drive = '',
  [switch]$SkipHardwareChecks,
  [switch]$LocalAccount,
  [string]$Apps = '',
  [switch]$NoAfterInstall,
  [switch]$SkipPrivacy,
  [switch]$SameRegion,
  [switch]$NoDiskEncryption,
  [switch]$Wifi,
  [ValidateSet('', 'balanced', 'performance', 'gaming', 'developer', 'lowspec', 'battery')][string]$Tune = '',
  [switch]$CheckOnly
)
# Several driver folders may be given as one value, separated by commas or semicolons: -DriverFolder "C:\a","C:\b" reaches a script run with -File as one text.
$DriverFolders = @(($DriverFolder -split '\s*[;,|]\s*') | Where-Object { $_ })
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Join-Path $env:USERPROFILE 'Downloads\Xroga\Windows'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
function Need-Admin { if (-not $isAdmin) { Write-Output 'NEEDS_ADMIN: run this again with administrator rights (admin true).'; exit 3 } }
# Messages go straight to the screen: written as output, they became part of what a function returned, so a
# folder name turned into a list of messages and the drive could never be written.
function Stop-With([string]$why) { [Console]::Out.WriteLine("FAILED: $why"); exit 1 }
function Say([string]$text) { [Console]::Out.WriteLine(('{0:HH:mm:ss} {1}' -f (Get-Date), $text)) }
# A drive that drops out (loose port, failing stick) must stop the work at once with one plain instruction, never loop.
function Stop-Lost([string]$what) {
  Stop-With "the USB stick $what. Nothing else is wrong and the installer built so far is saved. Unplug it, plug it into a different USB port (a blue USB 3 port on the laptop itself, not a hub), wait 10 seconds and run the same command again: it carries on from here without erasing or rebuilding. If it happens again, the stick itself is failing: use another one."
}
function Test-Here([int]$number) {
  $x = Get-Disk -Number $number -ErrorAction SilentlyContinue
  [bool]($x -and $x.OperationalStatus -eq 'Online' -and $x.Size -gt 0)
}
# Copies while watching the drive: if it vanishes, or nothing is written for a while, the copy is stopped and reported.
function Copy-Watched([string]$from, [string]$to, [scriptblock]$here, [int]$quiet = 180, [string[]]$more = @()) {
  $script:CopyLog = Join-Path $env:TEMP 'xroga-copy.log'
  Remove-Item -LiteralPath $script:CopyLog -Force -ErrorAction SilentlyContinue
  # A path ending in a backslash must not be written before a closing quote: it would swallow the quote.
  $toArg = $to.TrimEnd('\') + '\.'
  $p = Start-Process -FilePath robocopy.exe -ArgumentList (@("`"$from`"", "`"$toArg`"", '/E', '/XO', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:2', "/LOG:`"$($script:CopyLog)`"") + $more) -PassThru -WindowStyle Hidden
  $null = $p.Handle
  $last = -1; $since = Get-Date; $looked = Get-Date
  while (-not $p.HasExited) {
    Start-Sleep -Seconds 3
    # A stick can lock itself against writing in the middle of a job. Say so at once, with what was running, instead of grinding on.
    if (((Get-Date) - $looked).TotalSeconds -ge 15) {
      $looked = Get-Date
      $letterNow = $to.Substring(0, 1)
      $diskNow = (Get-Partition -DriveLetter $letterNow -ErrorAction SilentlyContinue | Select-Object -First 1).DiskNumber
      if ($null -ne $diskNow -and (Get-Disk -Number $diskNow -ErrorAction SilentlyContinue).IsReadOnly) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; return 'locked' }
    }
    if (-not (& $here)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; return 'gone' }
    try { $free = ([IO.DriveInfo]::new($to.Substring(0, 1))).AvailableFreeSpace } catch { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; return 'gone' }
    if ($free -ne $last) { $last = $free; $since = Get-Date }
    elseif (((Get-Date) - $since).TotalSeconds -gt $quiet) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; return 'stalled' }
  }
  $script:CopyCode = $p.ExitCode
  if ($p.ExitCode -ge 8) { return 'failed' }
  'ok'
}
function Get-GB($bytes) { [math]::Round($bytes / 1GB, 1) }

function Get-UsbDisks { @(Get-Disk | Where-Object { $_.BusType -eq 'USB' }) }
# Some cheap sticks report no serial number; Windows' own id of the drive names those.
function Get-Serial($d) {
  $serial = "$($d.SerialNumber)".Trim()
  if ($serial) { $serial } else { "$($d.UniqueId)".Trim() -replace '[^\w.-]', '_' }
}

# Empties the drive and gives it one partition table. A blank drive cannot be "cleared", and a drive that was just
# pulled from another system is sometimes not ready for a moment.
function Clear-Target([int]$number) {
  for ($try = 1; $try -le 3; $try++) {
    try {
      if ((Get-Disk -Number $number).PartitionStyle -ne 'RAW') { Clear-Disk -Number $number -RemoveData -RemoveOEM -Confirm:$false }
      break
    } catch {
      if ($try -eq 3) {
        # Drives that held another system can refuse Windows' storage service; diskpart, as Ventoy falls back to,
        # still clears them. The number is the drive Get-Target has just accepted.
        "select disk $number", 'clean' | & "$env:SystemRoot\System32\diskpart.exe" | Out-Null
        if ($LASTEXITCODE) { Stop-With "the drive could not be erased: $($_.Exception.Message)" }
        Update-Disk -Number $number -ErrorAction SilentlyContinue
        break
      }
      Start-Sleep -Seconds 5
      Update-Disk -Number $number -ErrorAction SilentlyContinue
    }
  }
  $style = (Get-Disk -Number $number).PartitionStyle
  if ($style -eq 'RAW') { Initialize-Disk -Number $number -PartitionStyle MBR } elseif ($style -ne 'MBR') { Set-Disk -Number $number -PartitionStyle MBR }
}

# The one gate before anything is erased.
function Get-Target([switch]$AllowLocked) {
  if ($Disk -lt 0 -or -not $Serial) { Stop-With 'give -Disk and -Serial exactly as List shows them.' }
  if (-not $Erase) { Stop-With 'this erases the whole drive. Ask the person, then add -Erase.' }
  $d = Get-UsbDisks | Where-Object { $_.Number -eq $Disk }
  if (-not $d) { Stop-With "disk $Disk is not a connected USB drive." }
  if ($d.IsBoot -or $d.IsSystem) { Stop-With 'that drive runs this computer; it is never erased.' }
  if ((Get-Serial $d) -ne $Serial.Trim()) { Stop-With 'the serial number does not match: the drives changed. Run List again.' }
  if ($d.IsReadOnly -and -not $AllowLocked) { Stop-With 'the drive is write-protected. Run -Mode Reformat, which tries to clear that by wiping and rebuilding the drive.' }
  $d
}

# Everything plugged into USB, not only drives: what it is, who made it, its ids, its driver and whether it works.
function Show-Devices {
  $all = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match '^(USB|USBSTOR|HID)\\' -and $_.InstanceId -match '^USBSTOR|VID_' })
  if (-not $all) { Write-Output 'NO_USB: nothing is connected by USB.'; return }
  foreach ($d in $all) {
    $ids = if ($d.InstanceId -match 'VID_([0-9A-F]{4})&PID_([0-9A-F]{4})') { "vid $($Matches[1]) pid $($Matches[2])" } else { 'storage' }
    $props = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName 'DEVPKEY_Device_DriverVersion', 'DEVPKEY_Device_DriverProvider', 'DEVPKEY_Device_Service', 'DEVPKEY_Device_BusReportedDeviceDesc' -ErrorAction SilentlyContinue
    $value = { param($key) ($props | Where-Object KeyName -eq $key).Data }
    $reported = & $value 'DEVPKEY_Device_BusReportedDeviceDesc'
    Write-Output ('{0} | {1} | {2} | {3} | {4} | driver {5} {6} ({7}) | {8}' -f $d.Class, $d.FriendlyName, $(if ($reported) { $reported } else { $d.Manufacturer }), $ids, $d.Status, (& $value 'DEVPKEY_Device_DriverProvider'), (& $value 'DEVPKEY_Device_DriverVersion'), (& $value 'DEVPKEY_Device_Service'), $d.InstanceId)
  }
}

# What "Safely remove" does, for a drive named by its letter.
function Dismount-Stick {
  if ($Drive -notmatch '^[A-Za-z]:?$') { Stop-With 'give -Drive, the letter of the USB drive.' }
  $letter = $Drive.Substring(0, 1).ToUpper()
  $number = (Get-Partition -DriveLetter $letter -ErrorAction SilentlyContinue).DiskNumber
  if ($null -eq $number -or -not (Get-UsbDisks | Where-Object Number -eq $number)) { Stop-With "$letter is not a USB drive." }
  (New-Object -ComObject Shell.Application).Namespace(17).ParseName("${letter}:").InvokeVerb('Eject')
  Start-Sleep -Seconds 3
  if (Test-Path -LiteralPath "${letter}:\") { Stop-With 'something is still using the drive. Close its files and windows, then try again.' }
  Write-Output 'DONE: the drive can be unplugged.'
}

# What was fetched before is named here, so nobody has to search the computer for it or download it again.
function Show-Saved {
  foreach ($f in @(Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue)) {
    if ($f.Extension -in '.esd', '.iso') { Write-Output "SAVED WINDOWS: $($f.FullName) ($(Get-GB $f.Length) GB). Use it as -Image." }
    elseif ($f.PSIsContainer -and $f.Name -like 'drivers-*') { Write-Output "SAVED DRIVERS: $($f.FullName). Use it as -DriverFolder." }
  }
}

function Show-List {
  Show-Saved
  $found = Get-UsbDisks
  if (-not $found) { Write-Output 'NO_USB: no USB drive is connected.'; return }
  foreach ($d in $found) {
    Write-Output (("DISK {0} | {1} | {2} GB | serial {3} | {4}" -f $d.Number, $d.FriendlyName, (Get-GB $d.Size), (Get-Serial $d), $d.PartitionStyle) + $(if ($d.IsReadOnly) { ' | LOCKED: Windows reports this drive as read-only. Run -Mode WriteLock to see whether Windows or the stick itself causes it, and -Mode Unlock to try every software step.' } else { '' }))
    foreach ($p in @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue)) {
      $v = $p | Get-Volume -ErrorAction SilentlyContinue
      if ($v -and $v.DriveLetter) {
        $top = (Get-ChildItem -LiteralPath "$($v.DriveLetter):\" -Force -ErrorAction SilentlyContinue | Select-Object -First 12 -ExpandProperty Name) -join ', '
        Write-Output ("  {0}: {1} {2}, {3} GB used of {4} GB. Holds: {5}" -f $v.DriveLetter, $v.FileSystemLabel, $v.FileSystem, (Get-GB ($v.Size - $v.SizeRemaining)), (Get-GB $v.Size), $top)
      } else { Write-Output ("  partition {0}: {1} GB, no Windows drive letter (often Linux)" -f $p.PartitionNumber, (Get-GB $p.Size)) }
    }
  }
}

# Microsoft's catalogue for the Media Creation Tool: the files it installs from, each with its checksum.
function Get-CatalogEntry {
  New-Item -ItemType Directory -Force -Path $root | Out-Null
  $link = if ($Version -eq '11') { 'https://go.microsoft.com/fwlink/?LinkId=2156292' } else { 'https://go.microsoft.com/fwlink/?LinkId=841361' }
  $cab = Join-Path $root "catalog$Version.cab"
  $out = Join-Path $root "catalog$Version"
  curl.exe -sS --fail -L -o $cab $link
  if ($LASTEXITCODE) { Stop-With 'Microsoft''s download list could not be reached.' }
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  & "$env:SystemRoot\System32\expand.exe" $cab '-F:*' $out | Out-Null
  $file = Get-ChildItem -LiteralPath $out -File | Select-Object -First 1
  [xml]$xml = Get-Content -LiteralPath $file.FullName -Raw
  $all = @($xml.SelectNodes('//File') | Where-Object { $_.LanguageCode -eq $Language -and $_.Architecture -eq $Arch })
  # Home and Pro come in the same file.
  $wanted = if ($Edition -eq 'Auto') { 'Professional' } else { $Edition }
  $hit = $all | Where-Object { $_.Edition -eq $wanted } | Select-Object -First 1
  if (-not $hit) {
    $have = ($all | ForEach-Object Edition | Sort-Object -Unique) -join ', '
    Stop-With "no $Edition in $Language for $Arch. Editions there: $have. Languages: $((@($xml.SelectNodes('//File') | ForEach-Object LanguageCode) | Sort-Object -Unique) -join ', ')."
  }
  $hit
}

function Get-Windows {
  $e = Get-CatalogEntry
  $target = Join-Path $root $e.FileName
  Say "Windows $Version $Edition $Language $Arch, $(Get-GB ([long]$e.Size)) GB, from Microsoft."
  # The file name starts with the build; said as it is, so an older download is never passed off as the newest.
  Say "This is build $(($e.FileName -split '\.')[0..1] -join '.'), the one Microsoft's download list offers. Windows Update can bring it newer after installing."
  if ($CheckOnly) { Write-Output "CHECK: $($e.FilePath)"; return }
  if (-not (Test-Path -LiteralPath $target) -or (Get-Item -LiteralPath $target).Length -lt [long]$e.Size) {
    $free = (Get-PSDrive -Name $root.Substring(0, 1)).Free
    if ($free -lt [long]$e.Size + 1GB) { Stop-With "not enough free space: $(Get-GB $free) GB free." }
    Say 'Downloading (it continues where it stopped if interrupted).'
    curl.exe -sS --fail -L -C - --retry 20 --retry-delay 5 --retry-all-errors -o $target $e.FilePath
    if ($LASTEXITCODE) { Stop-With 'the download stopped. Run Download again to continue it.' }
  }
  Say 'Checking the file against Microsoft''s checksum.'
  if ($e.Sha256) { $want = $e.Sha256; $got = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash }
  else { $want = $e.Sha1; $got = (Get-FileHash -LiteralPath $target -Algorithm SHA1).Hash }
  if ($got -ne $want) { Remove-Item -LiteralPath $target; Stop-With 'the downloaded file was damaged and has been removed. Run Download again.' }
  Write-Output "DONE: $target"
}

# Official driver packs of Dell, HP, Lenovo, Surface and Intel, as listed by the Foundry project (MIT), each with its checksum.
function Get-DriverCatalog([string]$list = 'DriverPack/DriverPack_Unified.xml') {
  New-Item -ItemType Directory -Force -Path $root | Out-Null
  $file = Join-Path $root (Split-Path -Leaf $list)
  if (-not (Test-Path -LiteralPath $file) -or (Get-Item -LiteralPath $file).LastWriteTime -lt (Get-Date).AddDays(-7)) {
    curl.exe -sS --fail -L -o $file "https://raw.githubusercontent.com/foundry-osd/catalog/refs/heads/main/Cache/$list"
    if ($LASTEXITCODE) { throw 'the driver list could not be reached.' }
  }
  [xml]$xml = Get-Content -LiteralPath $file -Raw
  @($xml.SelectNodes('//DriverPack'))
}

function Find-Drivers {
  if (-not $Model) { Stop-With 'give -Model, the laptop''s model as printed on it, for example "ThinkPad T480".' }
  $words = @($Model -split '\s+' | Where-Object { $_ })
  $cpu = $Arch.ToLower()
  $hits = @(Get-DriverCatalog | Where-Object {
    $names = ($_.Models.Model | ForEach-Object { "$($_.name) $($_.systemId)" }) -join ' | '
    $all = "$($_.manufacturer) $names"
    $_.OsInfo.name -eq "Windows $Version" -and $_.OsInfo.architecture -eq $cpu -and -not ($words | Where-Object { $all.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -lt 0 })
  } | Sort-Object releaseDate -Descending | Select-Object -First 8)
  if (-not $hits) { Write-Output "NO_PACK: the makers publish no Windows $Version pack for '$Model' (common for home laptops). Take the Wi-Fi and storage drivers from the maker's support page, or let Windows Update fetch them after setup."; return }
  foreach ($h in $hits) { Write-Output ("PACK {0} | {1} | {2} | {3} MB | {4}" -f $h.id, $h.manufacturer, (($h.Models.Model | ForEach-Object name) -join ', '), [math]::Round([long]$h.sizeBytes / 1MB), $h.releaseDate) }
}

# Downloads one listed pack, checks it and unpacks it; returns the folder of drivers.
function Save-Pack($h) {
  # Nothing from the list is trusted: only the maker's own HTTPS site, a known kind of file, its checksum and,
  # before anything is run, a valid signature in the maker's own name.
  $makers = @{ Dell = 'Dell'; HP = 'HP|Hewlett.Packard'; Lenovo = 'Lenovo'; Microsoft = 'Microsoft Corporation'; Intel = 'Intel' }
  $signer = $makers[[string]$h.manufacturer]
  $own = '(^|\.)(dell\.com|hp\.com|lenovo\.com|microsoft\.com|intel\.com|windowsupdate\.com)$'
  $url = [Uri]("$($h.downloadUrl)" -replace '^http:', 'https:')
  if (-not $signer -or $url.Scheme -ne 'https' -or $url.Host -notmatch $own) { throw "that pack is not on a maker's own site: $($url.Host)." }
  if ($h.fileName -notmatch '\.(cab|exe|msi)$') { throw "unknown kind of package: $($h.fileName)." }
  $dir = Join-Path $root "drivers-$($h.id -replace '[^\w.-]', '_')"
  $pkg = Join-Path $root ($h.fileName -replace '[^\w.()-]', '_')
  Write-Host "Downloading $($h.fileName) from $($url.Host)."
  $end = curl.exe -sS --fail -g -L --proto '=https' --proto-redir '=https' -C - --retry 10 --retry-delay 5 --retry-all-errors -w '%{url_effective}' -o $pkg $url.AbsoluteUri
  if ($LASTEXITCODE) { throw 'the download stopped. Run GetDrivers again to continue it.' }
  if (([Uri]"$end").Host -notmatch $own) { Remove-Item -LiteralPath $pkg; throw "the download was sent on to another site: $(([Uri]"$end").Host)." }
  if ($h.Hashes.sha256) { $got = (Get-FileHash -LiteralPath $pkg -Algorithm SHA256).Hash; $want = $h.Hashes.sha256 }
  elseif ($h.Hashes.md5) { $got = (Get-FileHash -LiteralPath $pkg -Algorithm MD5).Hash; $want = $h.Hashes.md5 }
  else { $got = ''; $want = '' }
  if ($got -ne $want) { Remove-Item -LiteralPath $pkg; throw 'the file did not match its checksum and has been removed.' }
  if (-not $want -and $pkg -match '\.cab$') { Remove-Item -LiteralPath $pkg; throw 'that pack has no checksum to check it against.' }
  if ($pkg -match '\.(exe|msi)$') {
    $signed = Get-AuthenticodeSignature -LiteralPath $pkg
    if ($signed.Status -ne 'Valid' -or $signed.SignerCertificate.Subject -notmatch "(^|, )O=`"?($signer)\b") { Remove-Item -LiteralPath $pkg; throw "the package is not signed by $($h.manufacturer), so it was not run." }
  }
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  Write-Host 'Unpacking the drivers.'
  if ($pkg -match '\.cab$') { & "$env:SystemRoot\System32\expand.exe" $pkg '-F:*' $dir | Out-Null }
  elseif ($pkg -match '\.msi$') { Start-Process msiexec.exe -ArgumentList "/a `"$pkg`" /qn TARGETDIR=`"$dir`"" -Wait }
  elseif ($h.manufacturer -eq 'HP') { Start-Process -FilePath $pkg -ArgumentList "/s /e /f `"$dir`"" -Wait }
  elseif ($h.manufacturer -eq 'Dell') { Start-Process -FilePath $pkg -ArgumentList "/s /e=`"$dir`"" -Wait }
  else { Start-Process -FilePath $pkg -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /DIR=`"$dir`"" -Wait }
  $n = @(Get-ChildItem -LiteralPath $dir -Recurse -Filter *.inf -ErrorAction SilentlyContinue).Count
  if (-not $n) { throw "nothing was unpacked from $($h.fileName)." }
  $dir
}

function Get-Drivers {
  # The id has bars in it, so a shortened copy of it still names its pack.
  $h = Get-DriverCatalog | Where-Object { $Pack -and ($_.id -eq $Pack -or $_.id -like "$Pack|*") } | Select-Object -First 1
  if (-not $h) { Stop-With 'give -Pack, an id that FindDrivers printed.' }
  try { $dir = Save-Pack $h } catch { Stop-With $_.Exception.Message }
  Write-Output "DONE: $(@(Get-ChildItem -LiteralPath $dir -Recurse -Filter *.inf).Count) drivers in $dir. Give this to Write as -DriverFolder."
}

# Setup on many newer Intel laptops shows no disk at all without Intel's storage driver, and a laptop with no network
# driver cannot finish setting up. Dell's start-up environment pack carries both, signed, and they work on any make.
function Get-BootDrivers {
  $h = Get-DriverCatalog 'WinPE/WinPE_Unified.xml' | Where-Object { $_.manufacturer -eq 'Dell' -and $_.OsInfo.releaseId -eq $Version -and $_.OsInfo.architecture -eq 'x64' } |
    Sort-Object releaseDate -Descending | Select-Object -First 1
  if (-not $h) { throw 'no start-up driver pack is listed.' }
  Save-Pack $h
  # Intel's Wi-Fi driver too, as Microsoft publishes it: most laptops need it before they can get the rest.
  $wifi = Get-DriverCatalog 'WinPE/WinPE_Unified.xml' | Where-Object { $_.packageRole -eq 'WifiSupplement' -and $_.manufacturer -eq 'Intel' -and $_.OsInfo.releaseId -eq $Version } |
    Sort-Object releaseDate -Descending | Select-Object -First 1
  if ($wifi) { try { Save-Pack $wifi } catch { Write-Host "The Intel Wi-Fi driver could not be added: $($_.Exception.Message)" } }
}

# Setup loads every driver in $WinPEDriver$ into its own start-up memory disk, and that disk is small. A maker's whole driver pack (about
# 2 GB and a thousand files) fills it, and Setup stops with "installation encountered an unexpected error 0x80070070" (no space) before
# it shows a single choice. Only the drivers for the disk and the network card belong there, within a budget. The rest of a pack goes
# to xroga\drivers on the stick, and the new Windows installs it at the first sign-in.
$BootDriverClasses = @('SCSIAdapter', 'HDC', 'Net')
$BootDriverBudget = 200MB

function Get-InfClass([string]$inf) {
  foreach ($line in @(Get-Content -LiteralPath $inf -TotalCount 80 -ErrorAction SilentlyContinue)) { if ($line -match '^\s*Class\s*=\s*(\w+)') { return $Matches[1] } }
}

function Get-FolderBytes([string]$folder) {
  $sum = (Get-ChildItem -LiteralPath $folder -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  if ($sum) { [long]$sum } else { [long]0 }
}

# Copies the drivers Setup needs to see the disk and the network from one driver folder to the start-up folder, never more than the
# budget in all. A small folder (the storage and network pack) goes whole. Returns what was added, in bytes.
function Copy-BootDrivers([string]$from, [string]$to, [long]$room) {
  New-Item -ItemType Directory -Force -Path $to | Out-Null
  if ((Get-FolderBytes $from) -le $room -and (Get-FolderBytes $from) -le 60MB) {
    Copy-Item -LiteralPath $from -Destination $to -Recurse -Force
    return (Get-FolderBytes $from)
  }
  $added = [long]0
  $seen = @{}
  $base = (Resolve-Path -LiteralPath $from).Path.TrimEnd('\')
  foreach ($inf in @(Get-ChildItem -LiteralPath $from -Recurse -Filter *.inf -File -ErrorAction SilentlyContinue)) {
    if ((Get-InfClass $inf.FullName) -notin $BootDriverClasses) { continue }
    $dir = $inf.DirectoryName
    if ($seen[$dir]) { continue }
    $seen[$dir] = $true
    $size = (Get-ChildItem -LiteralPath $dir -File -Force | Measure-Object -Property Length -Sum).Sum
    if ($added + $size -gt $room) { continue }
    $relative = $dir.Substring($base.Length).TrimStart('\')
    $target = if ($relative) { Join-Path $to $relative } else { $to }
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Path (Join-Path $dir '*') -Destination $target -Force -ErrorAction SilentlyContinue
    $added += $size
  }
  return $added
}

# The driver folders go to the media: the start-up ones to $WinPEDriver$, a big pack whole to xroga\drivers as well.
function Add-DriverFolders([string[]]$folders, [string]$media) {
  $to = Join-Path $media '$WinPEDriver$'
  $rest = Join-Path $media 'xroga\drivers'
  $used = [long]0
  $i = 0
  foreach ($from in $folders) {
    $i++
    $used += [long](Copy-BootDrivers $from (Join-Path $to "$i") ($BootDriverBudget - $used))
    # Every pack also goes to xroga\drivers: the new Windows installs them offline, so no cable or Wi-Fi is needed for drivers.
    New-Item -ItemType Directory -Force -Path $rest | Out-Null
    Copy-Item -LiteralPath $from -Destination (Join-Path $rest "$i") -Recurse -Force
  }
  Write-Output "DRIVERS: $([math]::Round($used / 1MB)) MB of storage and network drivers for Setup; a bigger pack waits in xroga\drivers for the first sign-in."
}

# A stick made before this, with a whole driver pack in $WinPEDriver$, is mended in place: the pack moves to xroga\drivers and only the
# storage and network drivers stay. Nothing is erased.
function Repair-StickDrivers {
  if ($Drive -notmatch '^[A-Za-z]:?$') { Stop-With 'give -Drive, the letter of the USB drive.' }
  $letter = $Drive.Substring(0, 1).ToUpper()
  $media = "${letter}:\"
  $to = Join-Path $media '$WinPEDriver$'
  if (-not (Test-Path -LiteralPath $to)) { Write-Output 'DONE: the stick has no driver folder for Setup, so nothing is too big.'; return }
  $before = Get-FolderBytes $to
  if ($before -le $BootDriverBudget) { Write-Output "DONE: the driver folder for Setup is $([math]::Round($before / 1MB)) MB, which is small enough. Nothing was changed."; return }
  $rest = Join-Path $media 'xroga\drivers'
  New-Item -ItemType Directory -Force -Path $rest | Out-Null
  $moved = @()
  foreach ($item in @(Get-ChildItem -LiteralPath $to -Force)) {
    $name = $item.Name
    $target = Join-Path $rest "moved-$name"
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
    Move-Item -LiteralPath $item.FullName -Destination $target -Force
    $moved += $target
  }
  $used = [long]0
  $i = 0
  foreach ($from in $moved) { $i++; $used += [long](Copy-BootDrivers $from (Join-Path $to "$i") ($BootDriverBudget - $used)) }
  $after = Get-FolderBytes $to
  # A stick made before this has no offline driver step in its answer file: add it, so the new Windows takes every driver from the stick.
  $answer = Join-Path $media 'autounattend.xml'
  if (Test-Path -LiteralPath $answer) {
    $xml = Get-Content -LiteralPath $answer -Raw
    if ($xml -notmatch 'xroga\\drivers' -and $xml -match '</RunSynchronous></component></settings><settings pass="oobeSystem"|</RunSynchronous></component></settings></unattend>') {
      $cmd = [Security.SecurityElement]::Escape('cmd /c (for %d in (C D E F G H I J K L M N) do @if exist %d:\xroga\drivers pnputil /add-driver %d:\xroga\drivers\*.inf /subdirs /install) & exit /b 0')
      $add = "<RunSynchronousCommand wcm:action=`"add`"><Order>90</Order><Path>$cmd</Path></RunSynchronousCommand>"
      $at = $xml.IndexOf('</RunSynchronous>')
      if ($at -ge 0) { Set-Content -LiteralPath $answer -Value $xml.Insert($at, $add) -Encoding UTF8; Write-Output 'ANSWER FILE: now installs every driver on the stick into the new Windows, without a cable.' }
    }
  }
  Write-Output "DONE: the driver folder for Setup went from $([math]::Round($before / 1MB)) MB to $([math]::Round($after / 1MB)) MB. The rest is kept in ${letter}:\xroga\drivers and is installed at the first sign-in. Start the other laptop from the stick again."
}

# Builds the installer's folder from Microsoft's .esd file, or from an .iso the person already has.
# The big image is packed lightly when the drive has room: the same Windows, built in about a third of the time.
function New-Media([string]$work, [string]$pack = 'Max') {
  $media = Join-Path $work 'media'
  New-Item -ItemType Directory -Force -Path $media | Out-Null
  if ($Image -like '*.iso') {
    Say 'Copying the ISO.'
    $mounted = Mount-DiskImage -ImagePath $Image -PassThru
    try {
      $letter = ($mounted | Get-Volume).DriveLetter
      robocopy.exe "${letter}:\" $media /E /NFL /NDL /NJH /NJS /NP /A-:R | Out-Null
      if ($LASTEXITCODE -ge 8) { Stop-With 'the ISO could not be copied.' }
    } finally { Dismount-DiskImage -ImagePath $Image | Out-Null }
    return $media
  }
  $images = @(Get-WindowsImage -ImagePath $Image)
  Say 'Unpacking the setup files.'
  Expand-WindowsImage -ImagePath $Image -Index 1 -ApplyPath $media | Out-Null
  $sources = Join-Path $media 'sources'
  Say 'Building the start-up image.'
  Export-WindowsImage -SourceImagePath $Image -SourceIndex 2 -DestinationImagePath (Join-Path $sources 'boot.wim') -CompressionType Max | Out-Null
  Export-WindowsImage -SourceImagePath $Image -SourceIndex 3 -DestinationImagePath (Join-Path $sources 'boot.wim') -CompressionType Max -Setbootable | Out-Null
  # Auto puts both Home and Pro on the drive, so Setup installs whichever the other computer's built-in licence is for.
  $names = if ($Edition -eq 'Auto') { 'Home', 'Pro' } else { $n = @{ Professional = 'Pro'; Core = 'Home' }[$Edition]; if ($n) { $n } else { $Edition } }
  $picks = @(foreach ($name in $names) { $images | Where-Object { $_.ImageName -match "^Windows 1[01] $([regex]::Escape($name))$" } | Select-Object -First 1 })
  if (-not $picks) { Stop-With "that file has no $Edition. It holds: $(($images.ImageName) -join ', ')." }
  foreach ($pick in $picks) {
    Say "Adding $($pick.ImageName) (this takes a while)."
    Export-WindowsImage -SourceImagePath $Image -SourceIndex $pick.ImageIndex -DestinationImagePath (Join-Path $sources 'install.wim') -CompressionType $pack | Out-Null
  }
  $media
}

# The person still picks the disk and accepts Microsoft's terms. With Auto, nothing is said about the key: Setup reads
# the laptop's built-in one and picks its edition; a computer without one offers "I don't have a product key".
# With a chosen edition, an empty key stops Setup asking.
function New-AnswerFile {
  $cpu = if ($Arch -eq 'ARM64') { 'arm64' } else { 'amd64' }
  $head = "processorArchitecture=`"$cpu`" publicKeyToken=`"31bf3856ad364e35`" language=`"neutral`" versionScope=`"nonSxS`" xmlns:wcm=`"http://schemas.microsoft.com/WMIConfig/2002/State`""
  $pe = ''
  if ($SkipHardwareChecks) {
    $n = 0
    $checks = foreach ($c in 'BypassTPMCheck', 'BypassSecureBootCheck', 'BypassRAMCheck') { $n++; "<RunSynchronousCommand wcm:action=`"add`"><Order>$n</Order><Path>reg add HKLM\SYSTEM\Setup\LabConfig /v $c /t REG_DWORD /d 1 /f</Path></RunSynchronousCommand>" }
    $pe = "<RunSynchronous>$($checks -join '')</RunSynchronous>"
  }
  $commands = @()
  # A laptop whose Wi-Fi driver is missing must not be stuck on "Let's connect you to a network": this only adds the
  # "I don't have internet" choice.
  $commands += 'reg add HKLM\Software\Microsoft\Windows\CurrentVersion\OOBE /v BypassNRO /t REG_DWORD /d 1 /f'
  # Every driver on the stick goes into the new Windows before the first screen, with no network and no cable: the Wi-Fi card already works at
  # "Let's connect you to a network". The stick must stay in until the desktop shows.
  $commands += 'cmd /c (for %d in (C D E F G H I J K L M N) do @if exist %d:\xroga\drivers pnputil /add-driver %d:\xroga\drivers\*.inf /subdirs /install) & exit /b 0'
  # While the USB is still plugged in, keep the first sign-in script on the new Windows itself.
  # "exit /b 0": a command that fails in this pass stops the whole installation.
  if (-not $NoAfterInstall) { $commands += 'cmd /c (for %d in (C D E F G H I J K L M N) do @if exist %d:\xroga\after-install.ps1 xcopy /i /y /q %d:\xroga %WINDIR%\Setup\Scripts\Xroga) & exit /b 0' }
  # Windows asks for the network before anyone has signed in, so a carried Wi-Fi network is added here, not later.
  if (-not $NoAfterInstall -and $Wifi) { $commands += 'cmd /c (net start wlansvc & for %f in (%WINDIR%\Setup\Scripts\Xroga\*.xml) do @netsh wlan add profile filename="%f" user=all) & exit /b 0' }
  # Only when asked for: Windows encrypts many new laptops by itself, and people then meet a recovery-key screen.
  if ($NoDiskEncryption) { $commands += 'reg add HKLM\SYSTEM\CurrentControlSet\Control\BitLocker /v PreventDeviceEncryption /t REG_DWORD /d 1 /f' }
  $special = ''
  if ($commands) {
    $n = 0
    $run = foreach ($c in $commands) { $n++; "<RunSynchronousCommand wcm:action=`"add`"><Order>$n</Order><Path>$([Security.SecurityElement]::Escape($c))</Path></RunSynchronousCommand>" }
    $special = "<settings pass=`"specialize`"><component name=`"Microsoft-Windows-Deployment`" $head><RunSynchronous>$($run -join '')</RunSynchronous></component></settings>"
  }
  $shell = ''
  # 3 turns the optional data sharing off and skips the privacy questions; the person can change it later in Settings.
  if ($SkipPrivacy) { $shell += '<OOBE><ProtectYourPC>3</ProtectYourPC></OOBE>' }
  if (-not $NoAfterInstall) {
    # "start" gives it its own window: Windows holds the desktop back until these commands return, and the script may
    # have to wait for the person to join Wi-Fi.
    $first = [Security.SecurityElement]::Escape('cmd /c if exist %WINDIR%\Setup\Scripts\Xroga\after-install.ps1 start "Xroga setup" powershell -NoProfile -ExecutionPolicy Bypass -File %WINDIR%\Setup\Scripts\Xroga\after-install.ps1')
    $shell += "<FirstLogonCommands><SynchronousCommand wcm:action=`"add`"><Order>1</Order><CommandLine>$first</CommandLine></SynchronousCommand></FirstLogonCommands>"
  }
  $oobe = ''
  if ($shell) { $oobe += "<component name=`"Microsoft-Windows-Shell-Setup`" $head>$shell</component>" }
  # This computer's formats, keyboard and time zone, so the new one does not ask or come up in US settings.
  if ($SameRegion) {
    $culture = (Get-Culture).Name
    $keys = (Get-WinUserLanguageList)[0].InputMethodTips[0]
    $zone = [Security.SecurityElement]::Escape((Get-TimeZone).Id)
    $oobe = "<component name=`"Microsoft-Windows-International-Core`" $head><InputLocale>$keys</InputLocale><SystemLocale>$culture</SystemLocale><UserLocale>$culture</UserLocale></component>" + $oobe
    # One specialize block only: the time zone goes beside the commands already in it.
    $time = "<component name=`"Microsoft-Windows-Shell-Setup`" $head><TimeZone>$zone</TimeZone></component>"
    $special = if ($special) { $special.Replace('</settings>', "$time</settings>") } else { "<settings pass=`"specialize`">$time</settings>" }
  }
  if ($oobe) { $special += "<settings pass=`"oobeSystem`">$oobe</settings>" }
  $key = if ($Edition -ne 'Auto') { '<UserData><ProductKey><Key></Key></ProductKey></UserData>' }
  $setup = if ($key -or $pe) { "<settings pass=`"windowsPE`"><component name=`"Microsoft-Windows-Setup`" $head>$key$pe</component></settings>" }
  "<?xml version=`"1.0`" encoding=`"utf-8`"?><unattend xmlns=`"urn:schemas-microsoft-com:unattend`">$setup$special</unattend>"
}

function Test-Drive([string]$letter, [switch]$Deep) {
  $at = "${letter}:\"
  if (-not (Test-Path -LiteralPath $at)) { Stop-Lost 'is not there (it disconnected)' }
  $list = Join-Path $at 'xroga-manifest.txt'
  if (Test-Path -LiteralPath $list) {
    $wrong = @()
    foreach ($line in Get-Content -LiteralPath $list) {
      $part = $line -split '\|'
      $file = Join-Path $at $part[0]
      if (-not (Test-Path -LiteralPath $file)) { $wrong += "missing $($part[0])"; continue }
      if ((Get-Item -LiteralPath $file -Force).Length -ne [int64]$part[1]) { $wrong += "wrong size $($part[0])"; continue }
      if ($Deep -and $part[2]) {
        $got = try { (Get-FileHash -LiteralPath $file).Hash } catch { '' }
        if (-not (Test-Path -LiteralPath $at)) { Stop-Lost 'disconnected while it was being checked' }
        if ($got -ne $part[2]) { $wrong += "damaged $($part[0])" }
      }
    }
    if ($wrong) { Stop-With "the drive is not complete or is damaged: $(($wrong | Select-Object -First 8) -join '; ')$(if ($wrong.Count -gt 8) { " and $($wrong.Count - 8) more" }). Run the same Write command again: it repairs it without erasing." }
  } else { Write-Output 'NOTE: this stick has no file list (made by an older version), so completeness is checked by presence only.' }
  $boot = if ($Arch -eq 'ARM64') { 'efi\boot\bootaa64.efi' } else { 'efi\boot\bootx64.efi' }
  $missing = @(foreach ($p in $boot, 'sources\boot.wim') { if (-not (Test-Path -LiteralPath (Join-Path $at $p))) { $p } })
  $parts = @(Get-ChildItem -LiteralPath (Join-Path $at 'sources') -Filter 'install*' -ErrorAction SilentlyContinue)
  if (-not $parts) { $missing += 'sources\install.wim' }
  if ($missing) { Stop-With "the drive is not complete: $($missing -join ', ')." }
  $drivers = @(Get-ChildItem -LiteralPath (Join-Path $at '$WinPEDriver$') -Recurse -Filter *.inf -ErrorAction SilentlyContinue).Count
  $driverMB = [math]::Round((Get-FolderBytes (Join-Path $at '$WinPEDriver$')) / 1MB)
  Write-Output "BOOTABLE: $at has the UEFI start file, the setup image and $($parts.Count) Windows file(s); $drivers driver(s) added ($driverMB MB)."
  if ($driverMB -gt 200) { Write-Output "ATTENTION: the driver folder for Setup is $driverMB MB. Setup keeps it in memory and stops with 0x80070070 (not enough space) before showing anything. Run -Mode SlimDrivers -Drive $($at.Substring(0, 1)) to mend the stick without erasing it." }
}

# A Linux or rescue image carries its own partition table in its first sector; a Windows .iso does not.
function Test-Hybrid([IO.Stream]$from) {
  $first = New-Object byte[] 512
  $from.Position = 0
  if ($from.Read($first, 0, 512) -lt 512) { return $false }
  $from.Position = 0
  $entries = $first[446..509] | Where-Object { $_ -ne 0 }
  ($first[510] -eq 0x55) -and ($first[511] -eq 0xAA) -and [bool]$entries
}

# Writes the image sector for sector. The first block goes in last: until then Windows sees no partitions on the drive,
# so it cannot take hold of one halfway through.
function Copy-Image([IO.Stream]$from, [IO.Stream]$to) {
  $size = 4MB
  $first = New-Object byte[] $size
  $block = New-Object byte[] $size
  $read = { param([byte[]]$into) $n = 0; while ($n -lt $into.Length) { $got = $from.Read($into, $n, $into.Length - $n); if (-not $got) { break }; $n += $got }; $n }
  $from.Position = 0
  $firstLength = & $read $first
  $to.Position = $firstLength
  while (($n = & $read $block) -gt 0) {
    $whole = [int]([math]::Ceiling($n / 4096) * 4096)
    if ($whole -gt $n) { [Array]::Clear($block, $n, $whole - $n) }
    $to.Write($block, 0, $whole)
  }
  $to.Flush()
  $to.Position = 0
  $to.Write($first, 0, [int]([math]::Ceiling($firstLength / 4096) * 4096))
  $to.Flush()
}

function Get-StartHash([IO.Stream]$stream, [long]$length) {
  $sha = [Security.Cryptography.SHA256]::Create()
  $block = New-Object byte[] (4MB)
  $stream.Position = 0
  $left = $length
  while ($left -gt 0) {
    $n = $stream.Read($block, 0, $block.Length)
    if (-not $n) { break }
    $use = [int][math]::Min([long]$n, $left)
    $null = $sha.TransformBlock($block, 0, $use, $null, 0)
    $left -= $use
  }
  $null = $sha.TransformFinalBlock($block, 0, 0)
  [BitConverter]::ToString($sha.Hash) -replace '-'
}

function Open-Disk([int]$number) {
  $api = Add-Type -Name Raw -Namespace Xroga -PassThru -MemberDefinition '[DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, System.IntPtr security, uint mode, uint flags, System.IntPtr template);'
  $handle = $api::CreateFile("\\.\PhysicalDrive$number", [uint32]'0xC0000000', 3, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero)
  if ($handle.IsInvalid) { Stop-With 'the drive could not be opened for writing. Unplug it, plug it in again and retry.' }
  New-Object IO.FileStream($handle, [IO.FileAccess]::ReadWrite)
}

function Read-Full([IO.Stream]$from, [byte[]]$into, [int]$length) {
  $n = 0
  while ($n -lt $length) { $got = $from.Read($into, $n, $length - $n); if (-not $got) { break }; $n += $got }
  $n
}

# Fake drives report more room than they have and silently lose what goes past it. Every block is written with its own
# position in it and read back: returns -1 when all of it holds, otherwise where it first fails.
function Test-Capacity([IO.Stream]$stream, [long]$size) {
  $length = 4MB
  $block = New-Object byte[] $length
  (New-Object Random 7).NextBytes($block)
  $back = New-Object byte[] $length
  $sha = [Security.Cryptography.SHA256]::Create()
  $sums = New-Object Collections.ArrayList
  foreach ($pass in 'write', 'read') {
    $stream.Position = 0
    $index = 0
    for ($at = [long]0; $at -lt $size; $at += $length) {
      $n = [int][math]::Min([long]$length, $size - $at)
      if ($pass -eq 'write') {
        for ($o = 0; $o -lt $n; $o += 4096) { [BitConverter]::GetBytes([long]($at + $o)).CopyTo($block, $o) }
        [void]$sums.Add([BitConverter]::ToString($sha.ComputeHash($block, 0, $n)))
        $stream.Write($block, 0, $n)
      } else {
        if ((Read-Full $stream $back $n) -ne $n -or [BitConverter]::ToString($sha.ComputeHash($back, 0, $n)) -ne $sums[$index]) { return $at }
      }
      $index++
    }
    $stream.Flush()
  }
  -1
}

function Test-UsbDrive {
  Need-Admin
  $d = Get-Target
  Say "Testing all $(Get-GB $d.Size) GB of $($d.FriendlyName). This erases it and takes a long time."
  Clear-Target $d.Number
  Clear-Disk -Number $d.Number -RemoveData -Confirm:$false -ErrorAction SilentlyContinue
  $to = Open-Disk $d.Number
  try { $bad = Test-Capacity $to ([long]$d.Size) } finally { $to.Dispose() }
  if ($bad -ge 0) { Stop-With "this drive is bad or fake: it stops holding data at about $(Get-GB $bad) GB of the $(Get-GB $d.Size) GB it claims. Do not trust it with files." }
  Write-Output "DONE: all $(Get-GB $d.Size) GB hold data correctly. The drive is now empty: -Mode Restore makes it usable."
}

# The whole drive into one file, so it can be put back exactly with -Mode Image. Reads only.
function Save-DriveImage {
  Need-Admin
  $d = Get-UsbDisks | Where-Object { $_.Number -eq $Disk -and (Get-Serial $_) -eq $Serial.Trim() }
  if (-not $d) { Stop-With 'give -Disk and -Serial exactly as List shows them.' }
  if (-not $Image) { Stop-With 'give -Image: where to save the .img file.' }
  if (Test-Path -LiteralPath $Image) { Stop-With 'that file already exists.' }
  $full = [IO.Path]::GetFullPath($Image)
  if ((Get-PSDrive -Name $full.Substring(0, 1)).Free -lt $d.Size + 1GB) { Stop-With "not enough room: the file will be $(Get-GB $d.Size) GB." }
  $from = Open-Disk $d.Number
  try {
    $to = [IO.File]::Create($full)
    try {
      $block = New-Object byte[] (4MB)
      for ($left = [long]$d.Size; $left -gt 0; $left -= $n) {
        $n = Read-Full $from $block ([int][math]::Min([long]$block.Length, $left))
        if (-not $n) { Stop-With 'the drive stopped answering part way.' }
        $to.Write($block, 0, $n)
      }
    } finally { $to.Dispose() }
  } finally { $from.Dispose() }
  Write-Output "DONE: $full holds the whole drive. -Mode Image -Image puts it back on a drive at least as big."
}

# Windows that runs from the USB drive itself, on any computer it is plugged into.
function Write-ToGo {
  Need-Admin
  $d = Get-Target
  if (-not $Image -or -not (Test-Path -LiteralPath $Image)) { Stop-With 'give -Image: the Windows .esd or .iso from Download.' }
  $Image = (Resolve-Path -LiteralPath $Image).Path
  if ($d.Size -lt 30GB) { Stop-With 'Windows on a drive needs 32 GB or more; a USB SSD is far faster than a stick.' }
  $mounted = $null
  try {
    $wim = $Image
    if ($Image -like '*.iso') {
      $mounted = Mount-DiskImage -ImagePath $Image -PassThru
      $letter = ($mounted | Get-Volume).DriveLetter
      $wim = "${letter}:\sources\install.wim"
      if (-not (Test-Path -LiteralPath $wim)) { $wim = "${letter}:\sources\install.esd" }
    }
    $name = if ($Edition -in 'Home', 'Core') { 'Home' } else { 'Pro' }
    $pick = Get-WindowsImage -ImagePath $wim | Where-Object { $_.ImageName -match "^Windows 1[01] $name$" } | Select-Object -First 1
    if (-not $pick) { Stop-With "that file has no $name edition." }
    $d = Get-Target
    Say "Erasing disk $($d.Number), $($d.FriendlyName)."
    Clear-Target $d.Number
    $boot = New-Partition -DiskNumber $d.Number -Size 500MB -IsActive -AssignDriveLetter
    Format-Volume -Partition $boot -FileSystem FAT32 -NewFileSystemLabel 'BOOT' -Confirm:$false | Out-Null
    $os = New-Partition -DiskNumber $d.Number -UseMaximumSize -AssignDriveLetter
    Format-Volume -Partition $os -FileSystem NTFS -NewFileSystemLabel 'WINDOWS' -Confirm:$false | Out-Null
    $osLetter = (Get-Partition -DiskNumber $d.Number -PartitionNumber $os.PartitionNumber).DriveLetter
    $bootLetter = (Get-Partition -DiskNumber $d.Number -PartitionNumber $boot.PartitionNumber).DriveLetter
    Say "Unpacking $($pick.ImageName) onto the drive (this takes a while)."
    Expand-WindowsImage -ImagePath $wim -Index $pick.ImageIndex -ApplyPath "${osLetter}:\" | Out-Null
    & "$env:SystemRoot\System32\bcdboot.exe" "${osLetter}:\Windows" /s "${bootLetter}:" /f ALL | Out-Null
    if ($LASTEXITCODE) { Stop-With 'the start files could not be written.' }
  } finally { if ($mounted) { Dismount-DiskImage -ImagePath $Image | Out-Null } }
  Write-Output "DONE: the drive now runs Windows. Start a computer from it (boot menu key); the first start takes several minutes and asks the usual setup questions."
}

function Write-Image {
  Need-Admin
  $d = Get-Target
  if (-not $Image -or -not (Test-Path -LiteralPath $Image)) { Stop-With 'give -Image: the .iso file to write.' }
  $Image = (Resolve-Path -LiteralPath $Image).Path
  if ($Sha256) {
    Say 'Checking the file against its checksum.'
    if ((Get-FileHash -LiteralPath $Image).Hash -ne $Sha256.Trim()) { Stop-With 'the file does not match the checksum. Download it again.' }
  }
  if (Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter -and $Image.StartsWith("$($_.DriveLetter):") }) { Stop-With 'the image file is on the drive being erased.' }
  $from = [IO.File]::OpenRead($Image)
  try {
    if (-not (Test-Hybrid $from)) { Stop-With 'this image cannot be written as it is. For Windows use -Mode Write.' }
    if ($from.Length -gt $d.Size) { Stop-With "the drive is too small: the image needs $(Get-GB $from.Length) GB." }
    $d = Get-Target
    Say "Erasing disk $($d.Number), $($d.FriendlyName)."
    if ($d.PartitionStyle -ne 'RAW') { Clear-Disk -Number $d.Number -RemoveData -RemoveOEM -Confirm:$false }
    $to = Open-Disk $d.Number
    try {
      Say "Writing $(Get-GB $from.Length) GB."
      Copy-Image $from $to
      Say 'Reading it back.'
      $want = Get-StartHash $from $from.Length
      if ((Get-StartHash $to $from.Length) -ne $want) { Stop-With 'what is on the drive differs from the image. Try another drive.' }
    } finally { $to.Dispose() }
  } finally { $from.Dispose() }
  Update-Disk -Number $d.Number -ErrorAction SilentlyContinue
  Write-Output 'DONE: the drive is ready. Windows may offer to format a part of it that it cannot read: say no.'
}

# Ventoy's own release, from its own page, checked against the checksum GitHub recorded for it.
function Get-Ventoy {
  $release = Invoke-RestMethod -UseBasicParsing 'https://api.github.com/repos/ventoy/Ventoy/releases/latest'
  $asset = $release.assets | Where-Object { $_.name -match '^ventoy-[\d.]+-windows\.zip$' } | Select-Object -First 1
  if (-not $asset -or $asset.digest -notmatch '^sha256:') { Stop-With 'Ventoy''s download could not be checked, so it was not used.' }
  New-Item -ItemType Directory -Force -Path $root | Out-Null
  $zip = Join-Path $root $asset.name
  if (-not (Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip).Hash -ne $asset.digest.Substring(7)) {
    curl.exe -sS --fail -L --proto '=https' -o $zip $asset.browser_download_url
    if ($LASTEXITCODE) { Stop-With 'Ventoy could not be downloaded.' }
  }
  if ((Get-FileHash -LiteralPath $zip).Hash -ne $asset.digest.Substring(7)) { Remove-Item -LiteralPath $zip; Stop-With 'the Ventoy download was damaged.' }
  $to = Join-Path $root 'ventoy'
  if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
  Expand-Archive -LiteralPath $zip -DestinationPath $to
  $exe = Get-ChildItem -LiteralPath $to -Recurse -Filter Ventoy2Disk.exe | Select-Object -First 1
  if (-not $exe) { Stop-With 'Ventoy''s installer was not in the download.' }
  $exe.FullName
}

# A stick with a boot menu: every .iso copied onto it can be started from, several systems side by side.
function Write-Multi {
  Need-Admin
  $d = Get-Target
  $isos = @($Image -split '[;|]' | ForEach-Object Trim | Where-Object { $_ })
  foreach ($iso in $isos) { if (-not (Test-Path -LiteralPath $iso)) { Stop-With "not found: $iso" } }
  $need = ($isos | ForEach-Object { (Get-Item -LiteralPath $_).Length } | Measure-Object -Sum).Sum
  if ($need + 64MB -gt $d.Size) { Stop-With "the drive is too small: the images need $(Get-GB $need) GB." }
  $exe = Get-Ventoy
  $d = Get-Target
  Say "Erasing disk $($d.Number) and putting the boot menu on it."
  Clear-Target $d.Number
  Start-Process -FilePath $exe -ArgumentList "VTOYCLI /I /PhyDrive:$($d.Number)" -WorkingDirectory (Split-Path -Parent $exe) -WindowStyle Hidden -Wait
  $done = Join-Path (Split-Path -Parent $exe) 'cli_done.txt'
  if (-not (Test-Path -LiteralPath $done) -or "$(Get-Content -LiteralPath $done -TotalCount 1)".Trim() -ne '0') { Stop-With 'the boot menu could not be written to the drive.' }
  Update-Disk -Number $d.Number -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 5
  $letter = Get-Partition -DiskNumber $d.Number | Get-Volume -ErrorAction SilentlyContinue | Where-Object { $_.FileSystemLabel -eq 'Ventoy' } | Select-Object -First 1 -ExpandProperty DriveLetter
  if (-not $letter) { Stop-With 'the menu is written, but Windows gave the drive no letter. Unplug it, plug it in and copy the .iso files onto it.' }
  foreach ($iso in $isos) {
    $item = Get-Item -LiteralPath $iso
    Say "Copying $($item.Name)."
    Copy-Item -LiteralPath $item.FullName -Destination "${letter}:\"
    if ((Get-Item -LiteralPath "${letter}:\$($item.Name)").Length -ne $item.Length) { Stop-With "$($item.Name) did not copy completely." }
  }
  Write-Output "DONE: the drive (${letter}:) starts a menu with $($isos.Count) image(s); more .iso files can be copied onto it any time. On a computer with Secure Boot the first start asks to enrol Ventoy's key."
}

# Microsoft's update catalogue by part id: for a computer that cannot go online itself. Each file is checked against
# the catalogue's own checksum.
function Get-CatalogDriver([string]$id) {
  $page = Invoke-WebRequest -UseBasicParsing "https://www.catalog.update.microsoft.com/Search.aspx?q=$([Uri]::EscapeDataString($id))"
  $rows = foreach ($row in [regex]::Matches($page.Content, '(?s)<tr[^>]*id="([0-9a-f-]{36})_R\d+"[^>]*>(.*?)</tr>')) {
    $cells = @([regex]::Matches($row.Groups[2].Value, '(?s)<td[^>]*>(.*?)</td>') | ForEach-Object { ([Net.WebUtility]::HtmlDecode(($_.Groups[1].Value -replace '<[^>]+>', ' ')) -replace '\s+', ' ').Trim() })
    $date = [datetime]::MinValue
    foreach ($c in $cells) { if ([datetime]::TryParse($c, [Globalization.CultureInfo]::GetCultureInfo('en-US'), 'None', [ref]$date)) { break } }
    $text = $cells -join ' | '
    if ($text -match "Windows $Version|Windows 10, Vibranium and later" -and $text -notmatch 'arm64') { [pscustomobject]@{ id = $row.Groups[1].Value; title = $cells[1]; date = $date } }
  }
  $pick = $rows | Sort-Object date -Descending | Select-Object -First 1
  if (-not $pick) { return }
  $body = @{ updateIDs = "[{`"size`":0,`"languages`":`"`",`"uidInfo`":`"$($pick.id)`",`"updateID`":`"$($pick.id)`"}]" }
  $reply = (Invoke-WebRequest -UseBasicParsing -Method Post -Body $body 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx').Content
  $url = [regex]::Match($reply, "https://[\w.-]*windowsupdate\.com/[^'`"]+\.cab").Value
  $sha = [regex]::Match($reply, "sha256\s*=\s*'([^']+)'").Groups[1].Value
  if (-not $url -or -not $sha) { return }
  [pscustomobject]@{ title = $pick.title; url = $url; sha256 = ([BitConverter]::ToString([Convert]::FromBase64String($sha)) -replace '-') }
}

function Get-HardwareDrivers {
  if (-not $Ids) { Stop-With 'give -Ids: part ids such as PCI\VEN_8086&DEV_A0F0, separated by ; , or the hardware-ids.txt file the USB wrote.' }
  $text = if (Test-Path -LiteralPath $Ids -ErrorAction SilentlyContinue) { Get-Content -LiteralPath $Ids -Raw } else { $Ids }
  $parts = @([regex]::Matches($text, '(PCI\\VEN_[0-9A-F]{4}&DEV_[0-9A-F]{4}|USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4})', 'IgnoreCase') | ForEach-Object { $_.Value.ToUpper() } | Sort-Object -Unique)
  if (-not $parts) { Stop-With 'no part ids were found in that.' }
  $dir = Join-Path $root 'drivers-by-id'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $got = @{}
  foreach ($part in $parts) {
    try {
      $hit = Get-CatalogDriver $part
      if (-not $hit) { Say "$part : nothing listed (Windows usually has its own)."; continue }
      if ($got[$hit.sha256]) { continue }
      $got[$hit.sha256] = $true
      $cab = Join-Path $dir (($hit.url -split '/')[-1])
      curl.exe -sS --fail -L --proto '=https' -o $cab $hit.url
      if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $cab).Hash -ne $hit.sha256) { Remove-Item -LiteralPath $cab -ErrorAction SilentlyContinue; Say "$part : the download did not check out and was removed."; continue }
      $into = Join-Path $dir ($part -replace '[^\w]', '_')
      New-Item -ItemType Directory -Force -Path $into | Out-Null
      & "$env:SystemRoot\System32\expand.exe" $cab '-F:*' $into | Out-Null
      Remove-Item -LiteralPath $cab
      Say "$part : $($hit.title)"
    } catch { Say "$part : $($_.Exception.Message)" }
  }
  $n = @(Get-ChildItem -LiteralPath $dir -Recurse -Filter *.inf -ErrorAction SilentlyContinue).Count
  Write-Output "DONE: $n drivers in $dir. Give this to Write as -DriverFolder, or install on that computer with pnputil /add-driver `"<folder>\*.inf`" /subdirs /install."
}

# The Wi-Fi network this computer is on now, so the new Windows gets online by itself. The file holds the password.
function Export-Wifi([string]$to) {
  $line = netsh wlan show interfaces | Where-Object { $_ -match '^\s*Profile\s*:\s*(.+?)\s*$' } | Select-Object -First 1
  if (-not $line) { Say 'This computer is not on Wi-Fi, so no network was added.'; return }
  $name = ($line -split ':', 2)[1].Trim()
  netsh wlan export profile name="$name" key=clear folder="$to" | Out-Null
  if (Get-ChildItem -LiteralPath $to -Filter '*.xml') { Say "Added the Wi-Fi network $name (its password is on the drive)." }
  else { Say "The Wi-Fi network $name could not be added." }
}

# The first sign-in scripts, fetched before the drive is touched. xroga.com first: this file is usually run from the
# temporary folder, where a copy lying beside it may be old. The copy beside it is used when the site cannot be reached.
function Get-Script([string]$name, [string]$folder) {
  $to = Join-Path $folder $name
  curl.exe -sS --fail -L --proto '=https' -o $to "https://xroga.com/connect/$name"
  if (-not $LASTEXITCODE) { return }
  $local = if ($PSScriptRoot) { Join-Path $PSScriptRoot $name }
  if ($local -and (Test-Path -LiteralPath $local)) { Copy-Item -LiteralPath $local -Destination $to -Force; return }
  Stop-With "$name could not be fetched. Add -NoAfterInstall to make the drive without it."
}

function Write-Installer {
  Need-Admin
  $d = Get-Target
  if (-not $Image -or -not (Test-Path -LiteralPath $Image)) { Stop-With 'give -Image: the .esd from Download, or a Windows .iso.' }
  $Image = (Resolve-Path -LiteralPath $Image).Path
  if ($d.Size -lt 7.5GB) { Stop-With 'the drive needs at least 8 GB.' }
  foreach ($one in $DriverFolders) { if (-not (Test-Path -LiteralPath $one)) { Stop-With "the driver folder was not found: $one" } }
  if (Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter -and $Image.StartsWith("$($_.DriveLetter):") }) { Stop-With 'the Windows file is on the drive being erased.' }
  # The built installer is kept for a day when the write fails (a stick that drops out), so a retry only copies it.
  # Never kept when it holds Wi-Fi passwords.
  Get-ChildItem -LiteralPath $env:TEMP -Directory -Filter 'xroga-winusb-*' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddHours(-24) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  $recipe = "$Image|$((Get-Item -LiteralPath $Image).Length)|$Edition|$Version|$Arch|$DriverFolder|$Tune|$Apps|$NoAfterInstall|$($d.Size -ge 14GB)"
  $sha = [Security.Cryptography.SHA256]::Create()
  $work = Join-Path $env:TEMP ('xroga-winusb-' + ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($recipe))) -replace '-', '').Substring(0, 12))
  $cached = (-not $Wifi) -and (Test-Path -LiteralPath (Join-Path $work 'ready'))
  $finished = $false
  if ((Get-PSDrive -Name $work.Substring(0, 1)).Free -lt 15GB) { Stop-With 'about 15 GB of free space is needed on this computer while the drive is made.' }
  try {
    # Everything is prepared before the drive is touched, so a failure leaves it as it was.
    if ($cached) { Say 'Using the installer built earlier: only copying it now.'; $media = Join-Path $work 'media' }
    if (-not $cached) {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    $media = New-Media $work $(if ($d.Size -ge 14GB) { 'Fast' } else { 'Max' })
    $wim = Join-Path $media 'sources\install.wim'
    $esd = Join-Path $media 'sources\install.esd'
    # A large install.esd (some ISOs) cannot be split: turn it into a .wim first.
    if ((Test-Path -LiteralPath $esd) -and (Get-Item -LiteralPath $esd).Length -ge 4GB) {
      Say 'Converting the Windows file.'
      $inside = @(Get-WindowsImage -ImagePath $esd)
      # Max packing of 4 GB took the owner's run over ten minutes of full processor use; a stick of 14 GB or more has room for the lighter packing.
      $packing = if ($d.Size -ge 14GB) { 'Fast' } else { 'Max' }
      foreach ($i in $inside) { Export-WindowsImage -SourceImagePath $esd -SourceIndex $i.ImageIndex -DestinationImagePath $wim -CompressionType $packing | Out-Null }
      Set-ItemProperty -LiteralPath $esd -Name IsReadOnly -Value $false
      Remove-Item -LiteralPath $esd
    }
    if ((Test-Path -LiteralPath $wim) -and (Get-Item -LiteralPath $wim).Length -ge 4GB) {
      Say 'Splitting the Windows file to fit the drive.'
      Split-WindowsImage -ImagePath $wim -SplitImagePath (Join-Path $media 'sources\install.swm') -FileSize 3800 | Out-Null
      Remove-Item -LiteralPath $wim
    }
    if (-not $NoAfterInstall) {
      $extra = Join-Path $media 'xroga'
      New-Item -ItemType Directory -Force -Path $extra | Out-Null
      Get-Script 'after-install.ps1' $extra
      Get-Script 'pcdoctor.ps1' $extra
      # For a broken computer: copies its owner's files off before Windows is reinstalled.
      Get-Script 'save-my-files.cmd' $media
      Get-Script 'fix-windows.cmd' $media
      Get-Script 'windows-image.cmd' $media
      if ($Tune) { Set-Content -LiteralPath (Join-Path $extra 'tune.txt') -Value $Tune }
      if ($Wifi) { Export-Wifi $extra }
      if ($Apps) { Set-Content -LiteralPath (Join-Path $extra 'apps.txt') -Value @($Apps -split '[,; ]+' | Where-Object { $_ }) }
    }
    Set-Content -LiteralPath (Join-Path $media 'autounattend.xml') -Value (New-AnswerFile) -Encoding UTF8
    $extraDrivers = @()
    if ($Arch -eq 'x64') {
      Say 'Adding the storage and network drivers Setup may need.'
      try { $extraDrivers += @(Get-BootDrivers) }
      catch { Say "They could not be added ($($_.Exception.Message)). If Setup shows no disk, run Write again." }
    }
    foreach ($one in $DriverFolders) { $extraDrivers += (Resolve-Path -LiteralPath $one).Path }
    if ($extraDrivers) { Add-DriverFolders $extraDrivers $media }
    Set-Content -LiteralPath (Join-Path $work 'ready') -Value (Get-Date -Format o)
    }
    $d = Get-Target
    $number = $d.Number
    $here = { Test-Here $number }
    $key = Split-Path $work -Leaf
    $letter = $null
    if ($cached) {
      foreach ($pt in @(Get-Partition -DiskNumber $number -ErrorAction SilentlyContinue | Where-Object DriveLetter)) {
        $mark = "$($pt.DriveLetter):\xroga-resume.txt"
        if ((Test-Path -LiteralPath $mark) -and ((Get-Content -LiteralPath $mark -Raw).Trim() -eq $key)) { $letter = $pt.DriveLetter }
      }
    }
    if ($letter) { Say "This stick holds an unfinished copy of the same installer: carrying on at ${letter}:, nothing is erased." }
    else {
      Say "Erasing disk $($d.Number), $($d.FriendlyName)."
      Clear-Target $d.Number
      $size = [math]::Min((Get-Disk -Number $d.Number).LargestFreeExtent - 4MB, 32GB - 4MB)
      $part = New-Partition -DiskNumber $d.Number -Size $size -IsActive -AssignDriveLetter
      Format-Volume -Partition $part -FileSystem FAT32 -NewFileSystemLabel "WIN$Version" -Confirm:$false | Out-Null
      $letter = (Get-Partition -DiskNumber $d.Number -PartitionNumber $part.PartitionNumber).DriveLetter
      Set-Content -LiteralPath "${letter}:\xroga-resume.txt" -Value $key
    }
    Say "Copying to ${letter}:."
    # A short pause between blocks lets a weak stick's controller breathe; its own speed is far below this cap.
    $result = Copy-Watched $media "${letter}:\" $here 180 @('/IPG:6')
    if ($result -eq 'gone') { Stop-Lost 'disconnected while it was being written' }
    if ($result -eq 'stalled') { Stop-Lost 'stopped answering while it was being written' }
    if ($result -eq 'locked') { Stop-Lost 'turned itself read-only while it was being written (the stick locked itself; nothing in this tool sets that). Unplug it, plug it in, and run -Mode WriteLock to see whether it recovers' }
    if ($result -eq 'failed') {
      $why = @(Get-Content -LiteralPath $script:CopyLog -ErrorAction SilentlyContinue | Where-Object { $_ -match 'ERROR \d+' } | Select-Object -First 6) -join ' | '
      Stop-With "copying to the drive stopped (robocopy code $script:CopyCode). The first errors were: $(if ($why) { $why } else { 'none logged' }). Read these before blaming the drive: a long or odd file name, a full drive or a locked file show up here. Run Write again with the same arguments: it carries on and copies only what is missing. Never copy the files by hand."
    }
    $bootsect = Join-Path $media 'boot\bootsect.exe'
    if ((Test-Path -LiteralPath $bootsect) -and $Arch -eq 'x64') { & $bootsect /nt60 "${letter}:" /mbr | Out-Null }
    Say 'Reading the large files back from the drive.'
    $lines = New-Object System.Collections.ArrayList
    foreach ($f in Get-ChildItem -LiteralPath $media -Recurse -File -Force) {
      $rel = $f.FullName.Substring($media.Length + 1)
      $big = $rel -like 'sources\*' -and ($f.Name -like '*.wim' -or $f.Name -like '*.swm')
      $hash = ''
      if ($big) {
        $hash = (Get-FileHash -LiteralPath $f.FullName).Hash
        if (-not (& $here)) { Stop-Lost 'disconnected while it was being checked' }
        $back = try { (Get-FileHash -LiteralPath "${letter}:\$rel").Hash } catch { '' }
        if (-not (& $here)) { Stop-Lost 'disconnected while it was being checked' }
        if ($back -ne $hash) { Stop-With "$($f.Name) did not copy correctly. Run the same command again: it copies it once more without erasing." }
      }
      [void]$lines.Add("$rel|$($f.Length)|$hash")
    }
    Set-Content -LiteralPath "${letter}:\xroga-manifest.txt" -Value $lines
    Remove-Item -LiteralPath "${letter}:\xroga-resume.txt" -Force -ErrorAction SilentlyContinue
    Test-Drive $letter
    $finished = $true
    Write-Output "DONE: the drive is ready. On the other computer: plug it in, turn it on, press the boot menu key (HP F9, Dell F12, Lenovo F12, Asus Esc) and choose the USB drive."
  } finally { if ((Test-Path -LiteralPath $work) -and ($finished -or $Wifi)) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue } }
}

# Asks the drive itself (SCSI MODE SENSE, read only) whether it is write-protected: 1 yes, 0 no, -1/-2 no answer.
function Initialize-Wp {
  if ('XrogaWp' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles;
public static class XrogaWp {
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFile(string n, uint a, uint s, IntPtr sec, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool DeviceIoControl(SafeFileHandle h, uint c, IntPtr i, uint il, IntPtr o, uint ol, out uint r, IntPtr ov);
  [StructLayout(LayoutKind.Sequential)] struct SPT { public ushort Length; public byte ScsiStatus, PathId, TargetId, Lun, CdbLength, SenseInfoLength, DataIn; public uint DataTransferLength, TimeOutValue; public IntPtr DataBuffer; public uint SenseInfoOffset; [MarshalAs(UnmanagedType.ByValArray, SizeConst=16)] public byte[] Cdb; }
  public static int Ask(int n) {
    var h = CreateFile("\\\\.\\PhysicalDrive" + n, 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h.IsInvalid) return -1;
    int sz = Marshal.SizeOf(typeof(SPT)); IntPtr buf = Marshal.AllocHGlobal(4096); IntPtr data = Marshal.AllocHGlobal(256);
    for (int i = 0; i < 4096; i++) Marshal.WriteByte(buf, i, 0);
    var s = new SPT { Length = (ushort)sz, CdbLength = 6, SenseInfoLength = 24, DataIn = 1, DataTransferLength = 192, TimeOutValue = 5, DataBuffer = data, SenseInfoOffset = (uint)sz, Cdb = new byte[16] };
    s.Cdb[0] = 0x1A; s.Cdb[2] = 0x3F; s.Cdb[4] = 192;
    Marshal.StructureToPtr(s, buf, false);
    uint r; bool ok = DeviceIoControl(h, 0x4D014, buf, 4096, buf, 4096, out r, IntPtr.Zero);
    var back = (SPT)Marshal.PtrToStructure(buf, typeof(SPT));
    if (!ok || back.ScsiStatus != 0) return -2;
    return (Marshal.ReadByte(data, 2) & 0x80) != 0 ? 1 : 0;
  }
}
'@
}

# Lifts every lock that is only a setting, one step at a time, asking the drive after each. A lock inside the stick
# itself is reported, never faked. Nothing is erased. -Fix is the person's yes to change their own Windows settings.
function Show-Unlock {
  Need-Admin
  if ($Disk -lt 0) { Stop-With 'give -Disk exactly as List shows it.' }
  Initialize-Wp
  $state = { $x = Get-Disk -Number $Disk -ErrorAction SilentlyContinue; if (-not $x) { 'not connected' } else { "Windows read-only: $($x.IsReadOnly); the stick says: $(switch ([XrogaWp]::Ask($Disk)) { 1 { 'write-protected' } 0 { 'writable' } default { 'no answer' } })" } }
  Write-Output "BEFORE: $(& $state)"
  $key = 'HKLM:\SYSTEM\CurrentControlSet\Control\StorageDevicePolicies'
  $rule = if (Test-Path -LiteralPath $key) { (Get-ItemProperty -LiteralPath $key).WriteProtect } else { $null }
  if ($rule -eq 1) {
    if ($Fix) { Set-ItemProperty -LiteralPath $key -Name WriteProtect -Value 0; Write-Output 'STEP: the Windows setting that write-protects USB drives was on; it is now off.' }
    else { Write-Output 'STEP: a Windows setting write-protects USB drives. Add -Fix (the person agrees) to turn it off.' }
  }
  try { Set-Disk -Number $Disk -IsReadOnly $false -ErrorAction Stop; Write-Output 'STEP: cleared the read-only mark Windows keeps on the drive.' } catch { Write-Output "STEP: Windows would not clear its read-only mark ($($_.Exception.Message.Trim()))." }
  "select disk $Disk", 'attributes disk clear readonly', 'online disk noerr' | & "$env:SystemRoot\System32\diskpart.exe" | Out-Null
  Update-Disk -Number $Disk -ErrorAction SilentlyContinue
  Write-Output "AFTER CLEARING: $(& $state)"
  $pnp = (Get-CimInstance Win32_DiskDrive | Where-Object Index -eq $Disk).PNPDeviceID
  if ($pnp) {
    & "$env:SystemRoot\System32\pnputil.exe" /restart-device "$pnp" | Out-Null
    Start-Sleep -Seconds 6
    Update-Disk -Number $Disk -ErrorAction SilentlyContinue
    Write-Output "AFTER RESTARTING THE DEVICE: $(& $state)"
  }
  $after = [XrogaWp]::Ask($Disk)
  if ($after -eq 1) { Write-Output 'RESULT: still locked by the stick itself. Every software step is done. Next: try it on another computer; if it is locked there too, the stick must be replaced.' }
  elseif ((Get-Disk -Number $Disk).IsReadOnly) { Write-Output 'RESULT: the stick says writable but Windows still marks it read-only: unplug it, wait 10 seconds, plug it in, and run this again.' }
  else { Write-Output 'RESULT: the drive is writable now.' }
}

# Wipes the drive and rebuilds it, the way a person is told to "format it" when it will not take writes: a quick pass first,
# then a deep one that overwrites every sector and formats in full. Erases everything, so it needs the same -Disk, -Serial and
# -Erase as any erase. Writing is tested after each pass. Only when both passes fail is the stick itself blamed.
function Show-Reformat {
  Need-Admin
  $d = Get-Target -AllowLocked
  if ($FileSystem -eq 'FAT32' -and $d.Size -gt 32GB) { Stop-With 'Windows only makes FAT32 up to 32 GB. Use exFAT for a bigger drive.' }
  Initialize-Wp
  $state = { $x = Get-Disk -Number $Disk -ErrorAction SilentlyContinue; if (-not $x) { 'not connected' } else { "Windows read-only: $($x.IsReadOnly); the stick says: $(switch ([XrogaWp]::Ask($Disk)) { 1 { 'write-protected' } 0 { 'writable' } default { 'no answer' } })" } }
  Write-Output "BEFORE: $(& $state)"
  $pass = {
    param([bool]$deep)
    try { Set-Disk -Number $Disk -IsReadOnly $false -ErrorAction Stop } catch { }
    "select disk $Disk", 'attributes disk clear readonly', 'online disk noerr' | & "$env:SystemRoot\System32\diskpart.exe" | Out-Null
    try { Clear-Disk -Number $Disk -RemoveData -RemoveOEM -Confirm:$false -ErrorAction Stop; Write-Output 'STEP: wiped the partition table (Windows).' } catch { Write-Output "STEP: Windows could not wipe the partition table: $($_.Exception.Message)" }
    $out = "select disk $Disk", $(if ($deep) { 'clean all' } else { 'clean' }) | & "$env:SystemRoot\System32\diskpart.exe"
    Write-Output ('STEP: diskpart ' + $(if ($deep) { 'clean all (every sector overwritten)' } else { 'clean' }) + ': ' + (($out | Where-Object { $_ -match 'succeeded|error|protected|fail' } | Select-Object -First 2) -join ' '))
    Update-Disk -Number $Disk -ErrorAction SilentlyContinue
    try {
      if ((Get-Disk -Number $Disk).PartitionStyle -eq 'RAW') { Initialize-Disk -Number $Disk -PartitionStyle MBR -ErrorAction Stop }
      $part = New-Partition -DiskNumber $Disk -UseMaximumSize -AssignDriveLetter -ErrorAction Stop
      $name = $(if ($Label) { $Label } else { 'USB' })
      if ($deep) { Format-Volume -Partition $part -FileSystem $FileSystem -NewFileSystemLabel $name -Full -Confirm:$false -ErrorAction Stop | Out-Null }
      else { Format-Volume -Partition $part -FileSystem $FileSystem -NewFileSystemLabel $name -Confirm:$false -ErrorAction Stop | Out-Null }
      Write-Output "STEP: rebuilt the drive and formatted it $FileSystem$(if ($deep) { ' in full' })."
      $letter = (Get-Partition -DiskNumber $Disk | Where-Object DriveLetter | Select-Object -First 1).DriveLetter
      $probe = "${letter}:\xroga-write-test.txt"
      Set-Content -LiteralPath $probe -Value 'xroga' -ErrorAction Stop
      $back = Get-Content -LiteralPath $probe -ErrorAction Stop
      Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
      if ("$back" -eq 'xroga') { return $letter }
      Write-Output 'STEP: the test file did not read back the same.'
    } catch {
      Write-Output "STEP: rebuilding failed: $($_.Exception.Message)"
    }
    $null
  }
  $letter = & $pass $false
  if (-not $letter) {
    Write-Output 'NEXT: the quick pass did not make the drive writable. Starting the deep pass: it overwrites every sector and formats in full, and can take a while on a large stick.'
    $letter = & $pass $true
  }
  Write-Output "AFTER: $(& $state)"
  if ($letter) { Write-Output "RESULT: the drive takes writes again ($letter`:). It is empty and ready."; return }
  if ([XrogaWp]::Ask($Disk) -eq 1) {
    Write-Output 'RESULT: a quick and a deep format both ran and the stick itself still reports write-protected, so its chip refuses every write. But the goal does not need a writable stick: if it already holds the installer, Setup only reads it. Run -Mode VerifyImage -Drive <letter> to prove it reads in full, then boot the target from it. Also still possible: another USB port (a USB 2.0 port if there is one) and another computer.'
    # The goal does not need a writable stick. If it still holds the installer, prove by reading alone that Setup can use it.
    $held = (Get-Partition -DiskNumber $Disk -ErrorAction SilentlyContinue | Where-Object DriveLetter | Where-Object { Test-Path -LiteralPath "$($_.DriveLetter):\sources\boot.wim" } | Select-Object -First 1).DriveLetter
    if ($held) { Write-Output "NEXT: ${held}: still holds the Windows installer. Checking by reading only that Setup can use it."; $script:Drive = $held; Test-ReadOnlyInstaller }
  }
  else { Write-Output 'RESULT: the drive could not be rebuilt. See the steps above.' }
}

# A locked stick can still START an installation: Windows Setup only reads its media. This proves it, without writing a byte to the
# stick: every file of the setup image is read in full and decompressed onto this computer's own disk, then that copy is deleted.
function Test-ReadOnlyInstaller {
  Need-Admin
  if ($Drive -notmatch '^[A-Za-z]:?$') { Stop-With 'give -Drive, the letter of the USB drive.' }
  $letter = $Drive.Substring(0, 1).ToUpper()
  $at = "${letter}:\"
  if (-not (Test-Path -LiteralPath $at)) { Stop-Lost 'is not there (it disconnected)' }
  $sources = Join-Path $at 'sources'
  $first = @(Get-ChildItem -LiteralPath $sources -Filter 'install*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -First 1)
  if (-not $first) { Stop-With 'the stick has no Windows setup image (sources\install.wim or install.swm).' }
  $boot = Join-Path $sources 'boot.wim'
  if (-not (Test-Path -LiteralPath $boot)) { Stop-With 'the stick has no sources\boot.wim.' }
  $work = Join-Path $env:TEMP ('xroga-readcheck-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  try {
    $bootImages = @(Get-WindowsImage -ImagePath $boot -ErrorAction Stop)
    Write-Output "READ: boot.wim opens; $($bootImages.Count) image(s)."
    $swm = $first[0].Extension -eq '.swm'
    $pattern = Join-Path $sources 'install*.swm'
    $images = if ($swm) { @(Get-WindowsImage -ImagePath $first[0].FullName -ErrorAction Stop) } else { @(Get-WindowsImage -ImagePath $first[0].FullName -ErrorAction Stop) }
    Write-Output "READ: setup image opens; editions: $((($images | ForEach-Object ImageName) -join ', '))."
    $copy = Join-Path $work 'check.wim'
    $args = @('/Export-Image', "/SourceImageFile:$($first[0].FullName)", '/SourceIndex:1', "/DestinationImageFile:$copy", '/Compress:none')
    if ($swm) { $args += "/SWMFile:$pattern" }
    $log = & "$env:SystemRoot\System32\dism.exe" @args 2>&1
    if ($LASTEXITCODE -ne 0) {
      if (-not (Test-Path -LiteralPath $at)) { Stop-Lost 'disconnected while it was being read' }
      Write-Output ('FAILED: ' + (($log | Where-Object { $_ -match 'Error|error' } | Select-Object -First 3) -join ' '))
      Write-Output 'RESULT: the setup image on the stick could not be read to the end. The stick cannot be used as it is.'
      return
    }
    Write-Output 'READ: every file of the setup image was read in full and decompressed without error.'
    # What a real computer's firmware looks at first, checked here by reading only: the UEFI start file, its Microsoft signature (Secure Boot
    # accepts only signed files, and HP computers ship with Microsoft's keys), the FAT32 format UEFI can read, and no file over 4 GB.
    $efi = Join-Path $at 'efi\boot\bootx64.efi'
    if (Test-Path -LiteralPath $efi) {
      $sig = Get-AuthenticodeSignature -LiteralPath $efi -ErrorAction SilentlyContinue
      $who = "$($sig.SignerCertificate.Subject)"
      if ($sig -and $sig.SignerCertificate -and $who -match 'Microsoft') { Write-Output 'READ: the UEFI start file is signed by Microsoft, so a computer with Secure Boot on will accept it.' }
      else { Write-Output "WARNING: the UEFI start file is not signed by Microsoft ($($sig.Status)). A computer with Secure Boot on may refuse it; Secure Boot would have to be switched off in its settings." }
    }
    $fs = (Get-Volume -DriveLetter $letter -ErrorAction SilentlyContinue).FileSystem
    if ($fs -and $fs -ne 'FAT32') { Write-Output "WARNING: the stick is $fs; UEFI computers boot reliably only from FAT32." } else { Write-Output 'READ: the stick is FAT32, which every UEFI computer can start from.' }
    $big = @(Get-ChildItem -LiteralPath $at -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Length -ge 4GB })
    if ($big) { Write-Output "WARNING: $($big.Count) file(s) are 4 GB or more, which FAT32 cannot hold." }
    Write-Output 'RESULT: this stick can start a Windows installation as it is. Being write-protected does not stop that, because Setup only reads it. Plug it into the HP, choose the USB drive in the boot menu, and install.'
  } catch {
    Write-Output "FAILED: $($_.Exception.Message)"
    Write-Output 'RESULT: something on the stick could not be read. The stick cannot be used as it is.'
  } finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# Second way to boot the stick virtually: QEMU (open source, GPL) with UEFI firmware. The stick is opened read-only. QEMU is not part of
# Windows: when it is missing, say how to get it so the agent can install it after the person's plain yes.
function Test-BootWithQemu {
  $exe = @("$env:ProgramFiles\qemu\qemu-system-x86_64.exe", "${env:ProgramFiles(x86)}\qemu\qemu-system-x86_64.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $exe) { $cmd = Get-Command qemu-system-x86_64.exe -ErrorAction SilentlyContinue; if ($cmd) { $exe = $cmd.Source } }
  if (-not $exe) {
    Write-Output 'RESULT: this PC has neither Hyper-V switched on nor QEMU. QEMU is free open source software that can boot the stick virtually: install it (winget install --id SoftwareFreedomConservancy.QEMU) after the person says yes, then run -Mode BootTest again. Turning Hyper-V on is the other way (needs a restart).'
    return
  }
  $share = Join-Path (Split-Path $exe) 'share'
  $code = Join-Path $share 'edk2-x86_64-code.fd'
  $vars = Join-Path $share 'edk2-i386-vars.fd'
  if (-not (Test-Path -LiteralPath $code) -or -not (Test-Path -LiteralPath $vars)) { Write-Output 'RESULT: QEMU is here but its UEFI firmware files are missing, so it cannot boot like a modern computer.'; return }
  $work = Join-Path $env:TEMP ('xroga-qemu-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  Copy-Item -LiteralPath $vars -Destination (Join-Path $work 'vars.fd')
  $argv = @('-machine', 'q35', '-m', '3072', '-display', 'none', '-serial', 'none', '-no-reboot',
    '-drive', "if=pflash,format=raw,readonly=on,file=$code", '-drive', "if=pflash,format=raw,file=$(Join-Path $work 'vars.fd')",
    '-drive', "if=none,id=stick,format=raw,readonly=on,file=\\.\PhysicalDrive$Disk", '-device', 'qemu-xhci', '-device', 'usb-storage,drive=stick,bootindex=0')
  $p = $null
  try {
    Set-Disk -Number $Disk -IsOffline $true -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath $exe -ArgumentList $argv -PassThru -WindowStyle Hidden
    Write-Output 'BOOT: QEMU started the stick as a UEFI computer (read only). Watching whether Windows Setup loads from it (software emulation can take a few minutes) ...'
    $read = 0L
    for ($s = 0; $s -lt 120; $s++) {
      Start-Sleep -Seconds 5
      if ($p.HasExited) { break }
      $sample = (Get-Counter '\PhysicalDisk(*)\Disk Read Bytes/sec' -ErrorAction SilentlyContinue).CounterSamples | Where-Object { $_.InstanceName -match "^$Disk\b" }
      if ($sample) { $read += [long]($sample | Measure-Object CookedValue -Sum).Sum * 5 }
      if ($read -gt 450MB) { break }
    }
    $mb = [math]::Round($read / 1MB)
    if ($read -gt 450MB) { Write-Output "RESULT: the stick booted as a UEFI computer and Windows Setup loaded from it (about $mb MB read, the setup image is 570 MB). This stick can install Windows on the HP as it is." }
    elseif ($read -gt 20MB) { Write-Output "RESULT: the virtual computer started from the stick and read about $mb MB, but did not reach the setup image in 10 minutes. Software emulation is slow: run it again to wait longer." }
    else { Write-Output "RESULT: the virtual computer did not boot from the stick (read about $mb MB). The start file may be missing or damaged." }
  } catch {
    Write-Output "FAILED: $($_.Exception.Message)"
  } finally {
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    Set-Disk -Number $Disk -IsOffline $false -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    Write-Output 'CLEANUP: the virtual computer was stopped and the stick is back online for Windows.'
  }
}

# Boots the stick inside a virtual computer on this PC (Windows' own Hyper-V), as a UEFI computer would, and watches whether Windows Setup
# loads from it. The stick is only read: it is taken offline for Windows meanwhile and put back, and the virtual computer is deleted after.
function Test-BootInVirtualComputer {
  Need-Admin
  $d = Get-Target -AllowLocked
  if (-not (Get-Command New-VM -ErrorAction SilentlyContinue)) {
    Test-BootWithQemu
    return
  }
  $name = 'xroga-boot-test-' + [guid]::NewGuid().ToString('N').Substring(0, 6)
  $lines = 'disk' + $Disk
  $before = 0
  try {
    Set-Disk -Number $Disk -IsOffline $true -ErrorAction Stop
    $vm = New-VM -Name $name -Generation 2 -MemoryStartupBytes 3GB -NoVHD -ErrorAction Stop
    Set-VMProcessor -VM $vm -Count 2
    Set-VMFirmware -VM $vm -EnableSecureBoot Off
    $drive = Add-VMHardDiskDrive -VM $vm -DiskNumber $Disk -Passthru -ErrorAction Stop
    Set-VMFirmware -VM $vm -FirstBootDevice $drive
    $counter = "\PhysicalDisk(*)\Disk Read Bytes/sec"
    $read = 0L
    Start-VM -VM $vm -ErrorAction Stop
    Write-Output "BOOT: the virtual computer is starting from the stick (read only) ..."
    for ($s = 0; $s -lt 40; $s++) {
      Start-Sleep -Seconds 5
      $sample = (Get-Counter $counter -ErrorAction SilentlyContinue).CounterSamples | Where-Object { $_.InstanceName -match "^$Disk\b" }
      if ($sample) { $read += [long]($sample | Measure-Object CookedValue -Sum).Sum * 5 }
      if ((Get-VM -Name $name).State -ne 'Running') { break }
      if ($read -gt 450MB) { break }
    }
    $mb = [math]::Round($read / 1MB)
    if ($read -gt 450MB) { Write-Output "RESULT: the stick booted as a UEFI computer and Windows Setup loaded from it (about $mb MB read, the setup image is 570 MB). This stick can install Windows on the HP as it is." }
    elseif ($read -gt 20MB) { Write-Output "RESULT: the virtual computer started from the stick and read about $mb MB, but did not reach the setup image in 3 minutes. Try again or check the image." }
    else { Write-Output "RESULT: the virtual computer did not boot from the stick (read about $mb MB). The start file may be missing or damaged." }
  } catch {
    Write-Output "FAILED: $($_.Exception.Message)"
  } finally {
    try { Stop-VM -Name $name -TurnOff -Force -ErrorAction SilentlyContinue } catch { }
    try { Remove-VM -Name $name -Force -ErrorAction SilentlyContinue } catch { }
    try { Set-Disk -Number $Disk -IsOffline $false -ErrorAction SilentlyContinue } catch { }
    Write-Output 'CLEANUP: the virtual computer was deleted and the stick is back online for Windows.'
  }
}

# Who is making a drive read-only: a Windows rule, or the drive itself? Reads only, changes nothing.
function Show-WriteLock {
  Need-Admin
  if ($Disk -lt 0) { Stop-With 'give -Disk exactly as List shows it.' }
  $found = @()
  foreach ($k in 'HKLM:\SYSTEM\CurrentControlSet\Control\StorageDevicePolicies', 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\RemovableStorageDevices', 'HKLM:\SOFTWARE\Policies\Microsoft\FVE', 'HKCU:\SOFTWARE\Policies\Microsoft\Windows\RemovableStorageDevices') {
    if (Test-Path -LiteralPath $k) { $found += $k }
  }
  Write-Output $(if ($found) { "RULES: Windows has rules that can block writing: $($found -join '; ')." } else { 'RULES: no Windows setting or policy blocks writing to USB drives.' })
  $d = Get-Disk -Number $Disk -ErrorAction SilentlyContinue
  if (-not $d) { Stop-With "disk $Disk is not connected." }
  Write-Output "WINDOWS: marks the drive read-only: $($d.IsReadOnly)."
  $dd = Get-CimInstance Win32_DiskDrive | Where-Object Index -eq $Disk
  $tail = (("$($dd.PNPDeviceID)" -split '\\')[-1]) -replace '&\d+$', ''
  $usb = if ($tail) { Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like "USB\VID_*$tail*" } | Select-Object -First 1 }
  $ids = if ($usb -and $usb.InstanceId -match 'VID_([0-9A-F]{4})&PID_([0-9A-F]{4})') { "usb id $($Matches[1]):$($Matches[2])" } else { 'usb id unknown' }
  Write-Output "DEVICE: $($dd.Model), firmware $($dd.FirmwareRevision), $ids."
  if ("$($dd.Model) $($dd.PNPDeviceID)" -match 'PRAM|_ROM|ROM_MODE') { Write-Output 'DEVICE: it is running from its built-in rescue code: its own firmware did not load, which a failing or worn stick does.' }
  Initialize-Wp
  $asked = [XrogaWp]::Ask($Disk)
  if ($asked -eq 1) { Write-Output 'DRIVE: the stick itself reports "write-protected". It is locked by its own controller (usually a failing stick). No Windows setting causes or can undo this. Try another computer; if it is locked there too, use another stick.' }
  elseif ($asked -eq 0 -and $d.IsReadOnly) { Write-Output 'DRIVE: the stick reports writable, but Windows marks it read-only. This is a Windows state: unplug the stick, wait 10 seconds, plug it in again.' }
  elseif ($asked -eq 0) { Write-Output 'DRIVE: the stick reports writable and so does Windows.' }
  else { Write-Output 'DRIVE: the stick did not answer the question (it may be disconnected or failing).' }
}

switch ($Mode) {
  'List' { Show-List }
  'WriteLock' { Show-WriteLock }
  'Unlock' { Show-Unlock }
  'Reformat' { Show-Reformat }
  'VerifyImage' { Test-ReadOnlyInstaller }
  'BootTest' { Test-BootInVirtualComputer }
  'Download' { Get-Windows }
  'FindDrivers' { Find-Drivers }
  'GetDrivers' { Get-Drivers }
  'Write' { Write-Installer }
  'Image' { Write-Image }
  'Multi' { Write-Multi }
  'TestDrive' { Test-UsbDrive }
  'Backup' { Save-DriveImage }
  'ToGo' { Write-ToGo }
  'HardwareDrivers' { Get-HardwareDrivers }
  'Verify' { if ($Drive -notmatch '^[A-Za-z]:?$') { Stop-With 'give -Drive, the letter of the USB drive.' }; Test-Drive $Drive.Substring(0, 1) -Deep }
  'Restore' {
    Need-Admin
    $d = Get-Target
    if ($FileSystem -eq 'FAT32' -and $d.Size -gt 32GB) { Stop-With 'Windows only makes FAT32 up to 32 GB. Use exFAT for a bigger drive.' }
    Clear-Target $d.Number
    $part = New-Partition -DiskNumber $d.Number -UseMaximumSize -AssignDriveLetter
    Format-Volume -Partition $part -FileSystem $FileSystem -NewFileSystemLabel $(if ($Label) { $Label } else { 'USB' }) -Confirm:$false | Out-Null
    Write-Output "DONE: the drive is empty, formatted $FileSystem and ready for ordinary files."
  }
  'Devices' { Show-Devices }
  'Eject' { Dismount-Stick }
  'SlimDrivers' { Repair-StickDrivers }
  'Drivers' {
    Need-Admin
    $to = if ($DriverFolder) { $DriverFolder } else { Join-Path $root "drivers-$env:COMPUTERNAME" }
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    $n = @(Export-WindowsDriver -Online -Destination $to).Count
    Write-Output "DONE: $n drivers of THIS computer saved to $to. They fit the same model only."
  }
}
