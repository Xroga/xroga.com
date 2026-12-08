# Xroga computer connection for Windows (RFC-002).
# Runs only while this window is open. It listens on this computer only (127.0.0.1), answers only the Xroga
# website that holds the pairing key, and enforces the permission mode itself. Nothing is installed.
# Ideas studied: modelcontextprotocol/servers filesystem (Windows path traps), LocalForge MCP (mode checked
# where tools run), Desktop Commander MCP (long commands read in pieces). No code was copied.
& {
$ErrorActionPreference = 'Stop'
$key = $env:XROGA_KEY
$env:XROGA_KEY = $null   # Commands started later must not be able to read the pairing key.
$port = 47820
if ($env:XROGA_PORT) { $port = [int]$env:XROGA_PORT }
$origins = @('https://xroga.com', 'https://www.xroga.com')
if ($env:XROGA_ORIGIN) { $origins = @($env:XROGA_ORIGIN) }
if (-not $key -or $key.Length -lt 32) { Write-Host 'Open Xroga, choose "Connect my computer" and paste the whole line it gives you.' -ForegroundColor Yellow; return }

Add-Type -AssemblyName Microsoft.VisualBasic
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$state = @{ mode = 'ask'; jobs = @{}; next = 0; stop = $false }
$work = Join-Path $env:TEMP ('xroga-connect-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

# --- Paths -------------------------------------------------------------------------------------------------
# Credential stores are never read or changed by the file tools, in any mode.
$secretPaths = '\\\.ssh(\\|$)|\\\.gnupg(\\|$)|\\\.aws(\\|$)|\\\.azure(\\|$)|\\\.kube(\\|$)|\\gcloud(\\|$)|\\Microsoft\\(Credentials|Protect|Vault|Crypto)(\\|$)|\\User Data(\\|$)|\\Mozilla\\Firefox\\Profiles(\\|$)|\\(id_rsa|id_ed25519|\.git-credentials|\.npmrc|\.netrc)$|\.(pem|pfx|p12|kdbx)$'

# Where a path really leads: every part is followed, so a linked folder higher up or a short 8.3 name
# cannot hide where it ends.
function Get-RealPath([string]$full) {
  $current = $full.Substring(0, 3)
  $parts = New-Object System.Collections.Generic.Queue[string]
  foreach ($part in $full.Substring(3).Split('\')) { if ($part) { $parts.Enqueue($part) } }
  $links = 0
  while ($parts.Count) {
    $part = $parts.Dequeue()
    $item = $null
    # Asking the folder for the name returns the entry with its long name, even when asked by its short one.
    try { $item = @(([IO.DirectoryInfo]$current).GetFileSystemInfos($part))[0] } catch {}
    if (-not $item) { $current = Join-Path $current $part; continue }
    $current = $item.FullName
    if (-not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
    $link = Get-Item -LiteralPath $current -Force
    if (-not ($link.LinkType -and $link.Target)) { continue }   # for example a file kept online by OneDrive
    $links++
    if ($links -gt 32) { throw 'This path links in a circle.' }
    $target = [string]@($link.Target)[0] -replace '^\\\?\?\\|^\\\\\?\\', ''
    if (-not [IO.Path]::IsPathRooted($target)) { $target = Join-Path (Split-Path -Parent $current) $target }
    $target = [IO.Path]::GetFullPath($target)
    if ($target -notmatch '^[A-Za-z]:\\') { throw 'Links to network or device places are not followed.' }
    $rest = @($parts.ToArray())
    $parts.Clear()
    foreach ($next in @($target.Substring(3).Split('\')) + $rest) { if ($next) { $parts.Enqueue($next) } }
    $current = $target.Substring(0, 3)
  }
  return $current
}

function Resolve-Safe([string]$path) {
  if (-not $path) { throw 'A path is needed.' }
  $path = [Environment]::ExpandEnvironmentVariables($path)
  if ($path -match '^~') { $path = $env:USERPROFILE + $path.Substring(1) }
  if (-not [IO.Path]::IsPathRooted($path)) { $path = Join-Path $env:USERPROFILE $path }
  if ($path -match '^\\\\') { throw 'Network and device paths are not opened.' }
  if ($path.Substring(2).Contains(':')) { throw 'Hidden file streams are not opened.' }
  $full = [IO.Path]::GetFullPath($path)
  foreach ($part in $full.Substring(3).Split('\')) {
    if ($part -match '^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)') { throw 'Device names are not files.' }
  }
  if ($full -match $secretPaths -or (Get-RealPath $full) -match $secretPaths) { throw 'This location holds passwords or keys, so Xroga does not open it.' }
  return $full
}

function Hide-Secrets([string]$text) {
  return [regex]::Replace($text, '(?im)^(\s*(?:export\s+)?[\w.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|CONNECTION_STRING)[\w.-]*\s*[=:]\s*)\S.*$', '$1[hidden]')
}

# A whole system or personal folder, a drive, or anything that contains one, is never deleted or moved.
function Assert-Removable([string]$path) {
  $target = $path.TrimEnd('\')
  # One entry per line: on one line with "+", PowerShell joins a list into a single string.
  $keep = @(
    $env:USERPROFILE
    (Join-Path $env:USERPROFILE 'Desktop')
    (Join-Path $env:USERPROFILE 'Documents')
    (Join-Path $env:USERPROFILE 'Downloads')
    (Join-Path $env:USERPROFILE 'Pictures')
    (Join-Path $env:USERPROFILE 'Videos')
    (Join-Path $env:USERPROFILE 'Music')
    (Join-Path $env:USERPROFILE 'AppData')
    [Environment]::GetFolderPath('Desktop')
    [Environment]::GetFolderPath('MyDocuments')
    [Environment]::GetFolderPath('MyPictures')
    $env:APPDATA
    $env:LOCALAPPDATA
    $env:ProgramData
    $env:SystemRoot
    $env:ProgramFiles
    ${env:ProgramFiles(x86)}
  ) | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\') }
  $holdsOne = @($keep | Where-Object { $_ -eq $target -or $_.StartsWith($target + '\', 'OrdinalIgnoreCase') }).Count -gt 0
  $system = @($env:SystemRoot, $env:ProgramFiles) | Where-Object { $target.StartsWith(($_ + '\'), 'OrdinalIgnoreCase') }
  if ($target.Length -le 2 -or $holdsOne -or $system) { throw 'Removing or moving this whole folder is refused. Name the files or folders inside it.' }
}

# --- Permission --------------------------------------------------------------------------------------------
# ask  = every change is approved first. auto = ordinary edits run; deleting and most commands are approved.
# full = everything runs without asking.
# Only these exact lines, with nothing added: any argument, second line or separator needs approval.
$readOnlyCommand = '\A[ 	]*(whoami|hostname|pwd|Get-Date|Get-Location|Get-Process|Get-PSDrive|Get-Volume|node --version|npm --version|python --version)[ 	]*\z'

function Test-NeedsApproval([string]$op, $a) {
  if ($state.mode -eq 'full') { return $false }
  switch ($op) {
    { $_ -in 'write', 'edit', 'mkdir', 'move' } { return $state.mode -eq 'ask' }
    { $_ -in 'delete', 'kill', 'open' } { return $true }
    'run' { return ($state.mode -eq 'ask') -or -not (([string]$a.command) -match $readOnlyCommand) }
    default { return $false }
  }
}

# --- Tools -------------------------------------------------------------------------------------------------
function Get-Entries([string]$root, [int]$limit) {
  # Walks folders itself so that one folder that refuses access does not end the whole search.
  $queue = New-Object System.Collections.Generic.Queue[string]
  $queue.Enqueue($root)
  $seen = 0
  $until = (Get-Date).AddSeconds(120)
  while ($queue.Count -and $seen -lt $limit -and (Get-Date) -lt $until) {
    $folder = $queue.Dequeue()
    try { $items = ([IO.DirectoryInfo]$folder).GetFileSystemInfos() } catch { continue }
    foreach ($item in $items) {
      if ($item.FullName -match $secretPaths) { continue }
      # A linked file is searched only where it really leads is allowed.
      if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and (Get-RealPath $item.FullName) -match $secretPaths) { continue }
      $isFolder = [bool]($item.Attributes -band [IO.FileAttributes]::Directory)
      if ($isFolder -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $item.Name -notin 'node_modules', '.git', '$Recycle.Bin', 'Windows') { $queue.Enqueue($item.FullName) }
      $seen++
      $item
    }
  }
}

function Format-Entry($item) {
  $isFolder = [bool]($item.Attributes -band [IO.FileAttributes]::Directory)
  $size = $null
  if (-not $isFolder) { $size = $item.Length }
  return @{ path = $item.FullName; folder = $isFolder; bytes = $size; changed = $item.LastWriteTime.ToString('yyyy-MM-dd HH:mm') }
}

function Read-Job($job) {
  $text = ''
  foreach ($file in $job.out, $job.err) {
    if (Test-Path -LiteralPath $file) {
      $stream = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite')
      try {
        $start = [Math]::Max(0, $stream.Length - 40000)
        $null = $stream.Seek($start, 'Begin')
        $bytes = New-Object byte[] ($stream.Length - $start)
        $null = $stream.Read($bytes, 0, $bytes.Length)
        $text += [Text.Encoding]::UTF8.GetString($bytes)
      } finally { $stream.Dispose() }
    }
  }
  $done = $job.process.HasExited
  $code = $null
  if ($done) { $code = $job.process.ExitCode }
  return @{ id = $job.id; running = -not $done; exitCode = $code; output = (Hide-Secrets $text) }
}

function Stop-Tree([int]$id) { & "$env:SystemRoot\System32\taskkill.exe" /PID $id /T /F 2>$null | Out-Null }

function Invoke-Tool([string]$op, $a) {
  switch ($op) {
    'info' {
      $drives = @([IO.DriveInfo]::GetDrives() | Where-Object IsReady | ForEach-Object { @{ name = $_.Name; freeBytes = $_.AvailableFreeSpace; totalBytes = $_.TotalSize } })
      return @{ system = 'Windows'; user = $env:USERNAME; home = $env:USERPROFILE; mode = $state.mode; drives = $drives
        folders = @{ desktop = [Environment]::GetFolderPath('Desktop'); documents = [Environment]::GetFolderPath('MyDocuments'); pictures = [Environment]::GetFolderPath('MyPictures'); videos = [Environment]::GetFolderPath('MyVideos'); downloads = (Join-Path $env:USERPROFILE 'Downloads') } }
    }
    'list' {
      $path = Resolve-Safe $a.path
      $all = @(Get-ChildItem -LiteralPath $path -Force)
      return @{ path = $path; total = $all.Count; from = [int]$a.from; entries = @($all | Select-Object -Skip ([int]$a.from) -First 500 | ForEach-Object { Format-Entry $_ }) }
    }
    'read' {
      $path = Resolve-Safe $a.path
      # Read piece by piece, so a file of any size can be opened. "from" counts characters.
      $reader = New-Object IO.StreamReader($path, [Text.Encoding]::UTF8, $true)
      try {
        $from = [long]$a.from
        $buffer = New-Object char[] 60000
        $skipped = 0L
        while ($skipped -lt $from) { $n = $reader.ReadBlock($buffer, 0, [int][Math]::Min(60000, $from - $skipped)); if (-not $n) { break }; $skipped += $n }
        $n = $reader.ReadBlock($buffer, 0, 60000)
        return @{ path = $path; bytes = (Get-Item -LiteralPath $path -Force).Length; from = $skipped; more = ($reader.Peek() -ge 0); text = (Hide-Secrets (New-Object string($buffer, 0, $n))) }
      } finally { $reader.Dispose() }
    }
    'search' {
      $root = Resolve-Safe $a.path
      $found = New-Object System.Collections.ArrayList
      $name = [string]$a.name
      if (-not $name) { $name = '*' }
      foreach ($item in (Get-Entries $root 200000)) {
        if ($item.Name -notlike $name) { continue }
        if ($a.text) {
          if (($item.Attributes -band [IO.FileAttributes]::Directory) -or $item.Length -gt 200MB) { continue }
          try { $hit = Select-String -LiteralPath $item.FullName -SimpleMatch -Pattern ([string]$a.text) -List } catch { continue }
          if (-not $hit) { continue }
          $entry = Format-Entry $item
          $entry.line = $hit.LineNumber
          $null = $found.Add($entry)
        } else { $null = $found.Add((Format-Entry $item)) }
        if ($found.Count -ge 200) { break }
      }
      return @{ path = $root; matches = @($found) }
    }
    'largest' {
      $root = Resolve-Safe $a.path
      $files = @(Get-Entries $root 300000 | Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::Directory) })
      return @{ path = $root; files = $files.Count; bytes = [long](($files | Measure-Object Length -Sum).Sum); largest = @($files | Sort-Object Length -Descending | Select-Object -First 40 | ForEach-Object { Format-Entry $_ }) }
    }
    'duplicates' {
      $root = Resolve-Safe $a.path
      $groups = @(Get-Entries $root 100000 | Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::Directory) -and $_.Length -gt 0 } | Group-Object Length | Where-Object Count -gt 1 | Sort-Object { [long]$_.Name } -Descending)
      $same = New-Object System.Collections.ArrayList
      $until = (Get-Date).AddSeconds(120)
      foreach ($group in $groups) {
        if ((Get-Date) -gt $until -or $same.Count -ge 50) { break }
        $group.Group | ForEach-Object { try { @{ path = $_.FullName; bytes = $_.Length; hash = (Get-FileHash -LiteralPath $_.FullName).Hash } } catch {} } |
          Group-Object { $_.hash } | Where-Object Count -gt 1 | ForEach-Object { $null = $same.Add(@{ bytes = $_.Group[0].bytes; paths = @($_.Group | ForEach-Object { $_.path }) }) }
      }
      return @{ path = $root; groups = @($same) }
    }
    'write' {
      $path = Resolve-Safe $a.path
      $parent = Split-Path -Parent $path
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      [IO.File]::WriteAllText($path, [string]$a.text, (New-Object Text.UTF8Encoding($false)))
      return @{ path = $path; bytes = (Get-Item -LiteralPath $path -Force).Length }
    }
    'edit' {
      $path = Resolve-Safe $a.path
      $text = [IO.File]::ReadAllText($path)
      $old = [string]$a.old
      $new = [string]$a.new
      if ($text.Contains("`r`n")) { $old = $old.Replace("`r`n", "`n").Replace("`n", "`r`n"); $new = $new.Replace("`r`n", "`n").Replace("`n", "`r`n") }
      if (-not $old) { throw 'The text to replace is empty.' }
      $count = ($text.Length - $text.Replace($old, '').Length) / $old.Length
      if ($count -ne 1) { throw "The text to replace was found $count times; it must be found exactly once." }
      $bytes = [IO.File]::ReadAllBytes($path)
      $bom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
      [IO.File]::WriteAllText($path, $text.Replace($old, $new), (New-Object Text.UTF8Encoding($bom)))
      return @{ path = $path }
    }
    'mkdir' {
      $path = Resolve-Safe $a.path
      New-Item -ItemType Directory -Force -Path $path | Out-Null
      return @{ path = $path }
    }
    'move' {
      $from = Resolve-Safe $a.path
      $to = Resolve-Safe $a.to
      Assert-Removable $from
      if (Test-Path -LiteralPath $to) { throw 'Something already exists at the new place; nothing was overwritten.' }
      $parent = Split-Path -Parent $to
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      Move-Item -LiteralPath $from -Destination $to
      return @{ path = $from; to = $to }
    }
    'delete' {
      $path = Resolve-Safe $a.path
      Assert-Removable $path
      # The Recycle Bin, so that a mistake can be undone.
      if (Test-Path -LiteralPath $path -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
      else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
      return @{ path = $path; recycled = $true }
    }
    'run' {
      $command = [string]$a.command
      if (-not $command.Trim()) { throw 'A command is needed.' }
      $cwd = $env:USERPROFILE
      if ($a.cwd) { $cwd = Resolve-Safe $a.cwd }
      $state.next++
      $id = $state.next
      $script = "`$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; `$OutputEncoding=[Text.Encoding]::UTF8`n$command`nif (`$null -ne `$LASTEXITCODE) { exit `$LASTEXITCODE } elseif (-not `$?) { exit 1 }"
      $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
      $job = @{ id = $id; command = $command; out = (Join-Path $work "$id.out"); err = (Join-Path $work "$id.err") }
      $job.process = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList '-NoProfile', '-NonInteractive', '-OutputFormat', 'Text', '-EncodedCommand', $encoded -WorkingDirectory $cwd -NoNewWindow -PassThru -RedirectStandardOutput $job.out -RedirectStandardError $job.err
      $null = $job.process.Handle
      $state.jobs[$id] = $job
      $wait = 15000
      if ($a.waitMs -ne $null) { $wait = [Math]::Max(0, [Math]::Min(25000, [int]$a.waitMs)) }
      $null = $job.process.WaitForExit($wait)
      return Read-Job $job
    }
    'output' {
      $job = $state.jobs[[int]$a.id]
      if (-not $job) { throw 'No such command.' }
      if ($a.waitMs) { $null = $job.process.WaitForExit([Math]::Max(0, [Math]::Min(25000, [int]$a.waitMs))) }
      return Read-Job $job
    }
    'kill' {
      $job = $state.jobs[[int]$a.id]
      if (-not $job) { throw 'Only commands started by Xroga can be stopped here.' }
      if (-not $job.process.HasExited) { Stop-Tree $job.process.Id; $null = $job.process.WaitForExit(5000) }
      return Read-Job $job
    }
    'open' {
      $target = [string]$a.target
      if (-not $target.Trim()) { throw 'Name what to open: a program, file, folder or web address.' }
      if ($target -match '^~') { $target = $env:USERPROFILE + $target.Substring(1) }
      if ($a.args) { Start-Process -FilePath $target -ArgumentList ([string]$a.args) } else { Start-Process -FilePath $target }
      return @{ opened = $target }
    }
    default { throw "Unknown tool: $op" }
  }
}

# --- Server ------------------------------------------------------------------------------------------------
function Test-Key([string]$given) {
  if ($given.Length -ne $key.Length) { return $false }
  $difference = 0
  for ($i = 0; $i -lt $key.Length; $i++) { $difference = $difference -bor ([int][char]$given[$i] -bxor [int][char]$key[$i]) }
  return $difference -eq 0
}

function Send-Response($stream, [int]$status, [string]$origin, $body) {
  $bytes = [byte[]]@()
  if ($null -ne $body) { $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $body -Depth 8 -Compress)) }
  $head = "HTTP/1.1 $status X`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n"
  if ($origin) { $head += "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: POST, OPTIONS`r`nAccess-Control-Allow-Headers: authorization, content-type`r`nAccess-Control-Allow-Private-Network: true`r`n" }
  $headBytes = [Text.Encoding]::ASCII.GetBytes($head + "`r`n")
  $stream.Write($headBytes, 0, $headBytes.Length)
  $stream.Write($bytes, 0, $bytes.Length)
}

function Receive-Request($client) {
  $stream = $client.GetStream()
  $stream.ReadTimeout = 3000
  $stream.WriteTimeout = 5000
  $buffer = New-Object byte[] 65536
  $data = New-Object IO.MemoryStream
  $headerEnd = -1
  while ($headerEnd -lt 0) {
    $n = $stream.Read($buffer, 0, $buffer.Length)
    if ($n -le 0 -or $data.Length -gt 65536) { return }
    $data.Write($buffer, 0, $n)
    $headerEnd = [Text.Encoding]::ASCII.GetString($data.ToArray()).IndexOf("`r`n`r`n")
  }
  $lines = [Text.Encoding]::ASCII.GetString($data.ToArray(), 0, $headerEnd).Split("`n")
  $method, $path = $lines[0].Split(' ')[0, 1]
  $headers = @{}
  foreach ($line in $lines | Select-Object -Skip 1) { $at = $line.IndexOf(':'); if ($at -gt 0) { $headers[$line.Substring(0, $at).Trim().ToLowerInvariant()] = $line.Substring($at + 1).Trim() } }
  # A website that points its own name at this computer sends its own Host and Origin, and is refused.
  if ($headers['host'] -ne "127.0.0.1:$port" -or $origins -notcontains $headers['origin']) { Send-Response $stream 403 '' @{ error = 'refused' }; return }
  $origin = $headers['origin']
  if ($method -eq 'OPTIONS') { Send-Response $stream 204 $origin $null; return }
  if ($method -ne 'POST' -or -not (Test-Key ([string]$headers['authorization'] -replace '^Bearer ', ''))) { Send-Response $stream 401 $origin @{ error = 'This is not the paired Xroga session.' }; return }
  $length = [int]$headers['content-length']
  if ($length -gt 12MB) { Send-Response $stream 413 $origin @{ error = 'Too large.' }; return }
  $total = $headerEnd + 4 + $length
  while ($data.Length -lt $total) { $n = $stream.Read($buffer, 0, $buffer.Length); if ($n -le 0) { return }; $data.Write($buffer, 0, $n) }
  $json = [Text.Encoding]::UTF8.GetString($data.ToArray(), $headerEnd + 4, $length)
  try {
    $request = $json | ConvertFrom-Json
    if ($path -eq '/mode') {
      if ($request.mode -notin 'ask', 'auto', 'full') { throw 'Unknown mode.' }
      $state.mode = $request.mode
      Write-Host "$(Get-Date -Format HH:mm:ss)  mode: $($state.mode)" -ForegroundColor Cyan
      Send-Response $stream 200 $origin @{ ok = $true; result = @{ mode = $state.mode } }
    } elseif ($path -eq '/disconnect') {
      $state.stop = $true
      Send-Response $stream 200 $origin @{ ok = $true; result = @{} }
    } elseif ($path -eq '/tool') {
      $op = [string]$request.tool
      $a = $request.args
      if ($null -eq $a) { $a = New-Object PSObject }
      # "approved" is set by the website only after the person presses Allow; the model cannot send it.
      if ((Test-NeedsApproval $op $a) -and $request.approved -ne $true) { Send-Response $stream 200 $origin @{ ok = $false; needsApproval = $true }; return }
      $shown = [string]$a.path
      if ($a.command) { $shown = [string]$a.command } elseif ($a.target) { $shown = ([string]$a.target + ' ' + [string]$a.args).Trim() }
      Write-Host "$(Get-Date -Format HH:mm:ss)  $op  $(Hide-Secrets $shown)"
      Send-Response $stream 200 $origin @{ ok = $true; result = (Invoke-Tool $op $a) }
    } else { Send-Response $stream 404 $origin @{ error = 'Not found.' } }
  } catch { Send-Response $stream 200 $origin @{ ok = $false; error = $_.Exception.Message } }
}

try { $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $port); $listener.ExclusiveAddressUse = $true; $listener.Start() }
catch { Write-Host 'Xroga is already connected in another window. Close that window first.' -ForegroundColor Yellow; return }
Write-Host ''
Write-Host 'Xroga is connected to this computer.' -ForegroundColor Green
Write-Host 'Everything it does is listed below. Close this window to disconnect.'
Write-Host ''
$waiting = New-Object System.Collections.ArrayList
try {
  while (-not $state.stop) {
    while ($listener.Pending()) { $null = $waiting.Add(@{ client = $listener.AcceptTcpClient(); since = Get-Date }) }
    foreach ($entry in @($waiting)) {
      # Browsers open spare connections that stay silent; only one with data is read.
      if ($entry.client.Available -gt 0) {
        try { Receive-Request $entry.client } catch { Write-Host "Connection problem: $($_.Exception.Message)" -ForegroundColor DarkGray }
        $entry.client.Close(); $waiting.Remove($entry)
      } elseif (((Get-Date) - $entry.since).TotalSeconds -gt 30) { $entry.client.Close(); $waiting.Remove($entry) }
    }
    Start-Sleep -Milliseconds 15
  }
} finally {
  $listener.Stop()
  foreach ($job in $state.jobs.Values) { if (-not $job.process.HasExited) { Stop-Tree $job.process.Id } }
  Start-Sleep -Milliseconds 200
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'Disconnected.'
}
}
