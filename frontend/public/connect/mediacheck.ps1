# Xroga media check: measures a finished video, sound file, picture or folder of frames in one go, and changes nothing.
#   mediacheck.ps1 video.mp4                  pictures, sound, how they line up, black, frozen, silent and damaged places
#   mediacheck.ps1 after.png before.png       size, transparency, blank or not, and where the two differ
#   mediacheck.ps1 after.mp4 before.mp4       the same for a film, and how much of the picture quality is left (VMAF)
#   mediacheck.ps1 encoders                   which hardware video encoders really work on this computer
#   mediacheck.ps1 renders                    a folder of numbered frames: missing, empty, repeated or odd-sized ones
# Needs only ffmpeg and ffprobe. Every line that starts with CHECK is a measurement; what is wrong is for the person's request to say.
# mediacheck.py is the same for Mac and Linux: change both together.
param([Parameter(Mandatory = $true, Position = 0)][string]$Path, [Parameter(Position = 1)][string]$With)
$ErrorActionPreference = 'Stop'
[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}
$pictures = '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.exr', '.tga', '.psd', '.hdr', '.avif', '.heic'

# What is a fault whatever was asked for. Black, frozen and silent places can be meant, so they are only told.
$script:opened = 0
function Say($text) { if ($text -cmatch 'BLANK|MISSING|DIFFERENT SIZES|empty|damaged|frames missing|distorts|cannot be opened|does not exist|no numbered') { $script:opened++ }; Write-Output "CHECK $text" }
function Stop-Here($code) { Write-Output ("CHECK RESULT $(Split-Path $Path -Leaf): " + $(if ($script:opened) { "$($script:opened) open" } else { 'nothing open' })); exit $code }
function Find-Tool($name) {
    $c = Get-Command "$name.exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($c) { return $c.Source }
    $f = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*" -Recurse -Filter "$name.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($f) { return $f.FullName }
    return $null
}
$ffmpeg = Find-Tool 'ffmpeg'; $ffprobe = Find-Tool 'ffprobe'
if (-not $ffmpeg -or -not $ffprobe) { Say 'cannot measure: ffmpeg is not installed'; exit 1 }

# started without waiting, so two can work at the same time; both outputs are read while it runs, or a full pipe would stop it
function Start-Tool($exe, [string[]]$with, $in) {
    $i = New-Object Diagnostics.ProcessStartInfo
    $i.FileName = $exe
    $i.Arguments = ($with | ForEach-Object { if ($_ -match '[\s"]' -or $_ -eq '') { '"' + ($_ -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' } else { $_ } }) -join ' '
    if ($in) { $i.WorkingDirectory = $in }
    $i.UseShellExecute = $false; $i.CreateNoWindow = $true
    $i.RedirectStandardInput = $true; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
    $i.StandardOutputEncoding = [Text.Encoding]::UTF8; $i.StandardErrorEncoding = [Text.Encoding]::UTF8
    $p = [Diagnostics.Process]::Start($i)
    $p.StandardInput.Close()
    @{ p = $p; out = $p.StandardOutput.ReadToEndAsync(); err = $p.StandardError.ReadToEndAsync() }
}
function Wait-Tool($t) { $t.p.WaitForExit(); @{ code = $t.p.ExitCode; out = $t.out.Result; err = $t.err.Result } }
function Invoke-Tool($exe, [string[]]$with, $in) { Wait-Tool (Start-Tool $exe $with $in) }
function Get-Num($x, $else) { $d = 0.0; if ([double]::TryParse([string]$x, 'Float', [Globalization.CultureInfo]::InvariantCulture, [ref]$d)) { $d } else { $else } }
function Join-Some($items, $most = 8) { $items = @($items); $t = ($items | Select-Object -First $most) -join ', '; if ($items.Count -gt $most) { $t += " and $($items.Count - $most) more" }; $t }
function Get-All($text, $pattern) { , @([regex]::Matches($text, $pattern)) }

function Get-Info($file) {
    $r = Invoke-Tool $ffprobe @('-v', 'error', '-show_streams', '-show_format', '-of', 'json', $file)
    if ($r.code -ne 0) { $why = @($r.err.Trim() -split "\r?\n")[-1]; if (-not $why) { $why = 'unknown reason' }; Say "cannot be opened: $why"; Stop-Here 2 }
    $r.out | ConvertFrom-Json
}

function Show-Movie($file, $info) {
    $video = $info.streams | Where-Object { $_.codec_type -eq 'video' -and -not ($_.disposition -and $_.disposition.attached_pic) } | Select-Object -First 1
    $sound = $info.streams | Where-Object { $_.codec_type -eq 'audio' } | Select-Object -First 1
    $total = Get-Num $info.format.duration 0.0
    $graph = @(); $maps = @(); $fps = 0.0; $sheet = @()
    if ($video) {
        # Nine moments of the film on one picture, from the same reading, so that what no number tells can be seen: words over the subject, something cut off.
        $feed = '[0:v:0]'
        if ($total -gt 0) {
            $look = Join-Path $env:TEMP ('xroga-look-' + [IO.Path]::GetFileNameWithoutExtension($file) + '.jpg')
            Remove-Item -LiteralPath $look -ErrorAction SilentlyContinue
            $feed = '[x]'
            $graph += "[0:v:0]split=2[x][y];[y]fps=9/${total}:round=up,scale=w='if(gt(a,1),512,-2)':h='if(gt(a,1),-2,640)',tile=3x3:padding=6[t]"
            $sheet = '-map', '[t]', '-frames:v', '1', '-update', '1', '-q:v', '3', '-y', $look
        }
        $graph += $feed + 'blackdetect=d=0.1:pic_th=0.98:pix_th=0.06,freezedetect=n=0.0003:d=0.5,scdet=t=10[v]'; $maps += '-map', '[v]'
        $a, $b = $video.avg_frame_rate -split '/'; if ((Get-Num $b 1) -ne 0) { $fps = (Get-Num $a 0) / (Get-Num $b 1) }
    }
    if ($sound) { $graph += '[0:a:0]silencedetect=n=-50dB:d=0.5,ebur128=peak=true:framelog=quiet[a]'; $maps += '-map', '[a]' }
    $whole = Start-Tool $ffmpeg (@('-hide_banner', '-nostats', '-v', 'level+info', '-i', $file, '-filter_complex', ($graph -join ';')) + $maps + @('-f', 'null', '-') + $sheet)
    $times = @(); $gaps = @()
    if ($video) {
        $r = Invoke-Tool $ffprobe @('-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', $file)
        $list = New-Object 'Collections.Generic.List[double]'
        foreach ($l in $r.out -split "\r?\n") { $n = Get-Num $l.Trim(' ', ',') $null; if ($null -ne $n) { $list.Add($n) } }
        $list.Sort(); $times = $list
        for ($i = 1; $i -lt $list.Count; $i++) { $d = $list[$i] - $list[$i - 1]; if ($fps -and $d -gt 1.8 / $fps) { $gaps += '{0:F2} s ({1:F0} frames)' -f $list[$i - 1], ($d * $fps - 1) } }
    }
    $done = Wait-Tool $whole; $log = $done.err
    if ($video) {
        $turn = ''; foreach ($d in @($video.side_data_list)) { if ($d -and $d.rotation) { $turn = ", turned $($d.rotation) degrees"; break } }
        Say ('picture {0}x{1}{2}, {3:G6} frames a second, {4} frames, {5:F2} s, {6} {7}' -f $video.width, $video.height, $turn, $fps, $times.Count, (Get-Num $video.duration $total), $video.codec_name, $video.pix_fmt)
        if ($gaps) { Say ('frames missing after ' + (Join-Some $gaps)) }
    }
    if ($sound) { Say ('sound {0:F2} s, {1}, {2} Hz, {3} channels' -f (Get-Num $sound.duration $total), $sound.codec_name, $sound.sample_rate, $sound.channels) } else { Say 'sound none' }
    if ($video -and $sound) {
        $begin = (Get-Num $sound.start_time 0.0) - (Get-Num $video.start_time 0.0)
        $end = $begin + (Get-Num $sound.duration $total) - (Get-Num $video.duration $total)
        Say ('sound starts {0:+0.000;-0.000;+0.000} s and ends {1:+0.000;-0.000;+0.000} s from the picture' -f $begin, $end)
    }
    $black = foreach ($m in (Get-All $log 'black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)')) { '{0:F2} to {1:F2} s' -f (Get-Num $m.Groups[1].Value 0), (Get-Num $m.Groups[2].Value 0) }
    if ($black) { Say ('black: ' + (Join-Some $black)) }
    $starts = Get-All $log 'freeze_start:\s*([\d.]+)'; $ends = Get-All $log 'freeze_end:\s*([\d.]+)'
    $still = for ($i = 0; $i -lt $starts.Count; $i++) { ('{0:F2} to ' -f (Get-Num $starts[$i].Groups[1].Value 0)) + $(if ($i -lt $ends.Count) { '{0:F2} s' -f (Get-Num $ends[$i].Groups[1].Value 0) } else { 'the end' }) }
    if ($still) { Say ('picture stands still: ' + (Join-Some $still)) }
    if ($video) {
        $cuts = foreach ($m in (Get-All $log 'lavfi\.scd\.time:\s*([\d.]+)')) { '{0:F2}' -f (Get-Num $m.Groups[1].Value 0) }
        Say ('hard cuts: ' + $(if ($cuts) { (Join-Some $cuts 40) + ' s' } else { 'none' }))
    }
    $quiet = foreach ($m in (Get-All $log 'silence_start:\s*(-?[\d.]+)[\s\S]*?silence_end:\s*([\d.]+)')) { '{0:F2} to {1:F2} s' -f [Math]::Max(0, (Get-Num $m.Groups[1].Value 0)), (Get-Num $m.Groups[2].Value 0) }
    if ($quiet) { Say ('silent: ' + (Join-Some $quiet)) }
    if ($sound) {
        $loud = Get-All $log '\bI:\s*(-?[\d.]+|-inf|nan) LUFS'; $peak = Get-All $log 'Peak:\s*(-?[\d.]+|-inf|nan) dBFS'
        if ($loud.Count) {
            $top = if ($peak.Count) { $peak[$peak.Count - 1].Groups[1].Value } else { '?' }
            Say ("loudness $($loud[$loud.Count - 1].Groups[1].Value) LUFS, highest peak $top dB" + $(if ((Get-Num $top -99) -gt -0.1) { ' (distorts: it reaches the limit)' }))
        }
    }
    $bad = @($log -split "\r?\n" | Where-Object { $_ -match '\[(error|fatal)\]' })
    if ($bad.Count -or $done.code -ne 0) {
        $first = if ($bad.Count) { $t = $bad[0] -replace '^.*\[(error|fatal)\]\s*', ''; $t.Substring(0, [Math]::Min(200, $t.Length)) } else { "ffmpeg stopped with $($done.code)" }
        Say "damaged: $($bad.Count) faults while reading, first: $first"
    } else { Say 'every frame can be read' }
    if ($sheet -and (Test-Path -LiteralPath $look)) { Write-Output "CHECK LOOK $look" }
}

# How good a film still looks beside the one it was made from, the way people judge it (Netflix VMAF, inside ffmpeg).
# Both are brought to the same size, small films to 1080 lines as they are watched, so the number means the same for each.
function Compare-Movies($file, $info, $other, $two) {
    $a = $info.streams | Where-Object { $_.codec_type -eq 'video' } | Select-Object -First 1; $b = $two.streams | Where-Object { $_.codec_type -eq 'video' } | Select-Object -First 1
    if (-not $a -or -not $b) { Say 'the two cannot be compared: one has no picture'; return }
    $long = Get-Num $info.format.duration 0.0; $was = Get-Num $two.format.duration 0.0
    if ([Math]::Abs($long - $was) -gt 0.25) { Say ('not the same length ({0:F2} s and {1:F2} s): the quality can only be measured on the same moments' -f $long, $was); return }
    $w, $h = [int]$b.width, [int]$b.height
    if (@(@($b.side_data_list) | Where-Object { $_ -and [Math]::Abs([int]$_.rotation) % 180 -eq 90 }).Count) { $w, $h = $h, $w }
    $grow = [Math]::Max(1.0, 1080.0 / [Math]::Min($w, $h)); $w = 2 * [Math]::Round($w * $grow / 2); $h = 2 * [Math]::Round($h * $grow / 2)
    $rate = $b.avg_frame_rate; $same = "setpts=PTS-STARTPTS,fps=$rate,scale=${w}:${h}:flags=bicubic,setsar=1,format=yuv420p"
    $model = if ([Math]::Min($w, $h) -gt 1440) { 'model=version=vmaf_4k_v0.6.1:' } else { '' }
    $log = 'xroga-vmaf-' + [guid]::NewGuid().ToString('N') + '.csv'; $at = Join-Path $env:TEMP $log
    $n, $d = $rate -split '/'; $fps = (Get-Num $n 25) / [Math]::Max(1, (Get-Num $d 1)); $every = [Math]::Max(1, [Math]::Round($fps * [Math]::Max($long, 1) / 300))
    $threads = [Math]::Max(1, [Math]::Floor([Environment]::ProcessorCount / 2))
    try {
        $r = Invoke-Tool $ffmpeg @('-hide_banner', '-nostats', '-i', $file, '-i', $other, '-filter_complex', "[0:v:0]$same[x];[1:v:0]$same[y];[x][y]libvmaf=${model}n_threads=${threads}:n_subsample=${every}:log_fmt=csv:log_path=$log", '-an', '-f', 'null', '-') $env:TEMP
        $score = Get-All $r.err 'VMAF score:\s*([\d.]+)'
        if ($score.Count) {
            $low = ''
            if (Test-Path -LiteralPath $at) { $worst = Import-Csv -LiteralPath $at | Where-Object { $_.vmaf } | Sort-Object { Get-Num $_.vmaf 100 } | Select-Object -First 1; if ($worst) { $low = ', lowest {0:F0} at {1:F2} s' -f (Get-Num $worst.vmaf 0), ((Get-Num $worst.Frame 0) / $fps) } }
            Say ('picture quality beside {0}: {1:F1} of 100{2}. About 6 points less is what a viewer just notices; {3:N1} MB against {4:N1} MB' -f (Split-Path $other -Leaf), (Get-Num $score[$score.Count - 1].Groups[1].Value 0), $low, ((Get-Item -LiteralPath $file).Length / 1MB), ((Get-Item -LiteralPath $other).Length / 1MB))
            return
        }
    } finally { Remove-Item -LiteralPath $at -ErrorAction SilentlyContinue }
    # An ffmpeg without VMAF inside still has the plain measure.
    $r = Invoke-Tool $ffmpeg @('-hide_banner', '-nostats', '-i', $file, '-i', $other, '-filter_complex', "[0:v:0]$same[x];[1:v:0]$same[y];[x][y]ssim", '-an', '-f', 'null', '-')
    $alike = Get-All $r.err 'All:([\d.]+)'
    if ($alike.Count) { Say ('the two films are {0:F1} percent alike (SSIM)' -f (100 * (Get-Num $alike[$alike.Count - 1].Groups[1].Value 0))) } else { Say 'the two could not be compared' }
}

# ffmpeg lists every encoder it was built with, whether this computer has the chip or not. Only a try tells.
function Show-Encoders {
    $r = Invoke-Tool $ffmpeg @('-hide_banner', '-encoders')
    $names = @(foreach ($m in (Get-All $r.out '(?m)^ V\S+\s+((?:h264|hevc|av1)_(?:nvenc|qsv|amf|mf))\s')) { $m.Groups[1].Value })
    $tries = @(foreach ($n in $names) { @{ name = $n; run = Start-Tool $ffmpeg @('-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=0.5', '-pix_fmt', 'nv12', '-c:v', $n, '-f', 'null', '-') } })
    $good = @(foreach ($t in $tries) { if ((Wait-Tool $t.run).code -eq 0) { $t.name } })
    Say ('hardware video encoders that work here: ' + $(if ($good.Count) { $good -join ', ' } else { 'none, use libx264' }))
    $bad = @($names | Where-Object { $good -notcontains $_ }); if ($bad.Count) { Say ('listed by ffmpeg but not usable here: ' + ($bad -join ', ')) }
}

function Get-Colours($file, $before) {
    $r = Invoke-Tool $ffmpeg @('-v', 'error', '-i', $file, '-vf', ($before + 'signalstats,metadata=print:file=-'), '-frames:v', '1', '-f', 'null', '-')
    $c = @{}; foreach ($m in (Get-All $r.out 'signalstats\.(\w+)=([\d.]+)')) { $c[$m.Groups[1].Value] = Get-Num $m.Groups[2].Value 0 }; $c
}

function Show-Picture($file, $info) {
    $s = $info.streams | Where-Object { $_.codec_type -eq 'video' } | Select-Object -First 1
    Say ('picture {0}x{1}, {2} {3}, {4:N0} bytes' -f $s.width, $s.height, $s.codec_name, $s.pix_fmt, (Get-Item -LiteralPath $file).Length)
    $g = Get-Colours $file 'format=yuv444p,'
    if ($g.Count) {
        if ($g.YMAX - $g.YMIN -le 3 -and $g.UMAX - $g.UMIN -le 3 -and $g.VMAX - $g.VMIN -le 3) { Say 'BLANK: one single colour from edge to edge' }
        elseif ($g.YHIGH -lt 24) { Say ('almost all black (brightness {0:F0} of 255)' -f $g.YAVG) }
        elseif ($g.YLOW -gt 230) { Say ('almost all white (brightness {0:F0} of 255)' -f $g.YAVG) }
        else { Say ('brightness {0:F0} of 255, from {1:F0} to {2:F0}' -f $g.YAVG, $g.YLOW, $g.YHIGH) }
    }
    if ($s.pix_fmt -match 'rgba|bgra|argb|abgr|yuva|gbrap|ya\d|pal8') {
        $a = Get-Colours $file 'format=rgba,alphaextract,format=gray,'
        if ($a.Count) { Say ('transparency: ' + $(if ($a.YMAX -eq 0) { 'empty, nothing in it can be seen' } elseif ($a.YMIN -ge 254) { 'none, every dot is solid' } else { 'yes, {0:F0} percent covered' -f ($a.YAVG / 2.55) })) }
    }
}

function Show-Frames($folder) {
    $all = foreach ($f in [IO.Directory]::GetFiles($folder)) {
        $m = [regex]::Match([IO.Path]::GetFileName($f), '^(.*?)(\d+)(\.\w+)$')
        if ($m.Success -and $pictures -contains $m.Groups[3].Value.ToLower()) { [pscustomobject]@{ kind = $m.Groups[1].Value + '*' + $m.Groups[3].Value; n = [int64]$m.Groups[2].Value; file = $f; size = (New-Object IO.FileInfo $f).Length } }
    }
    if (-not $all) { Say 'no numbered pictures in this folder'; Stop-Here 1 }
    foreach ($g in $all | Group-Object kind) {
        $items = @($g.Group | Sort-Object n); $first = $items[0].n; $last = $items[-1].n
        $have = New-Object 'Collections.Generic.HashSet[int64]'; foreach ($i in $items) { [void]$have.Add($i.n) }
        $lost = @(for ($n = $first; $n -le $last; $n++) { if (-not $have.Contains($n)) { $n } })
        Say ("$($g.Name): $($items.Count) frames, $first to $last" + $(if ($lost.Count) { ', MISSING ' + (Join-Some $lost 20) } else { ', none missing' }))
        $empty = @($items | Where-Object { $_.size -eq 0 } | ForEach-Object { $_.n })
        if ($empty.Count) { Say ('empty files: ' + (Join-Some $empty)) }
        $md5 = [Security.Cryptography.MD5]::Create(); $before = ''
        $alike = @(foreach ($i in $items) { $s = [IO.File]::OpenRead($i.file); try { $now = [BitConverter]::ToString($md5.ComputeHash($s)) } finally { $s.Close() }; if ($now -eq $before) { $i.n }; $before = $now })
        if ($alike.Count) { Say ("$($alike.Count) frames are exactly the one before: " + (Join-Some $alike)) }
        $step = [Math]::Max(1, [Math]::Floor($items.Count / 12)); $asked = @(for ($i = 0; $i -lt $items.Count; $i += $step) { Start-Tool $ffprobe @('-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', $items[$i].file) })
        $kinds = @($asked | ForEach-Object { $o = (Wait-Tool $_).out.Trim(); if ($o) { $o } else { 'unreadable' } } | Sort-Object -Unique)
        Say $(if ($kinds.Count -eq 1) { "size $($kinds[0])" } else { 'DIFFERENT SIZES: ' + (Join-Some $kinds) })
    }
}

$file = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
if ($Path -eq 'encoders' -and -not (Test-Path -LiteralPath $file)) { Show-Encoders; Stop-Here 0 }
if ([IO.Directory]::Exists($file)) { Show-Frames $file; Stop-Here 0 }
if (-not [IO.File]::Exists($file)) { Say "the file does not exist: $file"; Stop-Here 1 }
if ((New-Object IO.FileInfo $file).Length -eq 0) { Say "the file is empty: $file"; Stop-Here 1 }
$info = Get-Info $file
if ($pictures -notcontains [IO.Path]::GetExtension($file).ToLower()) {
    Show-Movie $file $info
    if ($With) { $other = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($With); Compare-Movies $file $info $other (Get-Info $other) }
    Stop-Here 0
}
Show-Picture $file $info
if ($With) {
    $other = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($With)
    $two = Get-Info $other
    Show-Picture $other $two
    $a = $info.streams | Where-Object { $_.codec_type -eq 'video' } | Select-Object -First 1; $b = $two.streams | Where-Object { $_.codec_type -eq 'video' } | Select-Object -First 1
    if ($a.width -ne $b.width -or $a.height -ne $b.height) { Say "the two cannot be compared dot by dot: $($a.width)x$($a.height) and $($b.width)x$($b.height)"; Stop-Here 0 }
    $r = Invoke-Tool $ffmpeg @('-hide_banner', '-i', $file, '-i', $other, '-filter_complex', '[0:v]format=gbrp,split[a1][a2];[1:v]format=gbrp,split[b1][b2];[a1][b1]ssim[s];[a2][b2]blend=all_mode=difference,format=gray,bbox=min_val=8[d]', '-map', '[s]', '-map', '[d]', '-frames:v', '1', '-f', 'null', '-')
    $same = Get-All $r.err 'All:([\d.]+)'; $box = Get-All $r.err 'x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)'
    if ($same.Count) { Say ('the two are {0:F1} percent alike' -f (100 * (Get-Num $same[$same.Count - 1].Groups[1].Value 0))) } else { Say 'the two could not be compared' }
    if ($box.Count) { $x = $box[$box.Count - 1].Groups; Say "they differ only within x $($x[1].Value) to $($x[2].Value), y $($x[3].Value) to $($x[4].Value)" } elseif ($same.Count) { Say 'no visible difference' }
}
Stop-Here 0
