# Xroga: start a computer on the same network into Windows' own start-up environment, with no USB stick.
#   netboot.ps1 -Mode Prepare -Iso Windows.iso   (administrator) takes the start files out of Microsoft's ISO
#   netboot.ps1 -Mode Serve                      (administrator) answers computers that ask to start from the network
# It gives out no network addresses (the router still does that): it only tells a starting computer where its start
# file is, and hands over the files. It serves only while this window is open. UEFI computers, x64.
param(
  [ValidateSet('Prepare', 'Serve')][string]$Mode = 'Serve',
  [string]$Iso = '',
  [string]$Folder = '',
  [string]$Address = '',
  [int]$Minutes = 120,
  [int]$DhcpPort = 67,
  [int]$BootPort = 4011,
  [int]$TftpPort = 69
)
$ErrorActionPreference = 'Stop'
if (-not $Folder) { $Folder = Join-Path $env:LOCALAPPDATA 'Xroga\netboot' }
function Stop-With($text) { Write-Output "FAILED: $text"; exit 1 }
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if ($Mode -eq 'Prepare') {
  if (-not $isAdmin) { Write-Output 'NEEDS_ADMIN: run this again with administrator rights (admin true).'; exit 3 }
  if (-not (Test-Path -LiteralPath $Iso)) { Stop-With 'give -Iso, a Windows ISO from Microsoft (winusb.ps1 -Mode Download).' }
  $disk = Mount-DiskImage -ImagePath (Resolve-Path -LiteralPath $Iso).Path -PassThru
  try {
    $cd = ($disk | Get-Volume).DriveLetter + ':'
    New-Item -ItemType Directory -Force -Path "$Folder\Boot" | Out-Null
    foreach ($pair in @(@('efi\boot\bootx64.efi', 'bootx64.efi'), @('boot\boot.sdi', 'Boot\boot.sdi'), @('sources\boot.wim', 'Boot\boot.wim'))) {
      $from = Join-Path $cd $pair[0]
      if (-not (Test-Path -LiteralPath $from)) { Stop-With "this ISO has no $($pair[0]); it is not a Windows installer." }
      Copy-Item -LiteralPath $from -Destination (Join-Path $Folder $pair[1]) -Force
      Set-ItemProperty -LiteralPath (Join-Path $Folder $pair[1]) -Name IsReadOnly -Value $false
    }
  } finally { Dismount-DiskImage -ImagePath $disk.ImagePath | Out-Null }
  $bcd = "$Folder\Boot\BCD"
  Remove-Item -LiteralPath $bcd -Force -ErrorAction SilentlyContinue
  function Set-Bcd { & bcdedit.exe /store $bcd @args | Out-Null; if ($LASTEXITCODE) { Stop-With "bcdedit $($args -join ' ') failed." } }
  & bcdedit.exe /createstore $bcd | Out-Null
  Set-Bcd /create '{ramdiskoptions}'
  Set-Bcd /set '{ramdiskoptions}' ramdisksdidevice boot
  Set-Bcd /set '{ramdiskoptions}' ramdisksdipath '\Boot\boot.sdi'
  $made = [string](& bcdedit.exe /store $bcd /create /d 'Xroga network start' /application osloader)
  if ($made -notmatch '\{[0-9a-f-]{36}\}') { Stop-With 'could not make the start menu entry.' }
  $entry = $Matches[0]
  $ram = 'ramdisk=[boot]\Boot\boot.wim,{ramdiskoptions}'
  Set-Bcd /set $entry device $ram
  Set-Bcd /set $entry osdevice $ram
  Set-Bcd /set $entry path '\Windows\system32\boot\winload.efi'
  Set-Bcd /set $entry systemroot '\Windows'
  Set-Bcd /set $entry winpe yes
  Set-Bcd /set $entry detecthal yes
  Set-Bcd /create '{bootmgr}'
  Set-Bcd /set '{bootmgr}' timeout 5
  Set-Bcd /displayorder $entry
  Write-Output "DONE: the start files are in $Folder. Now run -Mode Serve."
  return
}

if (-not (Test-Path -LiteralPath (Join-Path $Folder 'bootx64.efi'))) { Stop-With 'run -Mode Prepare -Iso <Windows.iso> first.' }
$root = (Resolve-Path -LiteralPath $Folder).Path.TrimEnd('\')
if (-not $Address) {
  $Address = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress
  if (-not $Address) { Stop-With 'this computer is on no network. Give -Address.' }
}
$ours = [Net.IPAddress]::Parse($Address).GetAddressBytes()

# The answer to a computer asking to start from the network: who holds the file and what it is called.
function New-Offer([byte[]]$ask) {
  if ($ask.Length -lt 240 -or $ask[0] -ne 1) { return $null }
  $type = 0; $class = ''; $guid = $null
  for ($i = 240; $i -lt $ask.Length -and $ask[$i] -ne 255; ) {
    if ($ask[$i] -eq 0) { $i++; continue }
    $code = $ask[$i]; $len = $ask[$i + 1]
    if ($i + 2 + $len -gt $ask.Length) { break }
    if ($code -eq 53) { $type = $ask[$i + 2] }
    elseif ($code -eq 60) { $class = [Text.Encoding]::ASCII.GetString($ask, $i + 2, $len) }
    elseif ($code -eq 97) { $guid = $ask[($i + 2)..($i + 1 + $len)] }
    $i += 2 + $len
  }
  if ($class -notlike 'PXEClient*' -or $type -notin 1, 3) { return $null }
  $offer = New-Object byte[] 240
  $offer[0] = 2; $offer[1] = $ask[1]; $offer[2] = $ask[2]
  [Array]::Copy($ask, 4, $offer, 4, 4)       # transaction
  [Array]::Copy($ask, 10, $offer, 10, 2)     # flags
  [Array]::Copy($ask, 12, $offer, 12, 4)     # the asker's address
  [Array]::Copy($ours, 0, $offer, 20, 4)     # where the files are
  [Array]::Copy($ask, 28, $offer, 28, 16)    # its network card
  $file = [Text.Encoding]::ASCII.GetBytes('bootx64.efi'); [Array]::Copy($file, 0, $offer, 108, $file.Length)
  $offer[236] = 99; $offer[237] = 130; $offer[238] = 83; $offer[239] = 99
  $options = [Collections.Generic.List[byte]]::new()
  $options.AddRange([byte[]](53, 1, $(if ($type -eq 1) { 2 } else { 5 })))
  $options.AddRange([byte[]](54, 4)); $options.AddRange($ours)
  $options.AddRange([byte[]](60, 9)); $options.AddRange([Text.Encoding]::ASCII.GetBytes('PXEClient'))
  if ($guid) { $options.AddRange([byte[]](97, $guid.Length)); $options.AddRange([byte[]]$guid) }
  $options.Add(255)
  return [byte[]]($offer + $options.ToArray())
}

# One file request (TFTP, RFC 1350 with the block, size and window options), answered on its own port.
$work = {
  param($ask, $peer, $root)
  $ErrorActionPreference = 'Stop'
  $socket = New-Object Net.Sockets.UdpClient(0)
  $socket.Client.ReceiveTimeout = 2000
  function Send($bytes) { [void]$socket.Send($bytes, $bytes.Length, $peer) }
  function Refuse($code, $text) { Send ([byte[]](@(0, 5, 0, $code) + [Text.Encoding]::ASCII.GetBytes($text) + 0)) }
  function Wait-Ack {
    $from = New-Object Net.IPEndPoint([Net.IPAddress]::Any, 0)
    $reply = $socket.Receive([ref]$from)
    if ($from.Port -ne $peer.Port -or $reply[1] -ne 4) { return -1 }
    return $reply[2] * 256 + $reply[3]
  }
  try {
    if ($ask.Length -lt 4 -or $ask[1] -ne 1) { Refuse 4 'read only'; return }
    $parts = [Text.Encoding]::ASCII.GetString($ask, 2, $ask.Length - 2).Split([char]0)
    $name = $parts[0].Replace('/', '\').TrimStart('\')
    $path = [IO.Path]::GetFullPath((Join-Path $root $name))
    if (-not $path.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($path)) { Refuse 1 'not found'; return }
    $block = 512; $window = 1; $agreed = [ordered]@{}
    $stream = [IO.File]::Open($path, 'Open', 'Read', 'Read')
    try {
      for ($i = 2; $i + 1 -lt $parts.Length; $i += 2) {
        switch ($parts[$i].ToLowerInvariant()) {
          'blksize' { $block = [Math]::Min(1456, [Math]::Max(8, [int]$parts[$i + 1])); $agreed['blksize'] = $block }
          'tsize' { $agreed['tsize'] = $stream.Length }
          'windowsize' { $window = [Math]::Min(16, [Math]::Max(1, [int]$parts[$i + 1])); $agreed['windowsize'] = $window }
        }
      }
      if ($agreed.Count) {
        $text = ($agreed.GetEnumerator() | ForEach-Object { "$($_.Key)`0$($_.Value)`0" }) -join ''
        Send ([byte[]](@(0, 6) + [Text.Encoding]::ASCII.GetBytes($text)))
        if ((Wait-Ack) -ne 0) { return }
      }
      $count = [long][Math]::Floor($stream.Length / $block) + 1
      $next = [long]1; $tries = 0
      $packet = New-Object byte[] ($block + 4)
      while ($next -le $count) {
        $last = [Math]::Min($count, $next + $window - 1)
        for ($n = $next; $n -le $last; $n++) {
          $stream.Position = ($n - 1) * $block
          $read = $stream.Read($packet, 4, $block)
          $packet[1] = 3; $packet[2] = ($n -shr 8) -band 255; $packet[3] = $n -band 255
          [void]$socket.Send($packet, $read + 4, $peer)
        }
        try {
          $ack = Wait-Ack
          # The block number wraps after 65535: place it at or just after the block before this window.
          $step = ($ack - (($next - 1) % 65536) + 65536) % 65536
          if ($ack -ge 0 -and $step -le $window) { $next += $step; $tries = 0 }
        } catch [Net.Sockets.SocketException] { if (++$tries -gt 5) { return } }
      }
    } finally { $stream.Dispose() }
  } finally { $socket.Close() }
}

function Open-Port([int]$port) {
  $socket = New-Object Net.Sockets.UdpClient
  $socket.Client.SetSocketOption('Socket', 'ReuseAddress', $true)
  $socket.Client.Bind((New-Object Net.IPEndPoint([Net.IPAddress]::Any, $port)))
  $socket.EnableBroadcast = $true
  return $socket
}
try { $dhcp = Open-Port $DhcpPort; $boot = Open-Port $BootPort; $tftp = Open-Port $TftpPort }
catch { Stop-With "a network port is taken (another boot or DHCP server runs here): $($_.Exception.Message)" }
if ($isAdmin) {
  Remove-NetFirewallRule -DisplayName 'Xroga network start' -ErrorAction SilentlyContinue
  $null = New-NetFirewallRule -DisplayName 'Xroga network start' -Direction Inbound -Action Allow -Program (Get-Process -Id $PID).Path -Protocol UDP -Profile Private
}
$pool = [RunspaceFactory]::CreateRunspacePool(1, 16); $pool.Open()
$running = @()
Write-Output "SERVING from $Address for $Minutes minutes. On the other computer: plug in a network cable, turn it on, press its boot menu key and choose network (UEFI IPv4). Secure Boot may stay on."
Write-Output 'Windows Setup needs the installation files from somewhere: press Shift+F10 there, then net use Z: \\<this computer>\<shared folder with the ISO contents> and run Z:\setup.exe.'
$until = (Get-Date).AddMinutes($Minutes)
try {
  while ((Get-Date) -lt $until) {
    foreach ($socket in $dhcp, $boot) {
      if (-not $socket.Available) { continue }
      $from = New-Object Net.IPEndPoint([Net.IPAddress]::Any, 0)
      $ask = $socket.Receive([ref]$from)
      $offer = New-Offer $ask
      if (-not $offer) { continue }
      if ($from.Address.Equals([Net.IPAddress]::Any)) { $from = New-Object Net.IPEndPoint([Net.IPAddress]::Broadcast, 68) }
      [void]$socket.Send($offer, $offer.Length, $from)
      Write-Output ('{0} told {1} where to start from.' -f (Get-Date -Format HH:mm:ss), ([BitConverter]::ToString($ask, 28, 6)))
    }
    if ($tftp.Available) {
      $from = New-Object Net.IPEndPoint([Net.IPAddress]::Any, 0)
      $ask = $tftp.Receive([ref]$from)
      Write-Output ('{0} sending {1} to {2}' -f (Get-Date -Format HH:mm:ss), ([Text.Encoding]::ASCII.GetString($ask, 2, [Math]::Max(0, $ask.Length - 2)).Split([char]0)[0]), $from.Address)
      $job = [PowerShell]::Create().AddScript($work).AddArgument($ask).AddArgument($from).AddArgument($root)
      $job.RunspacePool = $pool
      $running += @{ job = $job; handle = $job.BeginInvoke() }
    }
    $running = @($running | Where-Object { if ($_.handle.IsCompleted) { $_.job.Dispose(); $false } else { $true } })
    Start-Sleep -Milliseconds 5
  }
} finally {
  $dhcp.Close(); $boot.Close(); $tftp.Close(); $pool.Close()
  if ($isAdmin) { Remove-NetFirewallRule -DisplayName 'Xroga network start' -ErrorAction SilentlyContinue }
  Write-Output 'Stopped serving.'
}
