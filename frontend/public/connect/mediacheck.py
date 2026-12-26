#!/usr/bin/env python3
# Xroga media check: measures a finished video, sound file, picture or folder of frames in one go, and changes nothing.
#   python3 mediacheck.py video.mp4                    pictures, sound, how they line up, black, frozen, silent and damaged places
#   python3 mediacheck.py after.png before.png         size, transparency, blank or not, and where the two differ
#   python3 mediacheck.py after.mp4 before.mp4         the same for a film, and how much of the picture quality is left (VMAF)
#   python3 mediacheck.py encoders                     which hardware video encoders really work on this computer
#   python3 mediacheck.py renders/                     a folder of numbered frames: missing, empty, repeated or odd-sized ones
# Needs only ffmpeg and ffprobe. Every line that starts with CHECK is a measurement; what is wrong is for the person's request to say.
# mediacheck.ps1 is the same for Windows, where Python may be missing: change both together.
import csv, glob, json, os, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

PICTURES = ('.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.exr', '.tga', '.psd', '.hdr', '.avif', '.heic')


# What is a fault whatever was asked for. Black, frozen and silent places can be meant, so they are only told.
OPEN = re.compile(r'BLANK|MISSING|DIFFERENT SIZES|empty|damaged|frames missing|distorts|cannot be opened|does not exist|no numbered')
opened = 0


def say(text):
    global opened
    opened += bool(OPEN.search(text))
    print(text)


def fail(text):
    say(text)
    result()
    sys.exit(1)


def result():
    print(f'CHECK RESULT {os.path.basename(os.path.normpath(sys.argv[1]))}: ' + (f'{opened} open' if opened else 'nothing open'))


def tool(name):
    found = shutil.which(name)
    if not found:
        places = glob.glob(os.path.expandvars(r'%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*\**\%s.exe' % name), recursive=True) if os.name == 'nt' else glob.glob('/opt/homebrew/bin/' + name) + glob.glob('/usr/local/bin/' + name)
        found = places[0] if places else None
    if not found:
        fail(f'CHECK cannot measure: {name} is not installed')
    return found


def run(*args):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout.decode('utf-8', 'replace'), p.stderr.decode('utf-8', 'replace')


def probe(path):
    code, out, err = run(tool('ffprobe'), '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path)
    if code:
        say('CHECK cannot be opened: ' + (err.strip().splitlines() or ['unknown reason'])[-1])
        result()
        sys.exit(2)
    return json.loads(out)


def rate(text):
    a, _, b = (text or '0/1').partition('/')
    return float(a) / float(b or 1) if float(b or 1) else 0.0


def number(x, default=None):
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


def places(items, most=8):
    return ', '.join(items[:most]) + (f' and {len(items) - most} more' if len(items) > most else '')


def missing_times(path, fps):
    """Holes in the picture track, from the packet times alone (nothing is decoded, so it is quick)."""
    _, out, _ = run(tool('ffprobe'), '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', path)
    times = sorted(t for t in (number(x.strip(' ,')) for x in out.splitlines()) if t is not None)
    holes = [f'{a:.2f} s ({(b - a) * fps - 1:.0f} frames)' for a, b in zip(times, times[1:]) if fps and b - a > 1.8 / fps]
    return len(times), holes


def movie(path, info):
    streams = info['streams']
    video = next((s for s in streams if s['codec_type'] == 'video' and not s.get('disposition', {}).get('attached_pic')), None)
    sound = next((s for s in streams if s['codec_type'] == 'audio'), None)
    total = number(info['format'].get('duration'), 0.0)
    graph, maps, sheet = [], [], []
    if video:
        # Nine moments of the film on one picture, from the same reading, so that what no number tells can be seen: words over the subject, something cut off.
        feed = '[0:v:0]'
        if total > 0:
            look = os.path.join(tempfile.gettempdir(), 'xroga-look-' + os.path.splitext(os.path.basename(path))[0] + '.jpg')
            if os.path.exists(look):
                os.remove(look)
            feed = '[x]'
            graph.append(f"[0:v:0]split=2[x][y];[y]fps=9/{total}:round=up,scale=w='if(gt(a,1),512,-2)':h='if(gt(a,1),-2,640)',tile=3x3:padding=6[t]")
            sheet = ['-map', '[t]', '-frames:v', '1', '-update', '1', '-q:v', '3', '-y', look]
        graph.append(feed + 'blackdetect=d=0.1:pic_th=0.98:pix_th=0.06,freezedetect=n=0.0003:d=0.5,scdet=t=10[v]')
        maps += ['-map', '[v]']
    if sound:
        graph.append('[0:a:0]silencedetect=n=-50dB:d=0.5,ebur128=peak=true:framelog=quiet[a]')
        maps += ['-map', '[a]']
    fps = rate(video.get('avg_frame_rate')) if video else 0.0
    with ThreadPoolExecutor(2) as pool:
        whole = pool.submit(run, tool('ffmpeg'), '-hide_banner', '-nostats', '-v', 'level+info', '-i', path, '-filter_complex', ';'.join(graph), *maps, '-f', 'null', '-', *sheet)
        holes = pool.submit(missing_times, path, fps) if video else None
        code, _, log = whole.result()
        frames, gaps = holes.result() if holes else (0, [])
    if video:
        w, h = video['width'], video['height']
        turn = next((d.get('rotation') for d in video.get('side_data_list', []) if d.get('rotation')), None)
        say(f"CHECK picture {w}x{h}{f', turned {turn} degrees' if turn else ''}, {fps:g} frames a second, {frames} frames, {number(video.get('duration'), total):.2f} s, {video['codec_name']} {video.get('pix_fmt', '')}")
        if gaps:
            say('CHECK frames missing after ' + places(gaps))
    say('CHECK sound ' + (f"{number(sound.get('duration'), total):.2f} s, {sound['codec_name']}, {sound.get('sample_rate')} Hz, {sound.get('channels')} channels" if sound else 'none'))
    if video and sound:
        begin = number(sound.get('start_time'), 0.0) - number(video.get('start_time'), 0.0)
        end = begin + number(sound.get('duration'), total) - number(video.get('duration'), total)
        say(f'CHECK sound starts {begin:+.3f} s and ends {end:+.3f} s from the picture')
    black = [f'{float(a):.2f} to {float(b):.2f} s' for a, b in re.findall(r'black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)', log)]
    if black:
        say('CHECK black: ' + places(black))
    starts = re.findall(r'freeze_start:\s*([\d.]+)', log)
    ends = re.findall(r'freeze_end:\s*([\d.]+)', log)
    if starts:
        say('CHECK picture stands still: ' + places([f'{float(a):.2f} to ' + (f'{float(ends[i]):.2f} s' if i < len(ends) else 'the end') for i, a in enumerate(starts)]))
    cuts = [f'{float(t):.2f}' for t in re.findall(r'lavfi\.scd\.time:\s*([\d.]+)', log)]
    if video:
        say(f"CHECK hard cuts: {places(cuts, 40) + ' s' if cuts else 'none'}")
    quiet = [(float(a), float(b)) for a, b in re.findall(r'silence_start:\s*(-?[\d.]+)[\s\S]*?silence_end:\s*([\d.]+)', log)]
    if quiet:
        say('CHECK silent: ' + places([f'{max(0, a):.2f} to {b:.2f} s' for a, b in quiet]))
    if sound:
        loud = re.findall(r'\bI:\s*(-?[\d.]+|-inf|nan) LUFS', log)
        peak = re.findall(r'Peak:\s*(-?[\d.]+|-inf|nan) dBFS', log)
        if loud:
            clipped = peak and number(peak[-1], -99) > -0.1
            say(f"CHECK loudness {loud[-1]} LUFS, highest peak {peak[-1] if peak else '?'} dB" + (' (distorts: it reaches the limit)' if clipped else ''))
    bad = [x for x in log.splitlines() if re.search(r'\[(error|fatal)\]', x)]
    if bad or code:
        say(f'CHECK damaged: {len(bad)} faults while reading, first: ' + (re.sub(r'^.*\[(error|fatal)\]\s*', '', bad[0])[:200] if bad else f'ffmpeg stopped with {code}'))
    else:
        say('CHECK every frame can be read')
    if sheet and os.path.exists(look):
        print(f'CHECK LOOK {look}')


def compare_movies(path, info, other, two):
    """How good a film still looks beside the one it was made from, the way people judge it (Netflix VMAF, inside ffmpeg).
    Both are brought to the same size, small films to 1080 lines as they are watched, so the number means the same for each."""
    a, b = (next((s for s in i['streams'] if s['codec_type'] == 'video'), None) for i in (info, two))
    if not a or not b:
        return say('CHECK the two cannot be compared: one has no picture')
    long, was = (number(i['format'].get('duration'), 0.0) for i in (info, two))
    if abs(long - was) > 0.25:
        return say(f'CHECK not the same length ({long:.2f} s and {was:.2f} s): the quality can only be measured on the same moments')
    w, h = b['width'], b['height']
    if any(abs(int(d.get('rotation') or 0)) % 180 == 90 for d in b.get('side_data_list', [])):
        w, h = h, w
    grow = max(1.0, 1080 / min(w, h))
    w, h = (2 * round(n * grow / 2) for n in (w, h))
    fps = rate(b.get('avg_frame_rate')) or 25.0
    same = f"setpts=PTS-STARTPTS,fps={b['avg_frame_rate']},scale={w}:{h}:flags=bicubic,setsar=1,format=yuv420p"
    model = 'model=version=vmaf_4k_v0.6.1:' if min(w, h) > 1440 else ''
    with tempfile.TemporaryDirectory() as folder:
        log = os.path.join(folder, 'vmaf.csv')
        quoted = log.replace('\\', '/').replace(':', '\\:')
        every = max(1, round(fps * max(long, 1) / 300))
        _, _, said = run(tool('ffmpeg'), '-hide_banner', '-nostats', '-i', path, '-i', other, '-filter_complex',
                         f'[0:v:0]{same}[x];[1:v:0]{same}[y];[x][y]libvmaf={model}n_threads={max(1, (os.cpu_count() or 2) // 2)}:n_subsample={every}:log_fmt=csv:log_path=\'{quoted}\'', '-an', '-f', 'null', '-')
        score = re.findall(r'VMAF score:\s*([\d.]+)', said)
        if score:
            low = ''
            if os.path.exists(log):
                with open(log, newline='') as rows:
                    worst = min(((float(r['vmaf']), int(r['Frame'])) for r in csv.DictReader(rows) if r.get('vmaf')), default=None)
                if worst:
                    low = f', lowest {worst[0]:.0f} at {worst[1] / fps:.2f} s'
            return say(f'CHECK picture quality beside {os.path.basename(other)}: {float(score[-1]):.1f} of 100{low}. About 6 points less is what a viewer just notices; '
                       f'{os.path.getsize(path) / 1048576:.1f} MB against {os.path.getsize(other) / 1048576:.1f} MB')
    # An ffmpeg without VMAF inside still has the plain measure.
    _, _, said = run(tool('ffmpeg'), '-hide_banner', '-nostats', '-i', path, '-i', other, '-filter_complex', f'[0:v:0]{same}[x];[1:v:0]{same}[y];[x][y]ssim', '-an', '-f', 'null', '-')
    alike = re.findall(r'All:([\d.]+)', said)
    say(f'CHECK the two films are {float(alike[-1]) * 100:.1f} percent alike (SSIM)' if alike else 'CHECK the two could not be compared')


def encoders():
    """ffmpeg lists every encoder it was built with, whether this computer has the chip or not. Only a try tells."""
    names = re.findall(r'^ V\S+\s+((?:h264|hevc|av1)_(?:nvenc|qsv|amf|videotoolbox|vaapi))\s', run(tool('ffmpeg'), '-hide_banner', '-encoders')[1], re.M)

    def works(name):
        gpu = name.endswith('vaapi')
        return run(tool('ffmpeg'), '-v', 'error', *(['-vaapi_device', '/dev/dri/renderD128'] if gpu else []), '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=0.5',
                   '-vf', 'format=nv12' + (',hwupload' if gpu else ''), '-c:v', name, '-f', 'null', '-')[0] == 0
    with ThreadPoolExecutor(4) as pool:
        good = [n for n, ok in zip(names, pool.map(works, names)) if ok]
    say('CHECK hardware video encoders that work here: ' + (', '.join(good) or 'none, use libx264'))
    bad = [n for n in names if n not in good]
    if bad:
        say('CHECK listed by ffmpeg but not usable here: ' + ', '.join(bad))


def colours(path, before=''):
    _, out, _ = run(tool('ffmpeg'), '-v', 'error', '-i', path, '-vf', before + 'signalstats,metadata=print:file=-', '-frames:v', '1', '-f', 'null', '-')
    return {k: float(v) for k, v in re.findall(r'signalstats\.(\w+)=([\d.]+)', out)}


def picture(path, info):
    s = next(x for x in info['streams'] if x['codec_type'] == 'video')
    kind = s.get('pix_fmt', '')
    say(f"CHECK picture {s['width']}x{s['height']}, {s['codec_name']} {kind}, {os.path.getsize(path):,} bytes")
    grey = colours(path, 'format=yuv444p,')
    if grey:
        if grey['YMAX'] - grey['YMIN'] <= 3 and grey['UMAX'] - grey['UMIN'] <= 3 and grey['VMAX'] - grey['VMIN'] <= 3:
            say('CHECK BLANK: one single colour from edge to edge')
        elif grey['YHIGH'] < 24:
            say(f"CHECK almost all black (brightness {grey['YAVG']:.0f} of 255)")
        elif grey['YLOW'] > 230:
            say(f"CHECK almost all white (brightness {grey['YAVG']:.0f} of 255)")
        else:
            say(f"CHECK brightness {grey['YAVG']:.0f} of 255, from {grey['YLOW']:.0f} to {grey['YHIGH']:.0f}")
    if re.search(r'rgba|bgra|argb|abgr|yuva|gbrap|ya\d|pal8', kind):
        a = colours(path, 'format=rgba,alphaextract,format=gray,')
        if a:
            say('CHECK transparency: ' + ('empty, nothing in it can be seen' if a['YMAX'] == 0 else 'none, every dot is solid' if a['YMIN'] >= 254 else f"yes, {a['YAVG'] / 2.55:.0f} percent covered"))
    return s['width'], s['height']


def compare(a, b, size_a, size_b):
    if size_a != size_b:
        say(f'CHECK the two cannot be compared dot by dot: {size_a[0]}x{size_a[1]} and {size_b[0]}x{size_b[1]}')
        return
    _, _, log = run(tool('ffmpeg'), '-hide_banner', '-i', a, '-i', b, '-filter_complex',
                    '[0:v]format=gbrp,split[a1][a2];[1:v]format=gbrp,split[b1][b2];[a1][b1]ssim[s];[a2][b2]blend=all_mode=difference,format=gray,bbox=min_val=8[d]',
                    '-map', '[s]', '-map', '[d]', '-frames:v', '1', '-f', 'null', '-')
    same = re.findall(r'All:([\d.]+)', log)
    box = re.findall(r'x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)', log)
    say(f"CHECK the two are {float(same[-1]) * 100:.1f} percent alike" if same else 'CHECK the two could not be compared')
    if box:
        x1, x2, y1, y2 = map(int, box[-1])
        say(f'CHECK they differ only within x {x1} to {x2}, y {y1} to {y2}')
    elif same:
        say('CHECK no visible difference')


def frames(folder):
    groups = {}
    for name in os.listdir(folder):
        m = re.match(r'^(.*?)(\d+)(\.\w+)$', name)
        if m and m.group(3).lower() in PICTURES:
            groups.setdefault((m.group(1), m.group(3)), []).append((int(m.group(2)), name))
    if not groups:
        fail('CHECK no numbered pictures in this folder')
    import hashlib
    for (head, ext), items in groups.items():
        items.sort()
        have = [n for n, _ in items]
        lost = sorted(set(range(have[0], have[-1] + 1)) - set(have))
        say(f'CHECK {head}*{ext}: {len(have)} frames, {have[0]} to {have[-1]}' + (f', MISSING {places([str(x) for x in lost], 20)}' if lost else ', none missing'))
        sizes = {n: os.path.getsize(os.path.join(folder, f)) for n, f in items}
        empty = [str(n) for n, b in sizes.items() if b == 0]
        if empty:
            say('CHECK empty files: ' + places(empty))
        alike, last = [], None
        for n, f in items:
            with open(os.path.join(folder, f), 'rb') as x:
                now = hashlib.md5(x.read()).digest()
            if now == last:
                alike.append(str(n))
            last = now
        if alike:
            say(f'CHECK {len(alike)} frames are exactly the one before: ' + places(alike))
        # the shape of all frames in one start of the tool
        step = max(1, len(items) // 12)
        with ThreadPoolExecutor(4) as pool:
            shapes = list(pool.map(lambda f: run(tool('ffprobe'), '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', os.path.join(folder, f))[1].strip() or 'unreadable', [f for _, f in items][::step]))
        kinds = sorted(set(shapes))
        say(f'CHECK size {kinds[0]}' if len(kinds) == 1 else 'CHECK DIFFERENT SIZES: ' + places(kinds))


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) < 2:
        sys.exit('mediacheck.py <file or folder> [the one before]')
    path = os.path.abspath(sys.argv[1])
    if sys.argv[1] == 'encoders' and not os.path.exists(path):
        return encoders()
    if os.path.isdir(path):
        return frames(path)
    if not os.path.isfile(path):
        fail('CHECK the file does not exist: ' + path)
    if os.path.getsize(path) == 0:
        fail('CHECK the file is empty: ' + path)
    info = probe(path)
    if path.lower().endswith(PICTURES):
        size = picture(path, info)
        if len(sys.argv) > 2:
            other = os.path.abspath(sys.argv[2])
            compare(path, other, size, picture(other, probe(other)))
        return
    movie(path, info)
    if len(sys.argv) > 2:
        other = os.path.abspath(sys.argv[2])
        compare_movies(path, info, other, probe(other))


main()
result()
