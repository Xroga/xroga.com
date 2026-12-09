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
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File pcdoctor.ps1 -Mode Audit
param(
  [ValidateSet('Audit', 'Backup', 'Updates', 'Install', 'OldDrivers', 'RemoveOld', 'Repair', 'Hardware', 'FindDriver', 'GetDriver', 'InstallInf', 'History', 'OtherUpdates')][string]$Mode = 'Audit',
  [switch]$Quick,
  [string]$HardwareId = '',
  [string]$UpdateId = '',
  [string]$Step = '',
  [string]$DeviceId = '',
  [string]$Folder = '',
  [string]$TitleLike = '*'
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
  $old = @($signed | Where-Object { $_.DriverDate -and $_.DriverDate -gt (Get-Date '1995-01-01') -and $_.DriverDate -lt (Get-Date).AddYears(-5) -and $_.DriverProviderName -notmatch 'Microsoft' -and $_.DeviceClass -notin 'LEGACYDRIVER', 'VOLUMESNAPSHOT' })
  if ($unsigned.Count) { Add-Finding 'warning' 'Drivers' ("{0} unsigned driver(s)" -f $unsigned.Count) (($unsigned | Select-Object -First 8 | ForEach-Object { $_.DeviceName }) -join '; ') 'Replace with the maker signed version'; $score -= 8 }
  if ($old.Count) { Add-Finding 'info' 'Drivers' ("{0} non-Microsoft driver(s) older than 5 years" -f $old.Count) (($old | Select-Object -First 8 | ForEach-Object { '{0} {1} ({2:yyyy-MM-dd})' -f $_.DeviceName, $_.DriverVersion, $_.DriverDate }) -join '; ') 'Check whether the maker has newer ones'; $score -= [math]::Min(10, $old.Count) }
  Set-Score 'Drivers' $score
  [pscustomobject]@{ devicesWithProblems = $bad.Count; signedDriverRecords = $signed.Count; unsigned = $unsigned.Count; olderThanFiveYears = $old.Count }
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
  $lic = Get-CimInstance SoftwareLicensingProduct | Where-Object { $_.PartialProductKey -and $_.Name -like 'Windows*' } | Select-Object -First 1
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
function Run-FindDriver {
  if (-not $HardwareId) { Line 'FindDriver needs -HardwareId, for example PCI\VEN_8086&DEV_51F0 (see Mode Hardware).'; exit 2 }
  Line ("Searching the Microsoft Update Catalog for {0} ..." -f $HardwareId)
  $items = @(Find-CatalogDriver -Query $HardwareId)
  if (-not $items.Count) { Line 'The catalog has no driver for that id. Next: the maker support page for this exact model, found with the web.'; return }
  foreach ($i in ($items | Select-Object -First 8)) { Line ("- {0} | {1} | {2} | {3} | {4} | id {5}" -f $i.title, $i.classification, $i.version, $i.date, $i.size, $i.updateId) }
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
  & pnputil.exe /scan-devices | Out-Null
  Line ("pnputil exit code {0}. Run Audit to confirm the device problem is gone; roll back with the restore point if it is not." -f $LASTEXITCODE)
}
function Run-RemoveOld {
  Need-Admin
  $pk = @(Get-WindowsDriver -Online -All)
  if (-not $pk.Count) { Line 'The driver store could not be read.'; exit 4 }
  $dest = if ($Folder) { $Folder } else { Join-Path $desktop "Xroga-Old-Driver-Backup-$stamp" }
  $groups = $pk | Group-Object { '{0}|{1}|{2}' -f ([IO.Path]::GetFileName($_.OriginalFileName)).ToLower(), $_.ProviderName, $_.ClassName }
  $victims = @()
  foreach ($g in $groups) { if ($g.Count -ge 2) { $o = @($g.Group | Sort-Object { [version]($_.Version -replace '[^0-9.]', '') } -Descending); $victims += @($o | Select-Object -Skip 1) } }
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
    default { Line 'Unknown -Step. Steps: dism-check dism-scan dism-restore sfc chkdsk-scan wu-reset net-reset spooler-clear time-resync rescan-devices restart-device restore-point component-cleanup temp-cleanup defender-update defender-quick defender-full battery-report enable-service flush-dns power-balanced'; exit 2 }
  }
  Line ("Step {0} finished with exit code {1}." -f $Step, $LASTEXITCODE)
}

switch ($Mode) {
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
  'Repair' { Run-Repair }
}
