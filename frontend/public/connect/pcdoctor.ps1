# Xroga PC Doctor. Plain text, written for Xroga, and it does only what each mode says.
#   Audit      read-only health audit of the whole PC, with a score and ranked findings
#   Backup     restore point and a full export of the third-party drivers
#   Updates    drivers that Windows Update offers for this PC (read-only)
#   Install    download and install those driver updates (needs administrator rights)
#   OldDrivers superseded driver packages in the driver store (read-only list, never deletes)
#   Repair     one named repair step (needs administrator rights): -Step dism-check | dism-scan | dism-restore | sfc |
#              chkdsk-scan | wu-reset | net-reset | spooler-clear | time-resync | rescan-devices | restart-device
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File pcdoctor.ps1 -Mode Audit
param(
  [ValidateSet('Audit', 'Backup', 'Updates', 'Install', 'OldDrivers', 'Repair')][string]$Mode = 'Audit',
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
  $tasks = @(Get-ScheduledTask | Where-Object { $_.TaskPath -notmatch '\\Microsoft\\' -and $_.State -ne 'Disabled' } | Select-Object -First 30 | ForEach-Object { $_.TaskName })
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
  $gwOk = if ($gw) { [bool](Test-Connection $gw -Count 2 -Quiet) } else { $false }
  $netOk = [bool](Test-Connection 1.1.1.1 -Count 2 -Quiet)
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

# ---------------------------------------------------------------- modes
function Run-Audit {
  Line 'Xroga PC Doctor: auditing this PC (read-only) ...'
  $report = [ordered]@{ generated = (Get-Date).ToString('o'); machine = Get-Machine }
  $report.drivers = Test-Drivers
  $report.storage = Test-Storage
  $report.memory = Test-Memory
  $report.cpu = Test-Latency
  $report.stability = Test-Stability
  $report.boot = Test-Boot
  $report.services = Test-Services
  $report.security = Test-Security
  $report.updates = Test-Update
  $report.network = Test-Network
  $report.battery = Test-Battery
  $weights = @{ Drivers = 0.13; Storage = 0.15; Memory = 0.1; CPU = 0.1; Stability = 0.16; Boot = 0.06; Services = 0.07; Security = 0.1; Updates = 0.06; Network = 0.07 }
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
  Line ''
  Line ("Full report: {0}" -f $file)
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
    'restart-device' { if (-not $DeviceId) { Line 'restart-device needs -DeviceId.'; exit 2 }; & pnputil.exe /restart-device "$DeviceId" }
    default { Line 'Unknown -Step. Steps: dism-check dism-scan dism-restore sfc chkdsk-scan wu-reset net-reset spooler-clear time-resync rescan-devices restart-device'; exit 2 }
  }
  Line ("Step {0} finished with exit code {1}." -f $Step, $LASTEXITCODE)
}

switch ($Mode) {
  'Audit' { Run-Audit }
  'Backup' { Run-Backup }
  'Updates' { Run-Updates }
  'Install' { Run-Install }
  'OldDrivers' { Run-OldDrivers }
  'Repair' { Run-Repair }
}
