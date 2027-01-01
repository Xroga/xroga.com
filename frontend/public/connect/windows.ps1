# Xroga computer connection for Windows (RFC-002).
# Runs in this window. It listens on this computer only (127.0.0.1), answers only the Xroga website that holds the
# pairing key, and enforces the permission mode itself. Once connected it also starts when this person signs in to
# Windows, minimised, until Disconnect is pressed in Xroga. No administrator rights and no service are involved.
# Ideas studied: modelcontextprotocol/servers filesystem (Windows path traps), LocalForge MCP (mode checked
# where tools run), Desktop Commander MCP (long commands read in pieces). No code was copied.
# Started from the downloaded Xroga file, it also lets the website's "Connect my computer" button start it again
# (the browser asks first). Disconnect in Xroga removes that.
& {
$ErrorActionPreference = 'Stop'
$key = $env:XROGA_KEY
$env:XROGA_KEY = $null   # Commands started later must not be able to read the pairing key.
$remember = $env:XROGA_REMEMBER -eq '1'
$env:XROGA_REMEMBER = $null
$home_ = Join-Path $env:LOCALAPPDATA 'Xroga'
$starter = Join-Path $home_ 'connect.cmd'
$protocol = 'HKCU:\Software\Classes\xroga-computer'
# Started at sign-in from these. The real sign-in list is only touched by the connection on its usual port.
$launcher = Join-Path $home_ 'start.ps1'
$launcherKey = Join-Path $home_ 'start.key'
$startup = $env:XROGA_STARTUP_KEY
if (-not $startup -and -not $env:XROGA_PORT) { $startup = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' }
$port = 47820
if ($env:XROGA_PORT) { $port = [int]$env:XROGA_PORT }
# Other browsers of this person, such as a second Chrome profile, that were connected by opening their own Xroga file here.
# Only a fingerprint of each key is kept, in this person's own folder, and only while this connection lasts.
$others = Join-Path $home_ "also-$port"
$continues = [bool]$env:XROGA_MODE
function Get-Fingerprint([string]$text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)) | ForEach-Object { $_.ToString('x2') }) } finally { $sha.Dispose() }
}
$origins = @('https://xroga.com', 'https://www.xroga.com', 'https://xrogaai.com', 'https://www.xrogaai.com')
# The address that installed this helper is trusted too, so a user who connects from any Xroga site is served, not refused.
if ($env:XROGA_ORIGIN) { $origins = @($env:XROGA_ORIGIN) + ($origins | Where-Object { $_ -ne $env:XROGA_ORIGIN }) }
if (-not $key -or $key.Length -lt 32) { Write-Host 'Open Xroga, choose "Connect my computer" and open the file it downloads.' -ForegroundColor Yellow; return }

if ($PSVersionTable.PSVersion.Major -lt 5) {
  Write-Host ('This computer has an old PowerShell (version ' + $PSVersionTable.PSVersion + '), common on Windows 7 and 8.') -ForegroundColor Yellow
  Write-Host 'Install "Windows Management Framework 5.1" from Microsoft (search for it by that name on microsoft.com), restart, and connect again.' -ForegroundColor Yellow
  Write-Host 'Windows 7 also needs Service Pack 1 and .NET Framework 4.5.2 for it.' -ForegroundColor Yellow
  return
}
Add-Type -AssemblyName Microsoft.VisualBasic, UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$state = @{ hosts = @{}; own = @{}; ownProcess = @(); allowed = @{}; mode = 'ask'; jobs = @{}; measured = @{}; controls = @{}; next = 0; stop = $false; remote = @{} }
# An updated helper takes over the same connection and keeps the permission mode the person chose.
if ($env:XROGA_MODE -in 'ask', 'auto', 'full') { $state.mode = $env:XROGA_MODE }
$env:XROGA_MODE = $null
$work = Join-Path $env:TEMP ('xroga-connect-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

# --- Paths -------------------------------------------------------------------------------------------------
# Credential stores are never read or changed by the file tools, in any mode.
$secretPaths = '\\\.ssh(\\|$)|\\\.gnupg(\\|$)|\\\.aws(\\|$)|\\\.azure(\\|$)|\\\.kube(\\|$)|\\gcloud(\\|$)|\\Microsoft\\(Credentials|Protect|Vault|Crypto)(\\|$)|\\User Data(\\|$)|\\Mozilla\\Firefox\\Profiles(\\|$)|\\Xroga\\connect\.cmd$|\\Xroga\\tasks\\key$|\\Xroga\\start\.(ps1|key)$|\\(id_rsa|id_ed25519|\.git-credentials|\.npmrc|\.netrc)$|\.(pem|pfx|p12|kdbx)$'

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

# The version of a file before a change, kept so it can be put back. The newest 200 are held.
function Keep-Previous([string]$path) {
  try {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if ($item.PSIsContainer -or $item.Length -gt 25MB) { return $null }
    $folder = Join-Path $home_ 'before'
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    $copy = Join-Path $folder ((Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + $item.Name)
    Copy-Item -LiteralPath $path -Destination $copy
    Get-ChildItem -LiteralPath $folder -File -Force | Sort-Object Name -Descending | Select-Object -Skip 200 | Remove-Item -Force
    return $copy
  } catch { return $null }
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
  # The list of apps never to be touched, and the record used to undo, are Xroga's own to change.
  if ($home_ -and ($full -like (Join-Path $home_ 'journal.json'))) { throw 'Use the undo tool for this; the file is not edited directly.' }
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

# Places whose files later run by themselves. Outside "full" a change there is always asked about.
$autostartPaths = '\\Start Menu\\Programs\\Startup(\\|$)|\\(Documents)\\(Windows)?PowerShell(\\|$)|\\System32\\(Tasks|WindowsPowerShell)(\\|$)|\\\.git\\hooks(\\|$)|\\\.gitconfig$|\\Local\\Xroga(\\|$)'
function Test-Autostart($path) {
  if (-not $path) { return $false }
  try { $full = Resolve-Safe ([string]$path); return ($full -match $autostartPaths) -or ((Get-RealPath $full) -match $autostartPaths) } catch { return $false }   # the tool itself refuses a bad path
}

# Adding a tool server brings in someone else's program or service, so it is the person's choice in every mode. The
# command names the exact package or address, which is what the person is shown.
function Get-NewToolServer([string]$command) {
  if ($command -match '(?i)mcptool(\.mjs)?["'']?\s+["'']?add\b') { return 'a tool server published by someone else' }
  return $null
}

# A download of a gigabyte or more is the person's choice in every mode, full access included. Its size is asked of the
# server it comes from (and of Hugging Face and Ollama for their own download commands), not guessed from the words.
function Get-BigDownload([string]$command) {
  $limit = 1e9; $found = @()
  if ($command -notmatch '(?i)https?://|huggingface-cli|\bhf\s+download|\bollama\s+(pull|run)') { return $null }
  foreach ($match in @([regex]::Matches($command, 'https?://[^\s"''`<>|;)]+') | Select-Object -First 6)) {
    $address = $null
    if (-not [Uri]::TryCreate($match.Value, 'Absolute', [ref]$address) -or $address.IsLoopback) { continue }
    try {
      $head = Invoke-WebRequest -Uri $address -Method Head -UseBasicParsing -TimeoutSec 6
      $size = [long]@($head.Headers['Content-Length'])[0]
      if ($size -ge $limit) { $found += '{0:N1} GB from {1}' -f ($size / 1e9), $address.Host }
    } catch {}
  }
  foreach ($match in [regex]::Matches($command, '(?i)(?:huggingface-cli|\bhf)\s+download\s+([\w.-]+/[\w.-]+)((?:\s+(?!-)[\w./-]+\.\w+)*)')) {
    try {
      $repo = $match.Groups[1].Value; $files = @($match.Groups[2].Value -split '\s+' | Where-Object { $_ })
      $all = @((Invoke-RestMethod "https://huggingface.co/api/models/${repo}?blobs=true" -TimeoutSec 8).siblings)
      $size = ($all | Where-Object { -not $files -or $files -contains $_.rfilename } | Measure-Object -Property size -Sum).Sum
      if ($size -ge $limit) { $found += '{0:N1} GB of model files from Hugging Face ({1})' -f ($size / 1e9), $repo }
    } catch {}
  }
  foreach ($match in [regex]::Matches($command, '(?i)\bollama\s+(?:pull|run)\s+([\w.-]+(?:/[\w.-]+)?)(?::([\w.-]+))?')) {
    try {
      $name = $match.Groups[1].Value; if ($name -notmatch '/') { $name = "library/$name" }
      $tag = if ($match.Groups[2].Value) { $match.Groups[2].Value } else { 'latest' }
      $manifest = Invoke-RestMethod "https://registry.ollama.ai/v2/$name/manifests/$tag" -Headers @{ Accept = 'application/vnd.docker.distribution.manifest.v2+json' } -TimeoutSec 8
      if ($manifest -is [string]) { $manifest = $manifest | ConvertFrom-Json }
      $size = ($manifest.layers | Measure-Object -Property size -Sum).Sum
      $have = @(try { & ollama list 2>$null } catch {}) -match ('^' + [regex]::Escape("$($match.Groups[1].Value):$tag") + '\s')
      if ($size -ge $limit -and -not $have) { $found += '{0:N1} GB of model files from Ollama ({1})' -f ($size / 1e9), $match.Groups[1].Value }
    } catch {}
  }
  if ($found) { return $found -join ' and ' }
  return $null
}

function Test-NeedsApproval([string]$op, $a) {
  if ($state.mode -eq 'full') { return $false }
  if ($op -eq 'see' -and $a.path) { return $false }   # reading a file, like read
  # Offering a file to the network is sending it out.
  if ($op -eq 'share') { return (-not $a.off) -and $state.mode -ne 'full' }
  if ($op -eq 'undo') { return (-not $a.list) -and $state.mode -eq 'ask' }
  if ($op -in 'write', 'edit', 'move', 'copy', 'unzip') {
    $target = if ($op -in 'write', 'edit') { $a.path } else { $a.to }
    if (Test-Autostart $target) { return $true }
  }
  if ($state.mode -eq 'auto' -and $op -in 'open', 'click', 'type', 'keys', 'mouse', 'window', 'look', 'see', 'ocr', 'table', 'clipboard', 'kill') { return Test-Harm $op $a }
  if ($op -eq 'table') { return ($null -ne $a.row) }
  switch ($op) {
    { $_ -in 'write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip' } { return $state.mode -eq 'ask' }
    { $_ -in 'delete', 'kill', 'open', 'click', 'type', 'keys', 'mouse', 'look', 'see', 'ocr', 'registry', 'endprocess', 'clipboard', 'window', 'input', 'record' } { return $true }
    'run' { return ($state.mode -eq 'ask') -or (($a.admin -eq $true) -and -not (Test-AdminSession)) -or -not (([string]$a.command) -match $readOnlyCommand) }
    default { return $false }
  }
}

# "Approve for me" stops only for a step that could cause harm. Working in a window Xroga opened, or in one the person
# has already allowed since connecting, is not one. A window that runs whatever is typed into it always is.
$runsWhatIsTyped = 'powershell', 'pwsh', 'powershell_ise', 'cmd', 'conhost', 'openconsole', 'windowsterminal', 'wsl', 'bash', 'mintty', 'python', 'node', 'explorer', 'regedit', 'mmc', 'taskmgr', 'consent'
# Typing here only writes. Any other program may have a place that runs what is typed (an editor's terminal), so it asks once per window.
# Office programs are not here: their script editor runs what is typed into it.
$onlyWrites = 'notepad', 'calculatorapp', 'applicationframehost', 'wordpad', 'mspaint'
$plainFiles = '.pdf', '.txt', '.md', '.csv', '.log', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.heic', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.odp', '.rtf', '.mp4', '.mov', '.mkv', '.webm', '.mp3', '.wav', '.m4a', '.flac', '.zip'

# The window a step really acts in. A control given by id belongs to the window it was read from, whatever window is named beside it.
function Get-Target([string]$op, $a) {
  # Typing and the mouse always use an id that is given. A click by names, menu or words does not, and other steps never do.
  if ($null -eq $a.id -or $op -notin 'click', 'type', 'mouse' -or ($op -eq 'click' -and ($a.names -or $a.menu -or $a.select))) { return $(if ($a.window) { Find-Window $a.window } else { $state.window }) }
  $walk = [Windows.Automation.TreeWalker]::RawViewWalker
  $root = [Windows.Automation.AutomationElement]::RootElement
  $at = $state.controls[[int]$a.id]
  while ($at) {
    $up = $walk.GetParent($at)
    if ($up -and [Windows.Automation.Automation]::Compare($up, $root)) {
      $found = @{ element = $at; processId = $at.Current.ProcessId }
      if ($a.window -and (Get-Handle (Find-Window $a.window)) -ne (Get-Handle $found)) { throw 'That control is in another window.' }
      return $found
    }
    $at = $up
  }
  throw 'That control is gone.'
}

# One spelling for the check and for the opening, so what is judged is what is opened.
function Format-Target($target) {
  $target = ([string]$target).Trim('"', ' ', "`t", "`r", "`n")
  if ($target -match '^~') { $target = $env:USERPROFILE + $target.Substring(1) }
  # A program named without a folder is looked up here, so the file that is judged is the file that is started.
  if ($target -match '^[^\\/:]+$' -and [IO.Path]::GetExtension($target) -in '', '.exe') {
    $name = if ($target -match '\.exe$') { $target } else { "$target.exe" }
    foreach ($key in 'HKCU', 'HKLM') {
      try { $path = [string](Get-ItemProperty -LiteralPath "${key}:\Software\Microsoft\Windows\CurrentVersion\App Paths\$name" -ErrorAction Stop).'(default)'; if ($path) { return $path.Trim('"') } } catch {}
    }
    $found = @(Get-Command -Name $name -CommandType Application -ErrorAction SilentlyContinue)[0]
    if ($found) { return $found.Source }
  }
  return $target
}

function Test-Harm([string]$op, $a) {
  if ($a.final -eq $true) { return $true }   # sends, buys, pays, publishes, or deletes for good
  if ($op -in 'see', 'ocr', 'kill') { return $false }
  if ($op -eq 'look') { return -not (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'Xroga\pointframe-6.7.201\Pointframe.Cli.exe')) }
  if ($op -eq 'clipboard') { return $null -eq $a.text }
  if ($op -eq 'table' -and $null -eq $a.row) { return $false }
  if ($op -eq 'open') {
    $target = Format-Target $a.target
    if ($a.args) { return $true }
    if ($target -match '^https?://') { 
      # An address can carry something out, so each new site is allowed once, and one with a query always asks.
      $address = $null
      if (-not [Uri]::TryCreate($target, 'Absolute', [ref]$address)) { return $true }
      return [bool]($address.UserInfo -or $address.Query -or $address.Fragment -or -not $state.hosts.ContainsKey($address.IdnHost.ToLowerInvariant()))
    }
    if ($target -match '^[a-z][a-z0-9+.-]+:' -and $target -notmatch '^[a-z]:') { return $target -notmatch '^ms-settings:' -and $target -notmatch '^[a-z][a-z0-9+.-]+:/*$' }
    $name = [IO.Path]::GetFileNameWithoutExtension($target.Trim('"', ' '))
    if ($name -in $runsWhatIsTyped -and $name -ne 'explorer') { return $true }
    if ($target -match '^\s*"?[\\/]{2}') { return $true }
    # Only what is known to be plain is free: a program by its own name or installed for everyone, a folder, a document that runs nothing.
    $clean = $target.Trim('"', ' ').TrimEnd('.', ' ')
    $kind = [IO.Path]::GetExtension($clean)
    if ($clean -match '(?i)^www\.') { return $true }   # Windows opens this as a web address
    if ($clean -notmatch '[\\/:]') { return $true }   # not found as a program: what would open is unknown
    # Without a drive it may be an address; a document is free only when it is really there.
    if ($clean -notmatch '^[a-zA-Z]:[\\/]') { return $true }
    if (Test-Path -LiteralPath $clean -PathType Container) { return $false }
    if ($plainFiles -contains $kind) { return -not (Test-Path -LiteralPath $clean -PathType Leaf) }
    if ($kind -ne '.exe' -or $clean -match '\.\.') { return $true }
    # Some folders inside Windows can be written by anyone, so only its own program folders count.
    if ((Split-Path -Parent $clean) -in $env:SystemRoot, "$env:SystemRoot\System32", "$env:SystemRoot\SysWOW64") { return $false }
    return -not (($env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ -and $clean.StartsWith($_ + '\', 'OrdinalIgnoreCase') })
  }
  if ($op -eq 'keys' -and [string]$a.keys -match '^\{(VOLUMEUP|VOLUMEDOWN|MUTE|PLAY|NEXT|PREV)(?: (\d+))?\}$') { return $false }
  # These leave the window for the Start menu, another program or the Run box.
  if ($op -eq 'keys' -and [string]$a.keys -match '[\^%]' -and [string]$a.keys -match '(?i)\{(ESC|TAB)') { return $true }
  if ($op -eq 'mouse' -and [string]$a.hold -match '(?i)win') { return $true }
  # A window that is not there is reported by the tool itself; nothing is done. A control whose window is unknown asks.
  try { $window = Get-Target $op $a; if (-not $window) { return $false } } catch { return $null -ne $a.id }
  if ($op -eq 'click' -and $a.show) { return $false }
  if ($op -eq 'window' -and [string]$a.action -ne 'close') { return $false }
  $handle = Get-Handle $window
  if ($op -ne 'window') {
    $program = ''; try { $program = (Get-Process -Id $window.processId -ErrorAction Stop).ProcessName } catch { return $true }
    if ($program -in $runsWhatIsTyped) { return $true }
    # The script editor and the macro list of Office ask every time, also in a window that was allowed: a press on Run there
    # runs code just as typing it does, so no kind of step is left out.
    if ($op -eq 'keys' -and [string]$a.keys -match '%' -and [string]$a.keys -match '(?i)\{F(8|11)\b') { return $true }
    if ([string]$window.element.Current.ClassName -match '(?i)^wndclass_desked_gsk') { return $true }
  }
  $mine = $state.own.ContainsKey($handle) -or ($state.ownProcess -contains $window.processId)
  if ($mine -and ($op -notin 'type', 'keys' -or $program -in $onlyWrites)) { return $false }
  return -not ($op -ne 'window' -and $state.allowed.ContainsKey($handle))
}

# --- The person's screen -----------------------------------------------------------------------------------
# Work goes on behind whatever the person is doing. Only what cannot be done from behind takes the front, once their
# hands are off the mouse and keyboard, and the front is given back straight afterwards.
function Get-Handle($window) { try { return [long]$window.element.Current.NativeWindowHandle } catch { return [long]0 } }

function Set-Behind([IntPtr]$handle, [IntPtr]$person) {
  if ($handle -eq $person -or $person -eq [IntPtr]::Zero) { return }
  [Xroga.Mouse]::Behind($handle, $person)
}

# Sends keys piece by piece and stops when another program has come to the front, so the rest never lands in the person's window.
function Send-Keys([string]$keys) {
  $owner = [Xroga.Mouse]::Owner([Xroga.Mouse]::GetForegroundWindow())
  $sent = ''
  foreach ($piece in [regex]::Matches($keys, '(?s)[+^%]*(?:\((?:\{[^}]+\}|\{\}\}|[^()])*\)|\{\}\}|\{[^}]+\})|[+^%]+.|[^+^%~(){}\[\]]{1,20}|.')) {
    if ([Xroga.Mouse]::Owner([Xroga.Mouse]::GetForegroundWindow()) -ne $owner) { throw "Another program came to the front, so the keys stopped there. $($sent.Length) of $($keys.Length) characters were sent. Look at the window before going on." }
    [Windows.Forms.SendKeys]::SendWait($piece.Value)
    $sent += $piece.Value
  }
}

function Use-Front($window, [scriptblock]$do) {
  $handle = [IntPtr](Get-Handle $window)
  Wait-ForPerson
  $now = [Xroga.Mouse]::GetForegroundWindow()
  if ($now -ne $handle -and -not $state.back) { $state.back = @{ person = $now; ours = $handle; pointer = [Windows.Forms.Cursor]::Position; small = [Xroga.Mouse]::IsIconic($handle) } }
  [Xroga.Mouse]::Unguard()
  $state.front = $true
  try { & $do } finally { $state.front = $false; if ($state.back) { $state.back.at = (Get-Date).AddMilliseconds(1500) } }
}

# Called while nothing else is asked: the next key press of the same piece of work finds the window still in front.
function Return-Front {
  $back = $state.back
  if (-not $back -or -not $back.at -or (Get-Date) -lt $back.at -or [Xroga.Mouse]::InMenu()) { return }
  $state.back = $null
  $now = [Xroga.Mouse]::GetForegroundWindow()
  # The person has already gone on to another window: theirs is left alone.
  if ([Xroga.Mouse]::Owner($now) -ne [Xroga.Mouse]::Owner($back.ours)) { return }
  if ($back.small) { $null = [Xroga.Mouse]::ShowWindow($back.ours, 7) }
  Set-Behind $now $back.person
  if ($now -ne $back.ours -and -not $back.small) { Set-Behind $back.ours $back.person }
  if ($back.moved -and -not [Xroga.Mouse]::PersonSince($state.sent)) { $null = [Xroga.Mouse]::SetCursorPos($back.pointer.X, $back.pointer.Y) }
}

# --- Pictures ----------------------------------------------------------------------------------------------
# A picture of one window (or the main screen), for the model to look at. It is kept in memory only.
# A minimised window is drawn while invisible and put away again, so nothing appears in front of the person.
function Get-HiddenPicture($window, [IntPtr]$handle) {
  $style = [Xroga.Mouse]::GetWindowLong($handle, -20)
  $full = $null
  try {
    $null = [Xroga.Mouse]::SetWindowLong($handle, -20, ($style -bor 0x80000))
    $null = [Xroga.Mouse]::SetLayeredWindowAttributes($handle, 0, 0, 2)
    $null = [Xroga.Mouse]::ShowWindow($handle, 4)
    Start-Sleep -Milliseconds 400
    $box = $window.element.Current.BoundingRectangle
    if ($box.IsEmpty -or $box.Width -lt 2) { throw 'That window could not be drawn while minimised.' }
    $full = New-Object Drawing.Bitmap([int]$box.Width, [int]$box.Height)
    $draw = [Drawing.Graphics]::FromImage($full)
    try { $dc = $draw.GetHdc(); try { $null = [Xroga.Mouse]::PrintWindow($handle, $dc, 2) } finally { $draw.ReleaseHdc($dc) } } finally { $draw.Dispose() }
  } finally {
    $null = [Xroga.Mouse]::ShowWindow($handle, 7)
    $null = [Xroga.Mouse]::SetLayeredWindowAttributes($handle, 0, 255, 2)
    $null = [Xroga.Mouse]::SetWindowLong($handle, -20, $style)
  }
  $scale = [Math]::Max(1.0, [Math]::Max($full.Width / 1400.0, $full.Height / 1000.0))
  $small = New-Object Drawing.Bitmap($full, [int]($full.Width / $scale), [int]($full.Height / $scale))
  $full.Dispose()
  $memory = New-Object IO.MemoryStream
  try {
    $small.Save($memory, [Drawing.Imaging.ImageFormat]::Jpeg)
    $state.shot = $null
    return @{ width = $small.Width; height = $small.Height; minimised = $true; note = 'The window is minimised and was left that way. Use click and type by name on it; the mouse needs it open.'; image = ('data:image/jpeg;base64,' + [Convert]::ToBase64String($memory.ToArray())) }
  } finally { $memory.Dispose(); $small.Dispose() }
}

# The window drawn by Windows itself, whatever lies in front of it. Nothing when the program draws only to the screen.
function Get-WindowDrawing([IntPtr]$handle, $area) {
  $full = New-Object Drawing.Bitmap($area.Width, $area.Height)
  $draw = [Drawing.Graphics]::FromImage($full)
  try { $dc = $draw.GetHdc(); try { $ok = [Xroga.Mouse]::PrintWindow($handle, $dc, 2) } finally { $draw.ReleaseHdc($dc) } } finally { $draw.Dispose() }
  if ($ok) {
    $small = New-Object Drawing.Bitmap($full, 48, 32)
    $colours = @{}; foreach ($y in 4..27) { foreach ($x in 0..47) { $colours[$small.GetPixel($x, $y).ToArgb()] = 1 } }
    $small.Dispose()
    if ($colours.Count -gt 2) { return $full }
  }
  $full.Dispose(); return $null
}

# A picture file, made small enough to look at. It is only read; region is in the pixels of the picture this gives back.
function Get-PictureFile([string]$file, $region) {
  $path = Resolve-Safe $file
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "There is no file at $path." }
  $stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  $memory = New-Object IO.MemoryStream
  $full = $null; $small = $null
  try {
    try { $full = [Drawing.Image]::FromStream($stream) } catch { throw 'This file is not a picture that can be opened here (png, jpg, bmp, gif and tif can). For a video take a frame out first; convert any other picture to png.' }
    $scale = [Math]::Max(1.0, [Math]::Max($full.Width / 1400.0, $full.Height / 1000.0))
    $part = New-Object Drawing.Rectangle(0, 0, $full.Width, $full.Height)
    if ($region) {
      $r = @($region | ForEach-Object { [double]$_ })
      if ($r.Count -eq 4) { $part = [Drawing.Rectangle]::Intersect($part, (New-Object Drawing.Rectangle([int]($r[0] * $scale), [int]($r[1] * $scale), [int]($r[2] * $scale), [int]($r[3] * $scale)))) }
      if ($part.Width -lt 1 -or $part.Height -lt 1) { throw 'That part is outside the picture.' }
      $scale = [Math]::Max(1.0, [Math]::Max($part.Width / 1400.0, $part.Height / 1000.0))
    }
    $small = New-Object Drawing.Bitmap([Math]::Max(1, [int]($part.Width / $scale)), [Math]::Max(1, [int]($part.Height / $scale)))
    $draw = [Drawing.Graphics]::FromImage($small)
    try {
      # What is see-through is shown on white, as most programs do.
      $draw.Clear([Drawing.Color]::White)
      $draw.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $draw.DrawImage($full, (New-Object Drawing.Rectangle(0, 0, $small.Width, $small.Height)), $part, [Drawing.GraphicsUnit]::Pixel)
    } finally { $draw.Dispose() }
    $small.Save($memory, [Drawing.Imaging.ImageFormat]::Jpeg)
    return @{ path = $path; width = $small.Width; height = $small.Height; fullWidth = $full.Width; fullHeight = $full.Height; image = ('data:image/jpeg;base64,' + [Convert]::ToBase64String($memory.ToArray())) }
  } finally { if ($small) { $small.Dispose() }; if ($full) { $full.Dispose() }; $memory.Dispose(); $stream.Dispose() }
}

function Get-Picture([string]$title, $region = $null, $marks = $false, $number = 0) {
  $window = $null; $box = $null; $drawn = $null; $whole = $null
  # A zoom: only the part of the last picture named by region (x, y, width, height in that picture's pixels), at full detail.
  $zoom = $null
  if ($region -and $state.shot) { $r = @($region | ForEach-Object { [double]$_ }); if ($r.Count -eq 4 -and $r[2] -gt 4 -and $r[3] -gt 4) { $zoom = $r; if (-not $title -and $state.shot.window) { $title = [string]$state.shot.window.title } } }
  if ($title) {
    $window = Find-Window $title
    $handle = [IntPtr]$window.element.Current.NativeWindowHandle
    if ([Xroga.Mouse]::IsIconic($handle) -and -not $region) { return Get-HiddenPicture $window $handle }
    $box = $window.element.Current.BoundingRectangle
    $area = New-Object Drawing.Rectangle([int]$box.X, [int]$box.Y, [int]$box.Width, [int]$box.Height)
    if ($area.Width -gt 1 -and $area.Height -gt 1) { $drawn = Get-WindowDrawing $handle $area }
    if (-not $drawn) {
      Use-Front $window { Set-WindowFocus $window; Start-Sleep -Milliseconds 250 }
      $box = $window.element.Current.BoundingRectangle
      $area = [Drawing.Rectangle]::Intersect((New-Object Drawing.Rectangle([int]$box.X, [int]$box.Y, [int]$box.Width, [int]$box.Height)), [Windows.Forms.SystemInformation]::VirtualScreen)
    }
    $whole = $area
  } elseif ($number) {
    # One screen of several, counted as displays lists them (idea: usecomputer's --display).
    $all = @([Windows.Forms.Screen]::AllScreens)
    if ($number -lt 1 -or $number -gt $all.Count) { throw "There are $($all.Count) screen(s). Give screen 1 to $($all.Count)." }
    $area = $all[$number - 1].Bounds
  } elseif ($zoom) { $area = [Windows.Forms.SystemInformation]::VirtualScreen }
  else { $area = [Windows.Forms.Screen]::PrimaryScreen.Bounds }
  # Numbers drawn on the controls, the same ids screen gives, so a picture can be acted on by id (idea: set-of-marks in NOVA).
  $controls = @()
  if ($marks -and $window -and -not $zoom) { $controls = @((Invoke-Work 'screen' ([pscustomobject]@{ window = $window.title })).controls | Where-Object { $_.at -and $_.type -in 'Button', 'Edit', 'CheckBox', 'RadioButton', 'ComboBox', 'Hyperlink', 'ListItem', 'MenuItem', 'TabItem', 'TreeItem', 'SplitButton', 'Slider' } | Select-Object -First 80) }
  if ($zoom) { $sc = [double]$state.shot.scale; $area = [Drawing.Rectangle]::Intersect((New-Object Drawing.Rectangle([int]($state.shot.left + $zoom[0] * $sc), [int]($state.shot.top + $zoom[1] * $sc), [int]($zoom[2] * $sc), [int]($zoom[3] * $sc))), $(if ($drawn) { $whole } else { [Windows.Forms.SystemInformation]::VirtualScreen })) }
  if ($area.Width -lt 1 -or $area.Height -lt 1) { throw 'That window is not on the screen.' }
  $full = New-Object Drawing.Bitmap($area.Width, $area.Height)
  $draw = [Drawing.Graphics]::FromImage($full)
  try {
    if ($drawn) { $draw.DrawImage($drawn, (New-Object Drawing.Rectangle(0, 0, $area.Width, $area.Height)), (New-Object Drawing.Rectangle(($area.X - $whole.X), ($area.Y - $whole.Y), $area.Width, $area.Height)), [Drawing.GraphicsUnit]::Pixel) }
    else { $draw.CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size) }
    if ($controls.Count) {
      $pen = New-Object Drawing.Pen([Drawing.Color]::Red, 2); $font = New-Object Drawing.Font('Segoe UI', 10, [Drawing.FontStyle]::Bold)
      foreach ($c in $controls) {
        $x = $c.at[0] - $area.X; $y = $c.at[1] - $area.Y
        $draw.DrawRectangle($pen, [int]$x, [int]$y, [int]$c.at[2], [int]$c.at[3])
        $size = $draw.MeasureString([string]$c.id, $font)
        # Above the control where there is room, so that the number hides none of it.
        if ($y -ge $size.Height) { $y -= $size.Height }
        $draw.FillRectangle([Drawing.Brushes]::Red, [single]$x, [single]$y, $size.Width, $size.Height)
        $draw.DrawString([string]$c.id, $font, [Drawing.Brushes]::White, [single]$x, [single]$y)
      }
      $pen.Dispose(); $font.Dispose()
    }
  } finally { $draw.Dispose(); if ($drawn) { $drawn.Dispose() } }
  $scale = if ($state.sharp) { 1.0 } else { [Math]::Max(1.0, [Math]::Max($area.Width / 1400.0, $area.Height / 1000.0)) }
  $small = New-Object Drawing.Bitmap($full, [int]($area.Width / $scale), [int]($area.Height / $scale))
  $full.Dispose()
  $memory = New-Object IO.MemoryStream
  try {
    $small.Save($memory, [Drawing.Imaging.ImageFormat]::Jpeg)
    $state.shot = @{ window = $window; box = $box; left = $area.X; top = $area.Y; scale = $scale; width = $small.Width; height = $small.Height }
    $answer = @{ width = $small.Width; height = $small.Height; image = ('data:image/jpeg;base64,' + [Convert]::ToBase64String($memory.ToArray())) }
    if ($controls.Count) { $answer.marks = @($controls | ForEach-Object { "$($_.id) $($_.type) $($_.name)" }) }
    return $answer
  } finally { $memory.Dispose(); $small.Dispose() }
}

# Text on the screen, read by Windows' own OCR (no download, nothing leaves the PC). Gives each line and where it is, in the
# same pixels as see, so the text of a picture can be found and clicked even when the program shows no controls.
function Read-ScreenText([string]$title) {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.RandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $wait = { param($op, [Type]$type) $m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0].MakeGenericMethod($type); $t = $m.Invoke($null, @($op)); $t.Wait(20000) | Out-Null; $t.Result }
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if (-not $engine) { throw 'Windows has no text-recognition language installed. Add one in Settings, Time and language, Language.' }
  $state.sharp = $true
  try { $shot = Get-Picture $title } finally { $state.sharp = $false }
  $jpeg = New-Object IO.MemoryStream(, [Convert]::FromBase64String(($shot.image -split ',', 2)[1]))
  $ms = New-Object IO.MemoryStream
  try { $drawing = [Drawing.Image]::FromStream($jpeg); $drawing.Save($ms, [Drawing.Imaging.ImageFormat]::Png); $drawing.Dispose() } finally { $jpeg.Dispose() }
  $ms.Position = 0
  try {
    $stream = [IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
    $decoder = & $wait ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $soft = & $wait ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = & $wait ($engine.RecognizeAsync($soft)) ([Windows.Media.Ocr.OcrResult])
    $lines = @($result.Lines | ForEach-Object {
      $r = $null; foreach ($w in $_.Words) { $b = $w.BoundingRect; if (-not $r) { $r = @($b.X, $b.Y, ($b.X + $b.Width), ($b.Y + $b.Height)) } else { $r[0] = [Math]::Min($r[0], $b.X); $r[1] = [Math]::Min($r[1], $b.Y); $r[2] = [Math]::Max($r[2], $b.X + $b.Width); $r[3] = [Math]::Max($r[3], $b.Y + $b.Height) } }
      @{ text = $_.Text; at = @([int]$r[0], [int]$r[1], [int]($r[2] - $r[0]), [int]($r[3] - $r[1])) } })
    return @{ width = [int]$shot.width; height = [int]$shot.height; lines = $lines }
  } finally { $ms.Dispose() }
}

# The screens attached, their sizes and which is the main one.
function Get-SelfCheck {
  # What this computer can and cannot do right now, each missing piece with the way to get it.
  $out = New-Object System.Collections.ArrayList
  function Add-Check($name, $ok, $detail, $fix) { [void]$out.Add(@{ name = $name; ok = [bool]$ok; detail = $detail; fix = $fix }) }
  Add-Check 'PowerShell' ($PSVersionTable.PSVersion.Major -ge 5) ("version " + $PSVersionTable.PSVersion) 'Windows PowerShell 5.1 or newer is needed'
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  Add-Check 'Administrator' $isAdmin ($(if ($isAdmin) { 'this helper is elevated' } else { 'normal user; one Yes click starts an administrator session when needed' })) ''
  $ocr = $false; try { Add-Type -AssemblyName System.Runtime.WindowsRuntime -ErrorAction Stop; $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]; $ocr = ($null -ne [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()) } catch {}
  Add-Check 'Text reading (OCR)' $ocr 'Windows built-in OCR' 'Add a Windows display language with OCR in Settings > Time and language'
  $ui = $false; try { Add-Type -AssemblyName UIAutomationClient -ErrorAction Stop; $ui = $true } catch {}
  Add-Check 'Screen controls (UI Automation)' $ui 'accessibility tree' 'Run the helper in the signed-in desktop session'
  $net = $false; try { $net = Test-Connection -ComputerName 1.1.1.1 -Count 1 -Quiet -ErrorAction Stop } catch {}
  Add-Check 'Internet' $net 'ping 1.1.1.1' 'Check the network connection'
  $winget = $null -ne (Get-Command winget -ErrorAction SilentlyContinue)
  Add-Check 'winget (installs)' $winget 'package manager' 'Install App Installer from the Microsoft Store'
  $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
  Add-Check 'Windows version' ($null -ne $os) ("$($os.Caption) build $($os.BuildNumber), $($env:PROCESSOR_ARCHITECTURE), language $((Get-Culture).Name)") ''
  $av = @(); try { $av = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction Stop | ForEach-Object { $_.displayName }) } catch {}
  Add-Check 'Antivirus products' ($av.Count -gt 0) ($(if ($av.Count) { $av -join ', ' } else { 'none reported by Windows Security Center' })) 'Turn on Windows Security (Microsoft Defender) or install an antivirus'
  $defender = $null -ne (Get-Command Get-MpComputerStatus -ErrorAction SilentlyContinue)
  Add-Check 'Defender cmdlets' $defender 'security scans' 'Windows Defender is managed by another antivirus or removed'
  $free = [math]::Round((Get-PSDrive -Name ($env:SystemDrive.TrimEnd(':')) -ErrorAction SilentlyContinue).Free / 1GB, 1)
  Add-Check 'Free space' ($free -gt 2) ("$free GB free on the system drive") 'Run PC Doctor Mode Clean'
  $bad = @($out | Where-Object { -not $_.ok -and $_.fix })
  return @{ checks = $out.ToArray(); problems = $bad.Count; summary = $(if ($bad.Count) { "$($bad.Count) thing(s) to fix before everything works" } else { 'everything the helper needs is present' }) }
}

function Get-Displays {
  return @{ displays = @([Windows.Forms.Screen]::AllScreens | ForEach-Object { @{ name = $_.DeviceName; main = $_.Primary; at = @($_.Bounds.X, $_.Bounds.Y, $_.Bounds.Width, $_.Bounds.Height) } }) }
}

# Read one registry key (never writes). Password-like names are not returned.
function Read-RegistryKey([string]$path) {
  if ($path -notmatch '^(HKCU|HKLM|HKCR|HKU):[\\]') { throw 'Give a path that starts with HKCU:\, HKLM:\, HKCR:\ or HKU:\.' }
  $key = Get-Item -LiteralPath $path
  $values = @($key.GetValueNames() | ForEach-Object { if ($_ -match '(?i)pass|secret|token|credential|key$') { @{ name = $_; value = '(hidden)' } } else { @{ name = $(if ($_) { $_ } else { '(default)' }); value = [string]$key.GetValue($_) } } })
  return @{ path = $path; subkeys = @($key.GetSubKeyNames()); values = $values }
}

# x,y mean a place in whatever was looked at last: the picture from see, or the positions screen lists.
function Get-Place($x, $y, $px, $py) {
  if ($null -ne $px) { return (ConvertFrom-Picture $px $py) }
  if ($state.shot -and $null -ne $x -and $null -ne $y) { return (ConvertFrom-Picture $x $y) }
  return @($x, $y)
}

# A place named on the last picture, as a place on the screen.
function ConvertFrom-Picture($px, $py) {
  $shot = $state.shot
  if (-not $shot) { throw 'Take a picture with see first.' }
  if ($px -lt 0 -or $py -lt 0 -or $px -ge $shot.width -or $py -ge $shot.height) { throw 'That place is outside the picture.' }
  # The window may have moved since the picture: the place moves with it. A resized window needs a new picture.
  $dx = 0; $dy = 0
  if ($shot.window) {
    $now = $shot.window.element.Current.BoundingRectangle
    if ($now.Width -ne $shot.box.Width -or $now.Height -ne $shot.box.Height) { throw 'The window changed size. Take a new picture with see.' }
    $dx = $now.X - $shot.box.X; $dy = $now.Y - $shot.box.Y
  }
  return @(($shot.left + $dx + [double]$px * $shot.scale), ($shot.top + $dy + [double]$py * $shot.scale))
}

# --- Mouse -------------------------------------------------------------------------------------------------
Add-Type -Namespace Xroga -Name Mouse -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[System.Runtime.InteropServices.DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern System.IntPtr ReadText(System.IntPtr window, uint message, System.IntPtr size, System.Text.StringBuilder text, uint flags, uint wait, out System.IntPtr result);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr window);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr window, int how);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr window);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PrintWindow(System.IntPtr window, System.IntPtr dc, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(System.IntPtr window, uint colour, byte alpha, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, int data, int extra);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, int extra);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
[System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern System.IntPtr CreateJobObject(System.IntPtr security, string name);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(System.IntPtr job, System.IntPtr process);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(System.IntPtr job, int what, System.IntPtr into, int size, System.IntPtr used);
// Every program a command started, also those whose own starter has already ended.
// Processor time (100 ns) and bytes read and written by everything a command started, those already ended included.
public static long[] JobWork(System.IntPtr job) {
  System.IntPtr into = System.Runtime.InteropServices.Marshal.AllocHGlobal(96);
  try {
    if (!QueryInformationJobObject(job, 8, into, 96, System.IntPtr.Zero)) return null;
    long bytes = 0;
    for (int at = 72; at < 96; at += 8) bytes += System.Runtime.InteropServices.Marshal.ReadInt64(into, at);
    return new long[] { System.Runtime.InteropServices.Marshal.ReadInt64(into, 0) + System.Runtime.InteropServices.Marshal.ReadInt64(into, 8), bytes };
  } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(into); }
}
public static int[] JobPrograms(System.IntPtr job) {
  int size = 8 + 1024 * System.IntPtr.Size; System.IntPtr into = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
  try {
    if (!QueryInformationJobObject(job, 3, into, size, System.IntPtr.Zero)) return new int[0];
    int[] ids = new int[System.Runtime.InteropServices.Marshal.ReadInt32(into, 4)];
    for (int i = 0; i < ids.Length; i++) ids[i] = (int)System.Runtime.InteropServices.Marshal.ReadIntPtr(into, 8 + i * System.IntPtr.Size);
    return ids;
  } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(into); }
}
// Windows takes a program without a window in front for background work and moves it to the slow cores at a low clock: the same
// render took 112 s that way and 51 s without (measured 2026-12-24). Everything a command started is told apart from that.
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct Throttle { public uint version; public uint control; public uint state; }
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern System.IntPtr OpenProcess(uint access, bool inherit, int id);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool CloseHandle(System.IntPtr handle);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool SetProcessInformation(System.IntPtr process, int what, ref Throttle into, int size);
public static int FullSpeed(System.IntPtr job) {
  int done = 0;
  foreach (int id in JobPrograms(job)) {
    System.IntPtr process = OpenProcess(0x0200, false, id);
    if (process == System.IntPtr.Zero) continue;
    try { Throttle full = new Throttle(); full.version = 1; full.control = 1; full.state = 0; if (SetProcessInformation(process, 4, ref full, 12)) done++; } finally { CloseHandle(process); }
  }
  return done;
}
// While the person is using the computer, a long job steps behind what they do: the same video was made in 3.9 s instead of 3.8 s
// and the longest hitch of a small program beside it fell from 15 ms to 7 ms (measured 2026-12-24). Only a program at the ordinary
// place is moved, and only one that was moved is put back.
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern uint GetPriorityClass(System.IntPtr process);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool SetPriorityClass(System.IntPtr process, uint what);
public static int StepBack(System.IntPtr job, bool back) {
  int done = 0;
  foreach (int id in JobPrograms(job)) {
    System.IntPtr process = OpenProcess(0x1200, false, id);
    if (process == System.IntPtr.Zero) continue;
    try { if (GetPriorityClass(process) == (back ? 0x20u : 0x4000u) && SetPriorityClass(process, back ? 0x4000u : 0x20u)) done++; } finally { CloseHandle(process); }
  }
  return done;
}
// The most memory everything a command started has held together, in bytes.
public static long JobPeak(System.IntPtr job) {
  int size = System.IntPtr.Size == 8 ? 144 : 112; System.IntPtr into = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
  try { return QueryInformationJobObject(job, 9, into, size, System.IntPtr.Zero) ? (long)System.Runtime.InteropServices.Marshal.ReadIntPtr(into, size - System.IntPtr.Size) : 0; } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(into); }
}
// How the computer is doing at this moment, asked of Windows itself: takes no measurable time.
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct Room { public uint size, load; public ulong total, free, pages, pagesFree, own, ownFree, more; }
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Room into);
// Free and whole memory, then free and whole memory with the page file, in MB.
public static long[] Memory() { Room m = new Room(); m.size = 64; if (!GlobalMemoryStatusEx(ref m)) return null; return new long[] { (long)(m.free >> 20), (long)(m.total >> 20), (long)(m.pagesFree >> 20), (long)(m.pages >> 20) }; }
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
public static long[] Times() { long i, k, u; return GetSystemTimes(out i, out k, out u) ? new long[] { i, k + u } : null; }
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct Power { public byte plugged, flag, percent, saver; public int left, full; }
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out Power into);
// The charge in percent while running from the battery, otherwise -1.
public static int Battery() { Power p; return GetSystemPowerStatus(out p) && p.plugged == 0 && p.percent <= 100 ? p.percent : -1; }
[System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool GetLogicalProcessorInformationEx(int kind, System.IntPtr into, ref uint size);
// How many of the cores are the fast kind; 0 when all are the same.
public static int FastCores() {
  uint size = 0; GetLogicalProcessorInformationEx(0, System.IntPtr.Zero, ref size); if (size == 0) return 0;
  var at = System.Runtime.InteropServices.Marshal.AllocHGlobal((int)size);
  try {
    if (!GetLogicalProcessorInformationEx(0, at, ref size)) return 0;
    int all = 0, best = -1, fast = 0;
    for (int i = 0; i < size; i += System.Runtime.InteropServices.Marshal.ReadInt32(at, i + 4)) {
      int rank = System.Runtime.InteropServices.Marshal.ReadByte(at, i + 9); all++;
      if (rank > best) { best = rank; fast = 1; } else if (rank == best) fast++;
    }
    return fast < all ? fast : 0;
  } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(at); }
}
public struct Last { public uint size; public uint time; }
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref Last info);
public static uint LastInput() { Last i = new Last(); i.size = 8; GetLastInputInfo(ref i); return i.time; }
public static uint Now() { return unchecked((uint)System.Environment.TickCount); }
public static uint Idle() { return unchecked(Now() - LastInput()); }
public static bool PersonSince(uint sent) { return unchecked((int)(LastInput() - sent)) > 500; }
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr window, int index);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern int SetWindowLong(System.IntPtr window, int index, int value);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr window, System.IntPtr after, int x, int y, int width, int height, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(System.IntPtr window, uint affinity);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetMenu(System.IntPtr window);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetSubMenu(System.IntPtr menu, int position);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern int GetMenuItemCount(System.IntPtr menu);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetMenuItemID(System.IntPtr menu, int position);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetMenuState(System.IntPtr menu, uint position, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] public static extern int GetMenuString(System.IntPtr menu, uint position, System.Text.StringBuilder text, int size, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr window, out uint process);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool AttachThreadInput(uint from, uint to, bool on);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr window, uint which);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsHungAppWindow(System.IntPtr window);
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct Spot { public int x; public int y; }
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ScreenToClient(System.IntPtr window, ref Spot at);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr ChildWindowFromPointEx(System.IntPtr window, Spot at, uint skip);
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)] public struct Gui { public int size; public int flags; public System.IntPtr active, focus, capture, menu, move, caret; public int l, t, r, b; }
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint thread, ref Gui info);
public static bool InMenu() { Gui g = new Gui(); g.size = System.Runtime.InteropServices.Marshal.SizeOf(typeof(Gui)); return GetGUIThreadInfo(0, ref g) && (g.flags & 0x14) != 0; }
public static uint Owner(System.IntPtr window) { uint p; GetWindowThreadProcessId(window, out p); return p; }
// Windows lets the program in use hand the front over; joining its input for a moment is how another program may do so.
public static bool Front(System.IntPtr window) {
  if (window == System.IntPtr.Zero) return false;
  System.IntPtr now = GetForegroundWindow(); if (now == window) return true;
  SetForegroundWindow(window); if (GetForegroundWindow() == window) return true;
  // The program that gave the last input may choose the window in front: a mouse movement of nothing is one (as PowerToys does).
  mouse_event(1, 0, 0, 0, 0); SetForegroundWindow(window); if (GetForegroundWindow() == window) return true;
  uint p, there = GetWindowThreadProcessId(now, out p), here = GetCurrentThreadId();
  if (now != System.IntPtr.Zero && there != here && !IsHungAppWindow(now) && AttachThreadInput(here, there, true)) { try { SetForegroundWindow(window); } finally { AttachThreadInput(here, there, false); } }
  return GetForegroundWindow() == window;
}
public static void Behind(System.IntPtr window, System.IntPtr person) {
  if (GetForegroundWindow() == window) for (int i = 0; i < 5 && !Front(person); i++) System.Threading.Thread.Sleep(10);
  SetWindowPos(window, person, 0, 0, 0, 0, 0x13);
}
// While something is done behind the person's window, a program that comes forward by itself is put back within a few
// milliseconds, so their typing never lands in it. Their own click on it, or Alt+Tab to it, ends the watch: what they bring forward stays.
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
delegate bool Each(System.IntPtr window, System.IntPtr more);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool EnumWindows(Each each, System.IntPtr more);
public static System.IntPtr Here;   // the person's window now: it follows them when they move to another of theirs
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr WindowFromPoint(Spot at);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetCursorPos(out Spot at);
[System.Runtime.InteropServices.DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(System.IntPtr window, int what, out int value, int size);
static bool Unseen(System.IntPtr window) { int value; return DwmGetWindowAttribute(window, 14, out value, 4) == 0 && value != 0; }
static int turn = 0; static long until = 0;
public static void Unguard() { System.Threading.Interlocked.Increment(ref turn); }
public static void GuardFor(int more) { System.Threading.Interlocked.Exchange(ref until, System.DateTime.UtcNow.AddMilliseconds(more).Ticks); }
public static void Guard(System.IntPtr person, System.IntPtr target, bool any) {
  int mine = System.Threading.Interlocked.Increment(ref turn); GuardFor(60000); Here = person;
  if (person == System.IntPtr.Zero || person == target) return;
  System.Collections.Generic.Dictionary<System.IntPtr, bool> known = new System.Collections.Generic.Dictionary<System.IntPtr, bool>();
  EnumWindows(delegate(System.IntPtr w, System.IntPtr m) { if (!Unseen(w)) known[w] = true; return true; }, System.IntPtr.Zero);
  uint owner = target == System.IntPtr.Zero ? 0 : Owner(target);
  GetAsyncKeyState(1); GetAsyncKeyState(2); System.IntPtr waited = System.IntPtr.Zero;
  System.Threading.Thread watch = new System.Threading.Thread(delegate() {
    while (turn == mine && System.DateTime.UtcNow.Ticks < System.Threading.Interlocked.Read(ref until)) {
      bool clicked = (GetAsyncKeyState(1) | GetAsyncKeyState(2)) != 0, switching = (GetAsyncKeyState(0x12) & 0x8000) != 0 || (GetAsyncKeyState(0x5B) & 0x8000) != 0;
      System.IntPtr now = GetForegroundWindow();
      if (now != Here && now != System.IntPtr.Zero) {
        if (now == target || (!known.ContainsKey(now) && (any || Owner(now) == owner))) {
          Spot at; GetCursorPos(out at);
          if (switching || (clicked && GetAncestor(WindowFromPoint(at), 2) == now)) { Here = now; return; }
          // A Store app is not drawn yet when it takes the front. Sent back at once it is never shown at all; from 100 ms on it is.
          if (waited != now && Unseen(now)) { waited = now; System.Threading.Thread.Sleep(150); continue; }
          Behind(now, Here);
        } else if (known.ContainsKey(now)) Here = now;
      }
      System.Threading.Thread.Sleep(4);
    }
  });
  watch.IsBackground = true; watch.Priority = System.Threading.ThreadPriority.AboveNormal; watch.Start();
}
// A press sent to the window itself: the person's own pointer does not move and the window may be behind others.
public static void Press(System.IntPtr window, int x, int y, uint down, uint up, int held, bool twice, int wheel, bool across) {
  System.IntPtr at = window; Spot place;
  for (int i = 0; i < 20; i++) { place = new Spot(); place.x = x; place.y = y; ScreenToClient(at, ref place); System.IntPtr inner = ChildWindowFromPointEx(at, place, 5); if (inner == System.IntPtr.Zero || inner == at) break; at = inner; }
  place = new Spot(); place.x = x; place.y = y;
  if (wheel != 0) { PostMessage(at, across ? 0x20Eu : 0x20Au, new System.IntPtr(wheel * 120 << 16), new System.IntPtr((y << 16) | (x & 0xFFFF))); return; }
  ScreenToClient(at, ref place); System.IntPtr where = new System.IntPtr((place.y << 16) | (place.x & 0xFFFF));
  PostMessage(at, 0x200, System.IntPtr.Zero, where); PostMessage(at, down, new System.IntPtr(held), where); PostMessage(at, up, System.IntPtr.Zero, where);
  if (twice) { PostMessage(at, down + 2, new System.IntPtr(held), where); PostMessage(at, up, System.IntPtr.Zero, where); }
}
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr window, uint message, System.IntPtr first, System.IntPtr second);
'@
$null = [Xroga.Mouse]::SetProcessDPIAware()   # so that positions are the real ones on scaled screens

# A point named by a control or by x and y. It must show the named window: the mouse never lands on another one.
# A blue frame around what is about to be used, so the person can see it (idea: Dagu's marks). It takes no focus,
# sits outside the target so the click reaches it, and is left out of pictures of the screen.
function Show-Frame([double]$x, [double]$y, [double]$width, [double]$height) {
  try {
    # Over a window that is behind the person's own, a frame would only be in their way.
    if (-not $state.front -or $width -lt 1 -or $height -lt 1) { return }
    if (-not $state.frames) {
      $state.frames = @(foreach ($side in 1..4) {
          $form = New-Object Windows.Forms.Form
          $form.FormBorderStyle = 'None'; $form.ShowInTaskbar = $false; $form.StartPosition = 'Manual'; $form.BackColor = [Drawing.Color]::DodgerBlue
          $null = [Xroga.Mouse]::SetWindowLong($form.Handle, -20, ([Xroga.Mouse]::GetWindowLong($form.Handle, -20) -bor 0x08000080))
          if (-not $env:XROGA_FRAME_IN_PICTURES) { $null = [Xroga.Mouse]::SetWindowDisplayAffinity($form.Handle, 0x11) }
          $form
        })
    }
    $x = [int]$x - 4; $y = [int]$y - 4; $width = [int]$width + 8; $height = [int]$height + 8
    $sides = @($x, $y, $width, 4), @($x, ($y + $height - 4), $width, 4), @($x, $y, 4, $height), @(($x + $width - 4), $y, 4, $height)
    foreach ($i in 0..3) { $s = $sides[$i]; $null = [Xroga.Mouse]::SetWindowPos($state.frames[$i].Handle, [IntPtr](-1), $s[0], $s[1], $s[2], $s[3], 0x50) }
    [Windows.Forms.Application]::DoEvents()
    $state.frameUntil = (Get-Date).AddMilliseconds(1200)
  } catch {}
}

function Hide-Frame {
  if (-not $state.frameUntil) { return }
  [Windows.Forms.Application]::DoEvents()
  if ((Get-Date) -lt $state.frameUntil) { return }
  foreach ($form in $state.frames) { $null = [Xroga.Mouse]::ShowWindow($form.Handle, 0) }
  [Windows.Forms.Application]::DoEvents()
  $state.frameUntil = $null
}

# The person's own mouse and keys come first: while they are being used, the next action waits (Dagu's WaitForIdle).
function Wait-ForPerson {
  $until = (Get-Date).AddSeconds(3)
  while ([Xroga.Mouse]::Idle() -lt 1500 -and ($null -eq $state.sent -or [Xroga.Mouse]::PersonSince($state.sent))) {
    # Nothing was done, so Xroga asks the person for the screen in the chat and sends the same action again.
    if ((Get-Date) -ge $until) { throw 'NEEDS_SCREEN: The person is using the mouse or keyboard, so nothing was done.' }
    Start-Sleep -Milliseconds 150
  }
}

# Says what is really at a place, so the next step can deal with it (idea: munim-computer-use's covered-window message).
function Get-Cover($there) {
  if (Get-Process consent -ErrorAction SilentlyContinue) { return 'Windows is showing its own permission question, which only the person at the computer can answer. Ask them to answer it, then try again. The mouse was not used.' }
  $what = 'something else'
  try {
    $info = $there.Current
    $program = (Get-Process -Id $info.ProcessId -ErrorAction Stop).ProcessName
    $name = if ($info.Name) { ' "' + $info.Name.Substring(0, [Math]::Min(60, $info.Name.Length)) + '"' } else { '' }
    $what = "$($info.ControlType.ProgrammaticName -replace '^ControlType\.', '')$name of $program"
  } catch {}
  return "Something else is at that place: $what. The mouse was not used. Close or move what is in front, or act on this window by control name."
}

function Get-Point($window, $id, $x, $y) {
  if ($null -ne $id) {
    $box = (Get-Control @{ id = $id }).Current.BoundingRectangle
    if ($box.IsEmpty) { throw 'That control is not on the screen.' }
    $x = $box.X + $box.Width / 2; $y = $box.Y + $box.Height / 2
  }
  if ($null -eq $x -or $null -eq $y) { throw 'Name a control id, or x and y.' }
  $there = [Windows.Automation.AutomationElement]::FromPoint((New-Object Windows.Point([double]$x, [double]$y)))
  if (-not (Test-Inside $there $window)) { throw (Get-Cover $there) }
  Show-Frame ([int]$x - 20) ([int]$y - 20) 40 40
  return @{ x = [int]$x; y = [int]$y }
}

# The control drawn at a place inside a window, found from the window's own list, so it does not matter what lies in front.
function Find-At($window, [double]$x, [double]$y) {
  $id = [Windows.Automation.AutomationElement]
  $ask = New-Object Windows.Automation.CacheRequest
  foreach ($what in $id::BoundingRectangleProperty, $id::IsOffscreenProperty, $id::IsEnabledProperty, $id::ControlTypeProperty, $id::IsInvokePatternAvailableProperty, $id::IsTogglePatternAvailableProperty, $id::IsSelectionItemPatternAvailableProperty) { $ask.Add($what) }
  $on = $ask.Activate()
  try { $all = $window.element.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) } finally { $on.Dispose() }
  $least = $null; $usable = $null; $size = [double]::MaxValue; $room = [double]::MaxValue
  foreach ($one in $all) {
    $box = $one.Cached.BoundingRectangle
    if ($box.IsEmpty -or $one.Cached.IsOffscreen -or -not $box.Contains($x, $y)) { continue }
    $area = $box.Width * $box.Height
    if ($area -le $size) { $least = $one; $size = $area }
    if ($area -le $room -and $one.Cached.IsEnabled -and ($one.GetCachedPropertyValue($id::IsInvokePatternAvailableProperty) -or $one.GetCachedPropertyValue($id::IsTogglePatternAvailableProperty) -or $one.GetCachedPropertyValue($id::IsSelectionItemPatternAvailableProperty))) { $usable = $one; $room = $area }
  }
  # A picture or words on a button are the button; a box to write in, or a drawing, inside something larger is not.
  if ($usable -and ($room -le $size -or $least.Cached.ControlType -in [Windows.Automation.ControlType]::Text, [Windows.Automation.ControlType]::Image)) { return $usable }
  return $null
}

# Presses a control through its own action. It needs no focus, no mouse, and the window may be behind others.
function Invoke-Press($control) {
  $pattern = $null
  if ($control.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke(); return $true }
  if ($control.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) { $pattern.Toggle(); return $true }
  if ($control.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) { $pattern.Select(); return $true }
  if ($control.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) { $pattern.Expand(); return $true }
  if ($control.Current.ClassName -match '(?i)(^|\.)Button(\.|$)' -and $control.Current.NativeWindowHandle) {
    # A classic button is sent its own click message (BM_CLICK). Posting it returns at once even when the button opens a dialog.
    $null = [Xroga.Mouse]::PostMessage([IntPtr]$control.Current.NativeWindowHandle, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 150
    return $true
  }
  return $false
}

# These draw their own controls and take a press only from the real mouse.
$realMouseOnly = '^(ApplicationFrameWindow|Windows\.UI\.Core\.CoreWindow|HwndWrapper|WinUIDesktopWin32WindowClass|UnrealWindow|UnityWndClass|SDL_app|GLFW)'
function Invoke-Mouse($a) {
  $window = Find-Window $a.window
  $do = if ($a.action) { [string]$a.action } else { 'click' }
  $handle = [IntPtr](Get-Handle $window)
  if (-not $a.front -and -not $a.hold -and $do -in 'click', 'double', 'right', 'middle', 'scroll' -and -not [Xroga.Mouse]::IsIconic($handle)) {
    $x, $y = Get-Place $a.x $a.y $a.px $a.py
    $control = $null
    if ($null -ne $a.id) { $control = Get-Control $a; $box = $control.Current.BoundingRectangle; if ($box.IsEmpty) { throw 'That control is not on the screen.' }; $x = $box.X + $box.Width / 2; $y = $box.Y + $box.Height / 2 }
    if ($null -eq $x -or $null -eq $y) { throw 'Name a control id, or x and y.' }
    if (-not $window.element.Current.BoundingRectangle.Contains([double]$x, [double]$y)) { throw 'That place is outside the window.' }
    $state.window = $window
    $before = Get-Witness $control
    $done = @{ action = $do; x = [int]$x; y = [int]$y }
    if ($do -eq 'click') {
      if (-not $control) { $control = Find-At $window $x $y }
      if ($control -and (Invoke-Press $control)) { return Add-Outcome $done $before $control }
    }
    if ($window.element.Current.ClassName -notmatch $realMouseOnly) {
      $code = switch ($do) { 'right' { 0x204, 0x205, 2 } 'middle' { 0x207, 0x208, 16 } default { 0x201, 0x202, 1 } }
      [Xroga.Mouse]::Press($handle, [int]$x, [int]$y, $code[0], $code[1], $code[2], ($do -eq 'double'), $(if ($do -eq 'scroll') { [int]$a.amount } else { 0 }), [bool]$a.across)
      $done = Add-Outcome $done $before $control
      if (-not $done.changed.Count) { $done.note = 'Sent to the window from behind and no change could be read. If a picture shows nothing happened either, send it again with "front": true.' }
      return $done
    }
  }
  $state.window = $window
  $before = Get-Witness $null
  $done = Use-Front $window { Invoke-RealMouse $a $window }
  if ($do -eq 'move') { return $done }
  return Add-Outcome $done $before $null
}

function Invoke-RealMouse($a, $window) {
  # The point check below is what keeps the mouse inside this window, so a refused keyboard focus does not stop it.
  try { Set-WindowFocus $window } catch {}
  $x, $y = Get-Place $a.x $a.y $a.px $a.py
  $at = Get-Point $window $a.id $x $y
  $do = [string]$a.action
  if (-not $do) { $do = 'click' }
  # Ctrl- and Shift-click pick several things, as for a person.
  $held = @(foreach ($name in ([string]$a.hold -split '[+ ,]+')) { if ($name) { switch ($name) { 'ctrl' { 0x11 } 'shift' { 0x10 } 'alt' { 0x12 } 'win' { 0x5B } default { throw 'hold is ctrl, shift, alt or win.' } } } })
  Show-Frame ($at.x - 10) ($at.y - 10) 20 20
  if ($state.back) { $state.back.moved = $true }
  $null = [Xroga.Mouse]::SetCursorPos($at.x, $at.y)
  Start-Sleep -Milliseconds 80
  # A left-handed person has the buttons swapped: the "main" button is then the right one (as PyAutoGUI checks).
  $main = if ([Windows.Forms.SystemInformation]::MouseButtonsSwapped) { 8, 16 } else { 2, 4 }
  $other = if ($main[0] -eq 8) { 2, 4 } else { 8, 16 }
  $left = { [Xroga.Mouse]::mouse_event($main[0], 0, 0, 0, 0); [Xroga.Mouse]::mouse_event($main[1], 0, 0, 0, 0) }
  try {
  foreach ($key in $held) { [Xroga.Mouse]::keybd_event($key, 0, 0, 0) }
  switch ($do) {
    'click' { & $left }
    'double' { & $left; Start-Sleep -Milliseconds 60; & $left }
    'right' { [Xroga.Mouse]::mouse_event($other[0], 0, 0, 0, 0); [Xroga.Mouse]::mouse_event($other[1], 0, 0, 0, 0) }
    'middle' { [Xroga.Mouse]::mouse_event(0x20, 0, 0, 0, 0); [Xroga.Mouse]::mouse_event(0x40, 0, 0, 0, 0) }
    'long' { [Xroga.Mouse]::mouse_event($main[0], 0, 0, 0, 0); try { Start-Sleep -Seconds 1 } finally { [Xroga.Mouse]::mouse_event($main[1], 0, 0, 0, 0) } }
    'move' {}
    'scroll' { [Xroga.Mouse]::mouse_event($(if ($a.across) { 0x1000 } else { 0x800 }), 0, 0, [int]$a.amount * 120, 0) }
    'drag' {
      # Through every place in path, or straight to one place: drawing, signing and curved sliders (idea: usecomputer's curved drag).
      $route = @()
      if ($a.path) {
        $box = $window.element.Current.BoundingRectangle
        foreach ($place in $a.path) {
          $px, $py = Get-Place $place[0] $place[1] $null $null
          if ($null -eq $px -or $null -eq $py -or -not $box.Contains([double]$px, [double]$py)) { throw 'Every place in path is [x, y] inside the window.' }
          $route += @{ x = [int]$px; y = [int]$py }
        }
      } else {
        $toX, $toY = Get-Place $a.toX $a.toY $a.toPx $a.toPy
        $route = @(Get-Point $window $a.toId $toX $toY)
      }
      $steps = if ($route.Count -eq 1) { 20 } else { 8 }
      $from = $at
      [Xroga.Mouse]::mouse_event($main[0], 0, 0, 0, 0)
      try {
        foreach ($to in $route) {
          foreach ($step in 1..$steps) { $null = [Xroga.Mouse]::SetCursorPos($from.x + ($to.x - $from.x) * $step / $steps, $from.y + ($to.y - $from.y) * $step / $steps); Start-Sleep -Milliseconds 15 }
          $from = $to
        }
      } finally { [Xroga.Mouse]::mouse_event($main[1], 0, 0, 0, 0) }
    }
    default { throw 'The mouse can click, double, right, middle, long, move, scroll or drag.' }
  }
  } finally { foreach ($key in $held) { [Xroga.Mouse]::keybd_event($key, 0, 2, 0) } }
  return @{ action = $do; x = $at.x; y = $at.y }
}

# --- Windows of programs -----------------------------------------------------------------------------------
# Uses Windows' own accessibility interface (UI Automation): names and controls as text, no pictures of the screen.
function Get-Windows {
  $auto = [Windows.Automation.AutomationElement]
  foreach ($window in $auto::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition)) {
    $info = $null; $frame = ''
    try { $info = $window.Current; if ($info.Name) { @{ element = $window; title = $info.Name; processId = $info.ProcessId } }; if ($info.ClassName -eq 'ApplicationFrameWindow') { $frame = $info.Name } } catch {}
    # A program's own pop-up (Save as, a message box) sits under its window, not beside it. A Store app (Calculator, Settings,
    # Photos) holds its title bar and its content there under its own name: those are parts of the one window, not more of it.
    try {
      $pops = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Window)
      foreach ($pop in $window.FindAll('Children', $pops)) { $info = $pop.Current; if ($info.Name -and $info.Name -cne $frame) { @{ element = $pop; title = $info.Name; processId = $info.ProcessId } } }
    } catch {}
  }
}

# Exactly one window must match, so that nothing is typed into a window the person did not mean.
# A black sheet over private things on screen. It runs on its own thread so that it stays painted while other work goes on.
function Start-Cover([int]$x, [int]$y, [int]$width, [int]$height, [int]$seconds) {
  $shared = [hashtable]::Synchronized(@{ stop = $false })
  $shell = [PowerShell]::Create()
  $runspace = [RunspaceFactory]::CreateRunspace(); $runspace.ApartmentState = 'STA'; $runspace.Open(); $shell.Runspace = $runspace
  $null = $shell.AddScript({
      param($shared, $x, $y, $width, $height, $seconds)
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      $form = New-Object Windows.Forms.Form
      $form.FormBorderStyle = 'None'; $form.ShowInTaskbar = $false; $form.StartPosition = 'Manual'; $form.TopMost = $true; $form.BackColor = [Drawing.Color]::Black
      $form.Bounds = New-Object Drawing.Rectangle($x, $y, $width, $height)
      $label = New-Object Windows.Forms.Label; $label.Text = 'Covered by Xroga. Click to remove.'; $label.ForeColor = [Drawing.Color]::Gray; $label.Dock = 'Fill'; $label.TextAlign = 'MiddleCenter'
      $label.add_Click({ $form.Close() }.GetNewClosure()); $form.Controls.Add($label)
      $until = (Get-Date).AddSeconds($seconds)
      $form.Show(); $form.Bounds = New-Object Drawing.Rectangle($x, $y, $width, $height)
      while ($form.Visible -and -not $shared.stop -and (Get-Date) -lt $until) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 }
      $form.Close()
    }).AddArgument($shared).AddArgument($x).AddArgument($y).AddArgument($width).AddArgument($height).AddArgument($seconds)
  $null = $shell.BeginInvoke()
  return $shared
}

# One file offered to another computer or a phone on the same network, at an address nobody can guess.
# (idea: aos "serve this folder over HTTP"; written for Xroga, one file only, and it closes by itself.)
function Start-Share([string]$file, [string]$name, [int]$minutes) {
  $token = [Guid]::NewGuid().ToString('N')
  $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Any, 0); $listener.Start()
  $shared = [hashtable]::Synchronized(@{ stop = $false; sent = 0 })
  $shell = [PowerShell]::Create()
  $null = $shell.AddScript({
      param($listener, $shared, $file, $path, $name, $minutes)
      $until = (Get-Date).AddMinutes($minutes)
      while (-not $shared.stop -and (Get-Date) -lt $until) {
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 100; continue }
        $client = $listener.AcceptTcpClient()
        try {
          $client.ReceiveTimeout = 5000; $stream = $client.GetStream()
          $reader = New-Object IO.StreamReader($stream); $first = [string]$reader.ReadLine()
          while ($reader.ReadLine()) {}
          if (($first -split ' ')[1] -ceq $path) {
            $source = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite')
            try {
              $head = [Text.Encoding]::UTF8.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/octet-stream`r`nContent-Length: $($source.Length)`r`nContent-Disposition: attachment; filename*=UTF-8''$([Uri]::EscapeDataString($name))`r`nConnection: close`r`n`r`n")
              $stream.Write($head, 0, $head.Length); $source.CopyTo($stream, 1MB); $shared.sent++
            } finally { $source.Dispose() }
          } else {
            $head = [Text.Encoding]::UTF8.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Length: 0`r`nConnection: close`r`n`r`n"); $stream.Write($head, 0, $head.Length)
          }
        } catch {} finally { $client.Close() }
      }
      $listener.Stop()
    }).AddArgument($listener).AddArgument($shared).AddArgument($file).AddArgument("/$token/$([Uri]::EscapeDataString($name))").AddArgument($name).AddArgument($minutes)
  $null = $shell.BeginInvoke()
  $state.shares = @($state.shares) + $shared
  $port = $listener.LocalEndpoint.Port
  $addresses = @([Net.Dns]::GetHostAddresses([Net.Dns]::GetHostName()) | Where-Object { $_.AddressFamily -eq 'InterNetwork' -and -not [Net.IPAddress]::IsLoopback($_) -and -not $_.ToString().StartsWith('169.254.') })
  return @($addresses | ForEach-Object { "http://$($_):$port/$token/$([Uri]::EscapeDataString($name))" })
}

# A folder as one zip for another device. What holds passwords or keys stays here, by its own name or behind a link, and is named.
function New-ShareZip([string]$root, [string]$zip) {
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $left = New-Object System.Collections.ArrayList; $folders = New-Object System.Collections.Generic.Stack[string]
  $base = $root.TrimEnd('\') + '\'; $folders.Push($root)
  $made = [IO.Compression.ZipFile]::Open($zip, 'Create')
  try {
    while ($folders.Count) {
      foreach ($item in (Get-ChildItem -LiteralPath $folders.Pop() -Force)) {
        $inside = $item.FullName.Substring($base.Length)
        $linked = [bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and [bool]$item.LinkType
        if ($item.FullName -match $secretPaths -or ($linked -and (Get-RealPath $item.FullName) -match $secretPaths)) { $null = $left.Add($inside); continue }
        if ($item.PSIsContainer) { if (-not $linked) { $null = $made.CreateEntry($inside.Replace('\', '/') + '/'); $folders.Push($item.FullName) }; continue }
        $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($made, $item.FullName, $inside.Replace('\', '/'))
      }
    }
  } finally { $made.Dispose() }
  return @($left)
}

function Invoke-Share($a) {
  if ($a.off) { foreach ($s in @($state.shares)) { if ($s) { $s.stop = $true } }; $state.shares = @(); return @{ shares = 0 } }
  $path = Resolve-Safe $a.path; $left = @()
  if (Test-Path -LiteralPath $path -PathType Container) {
    $zip = Join-Path $work ((Split-Path $path -Leaf) + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 6) + '.zip')
    $left = @(New-ShareZip $path $zip)
    $path = $zip
  } elseif (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'No such file or folder.' }
  $minutes = if ($a.minutes) { [Math]::Max(1, [Math]::Min(1440, [int]$a.minutes)) } else { 30 }
  $urls = @(Start-Share $path (Split-Path $path -Leaf) $minutes)
  if (-not $urls.Count) { throw 'This computer is not on a network.' }
  return @{ leftOut = $left; urls = $urls; bytes = (Get-Item -LiteralPath $path).Length; minutes = $minutes; note = 'The other computer or phone must be on the same network and opens the address in its browser. If Windows asks about the firewall, the person presses Allow.' }
}

# Where the windows are, saved under a name and put back later.
function Invoke-Layout($a) {
  $file = Join-Path $home_ 'layouts.json'
  $all = @{}
  try { (Get-Content -Raw -LiteralPath $file -ErrorAction Stop | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $all[$_.Name] = @($_.Value) } } catch {}
  $name = [string]$(if ($a.save) { $a.save } elseif ($a.apply) { $a.apply } else { $a.forget })
  if (-not $name) { return @{ layouts = @($all.Keys | Sort-Object) } }
  $open = @(Get-Windows)
  if ($a.save) {
    $all[$name] = @(foreach ($w in $open) {
        $box = $w.element.Current.BoundingRectangle
        if (-not $box.IsEmpty -and $box.X -gt -30000) { @{ title = $w.title; program = (Get-Process -Id $w.processId -ErrorAction SilentlyContinue).ProcessName; at = @([int]$box.X, [int]$box.Y, [int]$box.Width, [int]$box.Height) } }
      })
    New-Item -ItemType Directory -Force -Path $home_ | Out-Null; [IO.File]::WriteAllText($file, (ConvertTo-Json -InputObject $all -Depth 5 -Compress))
    return @{ saved = $name; windows = $all[$name].Count }
  }
  if (-not $all.ContainsKey($name)) { throw "No layout is called '$name'." }
  if ($a.forget) { $all.Remove($name); [IO.File]::WriteAllText($file, (ConvertTo-Json -InputObject $all -Depth 5 -Compress)); return @{ forgot = $name } }
  $used = @{}; $placed = 0; $missing = @()
  foreach ($saved in $all[$name]) {
    $w = @($open | Where-Object { $_.title -eq $saved.title -and -not $used[$_.title] })[0]
    if (-not $w) { $w = @($open | Where-Object { -not $used[$_.title] -and (Get-Process -Id $_.processId -ErrorAction SilentlyContinue).ProcessName -eq $saved.program })[0] }
    if (-not $w) { $missing += $saved.title; continue }
    $used[$w.title] = $true
    $null = [Xroga.Mouse]::ShowWindow([IntPtr]$w.element.Current.NativeWindowHandle, 9)
    $pattern = $null
    if ($w.element.TryGetCurrentPattern([Windows.Automation.TransformPattern]::Pattern, [ref]$pattern)) {
      try { $pattern.Move([double]$saved.at[0], [double]$saved.at[1]); if ($pattern.Current.CanResize) { $pattern.Resize([double]$saved.at[2], [double]$saved.at[3]) }; $placed++ } catch { $missing += $saved.title }
    } else { $missing += $saved.title }
  }
  return @{ applied = $name; placed = $placed; notPlaced = @($missing) }
}

# What changed in files, so a step can be put back. Clicks, typing and commands are not in it: they cannot be taken back.
function Get-Journal {
  try { return @(Get-Content -Raw -LiteralPath (Join-Path $home_ 'journal.json') -ErrorAction Stop | ConvertFrom-Json | ForEach-Object { $_ }) } catch { return @() }
}
function Save-Journal($entries) {
  New-Item -ItemType Directory -Force -Path $home_ | Out-Null
  [IO.File]::WriteAllText((Join-Path $home_ 'journal.json'), (ConvertTo-Json -Compress -Depth 4 -InputObject @($entries | Select-Object -Last 200)))
}
function Send-ToBin([string]$path) {
  if (Test-Path -LiteralPath $path -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
  else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
}
# USB sticks, memory cards and network folders have no Recycle Bin: Windows would destroy the file there and then.
function Test-NoBin([string]$path) {
  if ($path.StartsWith('\\')) { return $true }
  try { return (New-Object IO.DriveInfo([IO.Path]::GetPathRoot($path))).DriveType -in 'Removable', 'Network' } catch { return $false }
}
# Frees the space there and loses nothing: the item is copied to this computer, the copy is counted, then the original goes.
function Move-Kept([string]$path) {
  $size = { param($p) $f = @(Get-ChildItem -LiteralPath $p -Recurse -Force -File -ErrorAction Stop); if (-not (Test-Path -LiteralPath $p -PathType Container)) { $f = @(Get-Item -LiteralPath $p -Force) }; @{ count = $f.Count; bytes = [long](($f | Measure-Object Length -Sum).Sum) } }
  $before = & $size $path
  $keep = Join-Path $env:USERPROFILE ('Downloads\Xroga\Removed\' + (Get-Date -Format 'yyyy-MM-dd HHmmss-fff'))
  $free = (New-Object IO.DriveInfo([IO.Path]::GetPathRoot($keep))).AvailableFreeSpace
  if ($free -lt $before.bytes + 2GB) { throw ('This drive has no Recycle Bin and this computer has no room to keep a copy ({0} GB needed). Ask the person whether to delete for good, then send permanent:true.' -f [math]::Round($before.bytes / 1GB, 1)) }
  New-Item -ItemType Directory -Force -Path $keep | Out-Null
  $to = Join-Path $keep (Split-Path -Leaf $path)
  Copy-Item -LiteralPath $path -Destination $to -Recurse -Force -ErrorAction Stop
  $after = & $size $to
  if ($after.count -ne $before.count -or $after.bytes -ne $before.bytes) { throw "The copy on this computer is not complete, so nothing was removed. It is in $to." }
  Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction Stop
  return $to
}
function Undo-Step($step) {
  $path = [string]$step.path; $to = [string]$step.to; $before = [string]$step.previous
  switch ([string]$step.op) {
    { $_ -in 'write', 'edit' } {
      if ($before -and (Test-Path -LiteralPath $before)) { $null = Keep-Previous $path; Copy-Item -LiteralPath $before -Destination $path -Force; return "put back the earlier $path" }
      if (-not $step.existed -and (Test-Path -LiteralPath $path)) { Send-ToBin $path; return "moved the new file $path to the Recycle Bin" }
      throw "No earlier copy of $path was kept."
    }
    'move' {
      if (Test-Path -LiteralPath $path) { throw "Something is at $path again, so nothing was moved back." }
      Move-Item -LiteralPath $to -Destination $path; return "moved $to back to $path"
    }
    'delete' {
      if (Test-Path -LiteralPath $path) { throw "Something is at $path again." }
      if ($before -and (Test-Path -LiteralPath $before)) { Copy-Item -LiteralPath $before -Destination $path; return "restored $path" }
      throw "$path is in the Recycle Bin; restore it there."
    }
    'mkdir' {
      if (@(Get-ChildItem -LiteralPath $path -Force).Count) { throw "$path is not empty, so it was left." }
      Remove-Item -LiteralPath $path; return "removed the empty folder $path"
    }
    default { Send-ToBin $to; return "moved $to to the Recycle Bin" }
  }
}

# Waits until the screen has stopped changing after an action (a menu sliding in, a page loading), rather than a fixed pause.
function Wait-Quiet {
  try {
    $area = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $last = $null; $until = (Get-Date).AddSeconds(3)
    while ((Get-Date) -lt $until) {
      $full = New-Object Drawing.Bitmap($area.Width, $area.Height)
      $draw = [Drawing.Graphics]::FromImage($full)
      try { $draw.CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size) } finally { $draw.Dispose() }
      $small = New-Object Drawing.Bitmap($full, 96, 54); $full.Dispose()
      $now = @(foreach ($y in 0..53) { foreach ($x in 0..95) { $small.GetPixel($x, $y).ToArgb() } }); $small.Dispose()
      if ($last) {
        $moved = 0
        for ($i = 0; $i -lt $now.Count; $i++) { if ($now[$i] -ne $last[$i]) { $moved++ } }
        # A blinking cursor or a clock is not the app still working.
        if ($moved -le 12) { return }
      }
      $last = $now
      Start-Sleep -Milliseconds 150
    }
  } catch {}
}

# Windows keeps an index of names and contents. Asking it takes seconds where walking a profile takes minutes, but it
# does not cover everything, so it only ever answers when it finds something (idea: kensaku, goz; nothing to install).
function Find-Indexed([string]$root, [string]$name, [string]$text) {
  $quote = { param($s) $s -replace "'", "''" }
  $where = "SCOPE='file:$(& $quote $root)'"
  # A whole extension is its own column and answers at once; a pattern that starts with anything does not.
  if ($name -match '^\*(\.\w+)$') { $where += " AND System.FileExtension = '$($Matches[1])'" }
  elseif ($name -ne '*') {
    # An underscore matching any one character only finds more; a bracket has no quick, safe spelling here.
    if ($name.Contains('[')) { return }
    $like = (& $quote $name) -replace '%', '[%]' -replace '\*', '%' -replace '\?', '_'
    $where += " AND System.FileName LIKE '$like'"
  }
  if ($text) { $where += " AND CONTAINS(*, '""$((& $quote $text) -replace '"', ' ')""')" }
  $link = $null
  try {
    $link = New-Object -ComObject ADODB.Connection
    # Never longer than the walk it saves.
    $link.CommandTimeout = 6
    $link.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
    $rows = $link.Execute("SELECT System.ItemPathDisplay FROM SystemIndex WHERE $where ORDER BY System.DateModified DESC")
    # The index still names files deleted a while ago: they are passed over, not counted.
    for ($n = $seen = 0; -not $rows.EOF -and $n -lt 200 -and $seen -lt 3000; $seen++) {
      $path = [string]$rows.Fields.Item(0).Value
      if ([IO.File]::Exists($path)) { [IO.FileInfo]$path; $n++ } elseif ([IO.Directory]::Exists($path)) { [IO.DirectoryInfo]$path; $n++ }
      $rows.MoveNext()
    }
  } catch { } finally { if ($link -and $link.State) { $link.Close() } }
}

# Where things are: the projects, the installed programs and the folders, gathered once in a few seconds so Xroga
# goes straight to a place instead of searching for it (the map idea of Graphify and Tusk; no code copied).
function Get-ComputerMap([string]$name) {
  if (-not $script:map -or ((Get-Date) - $script:mapAt).TotalMinutes -gt 10) {
    $marks = '.git', 'package.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', '*.sln'
    $skip = 'node_modules|^\.|^\$|^(AppData|Windows|Program Files.*|ProgramData|dist|build|venv|System Volume Information)$'
    $projects = New-Object System.Collections.ArrayList
    $folders = New-Object System.Collections.ArrayList
    $queue = New-Object System.Collections.Queue
    $known = [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $env:USERPROFILE 'Downloads'), [Environment]::GetFolderPath('MyPictures'), [Environment]::GetFolderPath('MyVideos')
    $others = @(Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch $skip } | ForEach-Object FullName)
    $disks = @([IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady -and $_.DriveType -eq 'Fixed' -and $_.Name -ne "$env:SystemDrive\" } | ForEach-Object Name)
    foreach ($r in @(@($known) + $others + $disks | Where-Object { $_ } | Select-Object -Unique)) { $queue.Enqueue(@($r, 0)) }
    $seen = @{}
    $until = (Get-Date).AddSeconds(6)
    while ($queue.Count -and (Get-Date) -lt $until -and $projects.Count -lt 150) {
      $at, $deep = $queue.Dequeue()
      if ($seen[$at]) { continue }
      $seen[$at] = $true
      try { $dir = [IO.DirectoryInfo]$at; $inside = @($dir.GetDirectories()) } catch { continue }
      $mark = foreach ($m in $marks) { if (@($dir.GetFileSystemInfos($m)).Count) { $m; break } }
      if ($mark) { $null = $projects.Add($at); continue }
      if ($deep -le 1) { $null = $folders.Add($at) }
      if ($deep -lt 3) { foreach ($d in $inside) { if ($d.Name -notmatch $skip -and -not ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $queue.Enqueue(@($d.FullName, ($deep + 1))) } } }
    }
    $programs = @(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -and -not $_.SystemComponent } | Sort-Object DisplayName -Unique | ForEach-Object { @{ name = $_.DisplayName; at = [string]$_.InstallLocation } })
    $script:map = @{ projects = @($projects); folders = @($folders); programs = $programs }
    $script:mapAt = Get-Date
  }
  if (-not $name) { return $script:map }
  $has = { param($s) $s.IndexOf($name, [StringComparison]::OrdinalIgnoreCase) -ge 0 }
  return @{ projects = @($script:map.projects | Where-Object { & $has $_ }); folders = @($script:map.folders | Where-Object { & $has $_ }); programs = @($script:map.programs | Where-Object { (& $has $_.name) -or (& $has $_.at) }) }
}

# fd and ripgrep (MIT or Apache-2.0, and MIT or Unlicense) search one named folder in moments, however deep it is.
# Each is one portable file, fetched once from its own release, pinned by checksum; nothing is installed. Without
# them the search still works, only slower.
function Get-SearchTool([string]$tool) {
  $pins = @{
    fd = @('https://github.com/sharkdp/fd/releases/download/v10.5.2/fd-v10.5.2-x86_64-pc-windows-msvc.zip', '7EDAC75EF96B7E9A01EBB251A21EE86EA365A09ADCFB865F1EC3346A906153B6')
    rg = @('https://github.com/BurntSushi/ripgrep/releases/download/16.0.0/ripgrep-16.0.0-x86_64-pc-windows-msvc.zip', 'F418AE83E63046A94A7B5F3A44BF3A169F66E689164856ECEE02547131C73931')
  }
  if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { return }
  $url, $sha = $pins[$tool]
  $folder = Join-Path $env:LOCALAPPDATA 'Xroga\tools'
  $exe = Join-Path $folder "$tool.exe"
  if (Test-Path -LiteralPath $exe) { return $exe }
  if ($script:noTool[$tool]) { return }
  $script:noTool[$tool] = $true
  $work = Join-Path $env:TEMP ('xroga-' + [guid]::NewGuid().ToString('N'))
  try {
    New-Item -ItemType Directory -Force -Path $folder, $work | Out-Null
    $zip = Join-Path $work "$tool.zip"
    & "$env:SystemRoot\System32\curl.exe" -sS --fail -L --proto '=https' --max-time 30 -o $zip $url
    if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $zip).Hash -ne $sha) { return }
    Expand-Archive -LiteralPath $zip -DestinationPath $work
    $found = Get-ChildItem -LiteralPath $work -Recurse -Filter "$tool.exe" | Select-Object -First 1
    if ($found) { Move-Item -LiteralPath $found.FullName -Destination $exe; $script:noTool[$tool] = $false; return $exe }
  } catch { } finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}
$script:noTool = @{}

# Folders that hold programs' own working files. A person's own things are almost never in them, and they are most of
# the time a whole-profile search takes. A leading / means only at the top of the searched folder, so a person's own
# folder that happens to be called Windows is still searched.
$script:noise = 'AppData', 'node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache', '.gradle', '.nuget', '.cargo', '$Recycle.Bin', '/Windows', '/Program Files', '/Program Files (x86)', '/ProgramData'

# Where people's things actually are, asked from Windows so a moved or OneDrive folder is still found.
function Get-LikelyPlaces([string]$root) {
  $places = @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:USERPROFILE 'Downloads'), [Environment]::GetFolderPath('MyDocuments'), [Environment]::GetFolderPath('MyPictures'), [Environment]::GetFolderPath('MyVideos'), [Environment]::GetFolderPath('MyMusic'), $env:OneDrive)
  $inside = $root.TrimEnd('\') + '\'
  @($places | Where-Object { $_ -and $_.StartsWith($inside, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $_) } | Select-Object -Unique)
}

# One pass of fd or ripgrep. Hidden and ignored files are looked at too, so only the named folders are left out.
function Find-WithTool([string]$exe, [string[]]$roots, [string]$name, [string]$text, [int]$days, [string[]]$skip) {
  # Without a console window there is no encoding to set, and that must not lose what was found.
  $were = $null
  try { $were = [Console]::OutputEncoding; [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { }
  try {
    if ($text) {
      $leave = @($skip | ForEach-Object { '--glob'; $(if ($_.StartsWith('/')) { "!$_/**" } else { "!**/$_/**" }) })
      $lines = & $exe --fixed-strings --ignore-case --hidden --no-ignore --no-messages --max-count 1 --line-number --no-heading --with-filename --max-filesize 200M --glob $name @leave -e $text -- @roots | Select-Object -First 200
      foreach ($line in $lines) { if ($line -match '^(.+?):(\d+):') { @{ path = $Matches[1]; line = [int]$Matches[2] } } }
    } else {
      $more = @($skip | ForEach-Object { '--exclude'; $_ })
      if ($days -gt 0) { $more += '--changed-within', "${days}d" }
      foreach ($path in (& $exe --glob --ignore-case --hidden --no-ignore --absolute-path --max-results 200 @more -- $name @roots)) { @{ path = $path.TrimEnd('\') } }
    }
  } finally { if ($were) { try { [Console]::OutputEncoding = $were } catch { } } }
}

# The likely places first, then the rest of the folder, then everything. The first pass that finds something answers.
function Find-Staged([string]$exe, [string]$root, [string]$name, [string]$text, [int]$days, [bool]$all) {
  if (-not $all) {
    $likely = @(Get-LikelyPlaces $root)
    if ($likely.Count) {
      $hits = @(Find-WithTool $exe $likely $name $text $days $script:noise)
      if ($hits.Count) { return @{ hits = $hits; looked = 'the Desktop, Downloads, Documents, picture, video, music and OneDrive folders' } }
    }
    $hits = @(Find-WithTool $exe @($root) $name $text $days $script:noise)
    # Program and cache folders hold most of the files and next to none of the person's: only when asked for, or when the search began inside one place.
    if ($hits.Count -or $likely.Count) { return @{ hits = $hits; looked = "$root without program and cache folders" } }
  }
  @{ hits = @(Find-WithTool $exe @($root) $name $text $days @()); looked = '' }
}

function Find-Window([string]$title) {
  if (-not $title) { throw 'Name the window.' }
  $all = @(Get-Windows)
  # Two windows can have the same title. Then each is named by its number, which stays the same while the window is open.
  if ($title -match '\(window (\d+)\)\s*$') {
    $number = [long]$Matches[1]
    $one = @($all | Where-Object { try { $_.element.Current.NativeWindowHandle -eq $number } catch { $false } })
    if (-not $one.Count) { throw "Window $number is not open any more." }
    return @{ element = $one[0].element; title = "$($one[0].title) (window $number)"; processId = $one[0].processId }
  }
  $found = @($all | Where-Object { $_.title -eq $title })
  if (-not $found.Count) { $found = @($all | Where-Object { $_.title.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0 }) }
  if (-not $found.Count) { throw "No open window is called '$title'." }
  if ($found.Count -gt 1) {
    $same = @($found | Group-Object { $_.title }).Count -lt $found.Count
    $names = @($found | ForEach-Object { if ($same) { $number = 0; try { $number = $_.element.Current.NativeWindowHandle } catch {}; "$($_.title) (window $number)" } else { $_.title } })
    throw ('Several windows match, name one of them exactly: ' + ($names -join ' | '))
  }
  return $found[0]
}

# Selects words in a document or text box by what they say, from the first phrase to the end of the second.
function Select-Words($window, [string]$from, [string]$to) {
  $has = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsTextPatternAvailableProperty, $true)
  foreach ($element in @($window.element.FindAll([Windows.Automation.TreeScope]::Subtree, $has))) {
    $pattern = $null
    if ($element.Current.IsPassword -or -not $element.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) { continue }
    $range = $pattern.DocumentRange.FindText($from, $false, $true)
    if (-not $range) { continue }
    if ($to) {
      $rest = $pattern.DocumentRange.Clone()
      $rest.MoveEndpointByRange([Windows.Automation.Text.TextPatternRangeEndpoint]::Start, $range, [Windows.Automation.Text.TextPatternRangeEndpoint]::End)
      $last = $rest.FindText($to, $false, $true)
      if (-not $last) { throw "'$to' does not come after '$from' there." }
      $range.MoveEndpointByRange([Windows.Automation.Text.TextPatternRangeEndpoint]::End, $last, [Windows.Automation.Text.TextPatternRangeEndpoint]::End)
    }
    try { $element.SetFocus() } catch {}
    $range.Select()
    $now = [string](@($pattern.GetSelection())[0].GetText(4000))
    $text = [string]$range.GetText(4000)
    return @{ selected = (Hide-Secrets $text); verified = ($now -eq $text) }
  }
  # A classic text box does not hand its text out that way: it is asked for it by message and told which characters to select.
  $every = @($window.element.FindAll([Windows.Automation.TreeScope]::Subtree, [Windows.Automation.Condition]::TrueCondition))
  foreach ($element in $every) {
    $handle = [IntPtr]$element.Current.NativeWindowHandle
    if ($element.Current.IsPassword -or $handle -eq [IntPtr]::Zero -or $element.Current.ClassName -notmatch '(?i)edit') { continue }
    $buffer = New-Object Text.StringBuilder 65536
    $got = [IntPtr]::Zero
    $null = [Xroga.Mouse]::ReadText($handle, 0x000D, [IntPtr]65536, $buffer, 2, 1000, [ref]$got)
    $value = $buffer.ToString()
    $start = $value.IndexOf($from, [StringComparison]::OrdinalIgnoreCase)
    if ($start -lt 0) { continue }
    $end = $start + $from.Length
    if ($to) {
      $at = $value.IndexOf($to, $end, [StringComparison]::OrdinalIgnoreCase)
      if ($at -lt 0) { throw "'$to' does not come after '$from' there." }
      $end = $at + $to.Length
    }
    try { $element.SetFocus() } catch {}
    $null = [Xroga.Mouse]::PostMessage($handle, 0x00B1, [IntPtr]$start, [IntPtr]$end)
    Start-Sleep -Milliseconds 150
    $null = [Xroga.Mouse]::ReadText($handle, 0x00B0, [IntPtr]::Zero, (New-Object Text.StringBuilder 4), 2, 1000, [ref]$got)
    $packed = $got.ToInt64()
    return @{ selected = (Hide-Secrets $value.Substring($start, $end - $start)); verified = (($packed -band 0xFFFF) -eq ($start -band 0xFFFF) -and (($packed -shr 16) -band 0xFFFF) -eq ($end -band 0xFFFF)) }
  }
  throw "Those words are not in any text in that window: '$from'."
}

function Get-Control($a) {
  $control = $state.controls[[int]$a.id]
  if (-not $control) { throw 'No such control. Look at the window again with screen.' }
  # What was approved is a step in the named window, so a control of any other window is refused here too.
  if ($a.window) { $null = Get-Target 'mouse' $a }
  try { $box = $control.Current.BoundingRectangle; if (-not $box.IsEmpty) { Show-Frame $box.X $box.Y $box.Width $box.Height } } catch {}
  return $control
}

# Chrome, Edge and apps built on them (Slack, VS Code, Teams, Discord) only describe their inside once something
# asks the drawing surface itself. Asking it switches that description on, with no restart and no debugging port.
function Open-Chromium($window) {
  try {
    if ($window.element.Current.ClassName -notlike 'Chrome_WidgetWin*') { return }
    $surface = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ClassNameProperty, 'Chrome_RenderWidgetHostHWND')
    $all = [Windows.Automation.Condition]::TrueCondition
    foreach ($host_ in $window.element.FindAll('Descendants', $surface)) {
      $handle = [IntPtr]$host_.Current.NativeWindowHandle
      for ($turn = 0; $turn -lt 10; $turn++) {
        $inside = [Windows.Automation.AutomationElement]::FromHandle($handle).FindAll('Descendants', $all).Count
        if ($inside -gt 3) { break }
        Start-Sleep -Milliseconds 300
      }
    }
  } catch {}
}

# A table is read and changed cell by cell through the grid the program itself reports (as pywinauto does; written here).
function Find-Grid($window, [string]$name) {
  Open-Chromium $window
  $grids = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsGridPatternAvailableProperty, $true)
  $found = @($window.element.FindAll('Descendants', $grids) | Where-Object { -not $name -or ([string]$_.Current.Name).IndexOf($name, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
  if (-not $found.Count) { throw 'No table that can be read cell by cell was found there. Use screen or see instead.' }
  if ($found.Count -gt 1) { throw ('Several tables: ' + (($found | ForEach-Object { "'$($_.Current.Name)'" }) -join ', ') + '. Give name.') }
  return $found[0]
}

function Get-CellText($cell) {
  if (-not $cell) { return '' }
  $pattern = $null
  if ($cell.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern) -and $pattern.Current.Value) { return [string]$pattern.Current.Value }
  if ($cell.Current.Name) { return [string]$cell.Current.Name }
  return Get-InnerWords $cell
}

function Invoke-Table($a) {
  $window = Find-Window $a.window
  $table = Find-Grid $window ([string]$a.name)
  $grid = $table.GetCurrentPattern([Windows.Automation.GridPattern]::Pattern)
  $rows = $grid.Current.RowCount
  $count = $grid.Current.ColumnCount
  $heads = @()
  $pattern = $null
  if ($table.TryGetCurrentPattern([Windows.Automation.TablePattern]::Pattern, [ref]$pattern)) { $heads = @($pattern.Current.GetColumnHeaders() | ForEach-Object { [string]$_.Current.Name }) }
  if ($null -eq $a.row) {
    $from = [Math]::Max(1, [int]$a.from)
    $read = @(for ($r = $from; $r -le $rows -and $r -lt $from + 100; $r++) { , @(for ($c = 0; $c -lt [Math]::Min(40, $count); $c++) { Hide-Secrets (Get-CellText $grid.GetItem($r - 1, $c)) }) })
    return @{ window = $window.title; table = [string]$table.Current.Name; columns = $heads; rows = $read; from = $from; total = $rows }
  }
  $row = [int]$a.row
  $column = [string]$a.column
  $at = -1
  for ($c = 0; $c -lt $heads.Count; $c++) { if ($heads[$c] -eq $column) { $at = $c } }
  if ($at -lt 0 -and $column -match '^\d+$') { $at = [int]$column - 1 }
  if ($at -lt 0 -or $at -ge $count) { throw ("No column '$column'. Columns: " + ($heads -join ', ')) }
  if ($row -lt 1 -or $row -gt $rows) { throw "The table has $rows rows." }
  $cell = $grid.GetItem($row - 1, $at)
  $target = $null
  foreach ($element in @($cell) + @($cell.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition))) {
    if ($element.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern) -and -not $pattern.Current.IsReadOnly) { $target = $pattern; break }
  }
  if (-not $target) { throw 'This cell cannot be set directly. Click it and type, then read the table again.' }
  $was = Get-CellText $cell
  $target.SetValue([string]$a.text)
  Start-Sleep -Milliseconds 150
  $now = Get-CellText $grid.GetItem($row - 1, $at)
  return @{ row = $row; column = $column; was = (Hide-Secrets $was); now = (Hide-Secrets $now); verified = ($now -ceq [string]$a.text) }
}

# A long list makes a control only for the rows in view. The list itself is asked for the row of that name, and brings it in.
# (The two patterns are named in pywinauto's list wrapper, BSD-3; written here for the helper.)
function Find-Unloaded($window, [string]$name) {
  $lists = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsItemContainerPatternAvailableProperty, $true)
  foreach ($list in $window.element.FindAll('Descendants', $lists)) {
    try {
      $row = $list.GetCurrentPattern([Windows.Automation.ItemContainerPattern]::Pattern).FindItemByProperty($null, [Windows.Automation.AutomationElement]::NameProperty, $name)
      if (-not $row) { continue }
      $pattern = $null
      if ($row.TryGetCurrentPattern([Windows.Automation.VirtualizedItemPattern]::Pattern, [ref]$pattern)) { $pattern.Realize() }
      if ($row.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern, [ref]$pattern)) { $pattern.ScrollIntoView() }
      return $row
    } catch {}
  }
}

# A control found by the name on it, so it can be used in one step without reading the whole window first.
# (Idea from the selector libraries xa11y and Touchpoint, both MIT; written here for the helper.)
function Find-Control($window, [string]$name, [string]$type) {
  if (-not $name) { throw 'Give the control''s id from screen, or the exact name written on it.' }
  Open-Chromium $window
  $exact = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty, $name, [Windows.Automation.PropertyConditionFlags]::IgnoreCase)
  # A page or dialog still loading, or a button still greyed out, is given a few seconds, as a person would wait.
  $until = (Get-Date).AddSeconds(5)
  $asked = $false
  do {
    $found = @(foreach ($element in $window.element.FindAll('Descendants', $exact)) {
        try { $x = $element.Current; $kind = $x.ControlType.ProgrammaticName -replace '^ControlType\.', ''; if (-not $type -or $kind -eq $type) { @{ element = $element; type = $kind; enabled = $x.IsEnabled; shown = -not $x.IsOffscreen } } } catch {}
      })
    if (@($found | Where-Object { $_.enabled }).Count) { break }
    if (-not $found.Count -and -not $asked) { $asked = $true; if (Find-Unloaded $window $name) { Start-Sleep -Milliseconds 100; continue } }
    Start-Sleep -Milliseconds 250
  } while ((Get-Date) -lt $until)
  if (-not $found.Count) { throw "Nothing in that window is named '$name'. Read it with screen to see the names." }
  # A label often carries the same name as the box beside it: the one that can be used wins.
  foreach ($narrow in { $_.enabled }, { $_.shown }, { $_.type -ne 'Text' -and $_.element.Current.ClassName -notmatch '(?i)(^|\.)Static(\.|$)' }, { $_.type -notin 'Pane', 'Group', 'Image' }) {
    $better = @($found | Where-Object $narrow)
    if ($better.Count) { $found = $better }
  }
  if ($found.Count -gt 1) { throw ("Several controls are named '$name' (" + (($found | ForEach-Object { $_.type }) -join ', ') + '). Add type, or take the id from screen.') }
  try { $box = $found[0].element.Current.BoundingRectangle; if (-not $box.IsEmpty) { Show-Frame $box.X $box.Y $box.Width $box.Height } } catch {}
  return $found[0].element
}

function Get-MenuName([string]$name) { return (($name -split "`t")[0] -replace '&', '' -replace ('(\.\.\.|' + [char]0x2026 + ')$'), '').Trim() }

# A classic window's own menu bar is read straight from Windows and the chosen entry is sent as its command,
# with no clicking and no focus. False when the window has no such menu (a modern one), so the screen way is used.
function Invoke-ClassicMenu($window, $parts) {
  $handle = [IntPtr]$window.element.Current.NativeWindowHandle
  if (-not $handle) { return $false }
  $menu = [Xroga.Mouse]::GetMenu($handle)
  if ($menu -eq [IntPtr]::Zero) { return $false }
  for ($level = 0; $level -lt $parts.Count; $level++) {
    $at = -1
    for ($i = 0; $i -lt [Xroga.Mouse]::GetMenuItemCount($menu); $i++) {
      $text = New-Object System.Text.StringBuilder 512
      $null = [Xroga.Mouse]::GetMenuString($menu, $i, $text, 512, 0x400)
      if ((Get-MenuName $text.ToString()) -eq $parts[$level]) { $at = $i; break }
    }
    if ($at -lt 0) { if ($level -eq 0) { return $false }; throw "No menu entry is called '$($parts[$level])'." }
    if ([Xroga.Mouse]::GetMenuState($menu, $at, 0x400) -band 3) { throw "The menu entry '$($parts[$level])' is disabled." }
    if ($level -lt $parts.Count - 1) {
      $menu = [Xroga.Mouse]::GetSubMenu($menu, $at)
      if ($menu -eq [IntPtr]::Zero) { throw "'$($parts[$level])' has no entries under it." }
      continue
    }
    $command = [Xroga.Mouse]::GetMenuItemID($menu, $at)
    if ($command -eq [uint32]::MaxValue) { throw "'$($parts[$level])' opens more entries; name one of them too." }
    $null = [Xroga.Mouse]::PostMessage($handle, 0x0111, [IntPtr][long]$command, [IntPtr]::Zero)
  }
  return $true
}

# Walks a menu such as "File > Save as", opening each level, as pywinauto's menu_select does (BSD; written here).
function Invoke-Menu($window, [string]$path) {
  $parts = @($path -split '>' | ForEach-Object { Get-MenuName $_ } | Where-Object { $_ })
  if (-not $parts.Count) { throw 'Write the menu as "File > Save as".' }
  if (Invoke-ClassicMenu $window $parts) { return }
  $items = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::MenuItem)
  $owner = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ProcessIdProperty, $window.element.Current.ProcessId)
  for ($level = 0; $level -lt $parts.Count; $level++) {
    $item = $null
    $until = (Get-Date).AddSeconds(3)
    do {
      # An open menu can live in the window or in its own pop-up of the same program.
      $places = @($window.element) + @([Windows.Automation.AutomationElement]::RootElement.FindAll('Children', $owner))
      foreach ($place in $places) {
        foreach ($candidate in $place.FindAll('Descendants', $items)) { if ((Get-MenuName $candidate.Current.Name) -eq $parts[$level]) { $item = $candidate; break } }
        if ($item) { break }
      }
      if (-not $item) { Start-Sleep -Milliseconds 150 }
    } while (-not $item -and (Get-Date) -lt $until)
    if (-not $item) { throw "No menu entry is called '$($parts[$level])'." }
    if (-not $item.Current.IsEnabled) { throw "The menu entry '$($parts[$level])' is disabled." }
    $pattern = $null
    if ($level -lt $parts.Count - 1 -and $item.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) { $pattern.Expand() }
    elseif ($item.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) { $pattern.Invoke() }
    elseif ($item.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) { $pattern.Toggle() }
    else { throw "The menu entry '$($parts[$level])' cannot be pressed directly; use keys." }
    Start-Sleep -Milliseconds 120
  }
}

# Puts a tick box, switch, option or folding section into the wanted state, and leaves it alone if it is already there.
function Set-ControlState($control, [string]$want) {
  $pattern = $null
  $want = $want.ToLowerInvariant()
  if ($want -in 'on', 'off') {
    if ($control.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
      for ($turn = 0; $turn -lt 3; $turn++) {
        if (([string]$pattern.Current.ToggleState) -eq $want) { return $turn -gt 0 }
        $pattern.Toggle(); Start-Sleep -Milliseconds 120
      }
      throw "It could not be switched $want."
    }
    if ($want -eq 'on' -and $control.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) { if ($pattern.Current.IsSelected) { return $false }; $pattern.Select(); return $true }
  }
  if ($want -in 'open', 'closed' -and $control.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
    $open = ([string]$pattern.Current.ExpandCollapseState) -ne 'Collapsed'
    if ($open -eq ($want -eq 'open')) { return $false }
    if ($want -eq 'open') { $pattern.Expand() } else { $pattern.Collapse() }
    return $true
  }
  # A classic tick box answers only to Windows messages: read its tick (BM_GETCHECK), press it (BM_CLICK), read again.
  $info = $control.Current
  if ($want -in 'on', 'off' -and $info.NativeWindowHandle -and $info.ClassName -match '(?i)(^|\.)Button(\.|$)') {
    $handle = [IntPtr]$info.NativeWindowHandle
    $ticked = [IntPtr]::Zero
    $target = [int]($want -eq 'on')
    $read = { if ([Xroga.Mouse]::ReadText($handle, 0x00F0, [IntPtr]::Zero, $null, 2, 2000, [ref]$ticked) -eq [IntPtr]::Zero) { return -1 }; return [int]$ticked }
    $before = . $read
    if ($before -eq $target) { return $false }
    for ($turn = 0; $turn -lt 2; $turn++) {
      $reply = [IntPtr]::Zero
      $null = [Xroga.Mouse]::ReadText($handle, 0x00F5, [IntPtr]::Zero, $null, 2, 2000, [ref]$reply)
      Start-Sleep -Milliseconds 120
      $now = . $read
      if ($now -eq $target) { return $true }
      # A tick that did not move cannot be read from outside: pressing again would only flip it back.
      if ($now -eq $before) { throw "Its tick cannot be read, so it was pressed once and left. Look at the window to see whether it is $want." }
      $before = $now
    }
  }
  throw "This control cannot be set to '$want'."
}

# What a text field holds, however it was built. Nothing for a password field or one that cannot be read.
function Get-FieldText($element) {
  try {
    $info = $element.Current
    if ($info.IsPassword) { return $null }
    $pattern = $null
    if ($element.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { return [string]$pattern.Current.Value }
    if ($element.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) { return [string]$pattern.DocumentRange.GetText(200000) }
    # Classic boxes answer only to the Windows message.
    if ($info.NativeWindowHandle -and $info.ClassName -match '(?i)(^|\.)(RichEdit\w*|Edit)(\.|$)') {
      $text = New-Object System.Text.StringBuilder 32768
      $length = [IntPtr]::Zero
      if ([Xroga.Mouse]::ReadText([IntPtr]$info.NativeWindowHandle, 0x000D, [IntPtr]32768, $text, 2, 2000, [ref]$length) -ne [IntPtr]::Zero) { return $text.ToString() }
    }
  } catch {}
  return $null
}

# A button with no name of its own is called by the words inside it, so it can be chosen without guessing from a picture.
function Get-InnerWords($element) {
  try {
    $words = New-Object System.Collections.ArrayList
    $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
    $queue = New-Object System.Collections.Queue
    $child = $walker.GetFirstChild($element)
    while ($child) { $queue.Enqueue($child); $child = $walker.GetNextSibling($child) }
    for ($seen = 0; $queue.Count -and $seen -lt 24 -and $words.Count -lt 4; $seen++) {
      $node = $queue.Dequeue()
      if ($node.Current.Name) { $null = $words.Add($node.Current.Name); continue }
      $child = $walker.GetFirstChild($node)
      while ($child) { $queue.Enqueue($child); $child = $walker.GetNextSibling($child) }
    }
    $text = ($words -join ' ').Trim()
    return $text.Substring(0, [Math]::Min(160, $text.Length))
  } catch { return '' }
}

function Get-Name($element) { $x = $element.Current; return "$($x.ControlType.ProgrammaticName) $($x.Name) $($x.AutomationId)" }

# What an action can change, read before and after it, so a press is never reported as having worked when nothing did.
function Get-Witness($control) {
  $seen = @{}
  try { $seen.windows = (@(Get-Windows | ForEach-Object { $_.title }) -join '|') } catch {}
  try { $seen.focus = Get-Name ([Windows.Automation.AutomationElement]::FocusedElement) } catch {}
  if ($control) { try { $seen.self = Get-Name $control } catch {} }
  try {
    $all = $state.window.element.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)
    $parts = for ($i = 0; $i -lt [Math]::Min(300, $all.Count); $i++) { try { $x = $all[$i].Current; "$($x.Name)|$($x.IsEnabled)|$($x.IsOffscreen)" } catch {} }
    $seen.content = "$($all.Count)`n" + (@($parts) -join "`n")
  } catch {}
  if ($control) {
    $pattern = $null
    try { if ($control.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) { $seen.state = [string]$pattern.Current.ToggleState }
      elseif ($control.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) { $seen.state = [string]$pattern.Current.IsSelected }
      elseif ($control.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) { $seen.state = [string]$pattern.Current.ExpandCollapseState } } catch {}
  }
  # A classic tick box reports its tick only through the Windows message (BM_GETCHECK).
  if ($control -and -not $seen.state) {
    try {
      $info = $control.Current
      $ticked = [IntPtr]::Zero
      if ($info.NativeWindowHandle -and $info.ClassName -match '(?i)(^|\.)Button(\.|$)' -and [Xroga.Mouse]::ReadText([IntPtr]$info.NativeWindowHandle, 0x00F0, [IntPtr]::Zero, $null, 2, 2000, [ref]$ticked) -ne [IntPtr]::Zero) { $seen.state = "tick $ticked" }
    } catch {}
  }
  return $seen
}

function Add-Outcome($done, $before, $control) {
  Start-Sleep -Milliseconds 300
  $after = Get-Witness $control
  $changed = @('windows', 'focus', 'content', 'state' | Where-Object { [string]$before[$_] -cne [string]$after[$_] })
  # Focus landing on the pressed control is the press itself, not an effect of it.
  if ($before.self -and [string]$after.focus -ceq [string]$before.self) { $changed = @($changed | Where-Object { $_ -ne 'focus' }) }
  $done.changed = $changed
  # What the window shows now that it did not before, so that it need not be read again to see the result.
  $names = { param($text) @(([string]$text) -split "`n" | Select-Object -Skip 1 | ForEach-Object { ($_ -split '\|(True|False)\|')[0] } | Where-Object { $_.Trim() }) }
  $were = & $names $before.content
  $fresh = @(& $names $after.content | Where-Object { $were -cnotcontains $_ } | Select-Object -Unique -First 20 | ForEach-Object { Hide-Secrets $_.Substring(0, [Math]::Min(300, $_.Length)) })
  if ($fresh.Count) { $done.nowShows = $fresh }
  # A window that opened because of the action, such as a question or an error box, is named so it is not missed.
  $had = ([string]$before.windows) -split '\|'
  $new = @(([string]$after.windows) -split '\|' | Where-Object { $_ -and $had -cnotcontains $_ })
  if ($new.Count) { $done.appeared = @($new | Select-Object -First 3) }
  if (-not $changed.Count) { $done.note = 'Delivered, but no change could be read. Look at the window before saying it worked.' }
  return $done
}

# One program can own several windows, so being the same program is not enough: the window itself must be an ancestor.
function Test-Inside($element, $window) {
  $walker = [Windows.Automation.TreeWalker]::RawViewWalker
  while ($element) {
    if ([Windows.Automation.Automation]::Compare($element, $window.element)) { return $true }
    $element = $walker.GetParent($element)
  }
  return $false
}

# Keys go to whatever has the focus, so the focus is moved to the window first and checked.
function Set-WindowFocus($window) {
  # Windows does not always let a background program move another window forward, so several ordinary ways are tried.
  foreach ($way in 0..3) {
    try {
      $handle = [IntPtr]$window.element.Current.NativeWindowHandle
      if ([Xroga.Mouse]::IsIconic($handle)) { $null = [Xroga.Mouse]::ShowWindow($handle, 9) }
      $null = [Xroga.Mouse]::Front($handle)
      if ($way -eq 1) { [Microsoft.VisualBasic.Interaction]::AppActivate($window.title) }
      elseif ($way -eq 2) { $shown = $window.element.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern); $shown.SetWindowVisualState('Minimized'); $shown.SetWindowVisualState('Normal') }
      $window.element.SetFocus()
    } catch {}
    Start-Sleep -Milliseconds $(if ($way) { 300 } else { 80 })
    if (Test-Inside ([Windows.Automation.AutomationElement]::FocusedElement) $window) { return }
  }
  if (-not (Test-Inside ([Windows.Automation.AutomationElement]::FocusedElement) $window)) { throw 'The window could not be brought to the front, so nothing was typed.' }
}

# Moves the focus to one control. Classic controls refuse that directly, so they are reached with Tab,
# as a person without a mouse would, and never outside their window.
function Set-ControlFocus($control, $window) {
  try { $control.SetFocus() } catch {}
  for ($step = 0; $step -lt 100; $step++) {
    Start-Sleep -Milliseconds 40
    $focused = [Windows.Automation.AutomationElement]::FocusedElement
    if ([Windows.Automation.Automation]::Compare($focused, $control)) { return }
    if (-not (Test-Inside $focused $window)) { break }
    [Windows.Forms.SendKeys]::SendWait('{TAB}')
  }
  throw 'That control could not be reached, so nothing was done.'
}

# --- Seeing a window ---------------------------------------------------------------------------------------
# Pointframe (github.com/dimitar-radenkov/Pointframe, MIT) reads the text a window shows. Its published command
# line tool is fetched the first time, only this exact version, and only if its fingerprint matches.
function Get-Pointframe {
  $folder = Join-Path $env:LOCALAPPDATA 'Xroga\pointframe-6.7.201'
  $exe = Join-Path $folder 'Pointframe.Cli.exe'
  if (Test-Path -LiteralPath $exe) { return $exe }
  $zip = Join-Path $work 'pointframe.zip'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest -UseBasicParsing -OutFile $zip -Uri 'https://github.com/dimitar-radenkov/Pointframe/releases/download/v6.7.201/Pointframe.Cli-6.7.201-win-x64.zip'
  $bytes = [Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))
  if ([BitConverter]::ToString($bytes).Replace('-', '') -ne 'ab5d6dda6094bf8a89f5614b469121e14165977d27239eca8d151bfec581709d') { Remove-Item -LiteralPath $zip; throw 'The screen reading tool did not match its published fingerprint, so it was not used.' }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force }
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $folder)
  Remove-Item -LiteralPath $zip
  return $exe
}

function Read-Window([string]$title) {
  $window = Find-Window $title
  $handle = $window.element.Current.NativeWindowHandle
  $exe = Get-Pointframe
  $picture = Join-Path $work 'window.png'
  $env:POINTFRAME_TELEMETRY_OPTOUT = '1'
  try {
    $reply = (& $exe ocr-window --window-id $handle --output $picture | Out-String) | ConvertFrom-Json
    if (-not $reply.Success) { throw "The window could not be read: $($reply.Error.Code)" }
    return @{ window = $window.title; text = (Hide-Secrets ([string]$reply.RecognizedText)) }
  } finally { Remove-Item -LiteralPath $picture -Force -ErrorAction SilentlyContinue }
}

# --- Tools -------------------------------------------------------------------------------------------------
function Get-Entries([string]$root, [int]$limit, [string]$like = '*') {
  # Walks folders itself so that one folder that refuses access does not end the whole search. The person's own folders
  # are walked first; hidden ones, such as program data and caches, wait until those are done. $script:cutShort says
  # whether the walk ended before everything was seen.
  $queue = New-Object System.Collections.Generic.Queue[string]
  $later = New-Object System.Collections.Generic.Queue[string]
  $queue.Enqueue($root)
  $seen = 0
  $until = (Get-Date).AddSeconds(120)
  $script:cutShort = $false
  while (($queue.Count -or $later.Count) -and $seen -lt $limit -and (Get-Date) -lt $until) {
    $folder = if ($queue.Count) { $queue.Dequeue() } else { $later.Dequeue() }
    try { $items = ([IO.DirectoryInfo]$folder).GetFileSystemInfos() } catch { continue }
    foreach ($item in $items) {
      $isFolder = [bool]($item.Attributes -band [IO.FileAttributes]::Directory)
      # A file that cannot match is only counted, so a name search passes through a large disk quickly.
      if (-not $isFolder -and $item.Name -notlike $like) { $seen++; continue }
      if ($item.FullName -match $secretPaths) { continue }
      # A linked file is searched only where it really leads is allowed.
      if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and (Get-RealPath $item.FullName) -match $secretPaths) { continue }
      if ($isFolder -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $item.Name -notin 'node_modules', '.git', '$Recycle.Bin', 'Windows') {
        if (($item.Attributes -band [IO.FileAttributes]::Hidden) -or $item.Name.StartsWith('.')) { $later.Enqueue($item.FullName) } else { $queue.Enqueue($item.FullName) }
      }
      $seen++
      if ($item.Name -like $like) { $item }
    }
  }
  $script:cutShort = [bool]($queue.Count -or $later.Count)
}

function Format-Entry($item) {
  $isFolder = [bool]($item.Attributes -band [IO.FileAttributes]::Directory)
  $size = $null
  if (-not $isFolder) { $size = $item.Length }
  return @{ path = $item.FullName; folder = $isFolder; bytes = $size; changed = $item.LastWriteTime.ToString('yyyy-MM-dd HH:mm') }
}

# Windows keeps a shortcut for each file a person opens. What was opened lately is the likeliest meaning of "my budget file".
function Add-Opened($entries) {
  $shell = $null
  $named = @{}
  foreach ($e in $entries) { $named[[IO.Path]::GetFileName($e.path)] += 1 }
  $links = @{}
  $recent = [Environment]::GetFolderPath('Recent')
  if ($recent -and @($entries).Count) { foreach ($l in ([IO.DirectoryInfo]$recent).GetFiles('*.lnk')) { $links[[IO.Path]::GetFileNameWithoutExtension($l.Name)] = $l } }
  foreach ($e in $entries) {
    $file = [IO.Path]::GetFileName($e.path)
    $link = $links[$file]
    if (-not $link) { continue }
    # Reading a shortcut takes 30 ms, so only when two files share the name.
    try {
      if ($named[$file] -gt 1 -and -not $shell) { $shell = New-Object -ComObject WScript.Shell }
      if ($named[$file] -eq 1 -or $shell.CreateShortcut($link.FullName).TargetPath -eq $e.path) { $e.opened = $link.LastWriteTime.ToString('yyyy-MM-dd HH:mm') }
    } catch { }
  }
  $entries | Sort-Object { [string]$_.opened }, { $_.changed } -Descending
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
  if (-not $job.process.HasExited -and -not $job.left) { $job.left = Get-LeftOpen $job }
  if ($job.left -and -not $job.process.HasExited) {
    if ($job.back) { $null = [Xroga.Mouse]::StepBack($job.group, $false); $job.back = $false }
    return @{ id = $job.id; running = $false; exitCode = $null; leftOpen = @($job.left); output = (Hide-Secrets $text)
      note = "The command itself has finished. $(@($job.left) -join ', '), which it opened, is still open and keeps its last output back: check the result itself (the file it made). An open program is not unfinished work; if it is an installer still working, wait {process, gone:true}." }
  }
  $done = $job.process.HasExited
  $code = $null
  if ($done -and $job.copies) {
    # The last words may still be on their way; once they are in, they are read again below.
    $copies = $job.copies; $job.copies = $null
    $null = [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]$copies, 2000)
    foreach ($sink in $job.sinks) { $sink.Dispose() }
    return Read-Job $job
  }
  # A recording leaves notes beside the video that nobody asked for.
  if ($done -and $job.video) { foreach ($extra in '.events.jsonl', '.metadata.json') { Remove-Item -LiteralPath ($job.video + $extra) -Force -ErrorAction SilentlyContinue } }
  if ($done) { $code = $job.process.ExitCode }
  $notes = @()
  $answer = @{ id = $job.id; running = -not $done; exitCode = $code; output = (Hide-Secrets $text) }
  # Also what it has started since: a render begun by a script is a program of its own.
  if (-not $done) { Set-FullSpeed $job }
  if (-not $done) { $answer.working = Test-Working $job; $stands = Get-Standing $job; if ($stands) { $answer.stands = $stands } }
  if ($job.group) {
    $m = [Xroga.Mouse]::Memory()
    if (-not $done) {
      $back = $answer.working -and [Xroga.Mouse]::Idle() -lt 60000
      if ($back -or $job.back) { $null = [Xroga.Mouse]::StepBack($job.group, $back); $job.back = $back }
      $tight = if ($answer.working) { Get-Tight $m }
      if ($tight) { $answer.tight = $tight }
    } else {
      $peak = [int]([Xroga.Mouse]::JobPeak($job.group) / 1MB)
      if ($peak -ge 500) { $answer.peakMemoryMB = $peak }
      if ($code -and $text -match '(?i)out of memory|MemoryError|bad_alloc|OutOfMemoryException|cannot allocate memory|malloc of size \d+ failed|insufficient memory') { $notes += "Memory ran out: this held up to $peak MB, and $($m[0]) of $($m[1]) MB are free now. Do the same work with less of it held at once (smaller pieces, tiles or fewer workers), and the finished result at full quality." }
    }
    try { $said = Get-ServerNote $job $text; if ($said) { $notes += $said } } catch {}
    # A test that failed left its server and its hidden browser running, three times over (live run 2026-12-24).
    if ($code) {
      try { $behind = @(Get-Behind $job); if ($behind.Count) { $notes += "It ended with an error and left running what it had started: $($behind -join ', '). If nothing needs them, end them with kill {id:$($job.id)} beside your next step." } } catch {}
    }
  }
  if ($job.sandbox) { $why = Get-SandboxWhy $text $job.network; if ($why) { $notes += $why } }
  if ($notes.Count) { $answer.note = $notes -join ' ' }
  return $answer
}

# A command can work for minutes without a word (a render whose output is piped to its last lines, seen 2026-12-23: its
# picture was looked for after 60 silent seconds, before it was made). Using the processor or moving data tells it from
# a server that has started and waits. On a busy computer a render gets as little as 2 percent of it.
function Test-Working($job) {
  if (-not $job.group) { return $false }
  $now = Get-Date
  $seconds = if ($job.workAt) { ($now - $job.workAt).TotalSeconds } else { 0 }
  if ($job.workAt -and $seconds -lt 2) { return [bool]$job.working }
  $work = [Xroga.Mouse]::JobWork($job.group)
  if (-not $work) { return $false }
  if ($job.workAt) { $job.working = ($work[0] - $job.work[0]) / 1e7 -gt 0.01 * $seconds -or ($work[1] - $job.work[1]) -gt 65536 * $seconds }
  $job.work = $work; $job.workAt = $now
  return [bool]$job.working
}

# A program that has started and now waits to be used: a server listening for visitors, or a window waiting for the person.
# Such a command never ends by itself. One that waits for something else (a database, an upload, another computer) is
# just as quiet, does neither, and will end.
function Get-Standing($job) {
  if (-not $job.group -or $job.working -or -not $job.workAt) { $job.stands = $null; return }
  if ($job.standsAt -and ((Get-Date) - $job.standsAt).TotalSeconds -lt 3) { return $job.stands }
  $job.standsAt = Get-Date; $job.stands = $null
  $ids = @([Xroga.Mouse]::JobPrograms($job.group))
  $window = @(Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.ProcessName } | Select-Object -Unique)
  if ($window.Count) { $job.stands = 'has a window open: ' + ($window -join ', '); return $job.stands }
  # The state's name is translated on other languages of Windows; an address of nobody means listening on all of them.
  $ports = @(& "$env:SystemRoot\System32\netstat.exe" -ano | ForEach-Object { if ($_ -match '^\s*TCP\s+\S*:(\d+)\s+(0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$' -and $ids -contains [int]$Matches[3]) { $Matches[1] } } | Select-Object -Unique)
  if ($ports.Count) { $job.stands = 'is listening on port ' + ($ports -join ', ') }
  return $job.stands
}

# A script that opens a program and ends leaves its shell waiting for as long as that program stays open, because the
# program inherited its output (seen 2026-12-23: a 1 second script "running" until Blender was closed; execa and Node
# tell a program's exit from the closing of its streams for the same reason). The command is over when nothing it
# started itself is alive, a program further down is, and the shell has done and said nothing for 5 seconds.
function Get-LeftOpen($job) {
  if (-not $job.group) { return }
  $now = Get-Date
  $job.process.Refresh()
  $mark = '{0}/{1}' -f $job.process.TotalProcessorTime.Ticks, (@($job.sinks | ForEach-Object { $_.Length }) -join '+')
  if ($job.still -ne $mark) { $job.still = $mark; $job.stillSince = $now; return }
  if (($now - $job.stillSince).TotalSeconds -lt 5) { return }
  $job.stillSince = $now   # looked at again in 5 seconds, not on every read
  $shell = $job.process.Id
  $ids = @([Xroga.Mouse]::JobPrograms($job.group) | Where-Object { $_ -ne $shell })
  if (-not $ids.Count) { return }
  $rows = @(Get-CimInstance Win32_Process -Filter (($ids | ForEach-Object { "ProcessId=$_" }) -join ' OR ') -Property ProcessId, ParentProcessId, Name | Where-Object { $_.Name -ne 'conhost.exe' })
  # What only passes text on (a pipe to findstr) is itself waiting for the program that stayed open.
  if (@($rows | Where-Object { $_.ParentProcessId -eq $shell -and $_.Name -notmatch '^(findstr|find|more|sort|tee|grep|tail|head|cat)\.' }).Count) { return }
  $alive = @($rows | ForEach-Object { [int]$_.ProcessId }) + $shell
  $left = @($rows | Where-Object { $alive -notcontains [int]$_.ParentProcessId } | ForEach-Object { $_.Name } | Sort-Object -Unique)
  if ($left.Count) { return $left }
}

# The programs a command that has ended started and that are still running.
function Get-Behind($job) {
  $ids = @([Xroga.Mouse]::JobPrograms($job.group) | Where-Object { $_ -ne $job.process.Id })
  if (-not $ids.Count) { return }
  $alive = @(Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -ne 'conhost' })
  $alive | Group-Object ProcessName | ForEach-Object { if ($_.Count -gt 1) { "$($_.Name) ($($_.Count))" } else { $_.Name } }
}

# What a sandbox refused reads like any other error, so it is said what it was and what to do next (idea: Fence's monitor).
function Get-SandboxWhy([string]$text, $network) {
  if (-not $network -and $text -match '(?i)remote name could not be resolved|No such host|Unable to connect|forbidden by its access permissions|network is unreachable|Could not resolve') { return 'The sandbox had no internet. If this needs it, run it again with network:true.' }
  if ($text -match '(?i)Access is denied|Access to the path .{0,200} is denied|UnauthorizedAccess|PermissionDenied') { return 'The sandbox sees only its own folder. Pass the files it needs in files:[paths], write results into that folder, then copy them out.' }
  if ($text -match '(?i)is not recognized as|CommandNotFoundException') { return 'Programs installed only for this person are not visible in the sandbox. Pass the program in files, or run without the sandbox if you trust the command.' }
}

# Every line of a long log that carries the words, not only its end (idea: RunSeal keeps the whole output).
function Find-InOutput($job, [string]$words) {
  $found = New-Object Collections.ArrayList; $number = 0; $total = 0
  foreach ($file in $job.out, $job.err) {
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $reader = New-Object IO.StreamReader([IO.File]::Open($file, 'Open', 'Read', 'ReadWrite'))
    try {
      while ($null -ne ($line = $reader.ReadLine())) {
        $number++
        if ($line.IndexOf($words, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        $total++
        if ($found.Count -lt 100) { $null = $found.Add(('{0}: {1}' -f $number, $line.Substring(0, [Math]::Min(300, $line.Length)))) }
      }
    } finally { $reader.Dispose() }
  }
  return @{ id = $job.id; running = -not $job.process.HasExited; matches = $total; lines = @($found | ForEach-Object { Hide-Secrets $_ }) }
}

# Quoted the way Windows programs read their command line, so the text arrives exactly as written.
function Format-Argument([string]$text) { return '"' + (($text -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"' }

# A command that is not trusted runs in a Windows AppContainer, the isolation Windows' own store apps use. It needs
# no administrator rights and is closed by default: no internet, no connection to this computer's own services
# (this helper included), and no personal files. It can write only in its own folder. (Anthropic's sandbox-runtime
# gets the same with a second user account and a firewall rule installed by an administrator; this needs neither.)
function Initialize-Sandbox {
  if ('Xroga.Box' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
namespace Xroga {
  public static class Box {
    [StructLayout(LayoutKind.Sequential)] struct Capability { public IntPtr Sid; public int Attributes; }
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ConvertStringSidToSid(string text, out IntPtr sid);
    [StructLayout(LayoutKind.Sequential)] struct Capabilities { public IntPtr Sid; public IntPtr List; public int Count; public int Reserved; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup {
      public int cb; public string reserved; public string desktop; public string title;
      public int x, y, width, height, columns, rows, fill, flags; public short show, extra2; public IntPtr extra, input, output, error; public IntPtr attributes; }
    [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr process, thread; public int id, threadId; }
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int CreateAppContainerProfile(string name, string display, string description, IntPtr capabilities, int count, out IntPtr sid);
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)] static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ConvertSidToStringSid(IntPtr sid, out string text);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, ref Capabilities value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string application, string commandLine, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string directory, ref Startup startup, out Started started);
    static IntPtr Sid(string name) {
      IntPtr sid;
      if (CreateAppContainerProfile(name, name, name, IntPtr.Zero, 0, out sid) != 0 && DeriveAppContainerSidFromAppContainerName(name, out sid) != 0) throw new Exception("Windows could not make the sandbox.");
      return sid;
    }
    public static string Name(string name) { string text; if (!ConvertSidToStringSid(Sid(name), out text)) throw new Win32Exception(); return text; }
    [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
    public static void Resume(IntPtr thread) { ResumeThread(thread); }
    // Started paused, so it can be watched before it has any chance to end.
    public static int Start(string name, string commandLine, string directory, bool network, out IntPtr thread) {
      Capabilities capabilities = new Capabilities(); capabilities.Sid = Sid(name);
      if (network) {
        // The internet only: this computer itself and the local network stay closed to the box.
        IntPtr internet; if (!ConvertStringSidToSid("S-1-15-3-1", out internet)) throw new Win32Exception();
        capabilities.List = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Capability)));
        Capability one = new Capability(); one.Sid = internet; one.Attributes = 4;
        Marshal.StructureToPtr(one, capabilities.List, false); capabilities.Count = 1;
      }
      IntPtr size = IntPtr.Zero; InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
      IntPtr list = Marshal.AllocHGlobal(size);
      if (!InitializeProcThreadAttributeList(list, 1, 0, ref size)) throw new Win32Exception();
      if (!UpdateProcThreadAttribute(list, 0, (IntPtr)0x20009, ref capabilities, (IntPtr)Marshal.SizeOf(typeof(Capabilities)), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();
      Startup startup = new Startup(); startup.cb = Marshal.SizeOf(typeof(Startup)); startup.attributes = list;
      Started started;
      if (!CreateProcess(null, commandLine, IntPtr.Zero, IntPtr.Zero, false, 0x08080004, IntPtr.Zero, directory, ref startup, out started)) throw new Win32Exception();
      Marshal.FreeHGlobal(list);
      thread = started.thread;
      return started.id;
    }
  }
}
'@
}

function Start-Sandboxed([string]$command, $files, $job, [bool]$network) {
  Initialize-Sandbox
  # Outside the person's profile, which the box may not look into; closed to everyone but this person and the box.
  $box = Join-Path $env:ProgramData ('xroga-box-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $box | Out-Null
  $state.boxes = @($state.boxes) + $box
  $sid = [Xroga.Box]::Name('Xroga.Sandbox')
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $null = & "$env:SystemRoot\System32\icacls.exe" $box /inheritance:r /grant "*${me}:(OI)(CI)F" /grant "*${sid}:(OI)(CI)F"
  if ($LASTEXITCODE) { throw 'The sandbox folder could not be prepared. Nothing was run.' }
  foreach ($path in @($files)) { if ($path) { Copy-Item -LiteralPath (Resolve-Safe ([string]$path)) -Destination $box -Recurse } }
  # Its words go to a file in the box, written by cmd: nothing is shared with the program that starts it. PowerShell
  # does not find its own basic modules in there, so they are named.
  $inner = "`$env:TEMP='$($box -replace "'", "''")'; `$env:TMP=`$env:TEMP; `$ProgressPreference='SilentlyContinue'; foreach (`$m in 'Management','Utility') { Import-Module `"`$PSHOME\Modules\Microsoft.PowerShell.`$m`" }; `$null = New-PSDrive -Name box -PSProvider FileSystem -Root `$env:TEMP; Set-Location box:\; & { $command`n }"
  # Kept in a file, so that a command of any length runs.
  [IO.File]::WriteAllText((Join-Path $box 'xroga-run.ps1'), $inner, (New-Object Text.UTF8Encoding($true)))
  $line = "cmd.exe /d /s /c `"`"$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe`" -NoProfile -NonInteractive -ExecutionPolicy Bypass -OutputFormat Text -File xroga-run.ps1 > out.txt 2>&1`""
  $thread = [IntPtr]::Zero
  $job.process = Get-Process -Id ([Xroga.Box]::Start('Xroga.Sandbox', $line, $box, $network, [ref]$thread))
  $null = $job.process.Handle   # held now, so the exit code can still be read after it ends
  [Xroga.Box]::Resume($thread)
  $job.out = Join-Path $box 'out.txt'; $job.err = Join-Path $box 'err.txt'; $job.sandbox = $box
}

# Starts a program whose output is kept in files and whose questions can be answered with input.
# Older versions of Windows do not know this setting, and do not slow such programs down either.
function Set-FullSpeed($job) { if ($job.group) { try { $null = [Xroga.Mouse]::FullSpeed($job.group) } catch {} } }

# What is free right now, beside what the computer has: the same job wants another way on a full machine than on an idle one.
function Get-Now {
  $now = @{}
  $m = [Xroga.Mouse]::Memory()
  if ($m) { $now.freeMemoryMB = $m[0] }
  $t = [Xroga.Mouse]::Times()
  if ($t) {
    if ($state.times -and $t[1] - $state.times[1] -gt 0) { $now.processorPercent = [int](100 - 100 * ($t[0] - $state.times[0]) / ($t[1] - $state.times[1])) }
    $state.times = $t
  }
  $charge = [Xroga.Mouse]::Battery()
  if ($charge -ge 0) { $now.onBatteryPercent = $charge }
  return $now
}

# Under a tenth of its own memory left, on any computer, means Windows is about to work from the disk.
function Get-Tight($m) {
  if ($m -and ($m[0] * 10 -lt $m[1] -or $m[2] * 10 -lt $m[3])) { return "Memory is nearly full: $($m[0]) of $($m[1]) MB free. Start nothing heavy beside this; do the rest in smaller pieces, with the finished result at full quality." }
}

# The folder a command works in: the one it goes to first, or the one it was given.
function Get-JobFolder($job) {
  if ([string]$job.command -match '^\s*(?:cd|Set-Location)\s+(?:-LiteralPath\s+)?(?:''([^'']+)''|"([^"$]+)"|([^\s;&''"$]+))\s*(?:;|&&)') {
    $to = @($Matches[1], $Matches[2], $Matches[3] | Where-Object { $_ })[0] -replace '^~', $env:USERPROFILE
    if ([IO.Path]::IsPathRooted($to)) { return $to.TrimEnd('\', '/') } elseif ($job.cwd) { return (Join-Path $job.cwd $to).TrimEnd('\', '/') }
  }
  if ($job.cwd -and $job.cwd -ne $env:USERPROFILE) { return ([string]$job.cwd).TrimEnd('\', '/') }
}

# The programs waiting for visitors that belong to a folder or hold one of the ports. Whose they are is said, so that nothing
# of the person's is ended for being in the way (idea: Playwright's reuseExistingServer; psutil tells a program by number and start).
function Get-Servers([string]$folder, $ports) {
  $open = @(& "$env:SystemRoot\System32\netstat.exe" -ano | ForEach-Object { if ($_ -match '^\s*TCP\s+\S*:(\d+)\s+(0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$') { @{ port = [int]$Matches[1]; id = [int]$Matches[3] } } })
  if ($ports) { $open = @($open | Where-Object { $ports -contains $_.port }) }
  if (-not $open.Count) { return }
  $mine = @{}
  foreach ($job in $state.jobs.Values) { if ($job.group -and -not $job.process.HasExited) { foreach ($id in [Xroga.Mouse]::JobPrograms($job.group)) { $mine[$id] = $job } } }
  $ids = @($open | ForEach-Object { $_.id } | Select-Object -Unique | Where-Object { $_ -gt 4 })
  if (-not $ids.Count) { return }
  $rows = @{}
  Get-CimInstance Win32_Process -Filter (($ids | ForEach-Object { "ProcessId=$_" }) -join ' OR ') -Property ProcessId, Name, CommandLine, CreationDate -ErrorAction SilentlyContinue | ForEach-Object { $rows[[int]$_.ProcessId] = $_ }
  foreach ($id in $ids) {
    $row = $rows[$id]; $job = $mine[$id]
    if (-not $row) { continue }
    if ($folder) {
      $line = ([string]$row.CommandLine) -replace '/', '\'
      $there = if ($job) { Get-JobFolder $job } elseif ($line -match '([a-z]:\\[^"]*?)\\node_modules\\') { $Matches[1] }
      $same = ($there -and ("$folder\").StartsWith("$there\", 'OrdinalIgnoreCase')) -or ("$line\").IndexOf("$folder\", [StringComparison]::OrdinalIgnoreCase) -ge 0
      if (-not $same) { continue }
    }
    @{ ports = @($open | Where-Object { $_.id -eq $id } | ForEach-Object { $_.port } | Select-Object -Unique); id = $id; name = $row.Name; command = $(if ($job) { $job.id }); since = $(if ($row.CreationDate) { $row.CreationDate.ToString('yyyy-MM-dd HH:mm:ss') }) }
  }
}

function Format-Server($server) {
  $whose = if ($server.command) { "started by your command $($server.command)" } else { 'not started by this connection, so it may be the person''s' }
  return "$($server.name) on port $(@($server.ports) -join ', ') (process $($server.id), since $($server.since), $whose)"
}

# Said once for each command: another server of the same project, or who holds the port it asked for.
function Get-ServerNote($job, [string]$text) {
  if (-not $job.group) { return }
  $own = @([Xroga.Mouse]::JobPrograms($job.group))
  if (-not $job.portTold -and $text -match '(?i)EADDRINUSE|address (is )?already in use|port \d+ is (already )?(in use|used|taken|allocated)|WinError 10048|only one usage of each socket address') {
    $job.portTold = $true
    $ports = @([regex]::Matches($text, '(?i)(?:EADDRINUSE[^\r\n]*?:|\bport[ :]+|address already in use[^\r\n]*?:)(\d{2,5})\b') | ForEach-Object { [int]$_.Groups[1].Value } | Select-Object -Unique -First 5)
    if ($ports.Count) {
      $held = @(Get-Servers '' $ports | Where-Object { $own -notcontains $_.id })
      if ($held.Count) { return "The port is held by $(@($held | ForEach-Object { Format-Server $_ }) -join '; '). If it already serves this project, use it; otherwise take another port. Never end one that is not yours." }
    }
  }
  if (-not $job.twinTold -and [string]$job.stands -like 'is listening*') {
    $job.twinTold = $true
    $folder = Get-JobFolder $job
    if ($folder) {
      $others = @(Get-Servers $folder $null | Where-Object { $own -notcontains $_.id })
      if ($others.Count) { return "This project is served already by $(@($others | ForEach-Object { Format-Server $_ }) -join '; '). Two servers of one project cost its memory twice: when they do the same work, go on with one and kill the one of yours that is not needed." }
    }
  }
}

function Start-Job-Here([string]$file, [string]$arguments, [string]$cwd, $job) {
  $start = New-Object Diagnostics.ProcessStartInfo($file, $arguments)
  $start.WorkingDirectory = $cwd
  $start.UseShellExecute = $false
  # Its own hidden console: closing the connection window then leaves it running.
  $start.CreateNoWindow = $true
  $start.RedirectStandardInput = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  $job.process = [Diagnostics.Process]::Start($start)
  # Kept together, so that a program it leaves open can be told from the command itself (Get-LeftOpen).
  try { $group = [Xroga.Mouse]::CreateJobObject([IntPtr]::Zero, $null); if ([Xroga.Mouse]::AssignProcessToJobObject($group, $job.process.Handle)) { $job.group = $group } } catch {}
  Set-FullSpeed $job
  $job.sinks = @(foreach ($name in $job.out, $job.err) { New-Object IO.FileStream($name, 'Create', 'Write', 'ReadWrite', 1) })
  $job.copies = @($job.process.StandardOutput.BaseStream.CopyToAsync($job.sinks[0]), $job.process.StandardError.BaseStream.CopyToAsync($job.sinks[1]))
}

# A script that runs another one with administrator rights. Windows shows its own approval box: only the person at
# the computer can answer it. The elevated window cannot send output back directly, so it goes through a file.
function Format-Elevated([string]$shell, [string]$inner, [string]$cwd, [string]$file, [string]$verb = 'RunAs') {
  $quote = { param($t) "'" + [Management.Automation.Language.CodeGeneration]::EscapeSingleQuotedStringContent($t) + "'" }
  $body = "Set-Location -LiteralPath $(& $quote $cwd)`n& {`n$inner`n} *> $(& $quote $file)"
  $arguments = "-NoProfile -Command $(Format-Argument $body)"
  $elevate = ''
  if ($verb) { $elevate = "-Verb $verb" }
  return "try { `$p = Start-Process -FilePath $(& $quote $shell) -ArgumentList $(& $quote $arguments) $elevate -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop } catch { [Console]::Error.WriteLine('Administrator approval was not given: ' + `$_.Exception.Message); exit 1 }`nif (Test-Path -LiteralPath $(& $quote $file)) { Get-Content -LiteralPath $(& $quote $file); Remove-Item -LiteralPath $(& $quote $file) -Force }`nexit `$p.ExitCode"
}

# --- Measuring what a command saved --------------------------------------------------------------------------
# A 3D scene, video, sound or Office file that a command has just saved is measured with Xroga's own checkers. They only read.
$measurable = '.blend', '.glb', '.gltf', '.obj', '.stl', '.fbx', '.ply', '.usd', '.usda', '.usdc', '.usdz', '.mp4', '.mov', '.mkv', '.webm', '.avi', '.wav', '.mp3', '.m4a', '.flac', '.aac', '.ogg', '.xlsx', '.xlsm', '.docx', '.pptx'
$soundOrFilm = '.mp4', '.mov', '.mkv', '.webm', '.avi', '.wav', '.mp3', '.m4a', '.flac', '.aac', '.ogg'
$officeFile = '.xlsx', '.xlsm', '.docx', '.pptx'

function Get-NewResults($job, $folders) {
  $since = $job.since.ToUniversalTime().AddSeconds(-1); $now = [datetime]::UtcNow; $all = @{}
  foreach ($folder in $folders) {
    try { $top = Resolve-Safe ([string]$folder); $places = @($top); if ($top.Length -gt 3 -and $top.TrimEnd('\') -ne $env:USERPROFILE) { $places += @([IO.Directory]::GetDirectories($top) | Select-Object -First 40) } } catch { continue }
    foreach ($place in $places) {
      try { $files = ([IO.DirectoryInfo]$place).GetFiles() } catch { continue }
      foreach ($file in $files) {
        if ($measurable -notcontains $file.Extension -or $file.Name.StartsWith('~$') -or -not $file.Length -or $file.LastWriteTimeUtc -lt $since) { continue }
        if ($state.measured[$file.FullName] -eq $file.LastWriteTimeUtc.Ticks -or ($now - $file.LastWriteTimeUtc).TotalMilliseconds -lt 500) { continue }
        # A file that a program still writes is held by it.
        try { ([IO.File]::Open($file.FullName, 'Open', 'Read', 'Read')).Dispose() } catch { continue }
        $all[$file.FullName] = $file
      }
    }
  }
  # The same model saved in other forms as well is measured once, in its own.
  return @($all.Values | Where-Object { $_.Extension -eq '.blend' -or $officeFile -contains $_.Extension -or [IO.File]::GetLastWriteTimeUtc([IO.Path]::ChangeExtension($_.FullName, '.blend')) -lt $since } | Sort-Object LastWriteTimeUtc -Descending)
}

function Find-Blender($job) {
  if ([string]$job.command -match '([A-Za-z]:\\[^''"\r\n]*?\\blender\.exe)' -and (Test-Path -LiteralPath $Matches[1])) { return $Matches[1] }
  $path = @(Get-Process blender -ErrorAction SilentlyContinue | ForEach-Object { $_.Path } | Where-Object { $_ })[0]
  if (-not $path) { $path = @(Get-ChildItem -Path "$env:ProgramFiles\Blender Foundation\*\blender.exe", "$env:LOCALAPPDATA\Programs\Blender*\blender.exe", "$env:LOCALAPPDATA\Programs\Blender*\*\blender.exe", "${env:ProgramFiles(x86)}\Steam\steamapps\common\Blender\blender.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object { $_.FullName })[0] }
  if (-not $path) { $path = (Get-Command blender.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
  return $path
}

function Get-Checker([string]$name) {
  $file = Join-Path $work $name
  if (-not (Test-Path -LiteralPath $file)) { Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -OutFile $file -Uri "$($origins[0])/connect/$name" }
  return $file
}

function Start-Measure($job, $folders) {
  foreach ($file in (Get-NewResults $job $folders)) {
    $state.measured[$file.FullName] = $file.LastWriteTimeUtc.Ticks
    try {
      if ($officeFile -contains $file.Extension) {
        $exe = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
        $arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$(Get-Checker 'officecheck.ps1')`" `"$($file.FullName)`""
      } elseif ($soundOrFilm -contains $file.Extension) {
        if (-not (Get-Command ffprobe.exe -CommandType Application -ErrorAction SilentlyContinue)) { continue }
        $exe = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
        $arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$(Get-Checker 'mediacheck.ps1')`" `"$($file.FullName)`""
      } else {
        $exe = Find-Blender $job
        if (-not $exe) { continue }
        # A scene file may carry scripts of its own: they are never run here.
        $scene = if ($file.Extension -eq '.blend') { "`"$($file.FullName)`" --python `"$(Get-Checker 'scenecheck.py')`"" } else { "--python `"$(Get-Checker 'scenecheck.py')`" -- `"$($file.FullName)`"" }
        $arguments = "--background --factory-startup --disable-autoexec $scene"
      }
    } catch { continue }
    $state.next++
    $id = $state.next
    $check = @{ id = $id; command = "measure $($file.Name)"; cwd = $work; out = (Join-Path $work "$id.out"); err = (Join-Path $work "$id.err") }
    Start-Job-Here $exe $arguments $work $check
    $state.jobs[$id] = $check
    return @{ id = $id; path = $file.FullName; running = $true; output = '' }
  }
  return @{ none = $true }
}

# --- Administrator session ---------------------------------------------------------------------------------
# Windows asks the person once. After they say yes, administrator commands in this connection run without asking
# again, through one worker. The worker is handed to Windows as text (no script file, no secret on disk), listens on a
# private pipe that only this user may open, and serves only a program that this helper started. Commands travel over
# the pipe and are run from a folder only administrators can write. It ends when the connection closes, when the helper
# is gone, or after 30 minutes without use.
$adminWorker = @'
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class XrPipe { [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetNamedPipeClientProcessId(IntPtr pipe, out uint id); }'
function Test-Parent { return [bool](Get-Process -Id $c.parent -ErrorAction SilentlyContinue) }
function Test-Client([uint32]$id) {
  if ($id -eq [uint32]$c.parent) { return $true }
  $row = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
  return [bool]($row -and [uint32]$row.ParentProcessId -eq [uint32]$c.parent)
}
# A new folder for this session only, made with its permissions in the same step, in a place ordinary users cannot
# delete from or replace. It is refused if anything about it is not as expected.
$security = New-Object Security.AccessControl.DirectorySecurity
$security.SetAccessRuleProtection($true, $false)
foreach ($who in 'S-1-5-18', 'S-1-5-32-544') { $security.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier($who)), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))) }
$security.SetOwner((New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')))
$dir = Join-Path (Join-Path $env:SystemRoot 'Temp') ('xroga-' + [guid]::NewGuid().ToString('N'))
if ($c.dir) { $dir = [string]$c.dir; $null = New-Item -ItemType Directory -Force -Path $dir } else {
  $null = [IO.Directory]::CreateDirectory($dir, $security)
  $made = Get-Item -LiteralPath $dir -Force
  if ($made.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 1 }
  if (@((Get-Acl -LiteralPath $dir).Access | Where-Object { $_.IdentityReference.Value -notmatch '^(NT AUTHORITY.SYSTEM|BUILTIN.Administrators)$' }).Count) { exit 1 }
}
$sid = New-Object Security.Principal.SecurityIdentifier($c.sid)
$rules = New-Object IO.Pipes.PipeSecurity
$rules.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($sid, 'ReadWrite', 'Allow')))
$rules.AddAccessRule((New-Object IO.Pipes.PipeAccessRule([Security.Principal.WindowsIdentity]::GetCurrent().User, 'FullControl', 'Allow')))
$server = New-Object IO.Pipes.NamedPipeServerStream($c.pipe, 'InOut', 1, 'Byte', 'Asynchronous', 4096, 4096, $rules)
$last = Get-Date
while ($true) {
  if (-not (Test-Parent) -or ((Get-Date) - $last).TotalMinutes -gt 30) { exit 0 }
  try {
    $wait = $server.BeginWaitForConnection($null, $null)
    while (-not $wait.AsyncWaitHandle.WaitOne(1000)) { if (-not (Test-Parent) -or ((Get-Date) - $last).TotalMinutes -gt 30) { exit 0 } }
    $server.EndWaitForConnection($wait)
    $who = [uint32]0
    $null = [XrPipe]::GetNamedPipeClientProcessId($server.SafePipeHandle.DangerousGetHandle(), [ref]$who)
    $reader = New-Object IO.StreamReader($server); $writer = New-Object IO.StreamWriter($server); $writer.AutoFlush = $true
    $req = $null; try { $req = $reader.ReadLine() | ConvertFrom-Json } catch {}
    if (-not $req -or -not (Test-Client $who) -or [string]$req.secret -ne [string]$c.secret) { $writer.WriteLine('{"error":"Not allowed."}'); continue }
    $last = Get-Date
    if ($req.ping) { $writer.WriteLine('{"exit":0}'); continue }
    if ($req.quit) { $writer.WriteLine('{"exit":0}'); exit 0 }
    $name = [guid]::NewGuid().ToString('N')
    $file = Join-Path $dir "$name.ps1"; $out = Join-Path $dir "$name.out"; $err = Join-Path $dir "$name.err"
    [IO.File]::WriteAllBytes($file, [Convert]::FromBase64String([string]$req.body))
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $file -WorkingDirectory ([string]$req.cwd) -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden -PassThru
    $null = $p.Handle
    while (-not $p.HasExited) {
      Start-Sleep -Milliseconds 300
      if (-not $server.IsConnected -or -not (Test-Parent)) { & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID $p.Id /T /F 2>$null | Out-Null; break }
    }
    $text = ''
    foreach ($f in $out, $err) { if (Test-Path -LiteralPath $f) { $text += [IO.File]::ReadAllText($f) } }
    Remove-Item -LiteralPath $file, $out, $err -Force -ErrorAction SilentlyContinue
    $last = Get-Date
    if ($server.IsConnected) { $writer.WriteLine((@{ exit = $(if ($p.HasExited) { $p.ExitCode } else { 1 }); output = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text)) } | ConvertTo-Json -Compress)) }
  } catch { } finally { if ($server.IsConnected) { try { $server.Disconnect() } catch {} } }
}
'@

function Test-AdminSession { return [bool]($state.admin -and $state.admin.pipe) }

function Send-AdminRequest($req, [int]$connectMs) {
  $client = New-Object IO.Pipes.NamedPipeClientStream('.', $state.admin.pipe, 'InOut')
  try {
    $client.Connect($connectMs)
    $writer = New-Object IO.StreamWriter($client); $writer.AutoFlush = $true; $reader = New-Object IO.StreamReader($client)
    $writer.WriteLine((@{ secret = $state.admin.secret } + $req | ConvertTo-Json -Compress))
    return $reader.ReadLine()
  } finally { $client.Dispose() }
}

function Start-AdminSession([string]$verb = 'RunAs') {
  if (Test-AdminSession) { try { $null = Send-AdminRequest @{ ping = $true } 1500; return } catch { $state.admin = $null } }
  $pipe = 'xroga-admin-' + [guid]::NewGuid().ToString('N')
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
  $secret = [Convert]::ToBase64String($bytes)
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $text = "`$c = @{ pipe = '$pipe'; parent = $PID; sid = '$me'; secret = '$secret' }`n" + $adminWorker
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($text))
  $state.admin = @{ pipe = $pipe; secret = $secret }
  $shell = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  try {
    if ($verb) { Start-Process -FilePath $shell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded" -Verb $verb -WindowStyle Hidden -ErrorAction Stop | Out-Null }
    else { Start-Process -FilePath $shell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded" -WindowStyle Hidden -ErrorAction Stop | Out-Null }
  } catch { $state.admin = $null; throw "Administrator approval was not given: $($_.Exception.Message)" }
  $until = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $until) {
    try { $null = Send-AdminRequest @{ ping = $true } 800; Write-Host 'Administrator session started: it ends when this connection closes, or after 30 minutes without use.'; return } catch { Start-Sleep -Milliseconds 300 }
  }
  $state.admin = $null
  throw 'Administrator approval was not given in time.'
}

function Stop-AdminSession {
  if (-not (Test-AdminSession)) { return }
  try { $null = Send-AdminRequest @{ quit = $true } 1500 } catch {}
  $state.admin = $null
  Write-Host 'Administrator session ended.'
}

# The program a command runs as: it reads the command from its input, hands it to the administrator worker over the
# pipe and prints what came back.
function Format-AdminClient([string]$cwd) {
  $quote = { param($t) "'" + [Management.Automation.Language.CodeGeneration]::EscapeSingleQuotedStringContent($t) + "'" }
  return "`$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; `$secret=[Console]::In.ReadLine(); `$body=[Console]::In.ReadLine(); `$c=New-Object IO.Pipes.NamedPipeClientStream('.',$(& $quote $state.admin.pipe),'InOut'); try { `$c.Connect(15000) } catch { [Console]::Error.WriteLine('The administrator session is not running.'); exit 1 }; `$w=New-Object IO.StreamWriter(`$c); `$w.AutoFlush=`$true; `$r=New-Object IO.StreamReader(`$c); `$w.WriteLine((@{secret=`$secret;body=`$body;cwd=$(& $quote $cwd)}|ConvertTo-Json -Compress)); `$reply=`$r.ReadLine()|ConvertFrom-Json; if (`$reply.error) { [Console]::Error.WriteLine(`$reply.error); exit 1 }; if (`$reply.output) { [Console]::Out.Write([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(`$reply.output))) }; exit `$reply.exit"
}

function Stop-Tree([int]$id) { & "$env:SystemRoot\System32\taskkill.exe" /PID $id /T /F 2>$null | Out-Null }

# A second computer of the person's: any tool with "on":"user@address" runs there, through Windows' own secure shell
# (set up by remote.ps1, which its owner had to run on it). The person's Allow rules were already applied here.
function Send-Remote([string]$target, [string]$line) {
  $user, $address = $target -split '@', 2
  $identity = Join-Path $env:USERPROFILE '.ssh\xroga_ed25519'
  $reply = $line | & ssh.exe -i $identity -o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=15 -l $user $address 'powershell -NoProfile -Command -'
  if ($LASTEXITCODE -eq 255) { throw "Cannot reach $target. Is it on, on the same network, and was allow-xroga.cmd run on it (remote.ps1 -Mode Prepare)?" }
  return (@($reply) -join '').Trim()
}

# The helper is started on the other computer's own desktop, in a window its user can see and close.
function Start-Remote([string]$target) {
  $user, $address = $target -split '@', 2
  $identity = Join-Path $env:USERPROFILE '.ssh\xroga_ed25519'
  $secret = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
  $copy = Join-Path $work 'xroga-windows.ps1'
  Invoke-WebRequest -UseBasicParsing "$($origins[0])/connect/windows.ps1" -OutFile $copy
  & scp.exe -q -i $identity -o BatchMode=yes -o "User=$user" $copy "${address}:xroga-windows.ps1"
  if ($LASTEXITCODE) { throw "Could not copy Xroga's helper to $target." }
  $start = '$h = $env:USERPROFILE; Set-Content -Encoding ASCII "$h\xroga-screen.cmd" "@echo off", "title Xroga computer connection", "set XROGA_KEY=' + $secret + '", "powershell -NoProfile -ExecutionPolicy Bypass -File `"%USERPROFILE%\xroga-windows.ps1`""; Stop-ScheduledTask XrogaScreen -ErrorAction SilentlyContinue; $p = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive; $null = Register-ScheduledTask XrogaScreen -Action (New-ScheduledTaskAction -Execute "$h\xroga-screen.cmd") -Principal $p -Force; Start-ScheduledTask XrogaScreen; "STARTED"'
  if ((Send-Remote $target $start) -notmatch 'STARTED') { throw "Could not start Xroga on $target. Someone must be signed in to its desktop." }
  return $secret
}

function Invoke-Remote([string]$op, $a) {
  $target = [string]$a.on
  if ($target -notmatch '^[^@"'']+@[A-Za-z0-9_.:-]+$') { throw 'Give "on" as user@address.' }
  if (-not $state.remote) { $state.remote = @{} }
  $inner = @{}
  foreach ($p in $a.PSObject.Properties) { if ($p.Name -ne 'on') { $inner[$p.Name] = $p.Value } }
  $body = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject @{ tool = $op; args = $inner; approved = $true } -Depth 8 -Compress)))
  foreach ($attempt in 1, 2) {
    if (-not $state.remote[$target]) { $state.remote[$target] = Start-Remote $target; Start-Sleep -Seconds 8 }
    $call = 'try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 600 -Method Post -Uri http://127.0.0.1:47820/tool -Headers @{ Origin = ''' + $origins[0] + '''; Authorization = ''Bearer ' + $state.remote[$target] + ''' } -ContentType application/json -Body ([Convert]::FromBase64String(''' + $body + ''')); [Convert]::ToBase64String($r.RawContentStream.ToArray()) } catch { ''NOHELPER'' }'
    $reply = Send-Remote $target $call
    if ($reply -and $reply -ne 'NOHELPER') { break }
    $state.remote[$target] = $null
    if ($attempt -eq 2) { throw "Xroga did not answer on $target. Its connection window may have been closed." }
  }
  $answer = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($reply)) | ConvertFrom-Json
  if (-not $answer.ok) { throw [string]$answer.error }
  return $answer.result
}

function Invoke-Tool([string]$op, $a) {
  if ($a.on) { return Invoke-Remote $op $a }
  if ($op -eq 'undo') {
    $steps = @(Get-Journal)
    if ($a.list) { return @{ steps = @($steps | Select-Object -Last 30 | ForEach-Object { @{ op = $_.op; path = $_.path; to = $_.to } }) } }
    $count = if ($a.count) { [Math]::Min(50, [Math]::Max(1, [int]$a.count)) } else { 1 }
    $done = New-Object Collections.ArrayList; $failed = $null
    while ($count -gt 0 -and $steps.Count) {
      try { [void]$done.Add((Undo-Step $steps[-1])) } catch { $failed = [string]$_.Exception.Message }
      $steps = @($steps | Select-Object -First ($steps.Count - 1)); $count--
      if ($failed) { break }
    }
    Save-Journal $steps
    if (-not $done.Count -and -not $failed) { return @{ undone = @(); note = 'There is no file change to put back. Clicks, typing and commands cannot be undone here.' } }
    $answer = @{ undone = @($done); left = $steps.Count }
    if ($failed) { $answer.note = $failed }
    return $answer
  }
  if ($op -eq 'share') { return Invoke-Share $a }
  if ($op -eq 'layout') { return Invoke-Layout $a }
  if ($op -eq 'cover') {
    if ($a.off) { foreach ($c in @($state.covers)) { if ($c) { $c.stop = $true } }; $state.covers = @(); return @{ covers = 0 } }
    if ($a.window) {
      $window = Find-Window $a.window; $box = $window.element.Current.BoundingRectangle
      $x = [int]$box.X; $y = [int]$box.Y; $width = [int]$box.Width; $height = [int]$box.Height
    } elseif ($a.width -and $a.height) { $x = [int]$a.x; $y = [int]$a.y; $width = [int]$a.width; $height = [int]$a.height }
    else { $b = [Windows.Forms.SystemInformation]::VirtualScreen; $x = $b.X; $y = $b.Y; $width = $b.Width; $height = $b.Height }
    $seconds = if ($a.seconds) { [Math]::Max(1, [Math]::Min(86400, [int]$a.seconds)) } else { 600 }
    $state.covers = @($state.covers) + (Start-Cover $x $y $width $height $seconds)
    return @{ covered = @($x, $y, $width, $height); seconds = $seconds; note = 'A click on it removes it.' }
  }
  if ($op -in 'see', 'ocr' -and -not $a.window -and -not $a.path -and $state.acted -and ((Get-Date) - $state.acted).TotalSeconds -lt 4) { Wait-Quiet; $state.acted = $null }
  if ($op -notin 'write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip', 'delete') {
    $person = [Xroga.Mouse]::GetForegroundWindow()
    if ($op -in 'click', 'type', 'mouse', 'table', 'open', 'window' -and -not $a.show -and -not $a.front -and -not $state.back -and ($op -ne 'window' -or [string]$a.action -eq 'close')) {
      $target = [IntPtr]::Zero
      try { if ($op -ne 'open') { $target = [IntPtr](Get-Handle $(if ($a.window) { Find-Window $a.window } else { $state.window })) } } catch {}
      [Xroga.Mouse]::Guard($person, $target, ($op -eq 'open'))
    }
    # It stays on a moment longer: some programs come forward only after the press has returned.
    try { $result = Invoke-Work $op $a } finally { [Xroga.Mouse]::GuardFor(400) }
    if ($op -in 'mouse', 'keys', 'input', 'click', 'type', 'open') { $state.acted = Get-Date }
    # A press can make its program come forward by itself: the person's own window gets the front back.
    if ($op -in 'click', 'type', 'mouse', 'table' -and -not $a.show -and -not $state.back -and $state.window -and $person -ne [IntPtr]::Zero) {
      $now = [Xroga.Mouse]::GetForegroundWindow()
      $person = [Xroga.Mouse]::Here
      if ($now -ne $person -and [Xroga.Mouse]::Owner($now) -eq [uint32]$state.window.processId -and [Xroga.Mouse]::Owner($person) -ne [uint32]$state.window.processId) { Set-Behind $now $person }
    }
    return $result
  }
  $path = Resolve-Safe $a.path
  $to = if ($a.to) { Resolve-Safe $a.to } else { $null }
  $existed = Test-Path -LiteralPath $path
  $copy = if ($op -eq 'delete') { Keep-Previous $path } else { $null }
  $result = Invoke-Work $op $a
  try {
    # An appended piece, or a folder that was already there, leaves nothing new to take back.
    if (-not (($op -eq 'write' -and $a.append -eq $true) -or ($op -eq 'mkdir' -and $existed))) {
      $previous = if ($copy) { $copy } else { [string]$result.previous }
      Save-Journal (@(Get-Journal) + @(@{ op = $op; path = $path; to = $to; existed = $existed; previous = $previous }))
    }
  } catch {}
  return $result
}

function Invoke-Work([string]$op, $a) {
  $state.used = Get-Date
  # Nothing on a locked screen can be seen or pressed; files and commands still work.
  if ($op -in 'mouse', 'keys', 'input', 'click', 'type', 'see', 'look', 'ocr', 'screen' -and -not ($op -eq 'see' -and $a.path) -and (Get-Process -Name LogonUI -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq [Diagnostics.Process]::GetCurrentProcess().SessionId })) {
    throw 'The screen is locked, so nothing on it can be seen or pressed. Ask the person to unlock the computer, or finish the parts that only need files and commands.'
  }
  # While the mouse and keys are being driven the person can hardly press Stop: pushing the mouse into the
  # top-left corner of the screen stops it (PyAutoGUI's fail-safe).
  if ($op -in 'mouse', 'keys', 'input') {
    $at = [Windows.Forms.Cursor]::Position
    if ($at.X -ge 0 -and $at.X -le 1 -and $at.Y -ge 0 -and $at.Y -le 1) { throw 'The mouse is in the top-left corner, which means stop. Do not use the mouse or keys again in this task; tell the person you stopped.' }
  }
  switch ($op) {
    'map' { return Get-ComputerMap ([string]$a.name) }
    'info' {
      $drives = @([IO.DriveInfo]::GetDrives() | Where-Object IsReady | ForEach-Object { @{ name = $_.Name; freeBytes = $_.AvailableFreeSpace; totalBytes = $_.TotalSize } })
      # These take almost two seconds to read, cannot change while this runs, and are asked for every 10 seconds of a task: read once.
      if (-not $state.about) {
        $video = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
          # AdapterRAM cannot say more than 4 GB; the driver's own entry can.
          $name = $_.Name
          $real = @(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue | Where-Object { $_.DriverDesc -eq $name } | ForEach-Object { $_.'HardwareInformation.qwMemorySize' } | Where-Object { $_ -is [long] -or $_ -is [uint64] })
          @{ name = $name; memoryMB = [int](((@($real) + [long]$_.AdapterRAM) | Measure-Object -Maximum).Maximum / 1MB) } })
        $cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
        $ram = [int]((Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).TotalPhysicalMemory / 1GB)
        # What Windows really is, read from it: without this an answer about the version is a guess.
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
        $release = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction SilentlyContinue
        $state.about = @{ windows = @{ edition = $os.Caption; version = $release.DisplayVersion; build = "$($release.CurrentBuild).$($release.UBR)" }; hardware = @{ cpu = $cpu.Name; cores = $cpu.NumberOfCores; ramGB = $ram; gpus = $video } }
        $fast = [Xroga.Mouse]::FastCores()
        if ($fast) { $state.about.hardware.fastCores = $fast }
      }
      return @{ windows = $state.about.windows; hardware = $state.about.hardware; now = (Get-Now); system = 'Windows'; user = $env:USERNAME; home = $env:USERPROFILE; mode = $state.mode; drives = $drives
        folders = @{ desktop = [Environment]::GetFolderPath('Desktop'); documents = [Environment]::GetFolderPath('MyDocuments'); pictures = [Environment]::GetFolderPath('MyPictures'); videos = [Environment]::GetFolderPath('MyVideos'); downloads = (Join-Path $env:USERPROFILE 'Downloads') } }
    }
    'list' {
      $path = Resolve-Safe $a.path
      $all = @(Get-ChildItem -LiteralPath $path -Force)
      $answer = @{ path = $path; total = $all.Count; from = [int]$a.from; entries = @($all | Select-Object -Skip ([int]$a.from) -First 500 | ForEach-Object { Format-Entry $_ }) }
      # A small project comes with the text of its code, so that changing it does not take one more round for every file.
      $code = @($all | Where-Object { -not $_.PSIsContainer -and $_.Length -and $_.Name -match '\.(html?|css|scss|m?jsx?|tsx?|vue|svelte|py|php|rb|go|rs|java|kt|cs|c|h|cpp|hpp|swift|lua|gd|ino|sql|sh|ps1|bat|md)$' })
      if ($all.Count -le 20 -and $code.Count -and ($code | Measure-Object Length -Sum).Sum -le 24000) {
        $answer.texts = @{}
        # Each file passes the same check as reading it: a link here may lead to a place that holds keys.
        foreach ($file in $code) { try { $answer.texts[$file.Name] = Hide-Secrets ([IO.File]::ReadAllText((Resolve-Safe $file.FullName))) } catch { } }
      }
      return $answer
    }
    'read' {
      $path = Resolve-Safe $a.path
      # The bytes of a PDF, picture or 3D model, for work on it in the page. "from" counts bytes here.
      if ($a.base64) {
        if ($path -notmatch '\.(pdf|png|jpe?g|webp|glb|gltf|fbx|dae|stl|obj|ply|3mf)$') { throw 'Only PDFs, pictures and 3D models are read as bytes.' }
        $stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        try {
          $at = [Math]::Min([long]$a.from, $stream.Length); $null = $stream.Seek($at, [IO.SeekOrigin]::Begin)
          $piece = New-Object byte[] ([int][Math]::Min(3MB, $stream.Length - $at)); $got = 0
          while ($got -lt $piece.Length) { $n = $stream.Read($piece, $got, $piece.Length - $got); if (-not $n) { throw 'The file changed while it was read. Try again.' }; $got += $n }
          return @{ path = $path; bytes = $stream.Length; from = $at; next = $at + $got; more = ($at + $got) -lt $stream.Length; base64 = [Convert]::ToBase64String($piece) }
        } finally { $stream.Dispose() }
      }
      # Read piece by piece, so a file of any size can be opened. "from" counts characters.
      $reader = New-Object IO.StreamReader($path, [Text.Encoding]::UTF8, $true)
      try {
        $from = [long]$a.from
        $buffer = New-Object char[] 60000
        $skipped = 0L
        while ($skipped -lt $from) { $n = $reader.ReadBlock($buffer, 0, [int][Math]::Min(60000, $from - $skipped)); if (-not $n) { break }; $skipped += $n }
        $n = $reader.ReadBlock($buffer, 0, 59999)
        # A sign that takes two places (an emoji) is never cut in half.
        if ($n -and [char]::IsHighSurrogate($buffer[$n - 1])) { $n += $reader.ReadBlock($buffer, $n, 1) }
        return @{ path = $path; bytes = (Get-Item -LiteralPath $path -Force).Length; from = $skipped; next = $skipped + $n; more = ($reader.Peek() -ge 0); text = (Hide-Secrets (New-Object string($buffer, 0, $n))) }
      } finally { $reader.Dispose() }
    }
    'search' {
      $root = Resolve-Safe $a.path
      $found = New-Object System.Collections.ArrayList
      $name = [string]$a.name
      if (-not $name) { $name = '*' }
      # A plain word means "anything with that word in its name".
      if ($name -notmatch '[*?{\[]') { $name = "*$name*" }
      $days = [int]$a.days
      if (-not $a.all -and -not $days -and ($name -ne '*' -or $a.text)) {
        $hits = @(Find-Indexed $root $name ([string]$a.text))
        if ($hits.Count) {
          return @{ path = $root; matches = @(Add-Opened @($hits | ForEach-Object { Format-Entry $_ })); complete = $false; source = 'Windows index'
            note = 'Answered from the Windows index: what the person opened lately first, then newest first. If what you want is not here, or you need every match, search again with all: true.' }
        }
      }
      $exe = if ($name -ne '*' -or $a.text -or $days) { Get-SearchTool $(if ($a.text) { 'rg' } else { 'fd' }) }
      if ($exe) {
        $done = Find-Staged $exe $root $name ([string]$a.text) $days ([bool]$a.all)
        foreach ($hit in $done.hits) {
          $item = Get-Item -LiteralPath $hit.path -Force -ErrorAction SilentlyContinue
          if (-not $item) { continue }
          $entry = Format-Entry $item
          if ($hit.line) { $entry.line = $hit.line }
          $null = $found.Add($entry)
        }
        $answer = @{ path = $root; matches = @($found | Sort-Object { $_.changed } -Descending); complete = -not $done.looked -and $found.Count -lt 200 }
        if ($done.looked) { $answer.note = "$(if ($found.Count) { 'Found' } else { 'Nothing' }) in $($done.looked). For every match anywhere in the folder, hidden and program folders (AppData) too, search again with all: true." }
        $answer.matches = @(Add-Opened $answer.matches)
        return $answer
      }
      foreach ($item in (Get-Entries $root 2000000 $name)) {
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
      $answer = @{ path = $root; matches = @($found); complete = -not ($script:cutShort -or $found.Count -ge 200) }
      if ($script:cutShort) { $answer.note = 'The search ran out of time before looking everywhere (hidden and program folders are looked at last). Not finding something is not proof it is not there: search a narrower folder.' }
      return $answer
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
      if ($null -eq $a.text -and $null -eq $a.base64) { throw 'Nothing was written: the text of the file is missing. Send it as "text".' }
      $path = Resolve-Safe $a.path
      $parent = Split-Path -Parent $path
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      $previous = if ($a.append -eq $true) { $null } else { Keep-Previous $path }
      if ($a.base64) {
        $bytes = [Convert]::FromBase64String([string]$a.base64)
        if ($a.append -eq $true) { $stream = [IO.File]::Open($path, [IO.FileMode]::Append, [IO.FileAccess]::Write); try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() } }
        else { [IO.File]::WriteAllBytes($path, $bytes) }
      }
      else { [IO.File]::WriteAllText($path, [string]$a.text, (New-Object Text.UTF8Encoding($false))) }
      $done = @{ path = $path; bytes = (Get-Item -LiteralPath $path -Force).Length }
      if ($previous) { $done.previous = $previous }
      return $done
    }
    'edit' {
      $path = Resolve-Safe $a.path
      $text = [IO.File]::ReadAllText($path)
      $old = [string]$a.old
      $new = [string]$a.new
      if ($text.Contains("`r`n")) { $old = $old.Replace("`r`n", "`n").Replace("`n", "`r`n"); $new = $new.Replace("`r`n", "`n").Replace("`n", "`r`n") }
      if (-not $old) { throw 'The text to replace is empty.' }
      $count = ($text.Length - $text.Replace($old, '').Length) / $old.Length
      if (-not $count) {
        # Curly and straight quote marks are one character each, so the place found in the plain copy is the same place.
        $plain = { param($s) $s -replace '[\u2018\u2019]', "'" -replace '[\u201C\u201D]', '"' }
        $like = & $plain $text; $want = & $plain $old
        $at = $like.IndexOf($want, [StringComparison]::Ordinal)
        if ($at -ge 0) { $old = $text.Substring($at, $want.Length); $count = ($text.Length - $text.Replace($old, '').Length) / $old.Length }
      }
      if (-not $count) { throw 'The text to replace was not found. Read the file again and copy it exactly.' }
      if ($count -ne 1 -and -not $a.all) { throw "The text to replace was found $count times; give more of the surrounding text, or add all true to change every one." }
      $bytes = [IO.File]::ReadAllBytes($path)
      $bom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
      $previous = Keep-Previous $path
      [IO.File]::WriteAllText($path, $text.Replace($old, $new), (New-Object Text.UTF8Encoding($bom)))
      return @{ path = $path; previous = $previous }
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
      if (Test-NoBin $path) {
        if ($a.permanent -eq $true) { Remove-Item -LiteralPath $path -Recurse -Force; return @{ path = $path; recycled = $false; permanent = $true } }
        return @{ path = $path; recycled = $false; keptAt = (Move-Kept $path); note = 'This drive has no Recycle Bin, so the item was moved to this computer. The space on the drive is free.' }
      }
      # The Recycle Bin, so that a mistake can be undone.
      if (Test-Path -LiteralPath $path -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
      else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($path, 'OnlyErrorDialogs', 'SendToRecycleBin') }
      return @{ path = $path; recycled = $true }
    }
    'copy' {
      $from = Resolve-Safe $a.path
      $to = Resolve-Safe $a.to
      if (Test-Path -LiteralPath $to) { throw 'Something already exists at the new place; nothing was overwritten.' }
      if ($to.StartsWith($from.TrimEnd('\') + '\', 'OrdinalIgnoreCase')) { throw 'A folder cannot be copied into itself.' }
      $parent = Split-Path -Parent $to
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      Copy-Item -LiteralPath $from -Destination $to -Recurse -Force
      return @{ path = $from; to = $to }
    }
    'zip' {
      $from = Resolve-Safe $a.path
      $to = Resolve-Safe $a.to
      if (Test-Path -LiteralPath $to) { throw 'Something already exists at the new place; nothing was overwritten.' }
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $parent = Split-Path -Parent $to
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      if (Test-Path -LiteralPath $from -PathType Container) {
        if ($to.StartsWith($from.TrimEnd('\') + '\', 'OrdinalIgnoreCase')) { throw 'Save the zip outside the folder being zipped.' }
        [IO.Compression.ZipFile]::CreateFromDirectory($from, $to)
      } else {
        $archive = [IO.Compression.ZipFile]::Open($to, 'Create')
        try { $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $from, (Split-Path -Leaf $from)) } finally { $archive.Dispose() }
      }
      return @{ zip = $to; bytes = (Get-Item -LiteralPath $to).Length }
    }
    'unzip' {
      $from = Resolve-Safe $a.path
      $to = Resolve-Safe $a.to
      if (Test-Path -LiteralPath $to) { throw 'Unzip into a folder that does not exist yet.' }
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      # No entry may land outside the target folder (zip-slip), whatever the archive says.
      $root = [IO.Path]::GetFullPath($to).TrimEnd('\') + '\'
      $zip = [IO.Compression.ZipFile]::OpenRead($from)
      try { foreach ($entry in $zip.Entries) { if (-not ([IO.Path]::GetFullPath((Join-Path $to $entry.FullName))).StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw ('Unsafe path in the archive: ' + $entry.FullName) } } } finally { $zip.Dispose() }
      # The folder did not exist before, so what a failed unpacking leaves behind is removed again.
      try { [IO.Compression.ZipFile]::ExtractToDirectory($from, $to) }
      catch { if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }; throw }
      return @{ folder = $to }
    }
    'document' {
      $path = Resolve-Safe $a.path
      $parts = @{ '.docx' = '^word/(document|footnotes)\.xml$'; '.pptx' = '^ppt/slides/slide\d+\.xml$'; '.xlsx' = '^xl/(sharedStrings|worksheets/sheet\d+)\.xml$' }
      $wanted = $parts[[IO.Path]::GetExtension($path).ToLowerInvariant()]
      if (-not $wanted) { throw 'This reads .docx, .xlsx and .pptx files. Use read for text files.' }
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $archive = [IO.Compression.ZipFile]::OpenRead($path)
      $xml = @{}
      try {
        foreach ($entry in $archive.Entries) {
          if ($entry.FullName -notmatch $wanted -or $entry.Length -gt 50MB) { continue }
          $reader = New-Object IO.StreamReader($entry.Open())
          try { $xml[$entry.FullName] = [xml]$reader.ReadToEnd() } finally { $reader.Dispose() }
        }
      } finally { $archive.Dispose() }
      $out = New-Object Text.StringBuilder
      $shared = @()
      if ($xml['xl/sharedStrings.xml']) { $shared = @($xml['xl/sharedStrings.xml'].SelectNodes("//*[local-name()='si']") | ForEach-Object { $_.InnerText }) }
      foreach ($name in ($xml.Keys | Where-Object { $_ -ne 'xl/sharedStrings.xml' } | Sort-Object { [int]('0' + ($_ -replace '\D', '')) })) {
        $null = $out.AppendLine("[$name]")
        if ($name -like 'xl/*') {
          foreach ($row in $xml[$name].SelectNodes("//*[local-name()='row']")) {
            $cells = foreach ($cell in $row.SelectNodes("*[local-name()='c']")) {
              $value = $cell.InnerText
              $v = $cell.SelectSingleNode("*[local-name()='v']")
              if ($v) { $value = $v.InnerText; if ($cell.t -eq 's') { $value = $shared[[int]$value] } }
              "$($cell.r)=$value"
            }
            $null = $out.AppendLine(($cells -join ' | '))
          }
        } else {
          foreach ($para in $xml[$name].SelectNodes("//*[local-name()='p']")) { $null = $out.AppendLine((@($para.SelectNodes(".//*[local-name()='t']") | ForEach-Object { $_.InnerText }) -join '')) }
        }
      }
      $text = $out.ToString()
      $from = [Math]::Min([Math]::Max(0, [int]$a.from), $text.Length)
      $take = [Math]::Min(60000, $text.Length - $from)
      return @{ path = $path; characters = $text.Length; from = $from; text = (Hide-Secrets $text.Substring($from, $take)) }
    }
    'processes' {
      $all = @(Get-Process | Where-Object { -not $a.name -or $_.ProcessName -like "*$($a.name)*" } | Sort-Object WorkingSet64 -Descending)
      return @{ total = $all.Count; processes = @($all | Select-Object -First 60 | ForEach-Object { @{ id = $_.Id; name = $_.ProcessName; memoryMB = [int]($_.WorkingSet64 / 1MB); window = $_.MainWindowTitle } }) }
    }
    'endprocess' {
      $process = Get-Process -Id ([int]$a.id) -ErrorAction Stop
      # The name is what the person is shown when asked, so it must be this program's name.
      if ([string]$a.name -ne $process.ProcessName) { throw "Process $($a.id) is called '$($process.ProcessName)'. Send that exact name." }
      if ($process.Id -eq $PID -or $process.ProcessName -in 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'smss', 'System') { throw 'Ending this one would stop Windows or this connection.' }
      Stop-Process -Id $process.Id -Force -ErrorAction Stop
      return @{ ended = $process.ProcessName }
    }
    'clipboard' {
      if ($null -ne $a.text) { Set-Clipboard -Value ([string]$a.text); return @{ copied = ([string]$a.text).Length } }
      $text = [string](Get-Clipboard -Raw)
      return @{ text = (Hide-Secrets $text) }
    }
    'window' {
      $window = Find-Window $a.window
      $handle = [IntPtr]$window.element.Current.NativeWindowHandle
      switch ([string]$a.action) {
        'focus' { $state.back = $null; if (-not [Xroga.Mouse]::Front($handle)) { Set-WindowFocus $window } }
        'minimize' { $null = [Xroga.Mouse]::ShowWindow($handle, 6) }
        'maximize' { $null = [Xroga.Mouse]::ShowWindow($handle, 3) }
        'restore' { $null = [Xroga.Mouse]::ShowWindow($handle, 9) }
        # Asked politely, so a program with unsaved work can still offer to save it.
        'close' { $pattern = $null; if (-not $window.element.TryGetCurrentPattern([Windows.Automation.WindowPattern]::Pattern, [ref]$pattern)) { throw 'This window cannot be closed this way; use keys %{F4}.' }; $pattern.Close() }
        'place' {
          $pattern = $null
          if (-not $window.element.TryGetCurrentPattern([Windows.Automation.TransformPattern]::Pattern, [ref]$pattern)) { throw 'This window cannot be moved or sized.' }
          if ($null -ne $a.x -and $null -ne $a.y) { $pattern.Move([double]$a.x, [double]$a.y) }
          if ($a.width -and $a.height) { $pattern.Resize([double]$a.width, [double]$a.height) }
        }
        default { throw 'Action is focus, minimize, maximize, restore, close or place.' }
      }
      return @{ window = $window.title; action = [string]$a.action }
    }
    'wait' {
      $title = [string]$a.window
      $seconds = 20
      if ($a.seconds) { $seconds = [Math]::Max(1, [Math]::Min(25, [int]$a.seconds)) }
      $until = (Get-Date).AddSeconds($seconds)
      # A USB drive being plugged in (or pulled out).
      if ($a.usb) {
        do {
          $sticks = @(Get-CimInstance Win32_DiskDrive -Filter "InterfaceType='USB'" -ErrorAction SilentlyContinue | Where-Object { $_.Size })
          if (($sticks.Count -gt 0) -ne [bool]$a.gone) { return @{ done = $true; drives = @($sticks | ForEach-Object { '{0}, {1} GB' -f $_.Model, [Math]::Round($_.Size / 1GB) }) } }
          Start-Sleep -Seconds 1
        } while ((Get-Date) -lt $until)
        return @{ done = $false; note = 'Not yet. Wait again.' }
      }
      # Any other device: a printer, phone, camera or board. With a name, until it is there (or gone); with true, until anything changes.
      if ($a.device) {
        $want = if ($a.device -is [bool]) { '' } else { [string]$a.device }
        $present = { $all = @{}; foreach ($d in Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue) { if ($d.Present -ne $false -and $d.DeviceID) { $all[$d.DeviceID] = [string]$d.Name } }; $all }
        # Kept between calls, so a device plugged in while the model was thinking is not missed.
        if (-not $want -and -not $state.devices) { $state.devices = & $present }
        do {
          $now = & $present
          if ($want) {
            $like = '*' + [WildcardPattern]::Escape($want) + '*'
            $hit = @($now.GetEnumerator() | Where-Object { $_.Value -like $like -or $_.Key -like $like })
            if (($hit.Count -gt 0) -ne [bool]$a.gone) { return @{ done = $true; devices = @($hit | ForEach-Object { '{0} [{1}]' -f $_.Value, $_.Key }) } }
          } else {
            $old = $state.devices
            $changed = if ($a.gone) { @($old.Keys | Where-Object { -not $now.ContainsKey($_) } | ForEach-Object { '{0} [{1}]' -f $old[$_], $_ }) }
              else { @($now.Keys | Where-Object { -not $old.ContainsKey($_) } | ForEach-Object { '{0} [{1}]' -f $now[$_], $_ }) }
            if ($changed.Count) { $state.devices = $now; return @{ done = $true; devices = $changed } }
          }
          Start-Sleep -Seconds 1
        } while ((Get-Date) -lt $until)
        return @{ done = $false; note = 'Not yet. Wait again.' }
      }
      # The internet coming back, after a restart of a router or a cable plugged in.
      if ($a.network) {
        do {
          try { $null = [Net.Dns]::GetHostEntry('www.msftconnecttest.com'); return @{ done = $true } } catch { Start-Sleep -Seconds 1 }
        } while ((Get-Date) -lt $until)
        return @{ done = $false; note = 'Still no connection. Wait again.' }
      }
      # A file (a download, an export) or a program (an installer) can be waited for too (idea: aos watch).
      if ($a.path -or $a.process) {
        $file = if ($a.path) { Resolve-Safe $a.path }
        do {
          $found = if ($file) { Test-Path -LiteralPath $file } else { [bool](Get-Process -Name ([string]$a.process) -ErrorAction SilentlyContinue) }
          if ($found -ne [bool]$a.gone) {
            if ($file -and $found) { $item = Get-Item -LiteralPath $file -Force; return @{ done = $true; size = $(if ($item.PSIsContainer) { -1 } else { $item.Length }); changed = [int64]($item.LastWriteTimeUtc - [datetime]'1970-01-01').TotalMilliseconds } }
            return @{ done = $true }
          }
          if ($a.now) { break }
          Start-Sleep -Milliseconds 400
        } while ((Get-Date) -lt $until)
        return @{ done = $false; note = 'Not yet. Wait again.' }
      }
      # A command that keeps running (a server, an install) is waited for until it says something (duckagent's watch).
      if ($null -ne $a.id -and $a.text) {
        $job = $state.jobs[[int]$a.id]
        if (-not $job) { throw 'No such command.' }
        do {
          $read = Read-Job $job
          if (([string]$read.output).IndexOf([string]$a.text, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $read.done = $true; return $read }
          if ($job.process.HasExited) { break }
          Start-Sleep -Milliseconds 400
        } while ((Get-Date) -lt $until)
        $read = Read-Job $job
        $read.done = ([string]$read.output).IndexOf([string]$a.text, [StringComparison]::OrdinalIgnoreCase) -ge 0
        return $read
      }
      if (-not $title) { throw 'Name the window, file path or process to wait for.' }
      do {
        $there = @(Get-Windows | Where-Object { $_.title.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
        $found = $there.Count -gt 0
        if ($found -and $a.text) {
          $found = $false
          foreach ($control in $there[0].element.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)) {
            try { if (([string]$control.Current.Name).IndexOf([string]$a.text, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and (-not $a.enabled -or $control.Current.IsEnabled)) { $found = $true; break } } catch {}
          }
        }
        if ($found -ne [bool]$a.gone) { return @{ done = $true } }
        Start-Sleep -Milliseconds 400
      } while ((Get-Date) -lt $until)
      return @{ done = $false; note = 'Not yet. Wait again, or look at the window.' }
    }
    'run' {
      $command = [string]$a.command
      if (-not $command.Trim()) { throw 'A command is needed.' }
      if ($a.sandbox -eq $true) {
        if ($a.admin -eq $true) { throw 'A sandboxed command never has administrator rights.' }
        $state.next++
        $job = @{ id = $state.next; command = $command }
        $job.network = $a.network -eq $true
        Start-Sandboxed $command $a.files $job $job.network
        $state.jobs[$job.id] = $job
        $wait = 15000
        if ($a.waitMs -ne $null) { $wait = [Math]::Max(0, [Math]::Min(25000, [int]$a.waitMs)) }
        $null = $job.process.WaitForExit($wait)
        $read = Read-Job $job
        $read.sandbox = $job.sandbox
        return $read
      }
      $cwd = $env:USERPROFILE
      if ($a.cwd) { $cwd = Resolve-Safe $a.cwd }
      # One installer, download or build at a time: the same command still running is reported, not started twice
      # (idea: pg-boss singletonKey, Graphile Worker job_key). again:true starts another on purpose.
      $same = @($state.jobs.Values | Where-Object { $_.command -ceq $command -and $_.cwd -eq $cwd -and $_.admin -eq ($a.admin -eq $true) -and -not $_.left -and -not $_.process.HasExited })
      if ($same.Count -and $a.again -ne $true) {
        $read = Read-Job $same[0]
        $read.alreadyRunning = $true
        $read.note = 'This exact command is already running, so it was not started again. Follow it with output, stop it with kill, or send again:true to run a second copy.'
        return $read
      }
      $state.next++
      $id = $state.next
      $script = "`$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::InputEncoding=New-Object Text.UTF8Encoding(`$false); `$OutputEncoding=[Text.Encoding]::UTF8`n$command`nif (`$null -ne `$LASTEXITCODE) { exit `$LASTEXITCODE } elseif (-not `$?) { exit 1 }"
      $job = @{ id = $id; command = $command; cwd = $cwd; admin = ($a.admin -eq $true); since = (Get-Date); out = (Join-Path $work "$id.out"); err = (Join-Path $work "$id.err") }
      $shell = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
      if ($a.admin -eq $true) {
        Start-AdminSession
        $adminBody = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($script))
        $script = Format-AdminClient $cwd
      }
      Start-Job-Here $shell "-NoProfile -Command $(Format-Argument $script)" $cwd $job
      if ($a.admin -eq $true) { $job.process.StandardInput.WriteLine($state.admin.secret); $job.process.StandardInput.WriteLine($adminBody); $job.process.StandardInput.Flush() }
      $state.jobs[$id] = $job
      $wait = 15000
      if ($a.waitMs -ne $null) { $wait = [Math]::Max(0, [Math]::Min(25000, [int]$a.waitMs)) }
      $null = $job.process.WaitForExit($wait)
      return Read-Job $job
    }
    'measure' {
      $job = $state.jobs[[int]$a.id]
      if (-not $job -or -not $job.since) { return @{ none = $true } }
      return Start-Measure $job $a.folders
    }
    'input' {
      $job = $state.jobs[[int]$a.id]
      if (-not $job) { throw 'No such command.' }
      if ($job.process.HasExited) { throw 'That command has already ended.' }
      $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes(([string]$a.text) + "`r`n")
      $job.process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
      $job.process.StandardInput.BaseStream.Flush()
      $null = $job.process.WaitForExit(3000)
      return Read-Job $job
    }
    'record' {
      $seconds = [int]$a.seconds
      if ($seconds -lt 1 -or $seconds -gt 3600) { throw 'Say how many seconds to record, from 1 to 3600.' }
      $path = [string]$a.path
      if (-not $path) { $path = Join-Path ([Environment]::GetFolderPath('MyVideos')) ('Xroga recording ' + (Get-Date -Format 'yyyy-MM-dd HH-mm-ss') + '.mp4') }
      $path = Resolve-Safe $path
      if ($path -notmatch '\.mp4$') { throw 'A recording is saved as an .mp4 file.' }
      if (Test-Path -LiteralPath $path) { throw 'Something already exists at that place; nothing was overwritten.' }
      $parent = Split-Path -Parent $path
      if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
      $exe = Get-Pointframe
      $env:POINTFRAME_TELEMETRY_OPTOUT = '1'
      $state.next++
      $id = $state.next
      $job = @{ id = $id; command = 'record'; video = $path; out = (Join-Path $work "$id.out"); err = (Join-Path $work "$id.err") }
      $monitor = [Windows.Forms.Screen]::PrimaryScreen.DeviceName
      Start-Job-Here $exe "record --monitor $monitor --seconds $seconds --fps 15 --output `"$path`"" $env:USERPROFILE $job
      $state.jobs[$id] = $job
      # A short one is waited for; a long one goes on while other things are done.
      $null = $job.process.WaitForExit([Math]::Min(25, $seconds + 8) * 1000)
      if ($job.process.HasExited -and -not (Test-Path -LiteralPath $path)) { throw ('The recording failed: ' + (Read-Job $job).output) }
      $running = -not $job.process.HasExited
      $null = Read-Job $job
      return @{ id = $id; video = $path; seconds = $seconds; running = $running }
    }
    'output' {
      # Without a number: what this connection has started, so a new conversation can pick one up (idea: tmux list-sessions).
      if ($null -eq $a.id) {
        return @{ commands = @($state.jobs.Keys | Sort-Object | ForEach-Object { $j = $state.jobs[$_]; $line = Hide-Secrets ([string]$j.command); @{ id = $j.id; command = $line.Substring(0, [Math]::Min(200, $line.Length)); running = -not ($j.left -or $j.process.HasExited) } }) }
      }
      $job = $state.jobs[[int]$a.id]
      if (-not $job) { throw 'No such command.' }
      if ($a.waitMs) { $null = $job.process.WaitForExit([Math]::Max(0, [Math]::Min(25000, [int]$a.waitMs))) }
      if ($a.find) { return Find-InOutput $job ([string]$a.find) }
      return Read-Job $job
    }
    'kill' {
      $job = $state.jobs[[int]$a.id]
      if (-not $job) { throw 'Only commands started by Xroga can be stopped here.' }
      if (-not $job.process.HasExited) { Stop-Tree $job.process.Id; $null = $job.process.WaitForExit(5000) }
      # Also what it started and left behind when it ended by itself.
      if ($job.group) { foreach ($id in [Xroga.Mouse]::JobPrograms($job.group)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue } }
      return Read-Job $job
    }
    'windows' { return @{ windows = @(Get-Windows | ForEach-Object { @{ title = $_.title; processId = $_.processId } }) } }
    'screen' {
      $window = Find-Window $a.window
      Open-Chromium $window
      $all = $window.element.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)
      $state.controls = @{}
      $state.window = $window
      $state.shot = $null
      $from = [int]$a.from
      # Looking for something searches the whole window, not only the first page of it.
      $find = [string]$a.find
      $list = New-Object System.Collections.ArrayList
      for ($i = $from; $i -lt $all.Count -and $list.Count -lt 250; $i++) {
        try {
          $control = $all[$i]
          $info = $control.Current
          $entry = @{ id = $i; type = ($info.ControlType.ProgrammaticName -replace '^ControlType\.', ''); name = $info.Name }
          if (-not $entry.name -and $entry.type -in 'Button', 'Hyperlink', 'CheckBox', 'RadioButton', 'TabItem', 'MenuItem', 'ListItem', 'SplitButton') { $words = Get-InnerWords $control; if ($words) { $entry.name = $words; $entry.namedFrom = 'inside' } }
          # Classic programs report their boxes and buttons as plain panes; the Windows class name says what they are.
          if ($entry.type -eq 'Pane' -and $info.ClassName -match '(?i)(^|\.)(RichEdit\w*|Edit|Button|ComboBox|ListBox)(\.|$)') { $entry.type = $Matches[2] }
          $pattern = $null
          if (-not $info.IsPassword -and $control.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) { $value = [string]$pattern.Current.Value; if ($value) { $entry.value = Hide-Secrets $value.Substring(0, [Math]::Min(2000, $value.Length)) } }
          elseif (-not $info.IsPassword -and $control.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) { $value = $pattern.DocumentRange.GetText(4000); if ($value) { $entry.value = Hide-Secrets $value } }
          if (-not $entry.value -and $entry.type -eq 'Edit') { $value = Get-FieldText $control; if ($value) { $entry.value = Hide-Secrets $value.Substring(0, [Math]::Min(2000, $value.Length)) } }
          if (-not $info.IsEnabled) { $entry.disabled = $true }
          $box = $info.BoundingRectangle
          if (-not $box.IsEmpty) { $entry.at = @([int]$box.X, [int]$box.Y, [int]$box.Width, [int]$box.Height) }
          if (-not $entry.name -and -not $entry.value -and $entry.type -in 'Pane', 'Group', 'Custom', 'Image') { continue }
          if ($find -and "$($entry.name) $($entry.value) $($entry.type)".IndexOf($find, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
          $state.controls[$i] = $control
          $null = $list.Add($entry)
        } catch {}
      }
      $done = @{ window = $window.title; total = $all.Count; from = $from; next = $i; controls = @($list) }
      try {
        if (-not $window.element.Current.IsEnabled) {
          $is = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Window)
          $dialog = $window.element.FindFirst('Descendants', $is)
          $done.blocked = 'A dialog is open in front of this window' + $(if ($dialog -and $dialog.Current.Name) { ': "' + $dialog.Current.Name + '"' } else { '' }) + '. Only the dialog takes clicks; answer or close it first.'
        }
      } catch {}
      if ($find -and -not $list.Count) { $done.note = 'Nothing here names that. A long list only holds the rows on screen, so scroll it and search again.' }
      return $done
    }
    'click' {
      if ($a.select) {
        $state.window = Find-Window $a.window
        return Select-Words $state.window ([string]$a.select) ([string]$a.to)
      }
      if ($a.menu) {
        $state.window = Find-Window $a.window
        $before = Get-Witness $null
        Invoke-Menu $state.window ([string]$a.menu)
        return Add-Outcome @{ menu = [string]$a.menu } $before $null
      }
      if ($a.names) {
        # Several controls one after another, as a person keys in a number.
        $state.window = Find-Window $a.window
        $before = Get-Witness $null
        $pressed = @()
        foreach ($name in $a.names) {
          try {
            $control = Find-Control $state.window ([string]$name) ([string]$a.type)
            if (-not $control.Current.IsEnabled) { throw "'$name' is disabled." }
            if (-not (Invoke-Press $control)) { throw "'$name' has no direct action; press it by itself." }
          } catch { throw "Pressed so far: $(if ($pressed.Count) { $pressed -join ', ' } else { 'nothing' }). Then: $($_.Exception.Message)" }
          $pressed += [string]$name
          Start-Sleep -Milliseconds 40
        }
        return Add-Outcome @{ clicked = $pressed } $before $null
      }
      if ($null -eq $a.id) {
        $state.window = Find-Window $a.window
        $control = Find-Control $state.window ([string]$a.name) ([string]$a.type)
      }
      else { $control = Get-Control $a }
      # The name is what the person is shown when asked, so it must be this control's name.
      $called = [string]$control.Current.Name
      if (-not $called) { $called = Get-InnerWords $control }
      if ($null -ne $a.id -and [string]$a.name -cne $called) { throw "Control $($a.id) is called '$called'. Send that exact name." }
      if (-not $control.Current.IsEnabled) { throw "'$called' is disabled, so pressing it would do nothing. Something has to be filled in or chosen first." }
      if ($control.Current.IsOffscreen) {
        $item = $null
        try { if ($control.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern, [ref]$item)) { $item.ScrollIntoView() } } catch {}
      }
      $pattern = $null
      $name = $called
      try { $box = $control.Current.BoundingRectangle; if (-not $box.IsEmpty) { Show-Frame $box.X $box.Y $box.Width $box.Height } } catch {}
      # Only showing the person where it is: the frame stays a while and nothing is pressed.
      if ($a.show) { $state.back = $null; $null = [Xroga.Mouse]::Front([IntPtr](Get-Handle $state.window)); $state.front = $true; $box = $control.Current.BoundingRectangle; Show-Frame $box.X $box.Y $box.Width $box.Height; $state.frameUntil = (Get-Date).AddSeconds(8); $state.front = $false; return @{ shown = $name; note = 'A blue frame marks it for a few seconds. Nothing was pressed.' } }
      $before = Get-Witness $control
      if ($a.state) {
        if (Set-ControlState $control ([string]$a.state)) { return Add-Outcome @{ clicked = $name; state = [string]$a.state } $before $control }
        return @{ clicked = $name; state = [string]$a.state; already = $true }
      }
      if (-not (Invoke-Press $control)) {
        # No action of its own: it is pressed where it stands, as a person would.
        $state.controls[-1] = $control
        return Invoke-Mouse ([pscustomobject]@{ window = "$($state.window.title -replace '\s*\(window \d+\)$', '') (window $(Get-Handle $state.window))"; id = -1; front = $a.front })
      }
      return Add-Outcome @{ clicked = $name } $before $control
    }
    'type' {
      $window = Find-Window $a.window
      if ($null -eq $a.id -and $a.name) {
        $control = Find-Control $window ([string]$a.name) ([string]$a.type)
        # A label stands for the box that follows it, as it does for a person reading the form.
        if ($control.Current.ClassName -match '(?i)(^|\.)Static(\.|$)' -or $control.Current.ControlType -eq [Windows.Automation.ControlType]::Text) {
          $next = $control
          for ($step = 0; $step -lt 3; $step++) {
            $next = [Windows.Automation.TreeWalker]::RawViewWalker.GetNextSibling($next)
            if (-not $next) { break }
            if ($next.Current.ControlType -in [Windows.Automation.ControlType]::Edit, [Windows.Automation.ControlType]::ComboBox -or $next.Current.ClassName -match '(?i)(^|\.)(RichEdit\w*|Edit|ComboBox)(\.|$)') { $control = $next; break }
          }
        }
        $key = -1
        $state.controls[$key] = $control
        $a | Add-Member -NotePropertyName id -NotePropertyValue $key -Force
      }
      if ($null -ne $a.id) {
        $control = Get-Control $a
        if (-not (Test-Inside $control $window)) { throw 'That control is not in the named window.' }
        $pattern = $null
        if ($control.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
          $pattern.SetValue([string]$a.text)
          $done = @{ set = $control.Current.Name }
          # A password field is never read back.
          if (-not $control.Current.IsPassword) {
            $now = [string]$pattern.Current.Value
            $done.verified = $now.Replace("`r`n", "`n") -ceq ([string]$a.text).Replace("`r`n", "`n")
            if (-not $done.verified) { $done.now = Hide-Secrets $now.Substring(0, [Math]::Min(500, $now.Length)); $done.note = 'The field does not hold what was sent.' }
          }
          return $done
        }
        if ($control.TryGetCurrentPattern([Windows.Automation.RangeValuePattern]::Pattern, [ref]$pattern)) {
          $pattern.SetValue([double]::Parse([string]$a.text, [Globalization.CultureInfo]::InvariantCulture))
          return @{ set = $control.Current.Name; value = $pattern.Current.Value; verified = ([double]$pattern.Current.Value -eq [double]::Parse([string]$a.text, [Globalization.CultureInfo]::InvariantCulture)) }
        }
      }
      # A classic box takes its whole text in one Windows message (WM_SETTEXT), with no typing and no focus.
      if ($null -ne $a.id) {
        $info = (Get-Control $a).Current
        if ($info.NativeWindowHandle -and -not $info.IsPassword -and $info.ClassName -match '(?i)(^|\.)(RichEdit\w*|Edit)(\.|$)') {
          $text = New-Object System.Text.StringBuilder ([string]$a.text)
          $reply = [IntPtr]::Zero
          if ([Xroga.Mouse]::ReadText([IntPtr]$info.NativeWindowHandle, 0x000C, [IntPtr]::Zero, $text, 2, 2000, [ref]$reply) -ne [IntPtr]::Zero) {
            $now = [string](Get-FieldText (Get-Control $a))
            if ($now.Replace("`r`n", "`n") -ceq ([string]$a.text).Replace("`r`n", "`n")) { return @{ set = $info.Name; verified = $true } }
          }
        }
      }
      # Characters that mean something to SendKeys are sent as themselves.
      $plain = [regex]::Replace(([string]$a.text).Replace("`r`n", "`n"), '[+^%~(){}\[\]]', '{$0}').Replace("`n", '{ENTER}')
      Use-Front $window { Set-WindowFocus $window; if ($null -ne $a.id) { Set-ControlFocus (Get-Control $a) $window }; Send-Keys $plain }
      $done = @{ typed = ([string]$a.text).Length }
      Start-Sleep -Milliseconds 200
      $first = (([string]$a.text).Replace("`r`n", "`n").Split("`n") | Select-Object -First 1)
      $field = $null
      try { if ($null -ne $a.id) { $field = Get-Control $a } else { $field = [Windows.Automation.AutomationElement]::FocusedElement } } catch {}
      $now = if ($field) { Get-FieldText $field } else { $null }
      if ($first -and $null -ne $now) { $done.verified = $now.Contains($first) }
      if ($done.verified -ne $true) { $done.note = 'The typed text could not be read back. Look at the window before saying it is there.' }
      return $done
    }
    'mouse' {
      $looking = [bool]$state.shot
      $done = Invoke-Mouse $a
      # Working from a picture: send what the window shows now, so the result can be checked at once.
      if ($looking) {
        Start-Sleep -Milliseconds 350
        try { $after = Get-Picture ([string]$a.window); foreach ($name in 'width', 'height', 'image') { $done[$name] = $after[$name] } } catch {}
      }
      return $done
    }
    'table' { return Invoke-Table $a }
    'look' { return Read-Window $a.window }
    'see' { if ($a.path) { return Get-PictureFile ([string]$a.path) $a.region }; return Get-Picture ([string]$a.window) $a.region ([bool]$a.marks) ([int]$a.screen) }
    'ocr' { return Read-ScreenText ([string]$a.window) }
    'displays' { return Get-Displays }
    'selfcheck' { return Get-SelfCheck }
    'registry' { return Read-RegistryKey ([string]$a.path) }
    'keys' {
      # Sound and playback keys belong to no window, and SendKeys has no names for them.
      if ([string]$a.keys -match '^\{(VOLUMEUP|VOLUMEDOWN|MUTE|PLAY|NEXT|PREV)(?: (\d+))?\}$') {
        $code = @{ MUTE = 0xAD; VOLUMEDOWN = 0xAE; VOLUMEUP = 0xAF; NEXT = 0xB0; PREV = 0xB1; PLAY = 0xB3 }[$Matches[1].ToUpper()]
        $times = if ($Matches[2]) { [Math]::Min(50, [int]$Matches[2]) } else { 1 }
        foreach ($i in 1..$times) { [Xroga.Mouse]::keybd_event($code, 0, 0, 0); [Xroga.Mouse]::keybd_event($code, 0, 2, 0) }
        return @{ sent = [string]$a.keys }
      }
      $state.window = Find-Window $a.window
      $before = Get-Witness $null
      Use-Front $state.window { Set-WindowFocus $state.window; Send-Keys ([string]$a.keys) }
      return Add-Outcome @{ sent = [string]$a.keys } $before $null
    }
    'open' {
      $target = Format-Target $a.target
      if (-not $target) { throw 'Name what to open: a program, file, folder or web address.' }
      $person = [Xroga.Mouse]::GetForegroundWindow()
      $before = @(Get-Windows | ForEach-Object { Get-Handle $_ })
      $began = Get-Date
      if ($a.args) { Start-Process -FilePath $target -ArgumentList ([string]$a.args) } else { Start-Process -FilePath $target }
      $new = $null; $was = $false
      while (-not $new -and ((Get-Date) - $began).TotalSeconds -lt 6) {
        Start-Sleep -Milliseconds 100
        $now = [Xroga.Mouse]::GetForegroundWindow()
        $all = @(Get-Windows)
        $new = @($all | Where-Object { $before -notcontains (Get-Handle $_) })[0]
        # A program that was already open comes forward instead of opening again.
        if (-not $new -and $now -ne $person -and ((Get-Date) - $began).TotalMilliseconds -gt 1200) { $new = @($all | Where-Object { [IntPtr](Get-Handle $_) -eq $now })[0]; $was = [bool]$new }
      }
      if (-not $new) { return @{ opened = $target; note = 'Started, but no new window has appeared yet. Check with windows before saying it is open.' } }
      $handle = Get-Handle $new
      if (-not $was) {
        $state.own[$handle] = $true
        try { $program = Get-Process -Id $new.processId; if ($program.StartTime -ge $began.AddMilliseconds(-200) -and $program.ProcessName -ne 'ApplicationFrameHost') { $state.ownProcess += $new.processId } } catch {}
      }
      if ($a.show) { $state.back = $null; $null = [Xroga.Mouse]::Front([IntPtr]$handle) } else { Set-Behind ([IntPtr]$handle) $(if ($was) { $person } else { [Xroga.Mouse]::Here }) }
      $done = @{ opened = $target; window = $new.title; number = $handle; wasOpen = $was }
      # What is in it comes back at once, when it has finished drawing itself, so it can be used in the very next action.
      try {
        $last = -1; $until = (Get-Date).AddSeconds(3)
        while ((Get-Date) -lt $until) { $count = $new.element.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition).Count; if ($count -gt 8 -and $count -eq $last) { break }; $last = $count; Start-Sleep -Milliseconds 200 }
        $inside = Invoke-Work 'screen' ([pscustomobject]@{ window = "$($new.title) (window $handle)" })
        $done.window = $inside.window -replace '\s*\(window \d+\)$', ''
        $done.controls = @($inside.controls | Select-Object -First 120)
        if ($inside.total -gt 120) { $done.more = 'Read the rest with screen.' }
      } catch {}
      return $done
    }
    default { throw "Unknown tool: $op" }
  }
}

# --- Tasks that go on after the Xroga page is closed -------------------------------------------------------
# The page leaves a copy of the running task here and, when it is closed, asks for it to be carried on. The runner is
# Xroga's own program from the Xroga website, run by Node. Sign-in and pairing keys go to it on standard input only.
$tasks = Join-Path $home_ 'tasks'
$nodeHash = '471961cb355311c9a9dd8ba417eca8269ead32a2231653084112554cda52e8b3'

function Get-TaskFolder([string]$id) {
  if ($id -notmatch '^[A-Za-z0-9-]{8,64}$') { throw 'Unknown task.' }
  Join-Path $tasks $id
}

function Get-NodePath {
  if ($env:XROGA_NODE) { return $env:XROGA_NODE }
  $own = Join-Path $home_ 'node-22.21.1\node.exe'
  if (Test-Path -LiteralPath $own) { return $own }
  $found = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($found -and [string]$found.Version -match '^(2\d|[3-9]\d)\.') { return $found.Source }
  return $null
}

# Fetched beside everything else, so the connection goes on answering, and kept only if it is exactly the file Node published.
function Start-NodeDownload {
  if ($state.nodeFetch -and -not $state.nodeFetch.HasExited) { return }
  $to = Join-Path $home_ 'node-22.21.1'
  $script = "`$ProgressPreference='SilentlyContinue'; New-Item -ItemType Directory -Force -Path '$to' | Out-Null; Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/v22.21.1/win-x64/node.exe' -OutFile '$to\node.part'; if ((Get-FileHash '$to\node.part' -Algorithm SHA256).Hash -eq '$nodeHash') { Move-Item -Force '$to\node.part' '$to\node.exe' } else { Remove-Item -Force '$to\node.part' }"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
  $state.nodeFetch = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList "-NoProfile -EncodedCommand $encoded" -WindowStyle Hidden -PassThru
}

function Stop-Task([string]$folder) {
  $note = Join-Path $folder 'pid'
  if (-not (Test-Path -LiteralPath $note)) { return }
  $running = Get-Process -Id ([int](Get-Content -LiteralPath $note -TotalCount 1)) -ErrorAction SilentlyContinue
  # Only the runner itself: after a restart of the computer the number may belong to something else.
  if ($running -and $running.ProcessName -eq 'node') { Stop-Tree $running.Id; $null = $running.WaitForExit(3000) }
  Remove-Item -LiteralPath $note -Force -ErrorAction SilentlyContinue
}

# The page says now and then that it is there. Silent for this long, and the computer goes on by itself.
$lease = if ($env:XROGA_TASK_LEASE) { [int]$env:XROGA_TASK_LEASE } else { 180 }
$taskKeyFile = Join-Path $tasks 'key'
$runnerFile = Join-Path $tasks 'taskrunner.mjs'

# Only a runner fetched just now is used, and it is noted, so that nothing swapped in later is ever given the task key.
function Update-Runner {
  New-Item -ItemType Directory -Force -Path $tasks | Out-Null
  $state.runnerHash = $null
  try {
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 "$($origins[0])/connect/taskrunner.mjs" -OutFile "$runnerFile.part"
    Move-Item -Force -LiteralPath "$runnerFile.part" -Destination $runnerFile
    $state.runnerHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $runnerFile).Hash
  } catch {}
}
# The task key is kept encrypted for this Windows account. It can only ask for the next step of a task.
function Get-TaskKey {
  try { return (New-Object Net.NetworkCredential('', (ConvertTo-SecureString ([IO.File]::ReadAllText($taskKeyFile))))).Password } catch { return $null }
}
function Start-Task([string]$folder) {
  $node = Get-NodePath
  $file = Join-Path $folder 'job.json'
  $token = Get-TaskKey
  if (-not $node -or -not $token -or -not $state.runnerHash -or -not (Test-Path -LiteralPath $file) -or -not (Test-Path -LiteralPath $runnerFile)) { return $false }
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $runnerFile).Hash -ne $state.runnerHash) { return $false }
  Stop-Task $folder
  $start = New-Object Diagnostics.ProcessStartInfo
  $start.FileName = $node
  $start.Arguments = "`"$runnerFile`" `"$folder`""
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardInput = $true
  $process = [Diagnostics.Process]::Start($start)
  $process.StandardInput.Write((ConvertTo-Json -Compress -InputObject @{ token = $token; key = $key; origins = $origins }))
  $process.StandardInput.Close()
  $state.running[$folder] = $process
  Set-Content -LiteralPath (Join-Path $folder 'pid') -Value $process.Id
  Set-Content -LiteralPath (Join-Path $folder 'taken') -Value '1'
  Write-Host "$(Get-Date -Format HH:mm:ss)  the page is away; the task goes on" -ForegroundColor Cyan
  return $true
}
function Test-Taken([string]$runId) {
  return ($runId -match '^[A-Za-z0-9-]{8,64}$') -and (Test-Path -LiteralPath (Join-Path (Join-Path $tasks $runId) 'taken'))
}
# Takes over a task whose page has been silent, and one left unfinished when this window was closed or the computer restarted.
function Watch-Tasks {
  if (((Get-Date) - $state.watched).TotalSeconds -lt 1) { return }
  $state.watched = Get-Date
  foreach ($folder in @($state.alive.Keys)) {
    if (((Get-Date) - $state.alive[$folder]).TotalSeconds -lt $lease) { continue }
    if ($state.running[$folder] -and -not $state.running[$folder].HasExited) { continue }
    $state.alive[$folder] = Get-Date
    $file = Join-Path $folder 'job.json'
    $unfinished = (Test-Path -LiteralPath $file) -and ([IO.File]::ReadAllText($file) -match '"state":"(running|waiting)"')
    if (-not $unfinished) { $state.alive.Remove($folder); continue }
    if (-not $state.runnerHash) { Update-Runner }
    if (-not (Start-Task $folder)) { Write-Host 'A task is waiting to go on: Xroga could not be reached yet.' -ForegroundColor DarkGray }
  }
}
function Clear-Tasks {
  if (Test-Path -LiteralPath $tasks) { Get-ChildItem -LiteralPath $tasks -Directory | ForEach-Object { Stop-Task $_.FullName; Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue } }
  if (Test-Path -LiteralPath $taskKeyFile) { Remove-Item -LiteralPath $taskKeyFile -Force }
  $state.alive.Clear()
}
function Invoke-Task($request) {
  $op = [string]$request.op
  if ($op -eq 'prepare') {
    Update-Runner
    if (-not (Get-NodePath)) { Start-NodeDownload }
    return @{ ready = [bool]((Get-NodePath) -and $state.runnerHash); key = [bool](Get-TaskKey) }
  }
  if ($op -eq 'key') {
    if ([string]$request.token -notmatch '^xrt_[A-Za-z0-9_-]{43}$') { throw 'Unknown task key.' }
    New-Item -ItemType Directory -Force -Path $tasks | Out-Null
    [IO.File]::WriteAllText($taskKeyFile, (ConvertFrom-SecureString (ConvertTo-SecureString ([string]$request.token) -AsPlainText -Force)))
    return @{ kept = $true }
  }
  $folder = Get-TaskFolder ([string]$request.runId)
  $file = Join-Path $folder 'job.json'
  if ($op -eq 'put') {
    if (Test-Path -LiteralPath (Join-Path $folder 'taken')) { return @{ kept = $false; taken = $true } }
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    [IO.File]::WriteAllText($file, [string]$request.job, (New-Object Text.UTF8Encoding($false)))
    $state.alive[$folder] = Get-Date
    return @{ kept = $true }
  }
  if ($op -eq 'alive') {
    $taken = Test-Path -LiteralPath (Join-Path $folder 'taken')
    if (-not $taken -and $state.alive.ContainsKey($folder)) { $state.alive[$folder] = Get-Date }
    return @{ taken = $taken }
  }
  if ($op -eq 'start') { return @{ started = [bool](Start-Task $folder) } }
  if ($op -eq 'take') {
    # The page is back: the runner stops and hands over what it has.
    Stop-Task $folder
    $state.alive.Remove($folder)
    $job = if (Test-Path -LiteralPath $file) { [IO.File]::ReadAllText($file) } else { $null }
    # A key that was refused is forgotten, so that the page makes a new one.
    if ($job -match '"state":"signed_out"' -and (Test-Path -LiteralPath $taskKeyFile)) { Remove-Item -LiteralPath $taskKeyFile -Force }
    if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue }
    return @{ job = $job }
  }
  throw 'Unknown task request.'
}
$state.alive = @{}
$state.running = @{}
$state.runnerHash = $null
$state.watched = Get-Date
if (Test-Path -LiteralPath $tasks) { Get-ChildItem -LiteralPath $tasks -Directory | ForEach-Object { $state.alive[$_.FullName] = Get-Date } }

# --- Server ------------------------------------------------------------------------------------------------
function Test-Key([string]$given) {
  if ($given.Length -ge 32 -and $given -cne $key -and (Test-Path -LiteralPath $others) -and (Test-Path -LiteralPath (Join-Path $others (Get-Fingerprint $given)))) { return $true }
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
    } elseif ($path -eq '/update') {
      # Asked by the website before a new task, never during one. Nothing running is ever cut off for it.
      $busy = @($state.jobs.Values | Where-Object { -not $_.left -and -not $_.process.HasExited }).Count -or (Test-AdminSession)
      $fresh = ''
      if ($state.source -and -not $busy) { try { $fresh = [string](Invoke-RestMethod -UseBasicParsing -TimeoutSec 8 "$($origins[0])/connect/windows.ps1") } catch {} }
      $updating = $false
      if ($fresh -and $fresh -cne $state.source) { try { $null = [scriptblock]::Create($fresh); $updating = $true } catch {} }
      if ($updating) { $state.update = $fresh; $state.stop = $true }
      Send-Response $stream 200 $origin @{ ok = $true; result = @{ updating = $updating } }
    } elseif ($path -eq '/task') {
      Send-Response $stream 200 $origin @{ ok = $true; result = (Invoke-Task $request) }
    } elseif ($path -eq '/disconnect') {
      $state.stop = $true
      Clear-Tasks
      if ($startup) { Remove-ItemProperty -LiteralPath $startup -Name 'XrogaConnect' -ErrorAction SilentlyContinue }
      foreach ($file in $launcher, $launcherKey) { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue } }
      if (Test-Path -LiteralPath $others) { Remove-Item -LiteralPath $others -Recurse -Force -ErrorAction SilentlyContinue }
      if (Test-Path -LiteralPath $starter) { Remove-Item -LiteralPath $starter -Force; Remove-Item -LiteralPath $protocol -Recurse -Force -ErrorAction SilentlyContinue }
      Send-Response $stream 200 $origin @{ ok = $true; result = @{} }
    } elseif ($path -eq '/tool') {
      if ($request.task -and (Test-Taken ([string]$request.task))) { Send-Response $stream 200 $origin @{ ok = $false; error = 'This task is being carried on by this computer. Open it again to collect it.' }; return }
      $op = [string]$request.tool
      $a = $request.args
      if ($null -eq $a) { $a = New-Object PSObject }
      # "approved" is set by the website only after the person presses Allow; the model cannot send it.
      if ($request.approved -ne $true) {
        if (Test-NeedsApproval $op $a) { Send-Response $stream 200 $origin @{ ok = $false; needsApproval = $true }; return }
        # Asked of the server only for a command that would run now anyway: nothing leaves before an approval that is due.
        $why = if ($op -eq 'run') { Get-NewToolServer ([string]$a.command) } else { $null }
        if (-not $why -and $op -eq 'run') { $why = Get-BigDownload ([string]$a.command) }
        if ($why) { Send-Response $stream 200 $origin @{ ok = $false; needsApproval = $true; why = $why }; return }
      }
      # Allowed once in "Approve for me", a window stays allowed until the connection closes. A step that sends, pays or deletes asks again.
      if ($request.approved -eq $true -and $state.mode -eq 'auto' -and $a.final -ne $true) {
        if ($a.window -and $op -in 'click', 'type', 'keys', 'mouse', 'table') { try { $state.allowed[(Get-Handle (Get-Target $op $a))] = $true } catch {} }
        if ($op -eq 'open' -and (Format-Target $a.target) -match '^https?://') { try { $state.hosts[([Uri](Format-Target $a.target)).IdnHost.ToLowerInvariant()] = $true } catch {} }
      }
      $shown = [string]$a.path
      if ($a.window) { $shown = [string]$a.window }
      if ($a.command) { $shown = [string]$a.command } elseif ($a.target) { $shown = ([string]$a.target + ' ' + [string]$a.args).Trim() }
      Write-Host "$(Get-Date -Format HH:mm:ss)  $op  $(Hide-Secrets $shown)"
      try { $result = Invoke-Tool $op $a } finally { if ($op -in 'mouse', 'keys', 'click', 'type', 'open', 'window', 'table', 'see', 'ocr') { $state.sent = [Xroga.Mouse]::Now() } }
      Send-Response $stream 200 $origin @{ ok = $true; result = $result }
    } else { Send-Response $stream 404 $origin @{ error = 'Not found.' } }
  } catch {
    $why = [string]$_.Exception.Message
    if ($why -like '*NEEDS_SCREEN: *') { Send-Response $stream 200 $origin @{ ok = $false; needsScreen = $true; error = ($why -replace '(?s)^.*?NEEDS_SCREEN: ', '') } }
    else { Send-Response $stream 200 $origin @{ ok = $false; error = $why } }
  }
}

try { $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $port); $listener.ExclusiveAddressUse = $true; $listener.Start() }
catch {
  # The connection that is open serves this browser too; its work is not interrupted.
  $null = New-Item -ItemType Directory -Force -Path $others
  Set-Content -LiteralPath (Join-Path $others (Get-Fingerprint $key)) -Value ''
  Write-Host 'Xroga is already connected on this computer, and this browser can now use that connection too. Keep the other Xroga window open; this one closes.' -ForegroundColor Green
  Start-Sleep -Seconds 3
  return
}
if (-not $continues) { try { if (Test-Path -LiteralPath $others) { Remove-Item -LiteralPath $others -Recurse -Force -ErrorAction Stop } } catch {} }
Write-Host ''
$bannerColors = 'Blue','Blue','Blue','Blue','Blue','Blue'; $bannerShades = '47,107,255','56,118,255','69,130,255','83,144,255','100,158,255','125,178,255'; $bannerLines = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('4paI4paI4pWXICDilojilojilZfilojilojilojilojilojilojilZcgIOKWiOKWiOKWiOKWiOKWiOKWiOKVlyAg4paI4paI4paI4paI4paI4paI4pWXICDilojilojilojilojilojilZcgCuKVmuKWiOKWiOKVl+KWiOKWiOKVlOKVneKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKVkOKVnSDilojilojilZTilZDilZDilojilojilZcKIOKVmuKWiOKWiOKWiOKVlOKVnSDilojilojilojilojilojilojilZTilZ3ilojilojilZEgICDilojilojilZHilojilojilZEgIOKWiOKWiOKWiOKVl+KWiOKWiOKWiOKWiOKWiOKWiOKWiOKVkQog4paI4paI4pWU4paI4paI4pWXIOKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVkQrilojilojilZTilZ0g4paI4paI4pWX4paI4paI4pWRICDilojilojilZHilZrilojilojilojilojilojilojilZTilZ3ilZrilojilojilojilojilojilojilZTilZ3ilojilojilZEgIOKWiOKWiOKVkQrilZrilZDilZ0gIOKVmuKVkOKVneKVmuKVkOKVnSAg4pWa4pWQ4pWdIOKVmuKVkOKVkOKVkOKVkOKVkOKVnSAg4pWa4pWQ4pWQ4pWQ4pWQ4pWQ4pWdIOKVmuKVkOKVnSAg4pWa4pWQ4pWd')) -split "`n"
for ($i = 0; $i -lt $bannerLines.Count; $i++) {
  if ($env:WT_SESSION) { [Console]::WriteLine("$([char]27)[1;38;2;$($bannerShades[$i])m  $($bannerLines[$i])$([char]27)[0m") }
  else { Write-Host ('  ' + $bannerLines[$i]) -ForegroundColor $bannerColors[$i] }
}
Write-Host '  Super Intelligence, running on your computer' -ForegroundColor Blue
Write-Host ''
Write-Host 'Xroga is connected to this computer.' -ForegroundColor Green
Write-Host 'Everything it does is listed below. Close this window to stop it for now; it starts again when you sign in to Windows.'
Write-Host 'To remove it, press Disconnect in Xroga. A command already running goes on until it finishes.'
# Earlier versions registered a browser link that started this helper through cmd.exe. That link is removed: the one way to
# start is the downloaded Xroga file, so the browser never asks to open a Windows Command Processor.
try { if (Test-Path -LiteralPath $protocol) { Remove-Item -LiteralPath $protocol -Recurse -Force -ErrorAction Stop } } catch {}
try { if (Test-Path -LiteralPath $starter) { Remove-Item -LiteralPath $starter -Force -ErrorAction Stop } } catch {}
Write-Host ''
# What the website serves now; a later difference means there is a newer version to switch to.
try { $state.source = [string](Invoke-RestMethod -UseBasicParsing -TimeoutSec 8 "$($origins[0])/connect/windows.ps1") } catch {}
# The same connection after a restart: a saved copy of this program and the pairing key, which Windows encrypts for
# this account only. The launcher holds no key and downloads nothing.
if ($startup) {
  try {
    New-Item -ItemType Directory -Force -Path $home_ | Out-Null
    if ($state.source) { [IO.File]::WriteAllText((Join-Path $home_ 'connect.ps1'), $state.source, (New-Object Text.UTF8Encoding($true))) }
    if (Test-Path -LiteralPath (Join-Path $home_ 'connect.ps1')) {
      Set-Content -LiteralPath $launcherKey -Encoding ASCII -Value (ConvertFrom-SecureString (ConvertTo-SecureString $key -AsPlainText -Force))
      Set-Content -LiteralPath $launcher -Encoding UTF8 -Value @(
        "# Starts the Xroga computer connection at sign-in. Disconnect in Xroga removes it.",
        "try { `$secure = ConvertTo-SecureString (Get-Content -LiteralPath (Join-Path `$PSScriptRoot 'start.key') -Raw).Trim() } catch { return }",
        "`$env:XROGA_KEY = (New-Object Net.NetworkCredential('', `$secure)).Password",
        "`$env:XROGA_ORIGIN = '$($origins[0] -replace "'", "''")'",
        "`$env:XROGA_MODE = 'ask'",
        "& (Join-Path `$PSScriptRoot 'connect.ps1')")
      if (-not (Test-Path -LiteralPath $startup)) { New-Item -Path $startup -Force | Out-Null }
      New-ItemProperty -LiteralPath $startup -Name 'XrogaConnect' -PropertyType String -Force -Value "powershell.exe -NoProfile -WindowStyle Minimized -ExecutionPolicy Bypass -File `"$launcher`"" | Out-Null
    }
  } catch { Write-Host 'Windows would not let Xroga start at sign-in; open the Xroga file again after a restart.' -ForegroundColor DarkGray }
}
$waiting = New-Object System.Collections.ArrayList
try {
  while (-not $state.stop) {
    # The computer is kept from sleeping while a task is at work, and for ten minutes after its last step.
    $awake = $state.used -and ((Get-Date) - $state.used).TotalMinutes -lt 10
    if ($awake -ne $state.awake) { $null = [Xroga.Mouse]::SetThreadExecutionState($(if ($awake) { [uint32]'0x80000003' } else { [uint32]'0x80000000' })); $state.awake = $awake }
    Hide-Frame
    Return-Front
    Watch-Tasks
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
  Stop-AdminSession
  $listener.Stop()
  # Disconnect, pressed in Xroga, ends what it started. Closing this window does not: a long install or download goes on.
  $left = 0
  foreach ($job in $state.jobs.Values) {
    if ($job.process.HasExited) { $null = Read-Job $job }
    elseif ($state.stop) { Stop-Tree $job.process.Id; $null = $job.process.WaitForExit(3000); $null = Read-Job $job }
    else { $left++ }
  }
  Start-Sleep -Milliseconds 200
  foreach ($box in @($state.boxes)) { if ($box) { Remove-Item -LiteralPath $box -Recurse -Force -ErrorAction SilentlyContinue } }
  if (-not $left) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Host $(if ($state.update) { 'Updating Xroga ...' } else { 'Disconnected.' })
}
if ($state.update) {
  $env:XROGA_KEY = $key
  $env:XROGA_REMEMBER = $(if ($remember) { '1' })
  $env:XROGA_MODE = $state.mode
  # The newer version is saved as a file and run from there, never executed from text held in memory.
  New-Item -ItemType Directory -Force -Path $home_ | Out-Null
  $next = Join-Path $home_ 'connect.ps1'
  [IO.File]::WriteAllText($next, $state.update, (New-Object Text.UTF8Encoding($true)))
  & $next
}
}
