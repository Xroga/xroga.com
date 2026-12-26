# Xroga PC Doctor. Plain text, written for Xroga, and it does only what each mode says.
#   Audit      read-only health audit of the whole PC, with a score and ranked findings (-Quick skips the slow crash, boot and timing checks)
#   Backup     restore point and a full export of the third-party drivers
#   Updates    drivers that Windows Update offers for this PC (read-only)
#   Install    download and install those driver updates (needs administrator rights)
#   OldDrivers superseded driver packages in the driver store (read-only list, never deletes)
#   Repair     one named repair step (needs administrator rights): -Step dism-check | dism-scan | dism-restore | sfc |
#              chkdsk-scan | wu-reset | net-reset | spooler-clear | time-resync | rescan-devices | restart-device
#   Hardware   devices with problems and their hardware ids, plus the main hardware drivers (read-only)
#   FindDriver / GetDriver   search the Microsoft Update Catalog by hardware id and download a signed package (never installs)
#   InstallInf install a downloaded driver folder, only when every catalog signature is valid (needs administrator rights)
#   RemoveOld  remove superseded driver packages after exporting each one; packages in use are never forced out
#   History / OtherUpdates   update history, and install ordinary Windows updates
#   Threats    virus and persistence hunt (read-only): Defender state, wrong-place or attack-looking programs, startup, tasks, services, WMI, hosts, proxy, browser policies
#   ScanPath   Defender scan of one folder or file (and ClamAV if it is installed)
#   Quarantine / RestoreQuarantine / BlockNet   move one file aside and switch off what starts it (undoable), restore it, or block its network
#   Tune       settings profile: -Profile balanced|performance|gaming|developer|lowspec|battery, preview unless -Apply;
#              TuneUndo puts the last one back. Verify is a short checklist saying whether the computer is finished.
#   Slow       why the PC is slow: busy programs, disk, memory, throttling, startup, updates, junk
#   Clean      cache and temp cleanup, preview by default, -Apply deletes only those caches; StartupOff / StartupOn switch a startup entry
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File pcdoctor.ps1 -Mode Audit
param(
  [ValidateSet('Audit', 'Backup', 'Updates', 'Install', 'OldDrivers', 'RemoveOld', 'Repair', 'Hardware', 'FindDriver', 'GetDriver', 'InstallInf', 'History', 'OtherUpdates', 'Threats', 'ScanPath', 'Quarantine', 'RestoreQuarantine', 'BlockNet', 'Slow', 'Clean', 'StartupOff', 'StartupOn', 'Tune', 'TuneUndo', 'Verify', 'Sensors', 'Watch', 'Ready')][string]$Mode = 'Audit',
  [switch]$Quick,
  [switch]$Apply,
  [switch]$Off,
  [switch]$Dev,
  [string]$Path = '',
  [string]$HardwareId = '',
  [string]$UpdateId = '',
  [string]$Step = '',
  [string]$DeviceId = '',
  [string]$Folder = '',
  [string]$TitleLike = '*',
  [string]$Profile = ''
)
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$desktop = [Environment]::GetFolderPath('Desktop')

function Need-Admin { if (-not $isAdmin) { Write-Output 'NEEDS_ADMIN: run this again with administrator rights (admin true).'; exit 3 } }
function Line($text) { Write-Output $text }

# ---------------------------------------------------------------- findings and scores
$findings = New-Object System.Collections.ArrayList
$scores = @{}
$rank = @{ critical = 0; error = 1; warning = 2; info = 3 }
function Add-Finding($severity, $area, $title, $detail, $fix) {
  [void]$findings.Add([pscustomobject]@{ severity = $severity; area = $area; title = $title; detail = $detail; fix = $fix })
}
function Set-Score($area, $value) { $scores[$area] = [math]::Max(0, [math]::Min(100, [math]::Round($value))) }

$problemText = @{
  1 = 'not configured correctly'; 3 = 'driver corrupted or low memory'; 10 = 'cannot start'; 12 = 'resource conflict'; 14 = 'needs a restart';
  18 = 'driver must be reinstalled'; 19 = 'registry problem'; 22 = 'disabled'; 24 = 'not present or not working'; 28 = 'no driver installed';
  31 = 'driver failed to load'; 32 = 'driver disabled'; 33 = 'resources not found'; 37 = 'driver returned an error'; 38 = 'driver cannot load (previous copy still in memory)';
  39 = 'driver corrupted or missing'; 40 = 'registry service key invalid'; 41 = 'loaded but device not found'; 43 = 'device stopped itself after a problem';
  45 = 'device not connected'; 48 = 'blocked by Windows (known problem driver)'; 52 = 'driver is not signed'
}
$bugchecks = @{
  0x0A = @('IRQL_NOT_LESS_OR_EQUAL', 'a driver touched memory it should not', 'update drivers installed recently');
  0x1A = @('MEMORY_MANAGEMENT', 'memory corruption, often failing RAM', 'run Windows Memory Diagnostic');
  0x1E = @('KMODE_EXCEPTION_NOT_HANDLED', 'a kernel program crashed', 'update or remove the driver named in the dump');
  0x24 = @('NTFS_FILE_SYSTEM', 'file system problem, often disk errors', 'chkdsk and check disk health');
  0x3B = @('SYSTEM_SERVICE_EXCEPTION', 'often a graphics or antivirus driver', 'update the graphics driver');
  0x50 = @('PAGE_FAULT_IN_NONPAGED_AREA', 'bad memory reference, faulty RAM or a driver', 'test RAM, update or roll back the named driver');
  0x7A = @('KERNEL_DATA_INPAGE_ERROR', 'a memory page could not be read from disk', 'check disk and cables, run chkdsk');
  0x7E = @('SYSTEM_THREAD_EXCEPTION_NOT_HANDLED', 'a system thread crashed', 'update the module named in the dump');
  0x9F = @('DRIVER_POWER_STATE_FAILURE', 'a driver failed during sleep or wake', 'update network, graphics and chipset drivers');
  0xC2 = @('BAD_POOL_CALLER', 'a driver made an invalid memory request', 'suspect recently updated drivers');
  0xC5 = @('DRIVER_CORRUPTED_EXPOOL', 'a driver wrote outside its memory', 'use Driver Verifier or remove the newest driver');
  0xD1 = @('DRIVER_IRQL_NOT_LESS_OR_EQUAL', 'a driver accessed memory at the wrong level', 'update or remove the driver named in the dump');
  0xEF = @('CRITICAL_PROCESS_DIED', 'a core Windows process stopped', 'run DISM then sfc, check disk health');
  0xF5 = @('FLTMGR_FILE_SYSTEM', 'a file system filter driver failed, often antivirus or backup', 'update or remove that software');
  0x116 = @('VIDEO_TDR_FAILURE', 'the graphics driver stopped responding', 'clean reinstall of the graphics driver, check temperature');
  0x119 = @('VIDEO_SCHEDULER_INTERNAL_ERROR', 'graphics scheduler violation', 'update the graphics driver');
  0x124 = @('WHEA_UNCORRECTABLE_ERROR', 'a hardware error reported by the processor', 'reset BIOS defaults, check cooling and overclocks');
  0x133 = @('DPC_WATCHDOG_VIOLATION', 'a driver held the processor too long', 'update storage firmware and network drivers');
  0x139 = @('KERNEL_SECURITY_CHECK_FAILURE', 'kernel data corruption', 'test RAM, update drivers, scan for malware');
  0x154 = @('UNEXPECTED_STORE_EXCEPTION', 'memory compression store failed, often disk related', 'check SSD health and firmware')
}

# ---------------------------------------------------------------- audit pieces
function Get-Machine {
  $os = Get-CimInstance Win32_OperatingSystem
  $cs = Get-CimInstance Win32_ComputerSystem
  $bios = Get-CimInstance Win32_BIOS
  $board = Get-CimInstance Win32_BaseBoard
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { '{0} (driver {1})' -f $_.Name, $_.DriverVersion })
  $up = if ($os.LastBootUpTime) { [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalDays, 1) } else { $null }
  [pscustomobject]@{
    name = $cs.Name; maker = $cs.Manufacturer; model = $cs.Model; windows = $os.Caption; version = $os.Version; build = $os.BuildNumber; arch = $os.OSArchitecture
    cpu = $cpu.Name; cores = $cpu.NumberOfCores; threads = $cpu.NumberOfLogicalProcessors; ramGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
    gpu = $gpus; board = ('{0} {1}' -f $board.Manufacturer, $board.Product); bios = ('{0} {1}' -f $bios.SMBIOSBIOSVersion, $bios.ReleaseDate); uptimeDays = $up; admin = $isAdmin
  }
}

function Test-Drivers {
  $score = 100
  $bad = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -and [int]$_.ConfigManagerErrorCode -ne 0 })
  foreach ($d in $bad) {
    $code = [int]$d.ConfigManagerErrorCode
    $why = if ($problemText.ContainsKey($code)) { $problemText[$code] } else { 'error' }
    $sev = if ($code -in 28, 31, 39, 43, 10, 52) { 'error' } else { 'warning' }
    if ($code -eq 22 -or $code -eq 45) { $sev = 'info' }
    Add-Finding $sev 'Drivers' ("Device problem: {0}" -f $d.Name) ("Code {0}: {1}. Device id {2}" -f $code, $why, $d.PNPDeviceID) 'Find a driver (Windows Update first, then the maker), back up drivers, install, then recheck'
    if ($sev -ne 'info') { $score -= 12 }
  }
  $signed = @(Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceName })
  $unsigned = @($signed | Where-Object { $_.IsSigned -eq $false })
  $old = @($signed | Where-Object { $_.DriverDate -and $_.DriverDate -gt (Get-Date '1995-01-01') -and $_.DriverDate -lt (Get-Date).AddYears(-5) -and $_.DriverProviderName -notmatch 'Microsoft' -and $_.DeviceClass -notin 'LEGACYDRIVER', 'VOLUMESNAPSHOT' -and $_.DeviceID -notmatch '^(ROOT|SWD)\\' })   # drivers apps add (VPN adapters and the like) are not this PC's hardware
  if ($unsigned.Count) { Add-Finding 'warning' 'Drivers' ("{0} unsigned driver(s)" -f $unsigned.Count) (($unsigned | Select-Object -First 8 | ForEach-Object { $_.DeviceName }) -join '; ') 'Replace with the maker signed version'; $score -= 8 }
  if ($old.Count) { Add-Finding 'info' 'Drivers' ("{0} non-Microsoft driver(s) older than 5 years" -f $old.Count) (($old | Select-Object -First 8 | ForEach-Object { '{0} {1} ({2:yyyy-MM-dd})' -f $_.DeviceName, $_.DriverVersion, $_.DriverDate }) -join '; ') 'Check whether the maker has newer ones'; $score -= [math]::Min(10, $old.Count) }
  # The question people ask is whether anything is missing or out of date: Windows Update answers it for this exact PC.
  $offered = $null
  try { $offered = @((Get-DriverUpdates).updates | ForEach-Object { $_.Title }) } catch {}
  if ($offered -eq $null) { Add-Finding 'warning' 'Drivers' 'Windows Update could not be asked about drivers' 'So it is not known whether a driver update is waiting' 'Check the internet connection, then run Mode Updates' }
  elseif ($offered.Count) { Add-Finding 'warning' 'Drivers' ("{0} driver update(s) available" -f $offered.Count) ($offered -join '; ') 'Back up, then Mode Install when the person asks'; $score -= [math]::Min(20, 5 * $offered.Count) }
  else { Add-Finding 'info' 'Drivers' 'No driver updates are waiting' 'Windows Update offers none for this PC' '' }
  Set-Score 'Drivers' $score
  [pscustomobject]@{ devicesWithProblems = $bad.Count; signedDriverRecords = $signed.Count; unsigned = $unsigned.Count; olderThanFiveYears = $old.Count; updatesOffered = $offered }
}

function Test-Storage {
  $score = 100
  $disks = @()
  foreach ($pd in @(Get-PhysicalDisk)) {
    $rel = $null; try { $rel = $pd | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
    $disks += [pscustomobject]@{ name = $pd.FriendlyName; type = [string]$pd.MediaType; bus = [string]$pd.BusType; sizeGB = [math]::Round($pd.Size / 1GB); health = [string]$pd.HealthStatus; operational = ($pd.OperationalStatus -join ','); wearPercent = $rel.Wear; temperatureC = $rel.Temperature; readErrors = $rel.ReadErrorsTotal; writeErrors = $rel.WriteErrorsTotal; powerOnHours = $rel.PowerOnHours }
    if ($pd.HealthStatus -ne 'Healthy') { Add-Finding 'critical' 'Storage' ("Disk reports {0}: {1}" -f $pd.HealthStatus, $pd.FriendlyName) 'Windows itself says this disk is not healthy' 'Back up the personal files at once, then replace or repair the disk'; $score -= 40 }
    if ($rel -and $rel.Wear -ne $null -and $rel.Wear -ge 80) { Add-Finding 'error' 'Storage' ("SSD wear {0}%: {1}" -f $rel.Wear, $pd.FriendlyName) 'The drive is near the end of its rated writes' 'Back up and plan a replacement'; $score -= 20 }
    elseif ($rel -and $rel.Wear -ne $null -and $rel.Wear -ge 50) { Add-Finding 'info' 'Storage' ("SSD wear {0}%: {1}" -f $rel.Wear, $pd.FriendlyName) 'Halfway through its rated writes' 'Keep backups current'; $score -= 4 }
    if ($rel -and $rel.Temperature -ne $null -and $rel.Temperature -ge 70) { Add-Finding 'warning' 'Storage' ("Disk is hot: {0} C" -f $rel.Temperature) $pd.FriendlyName 'Check airflow and dust'; $score -= 6 }
    if ($rel -and (($rel.ReadErrorsTotal -gt 0) -or ($rel.WriteErrorsTotal -gt 0))) { Add-Finding 'warning' 'Storage' ("Disk has logged errors: {0}" -f $pd.FriendlyName) ("read {0}, write {1}" -f $rel.ReadErrorsTotal, $rel.WriteErrorsTotal) 'Run chkdsk and watch whether the numbers grow'; $score -= 8 }
  }
  $predict = @(Get-CimInstance -Namespace 'root\wmi' -ClassName MSStorageDriver_FailurePredictStatus | Where-Object { $_.PredictFailure })
  if ($predict.Count) { Add-Finding 'critical' 'Storage' 'SMART predicts a disk failure' 'The drive itself expects to fail soon' 'Back up everything now'; $score -= 40 }
  $vols = @()
  foreach ($v in @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 -and $_.Size })) {
    $free = [math]::Round(100 * $v.FreeSpace / $v.Size, 1)
    $vols += [pscustomobject]@{ drive = $v.DeviceID; sizeGB = [math]::Round($v.Size / 1GB); freeGB = [math]::Round($v.FreeSpace / 1GB, 1); freePercent = $free }
    if ($free -lt 8) { Add-Finding 'error' 'Storage' ("Drive {0} is almost full ({1}% free)" -f $v.DeviceID, $free) 'Windows slows down and cannot update' 'Measure the biggest folders, clear temp files and caches, move large personal files with the person approval'; $score -= 15 }
    elseif ($free -lt 15) { Add-Finding 'warning' 'Storage' ("Drive {0} is filling up ({1}% free)" -f $v.DeviceID, $free) '' 'Look at the biggest folders'; $score -= 6 }
  }
  Set-Score 'Storage' $score
  [pscustomobject]@{ disks = $disks; volumes = $vols }
}

function Test-Memory {
  $os = Get-CimInstance Win32_OperatingSystem
  $total = $os.TotalVisibleMemorySize; $free = $os.FreePhysicalMemory
  $usedPct = if ($total) { [math]::Round(100 * ($total - $free) / $total, 1) } else { 0 }
  $score = 100
  if ($usedPct -ge 92) { Add-Finding 'error' 'Memory' ("Memory is {0}% used" -f $usedPct) 'Programs are being squeezed into the page file' 'Close heavy programs or add RAM'; $score -= 30 }
  elseif ($usedPct -ge 82) { Add-Finding 'warning' 'Memory' ("Memory is {0}% used" -f $usedPct) '' 'See which programs use the most'; $score -= 12 }
  $top = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 | ForEach-Object { '{0} {1} MB' -f $_.ProcessName, [math]::Round($_.WorkingSet64 / 1MB) })
  $mem = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-MemoryDiagnostics-Results'; StartTime = (Get-Date).AddDays(-90) } -MaxEvents 3)
  if ($mem | Where-Object { $_.Id -eq 1002 }) { Add-Finding 'error' 'Memory' 'Windows Memory Diagnostic found errors' 'Faulty RAM is likely' 'Replace the RAM module'; $score -= 30 }
  Set-Score 'Memory' $score
  [pscustomobject]@{ usedPercent = $usedPct; totalGB = [math]::Round($total / 1MB, 1); topProcesses = $top }
}

function Test-Latency {
  $score = 100
  try {
    $s = Get-Counter -Counter '\Processor(_Total)\% DPC Time', '\Processor(_Total)\% Interrupt Time', '\Processor(_Total)\% Processor Time' -SampleInterval 1 -MaxSamples 4 -ErrorAction Stop
    $avg = @{}
    foreach ($name in 'DPC Time', 'Interrupt Time', 'Processor Time') {
      $vals = $s.CounterSamples | Where-Object { $_.Path -like "*$name" } | ForEach-Object { $_.CookedValue }
      $avg[$name] = [math]::Round((($vals | Measure-Object -Average).Average), 2)
    }
    if ($avg['DPC Time'] -gt 5) { Add-Finding 'error' 'CPU' ("Drivers use {0}% of the processor in DPCs" -f $avg['DPC Time']) 'Causes stutter, audio crackle and input lag. Network, storage and graphics drivers are the usual cause' 'Update those drivers one at a time and measure again'; $score -= 30 }
    elseif ($avg['DPC Time'] -gt 2) { Add-Finding 'warning' 'CPU' ("DPC time is {0}%" -f $avg['DPC Time']) '' 'Update network, storage and graphics drivers if there are glitches'; $score -= 10 }
    if ($avg['Interrupt Time'] -gt 5) { Add-Finding 'error' 'CPU' ("Interrupt time is {0}%" -f $avg['Interrupt Time']) 'A hardware device or its driver is misbehaving' 'Check USB, network and storage controllers'; $score -= 25 }
    if ($avg['Processor Time'] -gt 90) { Add-Finding 'warning' 'CPU' ("Processor is {0}% busy" -f $avg['Processor Time']) '' 'Find the program using it'; $score -= 12 }
    Set-Score 'CPU' $score
    return [pscustomobject]@{ dpcPercent = $avg['DPC Time']; interruptPercent = $avg['Interrupt Time']; cpuPercent = $avg['Processor Time'] }
  } catch { Set-Score 'CPU' 90; return [pscustomobject]@{ note = 'processor counters not readable' } }
}

function Read-DumpCode($path) {
  try {
    $fs = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite'); $br = New-Object IO.BinaryReader($fs)
    $sig = [Text.Encoding]::ASCII.GetString($br.ReadBytes(8))
    $fs.Position = 0x38; $code = $br.ReadUInt32(); $br.Close(); $fs.Close()
    if ($sig -like 'PAGEDU*' -or $sig -like 'PAGE*') { return $code }
  } catch {}
  return $null
}
function Test-Stability {
  $score = 100
  $dumps = @()
  foreach ($dir in "$env:SystemRoot\Minidump", "$env:SystemRoot\LiveKernelReports") {
    if (Test-Path $dir) { $dumps += @(Get-ChildItem $dir -Filter *.dmp -File -Recurse | Sort-Object LastWriteTime -Descending | Select-Object -First 10) }
  }
  if (Test-Path "$env:SystemRoot\MEMORY.DMP") { $dumps += Get-Item "$env:SystemRoot\MEMORY.DMP" }
  $crashes = @()
  foreach ($d in ($dumps | Sort-Object LastWriteTime -Descending | Select-Object -First 10)) {
    $code = Read-DumpCode $d.FullName
    $info = if ($code -ne $null -and $bugchecks.ContainsKey([int]$code)) { $bugchecks[[int]$code] } else { $null }
    $crashes += [pscustomobject]@{ when = $d.LastWriteTime.ToString('yyyy-MM-dd HH:mm'); file = $d.Name; code = if ($code -ne $null) { '0x{0:X}' -f $code } else { $null }; name = $info[0]; meaning = $info[1]; fix = $info[2] }
  }
  $recent = @($crashes | Where-Object { [datetime]$_.when -gt (Get-Date).AddDays(-30) })
  if ($recent.Count) {
    $first = $recent[0]
    Add-Finding 'error' 'Stability' ("{0} blue-screen dump(s) in the last 30 days" -f $recent.Count) ("Latest: {0} {1} {2}. {3}" -f $first.when, $first.code, $first.name, $first.meaning) $first.fix
    $score -= [math]::Min(45, 15 * $recent.Count)
  }
  $kp = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = (Get-Date).AddDays(-30) })
  if ($kp.Count) { Add-Finding 'warning' 'Stability' ("{0} unexpected shutdown(s) in 30 days" -f $kp.Count) 'The PC lost power or froze and restarted (Kernel-Power 41)' 'Check the power supply, battery and overheating'; $score -= [math]::Min(25, 8 * $kp.Count) }
  $whea = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; StartTime = (Get-Date).AddDays(-30) })
  if ($whea.Count) { Add-Finding 'warning' 'Stability' ("{0} hardware error report(s) (WHEA) in 30 days" -f $whea.Count) 'The processor or a bus reported a hardware error' 'Check cooling, overclocking and BIOS settings'; $score -= 15 }
  $diskEv = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'disk', 'Ntfs', 'stornvme', 'storahci'; Level = 1, 2, 3; StartTime = (Get-Date).AddDays(-14) } -MaxEvents 50)
  if ($diskEv.Count) { Add-Finding 'warning' 'Stability' ("{0} disk or file-system warning(s) in 14 days" -f $diskEv.Count) (($diskEv | Group-Object Id | Sort-Object Count -Descending | Select-Object -First 3 | ForEach-Object { 'event {0} x{1}' -f $_.Name, $_.Count }) -join '; ') 'Check disk health and run chkdsk'; $score -= 15 }
  $app = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 200)
  $topApps = @($app | ForEach-Object { if ($_.Message -match 'Faulting application name: ([^,]+),') { $Matches[1] } } | Group-Object | Sort-Object Count -Descending | Select-Object -First 3 | ForEach-Object { '{0} x{1}' -f $_.Name, $_.Count })
  if ($app.Count -ge 5) { Add-Finding 'info' 'Stability' ("{0} program crashes in 7 days" -f $app.Count) ($topApps -join '; ') 'Repair or reinstall the program that crashes most'; $score -= 6 }
  Set-Score 'Stability' $score
  [pscustomobject]@{ dumps = $crashes; unexpectedShutdowns30d = $kp.Count; hardwareErrors30d = $whea.Count; programCrashes7d = $app.Count; mostCrashing = $topApps }
}

function Test-Boot {
  $score = 100
  $ev = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = 100; StartTime = (Get-Date).AddDays(-30) } -MaxEvents 20)
  $times = @()
  foreach ($e in $ev) {
    $xml = [xml]$e.ToXml()
    $bt = ($xml.Event.EventData.Data | Where-Object { $_.Name -eq 'BootTime' }).'#text'
    if ($bt) { $times += [math]::Round([double]$bt / 1000, 1) }
  }
  $avg = $null
  if ($times.Count) {
    $avg = [math]::Round((($times | Measure-Object -Average).Average), 1)
    if ($avg -gt 90) { Add-Finding 'warning' 'Boot' ("Starting Windows takes {0}s on average" -f $avg) ("Last {0} boots" -f $times.Count) 'Trim startup programs and check disk health'; $score -= 25 }
    elseif ($avg -gt 60) { Add-Finding 'info' 'Boot' ("Starting Windows takes {0}s on average" -f $avg) '' 'Trim startup programs'; $score -= 8 }
  }
  $entries = @()
  foreach ($key in 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run') {
    $p = Get-ItemProperty $key
    if ($p) { foreach ($prop in $p.PSObject.Properties) { if ($prop.Name -notmatch '^PS') { $entries += [pscustomobject]@{ name = $prop.Name; command = [string]$prop.Value } } } }
  }
  foreach ($f in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup')) {
    if ($f -and (Test-Path $f)) { Get-ChildItem $f -File | ForEach-Object { $entries += [pscustomobject]@{ name = $_.Name; command = $_.FullName } } }
  }
  $missing = @($entries | Where-Object { $c = $_.command; $exe = if ($c -match '^"([^"]+)"') { $Matches[1] } elseif ($c -match '^(\S+\.(exe|bat|cmd|lnk))') { $Matches[1] } else { $null }; $exe -and -not (Test-Path ([Environment]::ExpandEnvironmentVariables($exe))) })
  if ($entries.Count -gt 14) { Add-Finding 'info' 'Boot' ("{0} programs start with Windows" -f $entries.Count) '' 'Disable the ones the person does not need at login'; $score -= 6 }
  if ($missing.Count) { Add-Finding 'info' 'Boot' ("{0} startup item(s) point to missing files" -f $missing.Count) (($missing | Select-Object -First 5 | ForEach-Object { $_.name }) -join '; ') 'Remove those leftover entries'; $score -= 4 }
  Set-Score 'Boot' $score
  [pscustomobject]@{ averageBootSeconds = $avg; recentBootSeconds = $times; startupPrograms = $entries.Count; startupItemsWithMissingFiles = $missing.Count }
}

function Test-Services {
  $score = 100
  $svc = @(Get-CimInstance Win32_Service)
  $must = 'EventLog', 'Dhcp', 'Dnscache', 'RpcSs', 'PlugPlay', 'Power', 'ProfSvc', 'Schedule', 'wuauserv', 'BITS', 'CryptSvc', 'WinDefend', 'mpssvc', 'Spooler', 'AudioSrv', 'Audiosrv', 'W32Time'
  $stopped = @($svc | Where-Object { $_.Name -in $must -and $_.StartMode -ne 'Disabled' -and $_.State -ne 'Running' -and $_.Name -notin 'wuauserv', 'BITS', 'W32Time', 'Spooler' })
  if ($stopped.Count) { Add-Finding 'warning' 'Services' ("{0} core service(s) not running" -f $stopped.Count) (($stopped | ForEach-Object { '{0} ({1})' -f $_.Name, $_.State }) -join '; ') 'Start them and check why they stopped'; $score -= 12 }
  $disabled = @($svc | Where-Object { $_.Name -in 'EventLog', 'Dhcp', 'Dnscache', 'RpcSs', 'PlugPlay', 'CryptSvc', 'WinDefend', 'mpssvc' -and $_.StartMode -eq 'Disabled' })
  if ($disabled.Count) { Add-Finding 'error' 'Services' ("{0} core service(s) disabled" -f $disabled.Count) (($disabled | ForEach-Object { $_.Name }) -join '; ') 'Set them back to Automatic'; $score -= 20 }
  $badPath = @($svc | Where-Object { $p = $_.PathName; $p -and (($p -match '^"([^"]+)"' -and -not (Test-Path $Matches[1])) -or ($p -notmatch '^"' -and $p -match '^(\S+\.exe)' -and -not (Test-Path $Matches[1]))) })
  if ($badPath.Count) { Add-Finding 'info' 'Services' ("{0} service(s) point to a missing program" -f $badPath.Count) (($badPath | Select-Object -First 5 | ForEach-Object { $_.Name }) -join '; ') 'Leftovers from removed software'; $score -= 4 }
  $scm = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Service Control Manager'; Level = 2; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 100)
  if ($scm.Count -ge 5) { Add-Finding 'info' 'Services' ("{0} service errors in 7 days" -f $scm.Count) (($scm | Group-Object Id | Sort-Object Count -Descending | Select-Object -First 3 | ForEach-Object { 'event {0} x{1}' -f $_.Name, $_.Count }) -join '; ') 'Read the messages for the failing service'; $score -= 6 }
  $foreign = @($svc | Where-Object { $_.State -eq 'Running' -and $_.PathName -and $_.PathName -notmatch 'Windows|Microsoft|svchost|System32' } | Select-Object -First 25 | ForEach-Object { $_.Name })
  Set-Score 'Services' $score
  [pscustomobject]@{ coreServicesNotRunning = $stopped.Count; thirdPartyServicesRunning = $foreign }
}

function Test-Security {
  $score = 100
  $out = [ordered]@{}
  $mp = Get-MpComputerStatus
  if ($mp) {
    $out.defender = [pscustomobject]@{ realTime = $mp.RealTimeProtectionEnabled; signaturesAgeDays = if ($mp.AntivirusSignatureLastUpdated) { [math]::Round(((Get-Date) - $mp.AntivirusSignatureLastUpdated).TotalDays, 1) } else { $null }; lastQuickScan = $mp.QuickScanEndTime }
    if (-not $mp.RealTimeProtectionEnabled) { Add-Finding 'warning' 'Security' 'Defender real-time protection is off' 'Unless another antivirus is active the PC is unprotected' 'Turn it on, or confirm another antivirus is running'; $score -= 20 }
    if ($out.defender.signaturesAgeDays -gt 7) { Add-Finding 'warning' 'Security' ("Antivirus signatures are {0} days old" -f $out.defender.signaturesAgeDays) '' 'Update Defender definitions'; $score -= 10 }
    $threats = @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -gt (Get-Date).AddDays(-30) })
    if ($threats.Count) { Add-Finding 'error' 'Security' ("{0} threat detection(s) in 30 days" -f $threats.Count) 'Defender found something' 'Run a full scan and read the detections'; $score -= 25 }
  }
  $fw = @(Get-NetFirewallProfile | Where-Object { -not $_.Enabled })
  if ($fw.Count) { Add-Finding 'warning' 'Security' 'Windows Firewall is off for a profile' (($fw | ForEach-Object { $_.Name }) -join ', ') 'Turn it back on'; $score -= 12 }
  $uac = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System').EnableLUA
  if ($uac -eq 0) { Add-Finding 'warning' 'Security' 'UAC is off' '' 'Turn User Account Control back on'; $score -= 10 }
  $rdp = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server').fDenyTSConnections
  if ($rdp -eq 0) { Add-Finding 'info' 'Security' 'Remote Desktop is enabled' 'Anyone who knows a password can try to log in from the network' 'Turn it off if it is not needed'; $score -= 4 }
  try { $out.secureBoot = [bool](Confirm-SecureBootUEFI -ErrorAction Stop) } catch { $out.secureBoot = $null }
  $tpm = Get-Tpm; if ($tpm) { $out.tpm = [pscustomobject]@{ present = $tpm.TpmPresent; ready = $tpm.TpmReady } }
  $bl = Get-BitLockerVolume -MountPoint 'C:'; if ($bl) { $out.bitLocker = [string]$bl.ProtectionStatus }
  $tasks = if ($Quick) { @() } else { @(Get-ScheduledTask | Where-Object { $_.TaskPath -notmatch '\\Microsoft\\' -and $_.State -ne 'Disabled' } | Select-Object -First 30 | ForEach-Object { $_.TaskName }) }
  $out.nonMicrosoftScheduledTasks = $tasks
  $hosts = @(Get-Content "$env:SystemRoot\System32\drivers\etc\hosts" | Where-Object { $_ -match '^\s*[0-9a-fA-F:.]+\s+\S+' -and $_ -notmatch '^\s*#' -and $_ -notmatch 'localhost' })
  if ($hosts.Count -gt 3) { Add-Finding 'info' 'Security' ("hosts file redirects {0} names" -f $hosts.Count) (($hosts | Select-Object -First 3) -join ' | ') 'Check that every line is expected'; $score -= 4 }
  Set-Score 'Security' $score
  [pscustomobject]$out
}

function Test-Update {
  $score = 100
  $pending = $false
  foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') { if (Test-Path $k) { $pending = $true } }
  if ($pending) { Add-Finding 'warning' 'Updates' 'A restart is waiting to finish an update' 'Repairs and installs can fail until it is done' 'Restart when the person agrees'; $score -= 10 }
  $hot = @(Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 1)
  $lastInstall = if ($hot -and $hot[0].InstalledOn) { $hot[0].InstalledOn } else { $null }
  if ($lastInstall -and $lastInstall -lt (Get-Date).AddDays(-75)) { Add-Finding 'warning' 'Updates' ("No update installed for {0} days" -f [int]((Get-Date) - $lastInstall).TotalDays) '' 'Run Windows Update, reset it if it fails'; $score -= 15 }
  $wu = @('wuauserv', 'BITS', 'CryptSvc', 'UsoSvc') | ForEach-Object { $s = Get-Service $_; if ($s) { '{0}={1}/{2}' -f $_, $s.Status, $s.StartType } }
  $wuErr = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WindowsUpdateClient'; Level = 2; StartTime = (Get-Date).AddDays(-14) } -MaxEvents 20)
  if ($wuErr.Count -ge 3) { Add-Finding 'warning' 'Updates' ("{0} Windows Update failures in 14 days" -f $wuErr.Count) '' 'Run DISM RestoreHealth, then reset the Windows Update components'; $score -= 12 }
  Set-Score 'Updates' $score
  [pscustomobject]@{ restartPending = $pending; lastUpdateInstalled = $lastInstall; services = $wu; failures14d = $wuErr.Count }
}

function Test-Network {
  $score = 100
  $ad = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object { '{0} ({1}, {2})' -f $_.Name, $_.InterfaceDescription, $_.LinkSpeed })
  $gw = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1).NextHop
  $ping = { param($h) try { (New-Object Net.NetworkInformation.Ping).Send($h, 1500).Status -eq "Success" } catch { $false } }
  $gwOk = if ($gw) { [bool](& $ping $gw) } else { $false }
  $netOk = [bool](& $ping "1.1.1.1")
  $dnsOk = $false; try { [void][Net.Dns]::GetHostAddresses('www.microsoft.com'); $dnsOk = $true } catch {}
  $proxy = (netsh winhttp show proxy) -join ' '
  if (-not $ad.Count) { Add-Finding 'error' 'Network' 'No network adapter is connected' '' 'Check Wi-Fi or cable, then the adapter driver'; $score -= 50 }
  elseif (-not $gwOk) { Add-Finding 'error' 'Network' 'The router does not answer' ("Gateway {0}" -f $gw) 'Restart the adapter and the router; check the driver'; $score -= 35 }
  elseif (-not $netOk) { Add-Finding 'error' 'Network' 'The router answers but the internet does not' '' 'Check the provider, DNS and any proxy'; $score -= 30 }
  elseif (-not $dnsOk) { Add-Finding 'warning' 'Network' 'Names do not resolve (DNS)' '' 'Flush DNS and set a working DNS server'; $score -= 20 }
  if ($proxy -notmatch 'Direct access') { Add-Finding 'info' 'Network' 'A system proxy is set' $proxy 'Remove it if the person did not set it'; $score -= 4 }
  Set-Score 'Network' $score
  [pscustomobject]@{ adaptersUp = $ad; gateway = $gw; routerAnswers = $gwOk; internetAnswers = $netOk; dnsWorks = $dnsOk }
}

function Test-Battery {
  $b = Get-CimInstance Win32_Battery
  if (-not $b) { return [pscustomobject]@{ present = $false } }
  $design = (Get-CimInstance -Namespace 'root\wmi' -ClassName BatteryStaticData | Select-Object -First 1).DesignedCapacity
  $full = (Get-CimInstance -Namespace 'root\wmi' -ClassName BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity
  $health = if ($design -and $full) { [math]::Round(100 * $full / $design) } else { $null }
  if ($health -ne $null -and $health -lt 60) { Add-Finding 'warning' 'Battery' ("Battery holds only {0}% of its original charge" -f $health) '' 'Plan a battery replacement' }
  [pscustomobject]@{ present = $true; chargePercent = $b.EstimatedChargeRemaining; healthPercent = $health }
}


# ---------------------------------------------------------------- extra audit checks
function Test-Extras {
  $score = 100
  $out = [ordered]@{}
  # restore points
  $rp = @(Get-ComputerRestorePoint)
  $out.restorePoints = $rp.Count
  if (-not $rp.Count) { Add-Finding 'warning' 'Safety' 'There is no restore point' 'A bad driver or update cannot be rolled back easily' 'Run Backup before changing anything'; $score -= 12 }
  else { $newest = ($rp | Sort-Object CreationTime -Descending | Select-Object -First 1); $out.newestRestorePoint = [string]$newest.Description }
  # activation
  $lic = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationId='55c92734-d682-4d71-983e-d6ec3f16059f' and PartialProductKey is not null" | Select-Object -First 1
  if ($lic) { $out.activated = ($lic.LicenseStatus -eq 1); if ($lic.LicenseStatus -ne 1) { Add-Finding 'info' 'Safety' 'Windows is not activated' '' 'Activation is the owner decision; Xroga does not change keys'; $score -= 3 } }
  # SMB1
  $smb = Get-WindowsOptionalFeature -Online -FeatureName SMB1Protocol
  if ($smb -and $smb.State -eq 'Enabled') { Add-Finding 'warning' 'Security' 'SMB1 is enabled' 'An old, unsafe file sharing protocol' 'Turn it off'; $score -= 8 }
  # temp and cache size
  $tempBytes = 0
  foreach ($p in $env:TEMP, "$env:SystemRoot\Temp", "$env:SystemRoot\SoftwareDistribution\Download") { if (Test-Path $p) { $tempBytes += (Get-ChildItem $p -Recurse -File -Force | Measure-Object Length -Sum).Sum } }
  $out.tempAndCacheMB = [math]::Round($tempBytes / 1MB)
  if ($tempBytes -gt 5GB) { Add-Finding 'info' 'Storage' ("{0} GB of temporary files" -f [math]::Round($tempBytes / 1GB, 1)) '' 'Run Repair -Step temp-cleanup (keeps personal files)'; $score -= 4 }
  # thermal
  $tz = @(Get-CimInstance -Namespace 'root\wmi' -ClassName MSAcpi_ThermalZoneTemperature | ForEach-Object { [math]::Round($_.CurrentTemperature / 10 - 273.15) })
  if ($tz.Count) { $out.thermalC = ($tz | Measure-Object -Maximum).Maximum; if ($out.thermalC -ge 90) { Add-Finding 'error' 'CPU' ("Thermal zone at {0} C" -f $out.thermalC) '' 'Clean vents, check fan and thermal paste'; $score -= 15 } }
  # power plan
  $out.powerPlan = ((powercfg /getactivescheme) -join ' ') -replace '^.*\((.*)\).*$', '$1'
  # pending file rename operations
  $pfr = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager').PendingFileRenameOperations
  if ($pfr) { $out.pendingFileRename = $true }
  # BitLocker, only if admin
  if ($isAdmin) { $bl = @(Get-BitLockerVolume); if ($bl) { $out.bitLockerVolumes = @($bl | ForEach-Object { '{0} {1}' -f $_.MountPoint, $_.ProtectionStatus }) } }
  # Persistence review: non-Microsoft services in odd places and scheduled tasks that run from user folders
  $odd = @(Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' -and $_.TaskPath -notmatch '\\Microsoft\\' } | ForEach-Object {
      $a = $_.Actions | Select-Object -First 1
      $exe = [string]$a.Execute
      if ($exe -match '(?i)\\AppData\\|\\Temp\\|\\Users\\Public\\|powershell|wscript|cscript|mshta') { '{0} -> {1}' -f $_.TaskName, $exe }
    })
  if ($odd.Count) { Add-Finding 'info' 'Security' ("{0} scheduled task(s) run scripts or programs from user folders" -f $odd.Count) (($odd | Select-Object -First 4) -join ' | ') 'Check that each one is known; most are updaters'; $score -= 3 }
  $out.suspiciousTasks = @($odd | Select-Object -First 10)
  # 1 ms sleep jitter
  $lat = New-Object System.Collections.Generic.List[double]
  $sw = [Diagnostics.Stopwatch]::new()
  for ($i = 0; $i -lt 200; $i++) { $sw.Restart(); [Threading.Thread]::Sleep(1); $lat.Add($sw.Elapsed.TotalMilliseconds) }
  $sorted = @($lat | Sort-Object)
  $worst = [math]::Round($sorted[-1], 1); $p99 = [math]::Round($sorted[[int]($sorted.Count * 0.99) - 1], 1)
  $out.sleepJitterMs = [pscustomobject]@{ p99 = $p99; worst = $worst }
  if ($worst -gt 40) { Add-Finding 'warning' 'CPU' ("The processor stalled for {0} ms during a timing test" -f $worst) 'A driver or background load blocks the system now and then' 'Check DPC time and recently updated drivers'; $score -= 10 }
  Set-Score 'Safety' $score
  [pscustomobject]$out
}

# ---------------------------------------------------------------- driver tools
function Run-Hardware {
  Line 'Xroga PC Doctor: devices and hardware ids (read-only) ...'
  $bad = @(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -and [int]$_.ConfigManagerErrorCode -ne 0 })
  Line ("{0} device(s) with a problem" -f $bad.Count)
  foreach ($d in $bad) {
    $ids = @($d.HardwareID | Select-Object -First 3) -join ' ; '
    Line ("- {0} | code {1} | class {2} | hardware ids: {3}" -f $d.Name, $d.ConfigManagerErrorCode, $d.PNPClass, $ids)
    Line ("  device id: {0}" -f $d.PNPDeviceID)
  }
  Line ''
  Line 'Main hardware (graphics, network, audio, storage, bluetooth):'
  Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -in 'DISPLAY', 'NET', 'MEDIA', 'SCSIADAPTER', 'HDC', 'BLUETOOTH', 'USB', 'BIOS', 'FIRMWARE' -and $_.DeviceName -and $_.DriverProviderName -and $_.DriverProviderName -ne 'Microsoft' -and $_.Manufacturer -notmatch '^\(Standard' } | Sort-Object DeviceClass, DeviceName, DriverVersion -Unique | Select-Object -First 60 | ForEach-Object {
    Line ("{0} | {1} | {2} {3} | {4:yyyy-MM-dd} | {5}" -f $_.DeviceClass, $_.DeviceName, $_.DriverProviderName, $_.DriverVersion, $_.DriverDate, $_.InfName)
  }
}

function Find-CatalogDriver {
  param([string]$Query)
  $url = 'https://www.catalog.update.microsoft.com/Search.aspx?q=' + [uri]::EscapeDataString($Query)
  $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 40
  $rows = [regex]::Matches($r.Content, '<tr id="([0-9a-f\-]{36})_R\d+"[^>]*>(.*?)</tr>', 'Singleline')
  $items = @()
  foreach ($m in $rows) {
    $cells = [regex]::Matches($m.Groups[2].Value, '<td[^>]*>(.*?)</td>', 'Singleline') | ForEach-Object { ($_.Groups[1].Value -replace '<[^>]+>', ' ' -replace '\s+', ' ').Trim() }
    if ($cells.Count -ge 8) { $items += [pscustomobject]@{ updateId = $m.Groups[1].Value; title = $cells[1]; products = $cells[2]; classification = $cells[3]; date = $cells[4]; version = $cells[5]; size = $cells[6] } }
  }
  return $items
}
function Get-CatalogUrls($updateId) {
  $body = @{ updateIDs = ('[{"size":0,"languages":"","uidInfo":"' + $updateId + '","updateID":"' + $updateId + '"}]') }
  $r = Invoke-WebRequest -Uri 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx' -Method Post -Body $body -UseBasicParsing -TimeoutSec 40
  return @([regex]::Matches($r.Content, "downloadInformation\[\d+\]\.files\[\d+\]\.url = '([^']+)'") | ForEach-Object { $_.Groups[1].Value })
}
# The catalog lists every version ever published, so a result can be older than what is already installed.
function Test-CatalogOlder([string]$date, $installed) {
  $when = [datetime]::MinValue
  if (-not $installed -or -not [datetime]::TryParse($date, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$when)) { return $false }
  return $when -lt ([datetime]$installed).Date.AddDays(-7)
}
function Get-InstallVerdict([int]$code) {
  if ($code -eq 3010 -or $code -eq 1641) { return 'Installed. Windows needs a restart to finish.' }
  if ($code -eq 259) { return 'Nothing changed: no device needs this package, or a newer driver is already installed.' }
  if ($code -eq 0) { return 'Installed.' }
  return 'Windows reported a problem. Roll back with the restore point if a device stopped working.'
}
function Run-FindDriver {
  if (-not $HardwareId) { Line 'FindDriver needs -HardwareId, for example PCI\VEN_8086&DEV_51F0 (see Mode Hardware).'; exit 2 }
  Line ("Searching the Microsoft Update Catalog for {0} ..." -f $HardwareId)
  $items = @(Find-CatalogDriver -Query $HardwareId)
  if (-not $items.Count) { Line 'The catalog has no driver for that id. Next: the maker support page for this exact model, found with the web.'; return }
  $have = Get-CimInstance Win32_PnPSignedDriver | Where-Object { "$($_.HardWareID)".StartsWith($HardwareId, [StringComparison]::OrdinalIgnoreCase) -or "$($_.DeviceID)".StartsWith($HardwareId, [StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1
  if ($have) { Line ("Installed now: {0} {1} {2} ({3:yyyy-MM-dd})" -f $have.DeviceName, $have.DriverProviderName, $have.DriverVersion, $have.DriverDate) }
  foreach ($i in ($items | Select-Object -First 8)) {
    $older = if (Test-CatalogOlder $i.date $have.DriverDate) { ' | OLDER than the installed one' } else { '' }
    Line ("- {0} | {1} | {2} | {3} | {4} | id {5}{6}" -f $i.title, $i.classification, $i.version, $i.date, $i.size, $i.updateId, $older)
  }
  Line 'Download one with Mode GetDriver -UpdateId <id> (saved under Downloads, never installed automatically).'
}
function Run-GetDriver {
  if (-not $UpdateId) { Line 'GetDriver needs -UpdateId from FindDriver.'; exit 2 }
  $dest = if ($Folder) { $Folder } else { Join-Path ([Environment]::GetFolderPath('UserProfile')) "Downloads\Xroga-Drivers\$UpdateId" }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $urls = @(Get-CatalogUrls $UpdateId)
  if (-not $urls.Count) { Line 'The catalog gave no download link.'; exit 4 }
  foreach ($u in $urls) {
    $file = Join-Path $dest ([IO.Path]::GetFileName(([uri]$u).AbsolutePath))
    Invoke-WebRequest -Uri $u -OutFile $file -UseBasicParsing -TimeoutSec 600
    $sig = Get-AuthenticodeSignature $file
    Line ("Downloaded {0} ({1} MB), signature: {2} {3}" -f $file, [math]::Round((Get-Item $file).Length / 1MB, 1), $sig.Status, $sig.SignerCertificate.Subject)
    if ($file -like '*.cab') { $x = Join-Path $dest 'extracted'; New-Item -ItemType Directory -Force -Path $x | Out-Null; & (Join-Path $env:SystemRoot 'System32\expand.exe') $file -F:* $x | Out-Null; Line ("Extracted to {0}" -f $x) }
  }
  Line 'Review the signature lines, run Backup, then Mode InstallInf -Folder <extracted folder>.'
}
function Run-InstallInf {
  Need-Admin
  if (-not $Folder -or -not (Test-Path $Folder)) { Line 'InstallInf needs -Folder with the driver files (.inf and .cat).'; exit 2 }
  $infs = @(Get-ChildItem $Folder -Recurse -Filter *.inf)
  if (-not $infs.Count) { Line 'No .inf file found in that folder.'; exit 2 }
  $cats = @(Get-ChildItem $Folder -Recurse -Filter *.cat)
  $unsigned = @($cats | Where-Object { (Get-AuthenticodeSignature $_.FullName).Status -ne 'Valid' })
  if (-not $cats.Count -or $unsigned.Count) { Line ("REFUSED: {0} catalog file(s) without a valid Microsoft or maker signature. Unsigned drivers are not installed." -f ($unsigned.Count + [int](-not $cats.Count))); exit 5 }
  Line ("{0} driver package(s), signatures valid. Installing ..." -f $infs.Count)
  $o = & pnputil.exe /add-driver (Join-Path $Folder '*.inf') /subdirs /install 2>&1
  $o | ForEach-Object { Line $_ }
  $code = $LASTEXITCODE
  & pnputil.exe /scan-devices | Out-Null
  Line (Get-InstallVerdict $code)
  Line ("pnputil exit code {0}. Run Audit to confirm the device problem is gone." -f $code)
}
function Run-RemoveOld {
  Need-Admin
  $pk = @(Get-WindowsDriver -Online -All)
  if (-not $pk.Count) { Line 'The driver store could not be read.'; exit 4 }
  $dest = if ($Folder) { $Folder } else { Join-Path $desktop "Xroga-Old-Driver-Backup-$stamp" }
  $groups = $pk | Group-Object { '{0}|{1}|{2}' -f ([IO.Path]::GetFileName($_.OriginalFileName)).ToLower(), $_.ProviderName, $_.ClassName }
  $victims = @()
  # A driver Windows needs to start is never a cleanup candidate (the rule Driver Store Explorer uses).
  foreach ($g in $groups) { if ($g.Count -ge 2 -and -not @($g.Group | Where-Object BootCritical).Count) { $o = @($g.Group | Sort-Object { [version]($_.Version -replace '[^0-9.]', '') } -Descending); $victims += @($o | Select-Object -Skip 1) } }
  if (-not $victims.Count) { Line 'No superseded packages. Nothing removed.'; return }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $removed = 0
  foreach ($v in $victims) {
    $d = Join-Path $dest $v.Driver; New-Item -ItemType Directory -Force -Path $d | Out-Null
    & pnputil.exe /export-driver $v.Driver $d | Out-Null
    if (-not (Get-ChildItem $d -Filter *.inf)) { Line ("Skipped {0}: backup failed." -f $v.Driver); continue }
    $res = (& pnputil.exe /delete-driver $v.Driver 2>&1) -join ' '
    if ($res -match 'successfully|deleted') { $removed++; Line ("Removed {0} {1} {2} (backup kept)" -f $v.Driver, $v.ProviderName, $v.Version) } else { Line ("Kept {0}: Windows says it is in use." -f $v.Driver) }
  }
  Line ("{0} superseded package(s) removed, backups in {1}. Packages in use are never forced out." -f $removed, $dest)
}
function Run-History {
  Line 'Xroga PC Doctor: update and driver history (read-only) ...'
  $s = New-Object -ComObject Microsoft.Update.Session
  $h = $s.CreateUpdateSearcher().QueryHistory(0, 40)
  for ($i = 0; $i -lt $h.Count; $i++) { $e = $h.Item($i); Line ("{0:yyyy-MM-dd} | result {1} | {2}" -f $e.Date, $e.ResultCode, $e.Title) }
}
function Run-OtherUpdates {
  Need-Admin
  $session = New-Object -ComObject Microsoft.Update.Session
  $r = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
  Line ("{0} Windows update(s) available" -f $r.Updates.Count)
  if (-not $r.Updates.Count) { return }
  $coll = New-Object -ComObject Microsoft.Update.UpdateColl
  for ($i = 0; $i -lt $r.Updates.Count; $i++) { $u = $r.Updates.Item($i); if ($u.Title -like $TitleLike -and -not $u.InstallationBehavior.CanRequestUserInput) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$coll.Add($u); Line ("- {0}" -f $u.Title) } }
  if (-not $coll.Count) { Line 'Nothing matched.'; return }
  $dl = $session.CreateUpdateDownloader(); $dl.Updates = $coll; [void]$dl.Download()
  $ins = $session.CreateUpdateInstaller(); $ins.Updates = $coll; $res = $ins.Install()
  Line ("Install result code {0} (2 = succeeded). Restart needed: {1}" -f $res.ResultCode, $res.RebootRequired)
}
function Write-HtmlReport($report, $path) {
  $rows = ($report.findings | ForEach-Object { '<tr class="{0}"><td>{0}</td><td>{1}</td><td>{2}</td><td>{3}</td><td>{4}</td></tr>' -f $_.severity, $_.area, [Net.WebUtility]::HtmlEncode($_.title), [Net.WebUtility]::HtmlEncode($_.detail), [Net.WebUtility]::HtmlEncode($_.fix) }) -join "`n"
  $areas = ($report.score.byArea.GetEnumerator() | Sort-Object Name | ForEach-Object { '<div class="a"><b>{0}</b><span>{1}</span></div>' -f $_.Name, $_.Value }) -join ''
  $html = '<!doctype html><meta charset="utf-8"><title>Xroga PC Health Report</title><style>body{font:15px Segoe UI,sans-serif;background:#05070d;color:#e8eefc;margin:32px}h1{color:#6aa3ff}.big{font-size:56px;color:#6aa3ff}.a{display:inline-block;margin:6px;padding:10px 16px;border:1px solid #2b4a8a;border-radius:10px}.a span{margin-left:10px;color:#6aa3ff}table{border-collapse:collapse;width:100%;margin-top:20px}td{border-bottom:1px solid #1b2a4a;padding:8px;vertical-align:top}.critical td:first-child,.error td:first-child{color:#ff6b5a}.warning td:first-child{color:#f5b82e}.info td:first-child{color:#7db2ff}</style><h1>Xroga PC Health Report</h1><div class="big">' + $report.score.overall + '/100</div><div>' + $areas + '</div><p>' + [Net.WebUtility]::HtmlEncode(('{0} {1} | {2} | {3}' -f $report.machine.maker, $report.machine.model, $report.machine.windows, $report.generated)) + '</p><table><tr><td>Level</td><td>Area</td><td>Finding</td><td>Detail</td><td>Next step</td></tr>' + $rows + '</table>'
  Set-Content -LiteralPath $path -Value $html -Encoding UTF8
}


# ---------------------------------------------------------------- virus and suspicion hunting (read-only)
$script:badTokens = '(?i)(-enc(odedcommand)?\s|frombase64string|downloadstring|downloadfile|invoke-expression|\biex\b|mshta|regsvr32.*(/i:|scrobj)|bitsadmin.*/transfer|certutil.*-urlcache|rundll32.*javascript|wscript.*\.(js|vbs)|cscript.*\.(js|vbs)|-w(indowstyle)?\s+hidden.*(http|iex))'
$script:userPaths = '(?i)\\(appdata|temp|downloads|users\\public|programdata)\\'
$script:systemExpect = @{
  'csrss.exe' = '\windows\system32\csrss.exe'; 'smss.exe' = '\windows\system32\smss.exe'; 'services.exe' = '\windows\system32\services.exe'
  'wininit.exe' = '\windows\system32\wininit.exe'; 'winlogon.exe' = '\windows\system32\winlogon.exe'; 'lsass.exe' = '\windows\system32\lsass.exe'
  'svchost.exe' = '\windows\system32\svchost.exe'; 'taskhostw.exe' = '\windows\system32\taskhostw.exe'; 'explorer.exe' = '\windows\explorer.exe'
  'dwm.exe' = '\windows\system32\dwm.exe'; 'spoolsv.exe' = '\windows\system32\spoolsv.exe'; 'conhost.exe' = '\windows\system32\conhost.exe'
}
$script:systemParent = @{ 'svchost.exe' = 'services.exe'; 'services.exe' = 'wininit.exe'; 'lsass.exe' = 'wininit.exe'; 'winlogon.exe' = 'smss.exe'; 'taskhostw.exe' = 'svchost.exe' }

function Get-ExePath([string]$command) {
  if (-not $command) { return $null }
  $c = [Environment]::ExpandEnvironmentVariables($command.Trim())
  if ($c -match '^"([^"]+)"') { return $Matches[1] }
  if ($c -match '^(\S+?\.(exe|bat|cmd|ps1|vbs|js|dll|lnk|scr|com))(\s|$)') { return $Matches[1] }
  return $c.Split(' ')[0]
}

# Xroga's own connection helper is recognised only by its exact start command run by the real Windows PowerShell,
# never by a piece of text, so a program cannot hide by copying a URL into its command line.
function Test-XrogaHelper($p) {
  if (([string]$p.Name) -ne 'powershell.exe') { return $false }
  if (([string]$p.ExecutablePath) -ine (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe')) { return $false }
  return ([string]$p.CommandLine) -match '^("[^"]*\\)?powershell\.exe"?\s+-NoProfile\s+-ExecutionPolicy\s+RemoteSigned\s+-File\s+"?[A-Za-z]:\\Users\\[^\\"]+\\AppData\\Local\\Xroga\\connect\.ps1"?\s*$'
}

function Run-Threats {
  Line 'Xroga PC Doctor: threat and persistence hunt (read-only, nothing is changed) ...'
  $hits = New-Object System.Collections.ArrayList
  function Hit($sev, $area, $title, $detail, $path) { [void]$hits.Add([pscustomobject]@{ severity = $sev; area = $area; title = $title; detail = $detail; path = $path }) }

  # 1. what Defender already knows
  $mp = Get-MpComputerStatus
  if ($mp) {
    if (-not $mp.RealTimeProtectionEnabled) { Hit 'error' 'Defender' 'Real-time protection is OFF' 'Malware often turns it off' $null }
    if ($mp.IsTamperProtected -eq $false) { Hit 'info' 'Defender' 'Tamper protection is off' 'Programs can change Defender settings' $null }
    if ($mp.AntivirusSignatureLastUpdated -and $mp.AntivirusSignatureLastUpdated -lt (Get-Date).AddDays(-7)) { Hit 'warning' 'Defender' 'Definitions are older than 7 days' '' $null }
  }
  $pref = Get-MpPreference
  if ($pref) {
    $ex = @($pref.ExclusionPath) + @($pref.ExclusionProcess) + @($pref.ExclusionExtension) | Where-Object { $_ -and $_ -notmatch 'Must be an administrator' }
    if ($ex.Count) { Hit 'warning' 'Defender' ("{0} Defender exclusion(s)" -f $ex.Count) (($ex | Select-Object -First 6) -join ' ; ') $null }
    if ($pref.DisableRealtimeMonitoring) { Hit 'error' 'Defender' 'Real-time monitoring is disabled by setting' '' $null }
  }
  $pol = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender'
  if ($pol -and $pol.DisableAntiSpyware -eq 1) { Hit 'error' 'Defender' 'Defender is disabled by a policy value' 'DisableAntiSpyware=1' $null }
  foreach ($t in @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -gt (Get-Date).AddDays(-30) })) {
    $info = Get-MpThreat -ThreatID $t.ThreatID
    Hit 'error' 'Defender' ("Detected: {0}" -f $info.ThreatName) ("{0:yyyy-MM-dd HH:mm} status {1}" -f $t.InitialDetectionTime, $t.ThreatStatusID) (($t.Resources | Select-Object -First 1) -replace '^(file|amsi|containerfile):_?', '')
  }

  # 2. running programs
  $procs = @(Get-CimInstance Win32_Process)
  $byId = @{}; foreach ($p in $procs) { $byId[[int]$p.ProcessId] = $p }
  foreach ($p in $procs) {
    $name = ([string]$p.Name).ToLower(); $exe = [string]$p.ExecutablePath
    if ($script:systemExpect.ContainsKey($name) -and $exe -and -not $exe.ToLower().EndsWith($script:systemExpect[$name])) {
      if (-not ($name -eq 'svchost.exe' -and $exe.ToLower().EndsWith('\syswow64\svchost.exe'))) { Hit 'critical' 'Processes' ("{0} is running from the wrong place" -f $name) $exe $exe }
    }
    if ($script:systemParent.ContainsKey($name)) {
      $par = $byId[[int]$p.ParentProcessId]
      if ($par -and ([string]$par.Name).ToLower() -ne $script:systemParent[$name]) { Hit 'warning' 'Processes' ("{0} has an unexpected parent ({1})" -f $name, $par.Name) $exe $exe }
    }
    if ($p.CommandLine -and $p.CommandLine -match $script:badTokens -and -not (Test-XrogaHelper $p)) { Hit 'warning' 'Processes' ("{0} runs a command that looks like an attack pattern" -f $p.Name) ($p.CommandLine.Substring(0, [math]::Min(220, $p.CommandLine.Length))) $exe }
  }
  $seen = @{}; $unsignedRun = @()
  foreach ($p in $procs) {
    $exe = [string]$p.ExecutablePath
    if (-not $exe -or $seen.ContainsKey($exe.ToLower()) -or $exe -notmatch $script:userPaths) { continue }
    $seen[$exe.ToLower()] = $true
    $sig = Get-AuthenticodeSignature -LiteralPath $exe
    if ($sig.Status -eq 'NotSigned') { $unsignedRun += $exe }
    elseif ($sig.Status -notin 'Valid') { Hit 'warning' 'Processes' ("Program with a broken signature: {0}" -f $p.Name) ("{0} {1}" -f $sig.Status, $exe) $exe }
  }

  if ($unsignedRun.Count) { Hit 'info' 'Processes' ("{0} unsigned program(s) running from user folders" -f $unsignedRun.Count) (($unsignedRun | Select-Object -First 6 | ForEach-Object { Split-Path $_ -Leaf }) -join ', ') $null }

  # 3. network
  $own = @{}; foreach ($p in $procs) { $own[[int]$p.ProcessId] = $p }
  foreach ($c in @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalAddress -notin '127.0.0.1', '::1' })) {
    $p = $own[[int]$c.OwningProcess]
    if ($p -and [string]$p.ExecutablePath -match $script:userPaths) { Hit 'warning' 'Network' ("{0} listens for connections from the network on port {1}" -f $p.Name, $c.LocalPort) $p.ExecutablePath $p.ExecutablePath }
  }
  $rdp = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server').fDenyTSConnections
  if ($rdp -eq 0) { Hit 'info' 'Network' 'Remote Desktop is on' '' $null }
  $dns = @(Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object { $_.ServerAddresses } | ForEach-Object { $_.ServerAddresses } | Sort-Object -Unique)
  $okDns = '^(1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4|9\.9\.9\.9|208\.67\.22[02]\.22[02]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.|fe80)'
  $oddDns = @($dns | Where-Object { $_ -notmatch $okDns })
  if ($oddDns.Count) { Hit 'info' 'Network' 'Unusual DNS server in use' ($oddDns -join ', ') $null }
  $proxy = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings')
  if ($proxy.ProxyEnable -eq 1) { Hit 'warning' 'Network' 'A browser proxy is set' ([string]$proxy.ProxyServer) $null }
  if ($proxy.AutoConfigURL) { Hit 'warning' 'Network' 'An automatic proxy script is set' ([string]$proxy.AutoConfigURL) $null }
  $hosts = @(Get-Content "$env:SystemRoot\System32\drivers\etc\hosts" | Where-Object { $_ -match '^\s*[0-9a-fA-F:.]+\s+\S+' -and $_ -notmatch '^\s*#' -and $_ -notmatch 'localhost' })
  $secHosts = @($hosts | Where-Object { $_ -match '(?i)(microsoft|windowsupdate|defender|kaspersky|avast|avg|eset|norton|mcafee|malwarebytes|bitdefender)' })
  if ($secHosts.Count) { Hit 'critical' 'Network' 'The hosts file blocks or redirects security or update sites' (($secHosts | Select-Object -First 3) -join ' | ') $null }

  # 4. startup and persistence
  $runKeys = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Policies\Explorer\Run'
  foreach ($k in $runKeys) {
    $v = Get-ItemProperty $k
    if (-not $v) { continue }
    foreach ($prop in $v.PSObject.Properties) {
      if ($prop.Name -match '^PS') { continue }
      $cmd = [string]$prop.Value; $exe = Get-ExePath $cmd
      if ($cmd -match $script:badTokens) { Hit 'error' 'Startup' ("Startup entry {0} runs an attack-looking command" -f $prop.Name) $cmd $exe }
      elseif ($exe -and $exe -match $script:userPaths -and -not (Test-Path -LiteralPath $exe)) { Hit 'info' 'Startup' ("Startup entry {0} points to a missing file" -f $prop.Name) $cmd $exe }
      elseif ($exe -and $exe -match '(?i)\\(temp|downloads|users\\public)\\') { Hit 'warning' 'Startup' ("Startup entry {0} starts from Temp or Downloads" -f $prop.Name) $cmd $exe }
    }
  }
  $wl = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
  if ($wl) {
    if ($wl.Shell -and $wl.Shell -ne 'explorer.exe') { Hit 'critical' 'Startup' 'Winlogon Shell is not explorer.exe' ([string]$wl.Shell) (Get-ExePath $wl.Shell) }
    if ($wl.Userinit -and $wl.Userinit.TrimEnd(',') -notmatch '(?i)^c:\\windows\\system32\\userinit\.exe$') { Hit 'critical' 'Startup' 'Winlogon Userinit was changed' ([string]$wl.Userinit) $null }
  }
  $appInit = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows').AppInit_DLLs
  if ($appInit) { Hit 'error' 'Startup' 'AppInit_DLLs is set (loads a DLL into programs)' ([string]$appInit) (Get-ExePath $appInit) }
  foreach ($k in @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options')) { $d = (Get-ItemProperty $k.PSPath).Debugger; if ($d) { Hit 'error' 'Startup' ("A debugger replaces {0}" -f $k.PSChildName) ([string]$d) (Get-ExePath $d) } }
  foreach ($f in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup')) {
    if ($f -and (Test-Path $f)) { foreach ($i in @(Get-ChildItem $f -File)) { if ($i.Extension -in '.bat', '.cmd', '.ps1', '.vbs', '.js', '.scr', '.exe') { Hit 'warning' 'Startup' ("Script or program in the Startup folder: {0}" -f $i.Name) $i.FullName $i.FullName } } }
  }
  foreach ($t in @(Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' -and $_.TaskPath -notmatch '^\\Microsoft\\' })) {
    foreach ($a in @($t.Actions)) {
      $line = ('{0} {1}' -f $a.Execute, $a.Arguments); $exe = Get-ExePath ([string]$a.Execute)
      if ($line -match $script:badTokens) { Hit 'error' 'Tasks' ("Scheduled task {0} runs an attack-looking command" -f $t.TaskName) $line $exe }
      elseif ($exe -and $exe -match '(?i)\\(temp|downloads|users\\public)\\') { Hit 'warning' 'Tasks' ("Scheduled task {0} runs from Temp or Downloads" -f $t.TaskName) $line $exe }
    }
  }
  foreach ($s in @(Get-CimInstance Win32_Service | Where-Object { $_.State -eq 'Running' -and $_.PathName })) {
    $exe = Get-ExePath $s.PathName
    if ($s.PathName -match $script:badTokens) { Hit 'error' 'Services' ("Service {0} runs an attack-looking command" -f $s.Name) $s.PathName $exe }
    elseif ($exe -and $exe -match '(?i)\\(temp|downloads|users\\public)\\') { Hit 'warning' 'Services' ("Service {0} runs from Temp or Downloads" -f $s.Name) $s.PathName $exe }
  }
  foreach ($w in @(Get-CimInstance -Namespace 'root\subscription' -ClassName __EventConsumer | Where-Object { $_.Name -notin 'SCM Event Log Consumer' })) { Hit 'warning' 'Startup' ("WMI event consumer {0}" -f $w.Name) 'WMI subscriptions can restart malware silently' $null }
  foreach ($pf in "$env:USERPROFILE\Documents\WindowsPowerShell\profile.ps1", "$env:USERPROFILE\Documents\PowerShell\profile.ps1", "$env:SystemRoot\System32\WindowsPowerShell\v1.0\profile.ps1") {
    if ((Test-Path $pf) -and ((Get-Content -Raw $pf) -match $script:badTokens)) { Hit 'error' 'Startup' 'A PowerShell profile contains an attack-looking command' $pf $pf }
  }

  # 5. browsers
  foreach ($k in 'HKLM:\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist', 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist', 'HKCU:\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist', 'HKCU:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist') {
    if (Test-Path $k) { Hit 'warning' 'Browser' 'A browser extension is force-installed by policy' $k $null }
  }
  foreach ($k in 'HKLM:\SOFTWARE\Policies\Google\Chrome', 'HKLM:\SOFTWARE\Policies\Microsoft\Edge') {
    $v = Get-ItemProperty $k
    if ($v -and ($v.HomepageLocation -or $v.RestoreOnStartupURLs -or $v.DefaultSearchProviderSearchURL)) { Hit 'warning' 'Browser' 'Browser home page or search is forced by policy' $k $null }
  }

  # 6. accounts and sharing
  $admins = @(Get-LocalGroupMember -Group 'Administrators' | Where-Object { $_.ObjectClass -eq 'User' } | ForEach-Object { $_.Name })
  if ($admins.Count -gt 3) { Hit 'info' 'Accounts' ("{0} accounts are administrators" -f $admins.Count) ($admins -join ', ') $null }
  $shares = @(Get-SmbShare | Where-Object { $_.Name -notmatch '^[A-Z]\$$|^ADMIN\$$|^IPC\$$' })
  if ($shares.Count) { Hit 'info' 'Accounts' ("{0} network share(s) are open" -f $shares.Count) (($shares | ForEach-Object { '{0} -> {1}' -f $_.Name, $_.Path }) -join ' ; ') $null }

  $rank = @{ critical = 0; error = 1; warning = 2; info = 3 }
  $sorted = @($hits | Sort-Object { $rank[$_.severity] })
  $level = if (@($sorted | Where-Object { $_.severity -in 'critical', 'error' }).Count) { 'HIGH' } elseif (@($sorted | Where-Object { $_.severity -eq 'warning' }).Count) { 'MEDIUM' } else { 'LOW' }
  Line ''
  Line ("Suspicion level: {0}  ({1} finding(s))" -f $level, $sorted.Count)
  foreach ($h in $sorted) {
    Line ("[{0}] {1}: {2}" -f $h.severity.ToUpper(), $h.area, $h.title)
    if ($h.detail) { Line ("      {0}" -f $h.detail) }
    if ($h.path) { Line ("      file: {0}" -f $h.path) }
  }
  Line ''
  Line 'Nothing was removed. A finding is a lead, not proof: check the file (Mode ScanPath -Path <file>), and only then Mode Quarantine -Path <file>, which moves it aside, switches off what starts it and can be undone with Mode RestoreQuarantine.'
}

function Run-ScanPath {
  Need-Admin
  $p = if ($Path) { $Path } else { $env:USERPROFILE }
  if (-not (Test-Path -LiteralPath $p)) { Line ('Path not found: ' + $p); exit 2 }
  Line ("Scanning {0} with Windows Defender (authoritative engine) ..." -f $p)
  $before = @(Get-MpThreatDetection).Count
  Start-MpScan -ScanType CustomScan -ScanPath $p
  $new = @(Get-MpThreatDetection | Sort-Object InitialDetectionTime -Descending | Select-Object -First ([math]::Max(0, @(Get-MpThreatDetection).Count - $before)))
  if (-not $new.Count) { Line 'Defender found no new threat in that path.' } else { foreach ($t in $new) { Line ("FOUND: {0} {1}" -f (Get-MpThreat -ThreatID $t.ThreatID).ThreatName, (($t.Resources | Select-Object -First 1) -replace '^file:_', '')) } }
  $clam = Get-Command clamscan.exe
  if ($clam) { Line 'ClamAV second opinion:'; & $clam.Source --recursive --infected --no-summary "$p" 2>&1 | Select-Object -First 40 | ForEach-Object { Line $_ } } else { Line 'ClamAV is not installed, so only Defender was used. A second engine is optional.' }
}

# A quarantine record says where an administrator should move a file and what should start it again, so an administrator
# only believes records in a folder that nothing without administrator rights can write to. Without those rights the
# records are kept in the person's own folder, where restoring can do no more than they could do themselves.
$adminStore = Join-Path $env:ProgramData 'Xroga\Quarantine'
$userStore = Join-Path $env:LOCALAPPDATA 'Xroga\Quarantine'
function Test-Locked([string]$dir) {
  $trusted = 'S-1-5-32-544', 'S-1-5-18'
  $item = Get-Item -LiteralPath $dir -Force
  if (-not $item -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
  $acl = Get-Acl -LiteralPath $dir
  if (-not $acl -or $trusted -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) { return $false }
  $write = [Security.AccessControl.FileSystemRights]'WriteData, AppendData, DeleteSubdirectoriesAndFiles, Delete, ChangePermissions, TakeOwnership'
  -not ($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { $_.AccessControlType -eq 'Allow' -and $trusted -notcontains $_.IdentityReference.Value -and ($_.FileSystemRights -band $write) })
}
function Get-Store {
  if (-not $isAdmin) { New-Item -ItemType Directory -Force -Path $userStore | Out-Null; return $userStore }
  # A folder someone else could have filled is put aside, never trusted.
  if ((Test-Path -LiteralPath $adminStore) -and -not (Test-Locked $adminStore)) { Rename-Item -LiteralPath $adminStore -NewName "Quarantine.untrusted-$stamp" }
  if (-not (Test-Path -LiteralPath $adminStore)) {
    New-Item -ItemType Directory -Force -Path $adminStore | Out-Null
    & icacls.exe $adminStore /setowner '*S-1-5-32-544' | Out-Null
    & icacls.exe $adminStore /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
  }
  if (-not (Test-Locked $adminStore)) { Line 'The quarantine folder could not be protected, so nothing was moved.'; exit 6 }
  $adminStore
}
function Run-Quarantine {
  if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { Line 'Quarantine needs -Path of an existing file.'; exit 2 }
  $full = (Resolve-Path -LiteralPath $Path).Path
  if ($full -match '(?i)^c:\\windows\\') { Line 'REFUSED: files inside C:\Windows are never moved by this tool. Use sfc and DISM instead.'; exit 5 }
  if ($full -match '(?i)\\xroga\\connect|\\Xroga\\') { Line 'REFUSED: that path belongs to Xroga itself.'; exit 5 }
  $qdir = Get-Store
  $hash = (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash
  $actions = New-Object System.Collections.ArrayList
  # 1 stop what is running from this file
  foreach ($pr in @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath -ieq $full })) { Stop-Process -Id $pr.ProcessId -Force; [void]$actions.Add("stopped process $($pr.ProcessId)") }
  # 2 switch off what starts it (reversible)
  foreach ($k in 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run') {
    $v = Get-ItemProperty $k
    if (-not $v) { continue }
    foreach ($prop in $v.PSObject.Properties) {
      if ($prop.Name -match '^PS') { continue }
      if ((Get-ExePath ([string]$prop.Value)) -ieq $full) {
        if ($k -like 'HKLM*' -and -not $isAdmin) { [void]$actions.Add("could NOT remove $k\$($prop.Name): needs admin"); continue }
        [void]$actions.Add([pscustomobject]@{ type = 'run'; key = $k; name = $prop.Name; value = [string]$prop.Value })
        Remove-ItemProperty -Path $k -Name $prop.Name
      }
    }
  }
  foreach ($t in @(Get-ScheduledTask | Where-Object { $_.State -ne 'Disabled' })) {
    foreach ($a in @($t.Actions)) { if ((Get-ExePath ([string]$a.Execute)) -ieq $full) { try { Disable-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -ErrorAction Stop | Out-Null; [void]$actions.Add([pscustomobject]@{ type = 'task'; name = $t.TaskName; path = $t.TaskPath }) } catch { [void]$actions.Add("could NOT disable task $($t.TaskName): needs admin") } } }
  }
  foreach ($s in @(Get-CimInstance Win32_Service | Where-Object { $_.PathName })) {
    if ((Get-ExePath $s.PathName) -ieq $full) { try { Stop-Service -Name $s.Name -Force -ErrorAction Stop; Set-Service -Name $s.Name -StartupType Disabled -ErrorAction Stop; [void]$actions.Add([pscustomobject]@{ type = 'service'; name = $s.Name; mode = $s.StartMode }) } catch { [void]$actions.Add("could NOT disable service $($s.Name): needs admin") } }
  }
  foreach ($f in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup')) {
    if ($f -and (Test-Path $f)) { foreach ($i in @(Get-ChildItem $f -File)) { if ($i.FullName -ieq $full) { [void]$actions.Add("file is in a Startup folder (it is moved below)") } } }
  }
  # 3 move the file aside under a name that cannot run
  $target = Join-Path $qdir ("{0}.xrq" -f $hash.Substring(0, 16))
  Move-Item -LiteralPath $full -Destination $target -Force
  $meta = [pscustomobject]@{ originalPath = $full; sha256 = $hash; movedAt = (Get-Date).ToString('o'); stored = $target; actions = @($actions) }
  ($meta | ConvertTo-Json -Depth 5) | Set-Content -LiteralPath ($target + '.json') -Encoding UTF8
  Line ("Quarantined: {0}" -f $full)
  Line ("Stored as {0} (SHA256 {1}). Nothing was deleted." -f $target, $hash)
  foreach ($a in $actions) { Line ("  - {0}" -f $(if ($a -is [string]) { $a } else { '{0} {1}' -f $a.type, $a.name })) }
  Line ("Undo with: Mode RestoreQuarantine -Path {0}" -f $target)
}
function Run-RestoreQuarantine {
  if (-not $Path -or -not (Test-Path -LiteralPath ($Path + '.json'))) { Line 'RestoreQuarantine needs -Path of the stored .xrq file.'; exit 2 }
  if ($isAdmin) {
    $folder = Split-Path -Parent ([IO.Path]::GetFullPath($Path))
    if ($folder -ne $adminStore -or -not (Test-Locked $adminStore)) { Line 'REFUSED: this record could have been edited without administrator rights. Run RestoreQuarantine again without them (admin false).'; exit 5 }
  }
  $m = Get-Content -Raw -LiteralPath ($Path + '.json') | ConvertFrom-Json
  # The record is an editable file and this may run as administrator, so it is held to what Quarantine itself may touch.
  $back = [IO.Path]::GetFullPath([string]$m.originalPath)
  if ($back -match '(?i)^[a-z]:\\windows\\') { Line 'REFUSED: the record points into the Windows folder, which quarantine never takes from.'; exit 5 }
  $runKeys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'
  New-Item -ItemType Directory -Force -Path (Split-Path $back) | Out-Null
  Move-Item -LiteralPath $Path -Destination $back -Force
  foreach ($a in @($m.actions)) {
    if ($a.type -eq 'run' -and $runKeys -contains $a.key) { Set-ItemProperty -Path $a.key -Name $a.name -Value $a.value }
    elseif ($a.type -eq 'task') { Enable-ScheduledTask -TaskName $a.name -TaskPath $a.path | Out-Null }
    elseif ($a.type -eq 'service') { Set-Service -Name $a.name -StartupType $a.mode }
  }
  Remove-Item -LiteralPath ($Path + '.json') -Force
  Line ("Restored to {0}. Startup entries, tasks and services were put back." -f $m.originalPath)
}
function Run-BlockNet {
  Need-Admin
  if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { Line 'BlockNet needs -Path of the program.'; exit 2 }
  $n = Split-Path $Path -Leaf
  New-NetFirewallRule -DisplayName "Xroga block $n" -Direction Outbound -Action Block -Program $Path | Out-Null
  New-NetFirewallRule -DisplayName "Xroga block $n" -Direction Inbound -Action Block -Program $Path | Out-Null
  Line ("{0} can no longer use the network. Undo: Remove-NetFirewallRule -DisplayName 'Xroga block {0}'" -f $n)
}

# ---------------------------------------------------------------- slow computer
function Run-Slow {
  Line 'Xroga PC Doctor: why is this PC slow? (read-only) ...'
  $causes = New-Object System.Collections.ArrayList
  function Cause($sev, $title, $detail, $fix) { [void]$causes.Add([pscustomobject]@{ severity = $sev; title = $title; detail = $detail; fix = $fix }) }
  $cores = [int](Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors
  $a = @{}; Get-Process | ForEach-Object { $a[$_.Id] = $_ }
  $cpu1 = @{}; foreach ($p in $a.Values) { if ($p.CPU -ne $null) { $cpu1[$p.Id] = $p.CPU } }
  $disk = Get-Counter '\PhysicalDisk(_Total)\% Disk Time', '\PhysicalDisk(_Total)\Avg. Disk Queue Length', '\Processor Information(_Total)\% Processor Performance' -SampleInterval 1 -MaxSamples 4 -ErrorAction SilentlyContinue
  $b = Get-Process
  $busy = @($b | Where-Object { $cpu1.ContainsKey($_.Id) -and $_.CPU -ne $null } | ForEach-Object { [pscustomobject]@{ name = $_.ProcessName; id = $_.Id; cpu = [math]::Round(($_.CPU - $cpu1[$_.Id]) / 4 / $cores * 100, 1); memMB = [math]::Round($_.WorkingSet64 / 1MB) } } | Sort-Object cpu -Descending | Select-Object -First 5)
  $totalCpu = [math]::Round(($busy | Measure-Object cpu -Sum).Sum, 1)
  $avg = @{}
  foreach ($n in 'Disk Time', 'Queue Length', 'Processor Performance') { $vals = $disk.CounterSamples | Where-Object { $_.Path -like "*$n*" } | ForEach-Object { $_.CookedValue }; $avg[$n] = if ($vals) { [math]::Round(($vals | Measure-Object -Average).Average, 1) } else { $null } }
  Line ("Busiest now: " + (($busy | ForEach-Object { '{0} {1}% CPU {2} MB' -f $_.name, $_.cpu, $_.memMB }) -join ' | '))
  $known = @{ 'MsMpEng' = 'Windows Defender is scanning; it ends by itself, let it finish'; 'TiWorker' = 'Windows is installing updates; wait or finish the restart'; 'TrustedInstaller' = 'Windows is installing updates'; 'SearchIndexer' = 'Windows is indexing files; it settles on its own'; 'OneDrive' = 'OneDrive is syncing a lot of files'; 'MicrosoftEdgeUpdate' = 'Edge is updating'; 'CompatTelRunner' = 'Windows telemetry check'; 'WmiPrvSE' = 'A program is hammering WMI queries'; 'svchost' = 'a Windows service; find which with tasklist /svc' }
  foreach ($x in $busy) { if ($x.cpu -ge 25) { $why = if ($known.ContainsKey($x.name)) { $known[$x.name] } else { 'this program is using a large part of the processor' }; Cause 'warning' ("{0} uses {1}% of the processor" -f $x.name, $x.cpu) $why ("If it is not needed, close it (endprocess id {0}); if it never settles, check it with Mode Threats" -f $x.id) } }
  $mem = Get-CimInstance Win32_OperatingSystem
  $usedPct = [math]::Round(100 * ($mem.TotalVisibleMemorySize - $mem.FreePhysicalMemory) / $mem.TotalVisibleMemorySize, 1)
  $topMem = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 3 | ForEach-Object { '{0} {1} MB' -f $_.ProcessName, [math]::Round($_.WorkingSet64 / 1MB) })
  if ($usedPct -ge 85) { Cause 'error' ("Memory is {0}% full" -f $usedPct) ("Biggest: " + ($topMem -join ', ')) 'Close those programs or restart; very full memory makes everything crawl' }
  if ($avg['Disk Time'] -ge 85) { Cause 'error' ("The disk is busy {0}% of the time" -f $avg['Disk Time']) 'Programs wait for the disk. On a hard drive this is the classic cause of a slow PC' 'Pause OneDrive/updates, check Mode Audit storage health, and an SSD fixes it for good' }
  if ($avg['Processor Performance'] -ne $null -and $avg['Processor Performance'] -lt 45 -and $totalCpu -gt 30) { Cause 'warning' ("The processor runs at {0}% of its speed while busy" -f $avg['Processor Performance']) 'It is throttled by heat or by the power plan' 'Clean vents, plug in the charger, use the Balanced power plan (Repair -Step power-balanced)' }
  $plan = (powercfg /getactivescheme) -join ' '
  if ($plan -match '(?i)power saver') { Cause 'warning' 'The Power saver plan is on' $plan 'Repair -Step power-balanced' }
  $c = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$env:SystemDrive'"
  $freePct = [math]::Round(100 * $c.FreeSpace / $c.Size, 1)
  if ($freePct -lt 10) { Cause 'error' ("The system drive has only {0}% free" -f $freePct) 'Windows needs room for updates, the page file and temporary files' 'Mode Clean (preview first), then Mode Clean -Apply' }
  $startup = @(Get-CimInstance Win32_StartupCommand)
  if ($startup.Count -gt 12) { Cause 'warning' ("{0} programs start with Windows" -f $startup.Count) (($startup | Select-Object -First 8 | ForEach-Object { $_.Name }) -join ', ') 'Mode StartupOff -DeviceId <name> switches one off and can be undone with StartupOn' }
  $up = ((Get-Date) - $mem.LastBootUpTime).TotalDays
  if ($up -gt 10) { Cause 'info' ("The PC has not restarted for {0} days" -f [math]::Round($up)) 'Memory leaks and half-finished updates pile up' 'Restart when the person agrees' }
  $mp = Get-MpComputerStatus
  if ($mp -and ($mp.QuickScanOverdue -or $mp.FullScanOverdue)) { Cause 'info' 'Defender scans are overdue' '' 'Repair -Step defender-quick' }
  $pending = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
  if ($pending) { Cause 'warning' 'Windows is waiting for a restart to finish updates' '' 'Restart' }
  $tempBytes = 0; foreach ($p in $env:TEMP, "$env:SystemRoot\Temp") { if (Test-Path $p) { $tempBytes += (Get-ChildItem $p -Recurse -File -Force | Measure-Object Length -Sum).Sum } }
  if ($tempBytes -gt 3GB) { Cause 'info' ("{0} GB of temporary files" -f [math]::Round($tempBytes / 1GB, 1)) '' 'Mode Clean' }
  $susp = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -match $script:badTokens -and -not (Test-XrogaHelper $_) })
  if ($susp.Count) { Cause 'error' 'Programs are running commands that look like an attack' (($susp | Select-Object -First 2 | ForEach-Object { $_.Name }) -join ', ') 'Run Mode Threats now; a slow PC with this pattern can be a virus (miner or botnet)' }
  Line ''
  if (-not $causes.Count) { Line 'No single cause stands out. The PC may just be old: check Mode Audit for storage and memory.' }
  $rank = @{ error = 0; warning = 1; info = 2 }
  foreach ($x in ($causes | Sort-Object { $rank[$_.severity] })) { Line ("[{0}] {1}" -f $x.severity.ToUpper(), $x.title); if ($x.detail) { Line ("      {0}" -f $x.detail) }; Line ("      fix: {0}" -f $x.fix) }
}

# ---------------------------------------------------------------- safe cleanup with preview
function Get-CleanTargets {
  $t = New-Object System.Collections.ArrayList
  function T($cat, $path, $needsAdmin) { if ($path -and (Test-Path -Path $path)) { [void]$t.Add([pscustomobject]@{ category = $cat; path = $path; admin = $needsAdmin }) } }
  T 'Temporary files (yours)' $env:TEMP $false
  T 'Temporary files (Windows)' "$env:SystemRoot\Temp" $true
  T 'Windows Update downloads' "$env:SystemRoot\SoftwareDistribution\Download" $true
  T 'Delivery Optimization cache' "$env:SystemRoot\ServiceProfiles\NetworkService\AppData\Local\Microsoft\Windows\DeliveryOptimization\Cache" $true
  T 'Error reports' "$env:ProgramData\Microsoft\Windows\WER\ReportArchive" $true
  T 'Error reports' "$env:ProgramData\Microsoft\Windows\WER\ReportQueue" $true
  T 'Crash dumps (yours)' "$env:LOCALAPPDATA\CrashDumps" $false
  T 'Thumbnail cache' "$env:LOCALAPPDATA\Microsoft\Windows\Explorer\thumbcache_*.db" $false
  foreach ($b in @(@('Edge', "$env:LOCALAPPDATA\Microsoft\Edge\User Data"), @('Chrome', "$env:LOCALAPPDATA\Google\Chrome\User Data"), @('Brave', "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data"))) {
    if (Test-Path $b[1]) { foreach ($prof in @(Get-ChildItem $b[1] -Directory | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' })) { foreach ($sub in 'Cache', 'Code Cache', 'GPUCache', 'Service Worker\CacheStorage') { T ("$($b[0]) cache (logins, history and bookmarks are kept)") (Join-Path $prof.FullName $sub) $false } } }
  }
  foreach ($ff in @(Get-ChildItem "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles" -Directory)) { T 'Firefox cache (logins, history and bookmarks are kept)' (Join-Path $ff.FullName 'cache2') $false }
  if ($Dev) { T 'npm cache' "$env:LOCALAPPDATA\npm-cache" $false; T 'pip cache' "$env:LOCALAPPDATA\pip\Cache" $false; T 'NuGet web cache' "$env:LOCALAPPDATA\NuGet\v3-cache" $false }
  return $t
}
function Run-Clean {
  Line ('Xroga PC Doctor: cleanup {0}' -f $(if ($Apply) { '(DELETING the listed caches)' } else { '(preview only; add -Apply to delete)' }))
  $targets = @(Get-CleanTargets)
  $roots = "$env:TEMP", "$env:SystemRoot\Temp", "$env:SystemRoot\SoftwareDistribution\Download", "$env:SystemRoot\ServiceProfiles", "$env:ProgramData\Microsoft\Windows\WER", "$env:LOCALAPPDATA"
  $totalBytes = 0; $freed = 0; $skipped = @(); $sums = @{}
  $drive = Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))
  $freeBefore = $drive.Free
  foreach ($x in $targets) {
    if ($x.admin -and -not $isAdmin) { $skipped += $x.category; continue }
    $items = @(Get-ChildItem -Path $x.path -Force)
    # Temporary folders are shared with running programs (and with Xroga's own work): only files untouched for 2 days go, like Windows Disk Cleanup.
    $aged = $x.category -like 'Temporary*'
    $files = @(Get-ChildItem -Path $x.path -Recurse -File -Force | Where-Object { -not $aged -or $_.LastWriteTime -lt (Get-Date).AddDays(-2) })
    $bytes = ($files | Measure-Object Length -Sum).Sum
    if (-not $bytes) { continue }
    $totalBytes += $bytes
    $sums[$x.category] = [double]$sums[$x.category] + $bytes
    if ($Apply) {
      $inside = $false; foreach ($r in $roots) { if (([IO.Path]::GetFullPath($(if ($x.path -match '\*') { Split-Path $x.path } else { $x.path }))).StartsWith([IO.Path]::GetFullPath($r), 'OrdinalIgnoreCase')) { $inside = $true } }
      if (-not $inside) { Line '      skipped: outside the allowed cache folders'; continue }
      if ($aged) { foreach ($f in $files) { Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue } }
      else { foreach ($i in $items) { Remove-Item -LiteralPath $i.FullName -Recurse -Force -ErrorAction SilentlyContinue } }
    }
  }
  foreach ($k in ($sums.Keys | Sort-Object { -$sums[$_] })) { Line ("{0,8:N0} MB  {1}" -f ($sums[$k] / 1MB), $k) }
  Line ''
  if ($Apply) { $freeAfter = (Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))).Free; Line ("Freed about {0} MB (files in use were left alone). Documents, photos, downloads, the Recycle Bin, passwords, cookies and browsing history were not touched." -f [math]::Round(($freeAfter - $freeBefore) / 1MB)) }
  else { Line ("About {0} MB can be cleared. Nothing was deleted. Personal files, downloads, the Recycle Bin, passwords, cookies and history are never in this list." -f [math]::Round($totalBytes / 1MB)) }
  if ($skipped.Count) { Line ("Needs administrator rights, skipped: " + (($skipped | Select-Object -Unique) -join ', ')) }
}
function Set-StartupState([bool]$on) {
  if (-not $DeviceId) { Line 'This needs -DeviceId <startup entry name> as shown by Mode Slow or Mode Threats.'; exit 2 }
  $done = $false
  foreach ($pair in @(@('HKCU:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', $false), @('HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', $true))) {
    if ($null -ne (Get-ItemProperty $pair[0]).$DeviceId) {
      if ($pair[2] -and -not $isAdmin) { Line 'That entry is for all users and needs administrator rights.'; exit 3 }
      if (-not (Test-Path $pair[1])) { New-Item -Path $pair[1] -Force | Out-Null }
      $bytes = if ($on) { [byte[]](2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) } else { [byte[]](3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) }
      Set-ItemProperty -Path $pair[1] -Name $DeviceId -Value $bytes -Type Binary
      Line ("Startup entry {0} is now {1}. Nothing was deleted." -f $DeviceId, $(if ($on) { 'ON' } else { 'OFF' })); $done = $true
    }
  }
  if (-not $done) { Line ("No startup entry named {0} in the Run keys." -f $DeviceId) }
}

# ---------------------------------------------------------------- modes
function Run-Audit {
  Line ('Xroga PC Doctor: auditing this PC (read-only{0}) ...' -f $(if ($Quick) { ', quick' } else { '' }))
  $report = [ordered]@{ generated = (Get-Date).ToString('o'); machine = Get-Machine }
  $report.drivers = Test-Drivers
  $report.storage = Test-Storage
  $report.memory = Test-Memory
  if (-not $Quick) { $report.cpu = Test-Latency }
  if (-not $Quick) { $report.stability = Test-Stability }
  if (-not $Quick) { $report.boot = Test-Boot }
  $report.services = Test-Services
  $report.security = Test-Security
  $report.updates = Test-Update
  $report.network = Test-Network
  $report.battery = Test-Battery
  if (-not $Quick) { $report.extras = Test-Extras }
  $weights = @{ Drivers = 0.13; Storage = 0.15; Memory = 0.1; CPU = 0.1; Stability = 0.16; Boot = 0.06; Services = 0.07; Security = 0.1; Updates = 0.06; Network = 0.07; Safety = 0.05 }
  $sum = 0; $w = 0
  foreach ($k in $weights.Keys) { if ($scores.ContainsKey($k)) { $sum += $scores[$k] * $weights[$k]; $w += $weights[$k] } }
  $overall = if ($w) { [math]::Round($sum / $w) } else { 0 }
  $sorted = @($findings | Sort-Object { $rank[$_.severity] })
  $report.score = [pscustomobject]@{ overall = $overall; byArea = $scores }
  $report.findings = $sorted
  $report.needsAdminForMore = if ($isAdmin) { $null } else { 'Run again as administrator to read BitLocker, optional features and the full driver store.' }
  $file = Join-Path $env:TEMP "xroga-pcdoctor-$stamp.json"
  ($report | ConvertTo-Json -Depth 7) | Set-Content -LiteralPath $file -Encoding UTF8
  Line ''
  Line ("PC health score: {0}/100   ({1})" -f $overall, (($scores.GetEnumerator() | Sort-Object Name | ForEach-Object { '{0} {1}' -f $_.Name, $_.Value }) -join ', '))
  $m = $report.machine
  Line ("{0} {1} | {2} | {3} GB RAM | up {4} days | admin: {5}" -f $m.maker, $m.model, $m.windows, $m.ramGB, $m.uptimeDays, $m.admin)
  Line ''
  if (-not $sorted.Count) { Line 'No problems found.' }
  foreach ($f in $sorted) {
    Line ("[{0}] {1}: {2}" -f $f.severity.ToUpper(), $f.area, $f.title)
    if ($f.detail) { Line ("      {0}" -f $f.detail) }
    if ($f.fix) { Line ("      next: {0}" -f $f.fix) }
  }
  $htmlFile = Join-Path $desktop "Xroga-PC-Health-Report-$stamp.html"
  Write-HtmlReport $report $htmlFile
  Line ''
  Line ("Full report: {0}" -f $file)
  Line ("Readable report: {0}" -f $htmlFile)
}

function Run-Backup {
  Line 'Xroga PC Doctor: backing up before any change ...'
  Need-Admin
  $dest = if ($Folder) { $Folder } else { Join-Path $desktop "Xroga-Driver-Backup-$stamp" }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $freq = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
  $had = (Get-ItemProperty $freq).SystemRestorePointCreationFrequency
  $restore = 'not created'
  try {
    Enable-ComputerRestore -Drive "$env:SystemDrive\" -ErrorAction Stop
    Set-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency -Value 0 -Type DWord
    Checkpoint-Computer -Description "Xroga before changes $stamp" -RestorePointType MODIFY_SETTINGS -ErrorAction Stop
    $restore = 'created'
  } catch { $restore = 'NOT created: ' + $_.Exception.Message }
  finally { if ($had -eq $null) { Remove-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency } else { Set-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency -Value $had } }
  Line ("Restore point: {0}" -f $restore)
  $null = & pnputil.exe /export-driver * $dest 2>&1
  $infs = @(Get-ChildItem $dest -Recurse -Filter *.inf)
  $bytes = (Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum
  Line ("Drivers exported: {0} packages, {1} MB, in {2}" -f $infs.Count, [math]::Round($bytes / 1MB, 1), $dest)
  if (-not $infs.Count) { Line 'WARNING: nothing was exported, so there is no driver backup yet.'; exit 4 }
  Line 'Backup verified.'
}

function Get-DriverUpdates {
  $session = New-Object -ComObject Microsoft.Update.Session
  $searcher = $session.CreateUpdateSearcher()
  $result = $searcher.Search("IsInstalled=0 and IsHidden=0 and Type='Driver'")
  $list = @()
  for ($i = 0; $i -lt $result.Updates.Count; $i++) { $list += $result.Updates.Item($i) }
  return @{ session = $session; updates = $list }
}
function Run-Updates {
  Line 'Xroga PC Doctor: asking Windows Update for drivers for this PC ...'
  $found = Get-DriverUpdates
  if (-not $found.updates.Count) { Line 'Windows Update offers no driver updates for this PC.'; return }
  foreach ($u in $found.updates) {
    $cats = ($u.Categories | ForEach-Object { $_.Name }) -join '/'
    $mb = [math]::Round($u.MaxDownloadSize / 1MB, 1)
    Line ("- {0} | {1} MB | {2} | restart: {3}" -f $u.Title, $mb, $cats, $u.RebootRequired)
  }
  Line ("{0} driver update(s) available. Back up first (Mode Backup), then Mode Install." -f $found.updates.Count)
}
function Run-Install {
  Need-Admin
  Line 'Xroga PC Doctor: installing driver updates from Windows Update ...'
  $found = Get-DriverUpdates
  $pick = @($found.updates | Where-Object { $_.Title -like $TitleLike })
  if (-not $pick.Count) { Line 'Nothing matched, nothing installed.'; return }
  $coll = New-Object -ComObject Microsoft.Update.UpdateColl
  foreach ($u in $pick) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$coll.Add($u) }
  $dl = $found.session.CreateUpdateDownloader(); $dl.Updates = $coll; $dr = $dl.Download()
  Line ("Download result code: {0}" -f $dr.ResultCode)
  $inst = $found.session.CreateUpdateInstaller(); $inst.Updates = $coll; $ir = $inst.Install()
  for ($i = 0; $i -lt $coll.Count; $i++) { Line ("- {0}: result {1}" -f $coll.Item($i).Title, $ir.GetUpdateResult($i).ResultCode) }
  Line ("Install result code: {0} (2 = succeeded). Restart needed: {1}" -f $ir.ResultCode, $ir.RebootRequired)
}

function Run-OldDrivers {
  Line 'Xroga PC Doctor: looking for superseded driver packages (read-only) ...'
  if (-not $isAdmin) { Line 'NOTE: without administrator rights the driver store cannot be read in full.' }
  $pk = @(Get-WindowsDriver -Online -All)
  if (-not $pk.Count) { Line 'The driver store could not be read. Run this again with administrator rights (admin true).'; return }
  $inUse = @{}
  foreach ($d in @(Get-CimInstance Win32_PnPSignedDriver)) { if ($d.InfName) { $inUse[$d.InfName.ToLower()] = $true } }
  $groups = $pk | Group-Object { '{0}|{1}|{2}' -f ([IO.Path]::GetFileName($_.OriginalFileName)).ToLower(), $_.ProviderName, $_.ClassName }
  $count = 0
  foreach ($g in $groups) {
    if ($g.Count -lt 2) { continue }
    $ordered = @($g.Group | Sort-Object { [version]($_.Version -replace '[^0-9.]', '') } -Descending)
    $keep = $ordered[0]
    foreach ($old in ($ordered | Select-Object -Skip 1)) {
      $count++
      Line ("{0} | {1} | {2} {3} ({4:yyyy-MM-dd}) is older than {5} {6} | in use: {7}" -f $old.Driver, $old.ClassName, $old.ProviderName, $old.Version, $old.Date, $keep.Driver, $keep.Version, [bool]$inUse[$old.Driver.ToLower()])
    }
  }
  if (-not $count) { Line 'No superseded packages found.' } else { Line ("{0} superseded package(s). Nothing was removed; remove only with the person approval and only after a driver backup." -f $count) }
}

function Run-Repair {
  Need-Admin
  switch ($Step) {
    'dism-check' { & DISM /Online /Cleanup-Image /CheckHealth }
    'dism-scan' { & DISM /Online /Cleanup-Image /ScanHealth }
    'dism-restore' { & DISM /Online /Cleanup-Image /RestoreHealth }
    'sfc' { & sfc.exe /scannow }
    'chkdsk-scan' { & chkdsk.exe "$env:SystemDrive" /scan }
    'wu-reset' {
      $services = 'wuauserv', 'CryptSvc', 'BITS', 'msiserver'
      $services | ForEach-Object { Stop-Service $_ -Force }
      foreach ($p in "$env:SystemRoot\SoftwareDistribution", "$env:SystemRoot\System32\catroot2") {
        if (Test-Path $p) { Rename-Item $p ("{0}.old{1}" -f (Split-Path $p -Leaf), $stamp) -ErrorAction SilentlyContinue }
      }
      $services | ForEach-Object { Start-Service $_ }
      Line 'Windows Update components reset (old folders kept with an .old name).'
    }
    'net-reset' {
      & ipconfig.exe /flushdns; & netsh.exe winsock reset; & netsh.exe int ip reset; & ipconfig.exe /release; & ipconfig.exe /renew
      Line 'Network stack reset. A restart finishes the Winsock and IP reset.'
    }
    'spooler-clear' {
      Stop-Service Spooler -Force
      Get-ChildItem "$env:SystemRoot\System32\spool\PRINTERS" -File | Remove-Item -Force
      Start-Service Spooler
      Line 'Print queue cleared and the Spooler restarted.'
    }
    'time-resync' { Start-Service W32Time; & w32tm.exe /resync /force }
    'rescan-devices' { & pnputil.exe /scan-devices }
    'restore-point' {
      $freq = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
      $had = (Get-ItemProperty $freq).SystemRestorePointCreationFrequency
      try { Enable-ComputerRestore -Drive "$env:SystemDrive\"; Set-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency -Value 0 -Type DWord; Checkpoint-Computer -Description "Xroga $stamp" -RestorePointType MODIFY_SETTINGS -ErrorAction Stop; Line 'Restore point created.' }
      catch { Line ('Restore point NOT created: ' + $_.Exception.Message) }
      finally { if ($had -eq $null) { Remove-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency } else { Set-ItemProperty -Path $freq -Name SystemRestorePointCreationFrequency -Value $had } }
    }
    'component-cleanup' { & DISM /Online /Cleanup-Image /StartComponentCleanup }
    'temp-cleanup' {
      # Same categories Disk Cleanup offers, minus the Recycle Bin and Previous Windows installations (those hold personal and rollback data).
      $keys = 'Active Setup Temp Folders', 'Downloaded Program Files', 'Internet Cache Files', 'Old ChkDsk Files', 'Setup Log Files', 'Temporary Files', 'Temporary Setup Files', 'Thumbnail Cache', 'Update Cleanup', 'Windows Error Reporting Files', 'Delivery Optimization Files'
      $base = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\VolumeCaches'
      foreach ($k in $keys) { if (Test-Path "$base\$k") { New-ItemProperty -Path "$base\$k" -Name StateFlags0777 -PropertyType DWord -Value 2 -Force | Out-Null } }
      $before = (Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))).Free
      Start-Process -FilePath "$env:SystemRoot\System32\cleanmgr.exe" -ArgumentList '/sagerun:777' -Wait -WindowStyle Hidden
      $after = (Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':'))).Free
      Line ('Temporary files cleaned. Freed about {0} MB. Personal files, the Recycle Bin and Downloads were not touched.' -f [math]::Round(($after - $before) / 1MB))
    }
    'defender-update' { Update-MpSignature; Line 'Defender definitions updated.' }
    'defender-quick' { Start-MpScan -ScanType QuickScan; Line ('Quick scan done. Detections now: ' + @(Get-MpThreatDetection).Count) }
    'defender-full' { Start-MpScan -ScanType FullScan; Line ('Full scan done. Detections now: ' + @(Get-MpThreatDetection).Count) }
    'battery-report' { $f = Join-Path $desktop "Xroga-Battery-Report-$stamp.html"; & powercfg.exe /batteryreport /output $f | Out-Null; Line ('Battery report: ' + $f) }
    'enable-service' { if (-not $DeviceId) { Line 'enable-service needs -DeviceId <service name>.'; exit 2 }; Set-Service -Name $DeviceId -StartupType Automatic; Start-Service -Name $DeviceId; Line ('Service ' + $DeviceId + ' set to Automatic and started.') }
    'flush-dns' { & ipconfig.exe /flushdns }
    'power-balanced' { & powercfg.exe /setactive 381b4222-f694-41f0-9685-ff5bb260df2e; Line 'Balanced power plan is active.' }
    'restart-device' { if (-not $DeviceId) { Line 'restart-device needs -DeviceId.'; exit 2 }; & pnputil.exe /restart-device "$DeviceId" }
    'enable-device' { if (-not $DeviceId) { Line 'enable-device needs -DeviceId.'; exit 2 }; & pnputil.exe /enable-device "$DeviceId" }
    'disable-device' { if (-not $DeviceId) { Line 'disable-device needs -DeviceId.'; exit 2 }; & pnputil.exe /disable-device "$DeviceId"; Line 'Switched off. enable-device with the same id turns it on again.' }
    'app-updates' { if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Line 'winget is not on this computer. Install App Installer from the Microsoft Store.'; exit 2 }; & winget upgrade --accept-source-agreements --disable-interactivity }
    'update-apps' { if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Line 'winget is not on this computer.'; exit 2 }; if ($DeviceId) { & winget upgrade --id $DeviceId -e --silent --accept-source-agreements --accept-package-agreements --disable-interactivity } else { & winget upgrade --all --silent --accept-source-agreements --accept-package-agreements --disable-interactivity } }
    default { Line 'Unknown -Step. Steps: dism-check dism-scan dism-restore sfc chkdsk-scan wu-reset net-reset spooler-clear time-resync rescan-devices restart-device enable-device disable-device app-updates update-apps restore-point component-cleanup temp-cleanup defender-update defender-quick defender-full battery-report enable-service flush-dns power-balanced'; exit 2 }
  }
  Line ("Step {0} finished with exit code {1}." -f $Step, $LASTEXITCODE)
}

# ---------------------------------------------------------------- tuning, with every old value kept
# Only ordinary Windows settings, each written down before it changes so TuneUndo can put it back. Nothing here turns off
# Defender, the firewall, Windows Update or a service. Registry values as documented by Sophia Script and WinUtil (both MIT).
$changeDir = Join-Path $env:USERPROFILE 'Documents\Xroga\Changes'
$cv = 'HKCU:\Software\Microsoft\Windows\CurrentVersion'
function Tweak($id, $what, $path, $name, $value, $kind = 'DWord') { [pscustomobject]@{ id = $id; what = $what; path = $path; name = $name; value = $value; kind = $kind } }
function Get-Tweaks($names) {
  $all = @{
    calm = @(
      (Tweak 'silent-apps' 'Windows stops installing suggested apps by itself' "$cv\ContentDeliveryManager" 'SilentInstalledAppsEnabled' 0),
      (Tweak 'start-suggestions' 'No suggestions in Start' "$cv\ContentDeliveryManager" 'SystemPaneSuggestionsEnabled' 0),
      (Tweak 'settings-tips' 'No tips and offers in Settings' "$cv\ContentDeliveryManager" 'SubscribedContent-338393Enabled' 0),
      (Tweak 'advertising-id' 'Advertising ID off' "$cv\AdvertisingInfo" 'Enabled' 0),
      (Tweak 'file-extensions' 'File extensions shown, so a program cannot pose as a document' "$cv\Explorer\Advanced" 'HideFileExt' 0),
      (Tweak 'end-task' 'End task in the taskbar menu' "$cv\Explorer\Advanced\TaskbarDeveloperSettings" 'TaskbarEndTask' 1))
    light = @(
      (Tweak 'menu-delay' 'Menus open sooner' 'HKCU:\Control Panel\Desktop' 'MenuShowDelay' '100' 'String'),
      (Tweak 'window-animation' 'No minimise animation' 'HKCU:\Control Panel\Desktop\WindowMetrics' 'MinAnimate' '0' 'String'),
      (Tweak 'taskbar-animation' 'No taskbar animations' "$cv\Explorer\Advanced" 'TaskbarAnimations' 0),
      (Tweak 'transparency' 'No see-through effects' "$cv\Themes\Personalize" 'EnableTransparency' 0))
    quiet = @(
      (Tweak 'background-apps' 'Store apps stop running in the background' "$cv\BackgroundAccessApplications" 'GlobalUserDisabled' 1),
      (Tweak 'game-capture' 'Background game recording off' "$cv\GameDVR" 'AppCaptureEnabled' 0))
    game = @(
      (Tweak 'game-mode' 'Game Mode on' 'HKCU:\Software\Microsoft\GameBar' 'AutoGameModeEnabled' 1),
      (Tweak 'game-capture' 'Background game recording off' "$cv\GameDVR" 'AppCaptureEnabled' 0),
      (Tweak 'gpu-scheduling' 'Hardware GPU scheduling on (needs a restart)' 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' 'HwSchMode' 2))
    dev = @(
      (Tweak 'long-paths' 'Long file paths allowed' 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' 'LongPathsEnabled' 1),
      (Tweak 'hidden-files' 'Hidden files shown' "$cv\Explorer\Advanced" 'Hidden' 1))
  }
  @($names | ForEach-Object { $all[$_] })
}
$profiles = @{
  balanced = @{ sets = @('calm'); plan = '' }
  performance = @{ sets = @('calm', 'light', 'quiet'); plan = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c' }
  gaming = @{ sets = @('calm', 'game'); plan = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c' }
  developer = @{ sets = @('calm', 'dev'); plan = '' }
  lowspec = @{ sets = @('calm', 'light', 'quiet'); plan = '' }
  battery = @{ sets = @('calm', 'light', 'quiet'); plan = '381b4222-f694-41f0-9685-ff5bb260df2e' }
}
function Get-ActivePlan { if ((& powercfg.exe /getactivescheme) -match '([0-9a-f]{8}-[0-9a-f-]{27})') { $matches[1] } }
function Read-Value($path, $name) {
  $key = Get-Item -LiteralPath $path
  if ($key -and ($key.GetValueNames() -contains $name)) { return @{ existed = $true; value = $key.GetValue($name); kind = [string]$key.GetValueKind($name) } }
  @{ existed = $false }
}

function Run-Tune {
  if (-not $Profile -or -not $profiles[$Profile]) { Line ('Give -Profile: ' + (($profiles.Keys | Sort-Object) -join ', ') + '. balanced is the safe default; performance trades looks and battery for speed.'); exit 2 }
  $chosen = $profiles[$Profile]
  $done = @(); $skipped = @()
  foreach ($t in Get-Tweaks $chosen.sets) {
    $before = Read-Value $t.path $t.name
    if ($before.existed -and "$($before.value)" -eq "$($t.value)") { continue }
    if (-not $Apply) { Line ("WOULD {0}: {1}" -f $t.id, $t.what); continue }
    if ($t.path -like 'HKLM:*' -and -not $isAdmin) { $skipped += $t.id; continue }
    if (-not (Test-Path -LiteralPath $t.path)) { New-Item -Path $t.path -Force | Out-Null }
    New-ItemProperty -LiteralPath $t.path -Name $t.name -Value $t.value -PropertyType $t.kind -Force | Out-Null
    if ("$((Read-Value $t.path $t.name).value)" -ne "$($t.value)") { $skipped += $t.id; continue }
    $done += [pscustomobject]@{ id = $t.id; what = $t.what; path = $t.path; name = $t.name; existed = $before.existed; value = $before.value; kind = $before.kind }
    Line ("CHANGED {0}: {1}" -f $t.id, $t.what)
  }
  $oldPlan = ''
  if ($chosen.plan) {
    $now = Get-ActivePlan
    if ($now -ne $chosen.plan) {
      if (-not $Apply) { Line 'WOULD change the power plan.' }
      else {
        & powercfg.exe /setactive $chosen.plan 2>$null
        if ((Get-ActivePlan) -eq $chosen.plan) { $oldPlan = $now; Line 'CHANGED power plan.' } else { Line 'This computer does not offer that power plan, so it was left as it is.' }
      }
    }
  }
  if (-not $Apply) { Line 'Nothing was changed. Run again with -Apply.'; return }
  if ($done.Count -or $oldPlan) {
    New-Item -ItemType Directory -Force -Path $changeDir | Out-Null
    $record = Join-Path $changeDir "tune-$stamp.json"
    [pscustomobject]@{ profile = $Profile; when = (Get-Date -Format 's'); plan = $oldPlan; changes = $done } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $record -Encoding UTF8
    Line ("{0} change(s) made and written to {1}. -Mode TuneUndo puts them back. Some show after signing out." -f ($done.Count + [int][bool]$oldPlan), $record)
  } else { Line "Nothing to change: this computer already matches the $Profile profile." }
  if ($skipped.Count) { Line ("Not changed (administrator rights needed or refused): " + ($skipped -join ', ')) }
}

function Run-TuneUndo {
  $last = Get-ChildItem -LiteralPath $changeDir -Filter 'tune-*.json' | Sort-Object Name | Select-Object -Last 1
  if (-not $last) { Line 'No tuning record was found, so there is nothing to undo.'; return }
  $record = Get-Content -LiteralPath $last.FullName -Raw | ConvertFrom-Json
  $failed = 0
  # The record is a file anyone using this account can edit, and this may run as administrator: it only says which of
  # our own settings to put back and what they held. Where to write, and as what type, comes from the list above.
  $known = @{}
  Get-Tweaks @('calm', 'light', 'quiet', 'game', 'dev') | ForEach-Object { $known[$_.id] = $_ }
  foreach ($c in @($record.changes)) {
    $t = $known["$($c.id)"]
    if (-not $t) { Line "Skipped an entry that is not one of PC Doctor's settings."; continue }
    if ($t.path -like 'HKLM:*' -and -not $isAdmin) { $failed++; continue }
    if ($c.existed) {
      $old = if ($t.kind -eq 'DWord') { $c.value -as [int] } else { "$($c.value)" }
      if ($null -eq $old) { Line "Skipped $($t.id): the recorded value is not a number."; continue }
      New-ItemProperty -LiteralPath $t.path -Name $t.name -Value $old -PropertyType $t.kind -Force | Out-Null
    }
    else { Remove-ItemProperty -LiteralPath $t.path -Name $t.name }
    Line ("PUT BACK {0}" -f $t.id)
  }
  if ("$($record.plan)" -match '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') { & powercfg.exe /setactive "$($record.plan)"; Line 'PUT BACK power plan.' }
  if ($failed) { Line "$failed setting(s) need administrator rights to put back (admin true). The record is kept." }
  else { Rename-Item -LiteralPath $last.FullName -NewName ($last.Name + '.undone') }
}

# ---------------------------------------------------------------- is this computer finished?
function Check($good, $what, $detail) { Line ('{0} | {1} | {2}' -f $(if ($good -eq $true) { 'OK' } elseif ($good -eq $false) { 'ATTENTION' } else { 'UNKNOWN' }), $what, $detail) }
# Before a reinstall or an upgrade: what this computer can take, and what to save first. Changes nothing.
function Run-Ready {
  $cs = Get-CimInstance Win32_ComputerSystem
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $os = Get-CimInstance Win32_OperatingSystem
  Line ("COMPUTER: {0} {1} | {2} | {3} GB memory | {4}" -f $cs.Manufacturer, $cs.Model, $cpu.Name.Trim(), [math]::Round($cs.TotalPhysicalMemory / 1GB), $os.Caption)
  $system = Get-Partition -DriveLetter $env:SystemDrive[0] -ErrorAction SilentlyContinue | Get-Disk
  if ($system) { Line ("DISK: {0} | {1} GB | {2}" -f $system.FriendlyName, [math]::Round($system.Size / 1GB), $system.PartitionStyle) }
  $mark = { param($ok, $name, $detail) Line ('{0}: {1} ({2})' -f $(if ($null -eq $ok) { 'UNKNOWN' } elseif ($ok) { 'OK' } else { 'NO' }), $name, $detail) }
  $tpm = if ($isAdmin) { Get-CimInstance -Namespace 'root\cimv2\Security\MicrosoftTpm' -ClassName Win32_Tpm -ErrorAction SilentlyContinue }
  & $mark $(if (-not $isAdmin) { $null } else { [bool]($tpm -and $tpm.SpecVersion -match '^2') }) 'Windows 11 needs TPM 2.0' $(if (-not $isAdmin) { 'run as administrator to read it' } elseif ($tpm) { "version $($tpm.SpecVersion.Split(',')[0])" } else { 'none found; it may only be turned off in the firmware' })
  $boot = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction SilentlyContinue).UEFISecureBootEnabled
  & $mark $(if ($null -eq $boot) { $false } else { $true }) 'Windows 11 needs UEFI with Secure Boot available' $(if ($null -eq $boot) { 'this computer started the old BIOS way' } elseif ($boot) { 'Secure Boot on' } else { 'UEFI, Secure Boot off' })
  & $mark ($cs.TotalPhysicalMemory -ge 3.5GB) 'Windows 11 needs 4 GB memory' ("{0} GB" -f [math]::Round($cs.TotalPhysicalMemory / 1GB, 1))
  if ($system) { & $mark ($system.Size -ge 64GB) 'Windows 11 needs a 64 GB disk' ("{0} GB" -f [math]::Round($system.Size / 1GB)) }
  & $mark $null 'Processor on Microsoft''s supported list' ($cpu.Name.Trim() + ': check it on Microsoft''s list, this script cannot')
  $license = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationId='55c92734-d682-4d71-983e-d6ec3f16059f' and PartialProductKey is not null" | Select-Object -First 1
  if ($license) { Line ("LICENCE: {0} | {1} | {2}" -f $license.Name, $license.ProductKeyChannel, $(if ($license.LicenseStatus -eq 1) { 'activated' } else { 'not activated' })) }
  if ($isAdmin) {
    foreach ($v in @(Get-BitLockerVolume -ErrorAction SilentlyContinue | Where-Object ProtectionStatus -eq 'On')) { Line ("SAVE FIRST: {0} is locked with BitLocker; keep its recovery key (account.microsoft.com/devices/recoverykey or manage-bde -protectors -get {0})" -f $v.MountPoint) }
  }
  $wifi = @(netsh.exe wlan show profiles 2>$null | Select-String ':\s+(.+)$' | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() })
  if ($wifi) { Line ("SAVE FIRST: {0} saved Wi-Fi networks: netsh wlan export profile key=clear folder=<folder on another drive> (the files hold the passwords)" -f $wifi.Count) }
  Line 'SAVE FIRST: your files, this computer''s drivers (winusb.ps1 -Mode Drivers) and the app list (winget export -o apps.json).'
}

function Run-Verify {
  $os = Get-CimInstance Win32_OperatingSystem
  $cs = Get-CimInstance Win32_ComputerSystem
  Line ("{0} {1} | {2} build {3}" -f $cs.Manufacturer, $cs.Model, $os.Caption, $os.BuildNumber)
  $license = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationId='55c92734-d682-4d71-983e-d6ec3f16059f' and PartialProductKey is not null" | Select-Object -First 1
  Check $(if ($license) { $license.LicenseStatus -eq 1 }) 'Activation' $(if ($license.LicenseStatus -eq 1) { 'activated' } else { 'not activated: add a genuine key in Settings > Activation' })
  $broken = @(Get-PnpDevice -PresentOnly | Where-Object { $_.Status -ne 'OK' })
  Check ($broken.Count -eq 0) 'Drivers' $(if ($broken.Count) { ($broken | ForEach-Object { $_.FriendlyName }) -join '; ' } else { 'every device works' })
  $updates = $null
  if (-not $Quick) { try { $updates = @((New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search('IsInstalled=0 and IsHidden=0').Updates) } catch {} }
  Check $(if ($null -ne $updates) { $updates.Count -eq 0 }) 'Windows Update' $(if ($Quick) { 'not asked in a quick check' } elseif ($null -eq $updates) { 'could not be asked' } elseif ($updates.Count) { '{0} waiting: {1}' -f $updates.Count, (($updates | Select-Object -First 5 | ForEach-Object Title) -join '; ') } else { 'nothing waiting' })
  $restart = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
  Check (-not $restart) 'Restart' $(if ($restart) { 'a restart is pending' } else { 'none pending' })
  $mp = Get-MpComputerStatus
  $av = @(Get-CimInstance -Namespace 'root/SecurityCenter2' -ClassName AntiVirusProduct | ForEach-Object displayName)
  Check $(if ($mp -or $av) { [bool]($mp.RealTimeProtectionEnabled -or $av) }) 'Antivirus' $(if ($av) { $av -join ', ' } else { 'Microsoft Defender' })
  $walls = @(Get-NetFirewallProfile)
  Check $(if ($walls) { -not ($walls | Where-Object { -not $_.Enabled }) }) 'Firewall' (($walls | ForEach-Object { "$($_.Name) $(if ($_.Enabled) { 'on' } else { 'off' })" }) -join ', ')
  $disks = @(Get-PhysicalDisk | Where-Object { $_.BusType -ne 'USB' })
  Check $(if ($disks) { -not ($disks | Where-Object { $_.HealthStatus -ne 'Healthy' }) }) 'Disk health' (($disks | ForEach-Object { "$($_.FriendlyName) $($_.HealthStatus)" }) -join ', ')
  $c = Get-PSDrive -Name $env:SystemDrive.Substring(0, 1)
  Check ($c.Free -gt 20GB) 'Free space' ('{0} GB free' -f [math]::Round($c.Free / 1GB))
  $net = @(Get-NetAdapter -Physical | Where-Object Status -eq 'Up' | ForEach-Object Name)
  Check ($net.Count -gt 0) 'Network' $(if ($net) { $net -join ', ' } else { 'not connected' })
  $sound = @(Get-PnpDevice -PresentOnly -Class AudioEndpoint | Where-Object Status -eq 'OK')
  Check ($sound.Count -gt 0) 'Sound' "$($sound.Count) working audio device(s)"
  $startup = @(Get-CimInstance Win32_StartupCommand)
  Line ("INFO | Startup programs | {0}: {1}" -f $startup.Count, (($startup | Select-Object -First 10 | ForEach-Object Name) -join ', '))
  Line ("INFO | In use | {0} processes, {1} GB of {2} GB memory free" -f @(Get-Process).Count, [math]::Round($os.FreePhysicalMemory / 1MB, 1), [math]::Round($cs.TotalPhysicalMemory / 1GB, 1))
}

# ---------------------------------------------------------------- temperatures, fans and wear
# LibreHardwareMonitor (MPL-2.0) reads what Windows does not. It is fetched from its own release only with -Apply,
# and checked against the checksum GitHub recorded.
function Get-SensorLibrary {
  $tools = Join-Path $env:LOCALAPPDATA 'Xroga\Tools\LibreHardwareMonitor'
  $dll = Join-Path $tools 'LibreHardwareMonitorLib.dll'
  if (Test-Path -LiteralPath $dll) { return $dll }
  if (-not $Apply) { return }
  $asset = (Invoke-RestMethod -UseBasicParsing 'https://api.github.com/repos/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest').assets | Where-Object { $_.name -eq 'LibreHardwareMonitor.zip' }
  if (-not $asset -or $asset.digest -notmatch '^sha256:') { return }
  $zip = Join-Path $env:TEMP 'xroga-lhm.zip'
  curl.exe -sS --fail -L --proto '=https' -o $zip $asset.browser_download_url
  if ((Get-FileHash -LiteralPath $zip).Hash -ne $asset.digest.Substring(7)) { Remove-Item -LiteralPath $zip; return }
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  Expand-Archive -LiteralPath $zip -DestinationPath $tools -Force
  Remove-Item -LiteralPath $zip
  Get-ChildItem -LiteralPath $tools -Filter *.dll | Unblock-File
  if (Test-Path -LiteralPath $dll) { $dll }
}

# The drive's own health log, read straight from it through Windows. No other program, and no administrator needed.
function Get-NvmeHealth([int]$Number) {
  if (-not ('Xroga.Nvme' -as [type])) {
    Add-Type -Namespace Xroga -Name Nvme -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
public static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, System.IntPtr security, uint disposition, uint flags, System.IntPtr template);
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
public static extern bool DeviceIoControl(Microsoft.Win32.SafeHandles.SafeFileHandle device, uint code, byte[] input, int inputSize, byte[] output, int outputSize, out int returned, System.IntPtr overlapped);
'@
  }
  $handle = [Xroga.Nvme]::CreateFile("\\.\PhysicalDrive$Number", 0, 3, [IntPtr]::Zero, 3, 0, [IntPtr]::Zero)
  if ($handle.IsInvalid) { return $null }
  try {
    # StorageDeviceProtocolSpecificProperty (50): protocol NVMe (3), a log page (2), page 2 = health, 512 bytes after the 40-byte request.
    $buffer = New-Object byte[] 560
    $fields = 50, 0, 3, 2, 2, 0, 40, 512
    for ($i = 0; $i -lt $fields.Count; $i++) { [BitConverter]::GetBytes([int]$fields[$i]).CopyTo($buffer, 4 * $i) }
    $returned = 0
    if (-not [Xroga.Nvme]::DeviceIoControl($handle, 0x002D1400, $buffer, $buffer.Length, $buffer, $buffer.Length, [ref]$returned, [IntPtr]::Zero) -or $returned -lt 560) { return $null }
    $at = 48
    $count = { param($offset) [BitConverter]::ToUInt64($buffer, $at + $offset) }
    [pscustomobject]@{
      warning = [int]$buffer[$at]; celsius = [BitConverter]::ToUInt16($buffer, $at + 1) - 273
      spare = [int]$buffer[$at + 3]; spareFloor = [int]$buffer[$at + 4]; used = [int]$buffer[$at + 5]
      writtenTB = [math]::Round((& $count 48) * 512000 / 1e12, 1); hours = & $count 128
      unsafeShutdowns = & $count 144; mediaErrors = & $count 160
    }
  } finally { $handle.Dispose() }
}

function Run-Sensors {
  foreach ($z in Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation) { if ($z.Temperature -gt 274) { Line ('Thermal zone {0}: {1} C' -f $z.Name, [math]::Round($z.Temperature - 273.15)) } }
  foreach ($d in Get-PhysicalDisk | Where-Object { $_.BusType -ne 'USB' }) {
    $r = $d | Get-StorageReliabilityCounter
    Line ('Disk {0}: {1}{2}{3}{4}' -f $d.FriendlyName, $d.HealthStatus, $(if ($r.Temperature) { ", $($r.Temperature) C" }), $(if ($null -ne $r.Wear) { ", $($r.Wear)% worn" }), $(if ($r.PowerOnHours) { ", $($r.PowerOnHours) hours on" }))
  }
  foreach ($d in Get-PhysicalDisk | Where-Object { $_.BusType -eq 'NVMe' }) {
    $h = Get-NvmeHealth ([int]$d.DeviceId)
    if (-not $h) { continue }
    Line ('Drive {0} own log: {1} C, {2}% of its rated life used, spare {3}% (fails under {4}%), {5} TB written, {6} hours on, {7} sudden power cuts, {8} data errors{9}' -f $d.FriendlyName, $h.celsius, $h.used, $h.spare, $h.spareFloor, $h.writtenTB, $h.hours, $h.unsafeShutdowns, $h.mediaErrors, $(if ($h.warning) { ". THE DRIVE REPORTS A WARNING (code $($h.warning)): back up now" }))
  }
  if (Get-Command nvidia-smi.exe) { nvidia-smi.exe --query-gpu=name,temperature.gpu,fan.speed,utilization.gpu --format=csv,noheader | ForEach-Object { Line "Graphics: $_" } }
  $smart = Get-Command smartctl.exe
  if (-not $smart) { $smart = Get-Command (Join-Path $env:ProgramFiles 'smartmontools\bin\smartctl.exe') }
  if ($smart -and $isAdmin) { & $smart.Source --scan | ForEach-Object { $dev = ($_ -split ' ')[0]; Line "--- SMART $dev"; & $smart.Source -H -A $dev | Select-Object -Skip 3 } }
  # Processor temperatures and fans are read through this signed driver; without it most computers report neither.
  if ($Apply -and $isAdmin -and -not (Get-Service PawnIO) -and (Get-Command winget.exe)) {
    Line 'Installing the PawnIO sensor driver.'
    winget.exe install --id namazso.PawnIO -e --silent --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Null
  }
  $dll = Get-SensorLibrary
  if ($dll) {
    try {
      Add-Type -Path $dll -ErrorAction Stop
      $pc = New-Object LibreHardwareMonitor.Hardware.Computer
      $pc.IsCpuEnabled = $true; $pc.IsGpuEnabled = $true; $pc.IsMotherboardEnabled = $true; $pc.IsStorageEnabled = $true; $pc.IsBatteryEnabled = $true; $pc.IsControllerEnabled = $true
      $pc.Open()
      foreach ($h in $pc.Hardware) {
        $h.Update()
        foreach ($s in @($h.Sensors) + @($h.SubHardware | ForEach-Object { $_.Update(); $_.Sensors })) {
          if ("$($s.SensorType)" -in 'Temperature', 'Fan', 'Level' -and $null -ne $s.Value) { Line ('{0}: {1} {2} = {3}' -f $h.Name, $s.SensorType, $s.Name, [math]::Round($s.Value, 1)) }
        }
      }
      if ($isAdmin -and -not ($pc.Hardware | ForEach-Object { @($_.Sensors) + @($_.SubHardware.Sensors) } | Where-Object { "$($_.SensorType)" -eq 'Fan' })) { Line 'This computer does not report its fan speed to Windows programs.' }
      $pc.Close()
    } catch { Line "The sensor reader could not run: $($_.Exception.Message)" }
  } else { Line 'For processor temperatures and fan speeds add -Apply (downloads the free LibreHardwareMonitor).' }
  if (-not $isAdmin) { Line 'As administrator there is more: disk temperature and wear, SMART tables, processor sensors.' }
  if (-not ($Apply -and $isAdmin)) { Line 'For processor temperature and fan speed run this with -Apply as administrator: it adds the sensor reader and its driver.' }
}

# ---------------------------------------------------------------- keep watch
function Get-Warnings {
  foreach ($v in Get-Volume | Where-Object { $_.DriveType -eq 'Fixed' -and $_.DriveLetter -and $_.Size -gt 5GB }) { if ($v.SizeRemaining / $v.Size -lt 0.1) { "Drive $($v.DriveLetter): is almost full ($([math]::Round($v.SizeRemaining / 1GB)) GB left)." } }
  foreach ($d in Get-PhysicalDisk) { if ($d.HealthStatus -ne 'Healthy') { "Disk $($d.FriendlyName) reports $($d.HealthStatus). Back up your files." } }
  $mp = Get-MpComputerStatus
  $av = @(Get-CimInstance -Namespace 'root/SecurityCenter2' -ClassName AntiVirusProduct)
  if ($mp -and -not $mp.RealTimeProtectionEnabled -and $av.Count -le 1) { 'Virus protection is off.' }
  if (@(Get-NetFirewallProfile | Where-Object { -not $_.Enabled }).Count) { 'Part of the firewall is off.' }
  if (@(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41, 1001; ProviderName = 'Microsoft-Windows-Kernel-Power', 'Microsoft-Windows-WER-SystemErrorReporting'; StartTime = (Get-Date).AddHours(-24) }).Count) { 'The computer crashed or lost power in the last day.' }
}

function Run-Watch {
  $name = 'Xroga health watch'
  $home2 = Join-Path $env:LOCALAPPDATA 'Xroga\watch'
  if ($Off) { Unregister-ScheduledTask -TaskName $name -Confirm:$false; Line 'The health watch is off.'; return }
  if ($Apply) {
    New-Item -ItemType Directory -Force -Path $home2 | Out-Null
    $copy = Join-Path $home2 'pcdoctor.ps1'
    if ($PSCommandPath -ne $copy) { Copy-Item -LiteralPath $PSCommandPath -Destination $copy -Force }
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$copy`" -Mode Watch"
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 4)
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
    Line 'The health watch is on: every 4 hours it checks disk space, disk health, protection and crashes, and shows a notice only when something is wrong. -Off turns it off.'
  }
  $warnings = @(Get-Warnings)
  if (-not $warnings) { Line 'Nothing needs attention.'; return }
  $warnings | ForEach-Object { Line $_ }
  New-Item -ItemType Directory -Force -Path $home2 | Out-Null
  $warnings | ForEach-Object { '{0:yyyy-MM-dd HH:mm} {1}' -f (Get-Date), $_ } | Add-Content -LiteralPath (Join-Path $home2 'watch.log')
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $text = $xml.GetElementsByTagName('text')
    $null = $text.Item(0).AppendChild($xml.CreateTextNode('Xroga: your computer needs attention'))
    $null = $text.Item(1).AppendChild($xml.CreateTextNode(($warnings | Select-Object -First 2) -join ' '))
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($xml))
  } catch {}
}

switch ($Mode) {
  'Ready' { Run-Ready }
  'Sensors' { Run-Sensors }
  'Watch' { Run-Watch }
  'Tune' { Run-Tune }
  'TuneUndo' { Run-TuneUndo }
  'Verify' { Run-Verify }
  'Audit' { Run-Audit }
  'Backup' { Run-Backup }
  'Updates' { Run-Updates }
  'Install' { Run-Install }
  'OldDrivers' { Run-OldDrivers }
  'RemoveOld' { Run-RemoveOld }
  'Hardware' { Run-Hardware }
  'FindDriver' { Run-FindDriver }
  'GetDriver' { Run-GetDriver }
  'InstallInf' { Run-InstallInf }
  'History' { Run-History }
  'OtherUpdates' { Run-OtherUpdates }
  'Threats' { Run-Threats }
  'ScanPath' { Run-ScanPath }
  'Quarantine' { Run-Quarantine }
  'RestoreQuarantine' { Run-RestoreQuarantine }
  'BlockNet' { Run-BlockNet }
  'Slow' { Run-Slow }
  'Clean' { Run-Clean }
  'StartupOff' { Set-StartupState $false }
  'StartupOn' { Set-StartupState $true }
  'Repair' { Run-Repair }
}
