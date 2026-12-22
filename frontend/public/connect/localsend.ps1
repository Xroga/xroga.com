# Xroga: send files to a phone, tablet or computer on the same network that has the free LocalSend app open.
#   localsend.ps1 -Mode List                                    which devices are there
#   localsend.ps1 -Mode Send -To <name or address> -Path a.png,b.pdf [-Pin 1234]
# Written for Xroga from LocalSend's public protocol (v2, github.com/localsend/protocol). The person on the other device
# accepts the files there. -To <address>:<port> and -Protocol http reach one with other settings.
param([ValidateSet('List', 'Send')][string]$Mode = 'List', [string]$To = '', [string[]]$Path = @(), [string]$Pin = '', [ValidateSet('https', 'http')][string]$Protocol = 'https')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$curl = "$env:SystemRoot\System32\curl.exe"
if (-not (Test-Path $curl)) { throw 'This Windows has no curl. Use the share tool instead: it needs nothing on the other device but its browser.' }
$body = Join-Path $env:TEMP ('xroga-ls-' + [Guid]::NewGuid().ToString('N') + '.json')

# LocalSend devices make their own certificate, so it cannot be checked against an authority (-k).
function Get-Info([string]$at, [string]$protocol) {
  $text = & $curl -sk --max-time 4 "${protocol}://$at/api/localsend/v2/info"
  if ($LASTEXITCODE -or -not $text) { return }
  try { $i = $text | ConvertFrom-Json } catch { return }
  if ($i.alias) { [pscustomobject]@{ name = $i.alias; model = $i.deviceModel; type = $i.deviceType; address = $at; protocol = $protocol } }
}

# Every address of the home network is knocked on at once; a device with LocalSend open answers on 53317.
function Find-Devices {
  $own = @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' -and $_.AddressState -eq 'Preferred' } | Where-Object { (Get-NetIPInterface -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4).ConnectionState -eq 'Connected' } | ForEach-Object { $_.IPAddress })
  $tries = foreach ($net in @($own | ForEach-Object { $_ -replace '\.\d+$', '' } | Select-Object -Unique)) {
    foreach ($n in 1..254) { $a = "$net.$n"; if ($own -notcontains $a) { $c = New-Object Net.Sockets.TcpClient; @{ address = $a; client = $c; wait = $c.ConnectAsync($a, 53317) } } }
  }
  if (-not $tries) { return }
  Start-Sleep -Milliseconds 1500
  $open = @($tries | Where-Object { $_.wait.Status -eq 'RanToCompletion' } | ForEach-Object { $_.address })
  $tries | ForEach-Object { $_.client.Close() }
  foreach ($a in $open) { $found = Get-Info "${a}:53317" 'https'; if (-not $found) { $found = Get-Info "${a}:53317" 'http' }; $found }
}

if ($Mode -eq 'List') {
  $all = @(Find-Devices)
  if (-not $all.Count) { 'No device with LocalSend open was found on this network. It has to be open on the other device, on the same Wi-Fi, with no guest network or VPN between them. Without the app: the share tool gives a web address any phone can open.'; return }
  $all | ForEach-Object { "$($_.name) | $($_.model) | $($_.type) | $($_.address)" }
  return
}

if (-not $To -or -not $Path.Count) { throw 'Say who to send to (-To name or address) and what (-Path).' }
$files = @(foreach ($p in $Path) { $f = Get-Item -LiteralPath $p; if ($f.PSIsContainer) { throw "$p is a folder. Zip it first and send the zip." }; $f })
$device = if ($To -match '^[\d.]+(:\d+)?$') { $at = if ($To -match ':') { $To } else { "${To}:53317" }; Get-Info $at $Protocol } else {
  $hits = @(Find-Devices | Where-Object { $_.name -like "*$([WildcardPattern]::Escape($To))*" })
  if ($hits.Count -gt 1) { throw "More than one device matches: $(@($hits | ForEach-Object { "$($_.name) ($($_.address))" }) -join ', '). Name one address." }
  $hits
}
if (-not $device) { throw "$To did not answer. LocalSend has to be open there, on the same network." }
$base = "$($device.protocol)://$($device.address)/api/localsend/v2"
$list = [ordered]@{}; $n = 0
foreach ($f in $files) { $n++; $list["f$n"] = [ordered]@{ id = "f$n"; fileName = $f.Name; size = $f.Length; fileType = 'application/octet-stream' } }
$ask = @{ info = @{ alias = "Xroga ($env:COMPUTERNAME)"; version = '2.0'; deviceModel = 'Windows'; deviceType = 'desktop'; fingerprint = [Guid]::NewGuid().ToString('N'); port = 53317; protocol = 'https'; download = $false }; files = $list } | ConvertTo-Json -Depth 6
try {
  [IO.File]::WriteAllText($body, $ask, (New-Object Text.UTF8Encoding($false)))
  $query = if ($Pin) { '?pin=' + [Uri]::EscapeDataString($Pin) } else { '' }
  "Asking $($device.name) to accept $($files.Count) file(s). They accept it on that device."
  $reply = @(& $curl -sk --max-time 300 -w "`n%{http_code}" -H 'Content-Type: application/json' --data-binary "@$body" "$base/prepare-upload$query")
  $code = $reply[-1]
  switch ($code) {
    '200' { }
    '204' { 'It already has these files, so nothing was sent.'; return }
    '401' { throw 'That device wants a PIN. Ask the person for the PIN it shows and send again with -Pin.' }
    '403' { throw 'The person on that device declined.' }
    '409' { throw 'That device is busy with another transfer. Try again when it has ended.' }
    default { throw "That device did not accept (answer $code)." }
  }
  $session = (@($reply | Select-Object -SkipLast 1) -join "`n") | ConvertFrom-Json
  $n = 0; $sent = 0
  foreach ($f in $files) {
    $n++; $token = $session.files."f$n"
    if (-not $token) { "Not wanted by them: $($f.Name)"; continue }
    # Read from the disk as it is sent, so a file of any size goes.
    $code = & $curl -sk -X POST -T $f.FullName -H 'Content-Type: application/octet-stream' -o NUL -w '%{http_code}' "$base/upload?sessionId=$([Uri]::EscapeDataString($session.sessionId))&fileId=f$n&token=$([Uri]::EscapeDataString($token))"
    if ($LASTEXITCODE -or $code -ne '200') { throw "$($f.Name) did not arrive (answer $code). Sent before it: $sent." }
    $sent++; "Sent: $($f.Name) ($($f.Length) bytes)"
  }
  "$sent of $($files.Count) file(s) arrived on $($device.name)."
} finally { Remove-Item -LiteralPath $body -ErrorAction SilentlyContinue }
