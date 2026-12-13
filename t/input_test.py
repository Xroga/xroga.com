# Real clicks and keys against a small window that writes down what reaches it. Run beside unix.py and windows.ps1.
import ctypes, importlib.util, json, os, subprocess, sys, threading, time, urllib.request
if sys.argv[1:2] == ['app']:
    import tkinter as tk
    root = tk.Tk(); root.title('Xroga input test'); root.geometry('500x400+100+100'); root.attributes('-topmost', True)
    log = open('events.log', 'a', buffering=1)
    box = tk.Entry(root); box.pack(fill='x')
    area = tk.Canvas(root, bg='white'); area.pack(fill='both', expand=True)
    def note(kind):
        return lambda e: log.write('%s %s state=%d %s\n' % (kind, getattr(e, 'num', ''), e.state if isinstance(e.state, int) else 0, getattr(e, 'keysym', '') if kind == 'key' else getattr(e, 'delta', '')))
    for seq, kind in (('<ButtonPress>', 'press'), ('<ButtonRelease>', 'release'), ('<Double-Button-1>', 'double'), ('<MouseWheel>', 'wheel'), ('<Shift-MouseWheel>', 'sidewheel')):
        area.bind(seq, note(kind))
    area.bind('<B1-Motion>', lambda e: log.write('move  at=%d,%d\n' % (e.x, e.y)))
    box.bind('<KeyPress>', note('key'))
    def ready():
        root.lift(); root.focus_force()
        json.dump({'area': [area.winfo_rootx() + 200, area.winfo_rooty() + 150], 'box': [box.winfo_rootx() + 100, box.winfo_rooty() + 8]}, open('places.json', 'w'))
    def text():
        open('text.txt', 'w').write(box.get()); root.after(100, text)
    root.after(1500, ready); root.after(1600, text); root.mainloop(); sys.exit()

WINDOWS, MAC = os.name == 'nt', sys.platform == 'darwin'
os.environ['XROGA_FRAME_IN_PICTURES'] = '1'
for name in ('events.log', 'places.json', 'text.txt'):
    if os.path.exists(name): os.remove(name)
app = subprocess.Popen([sys.executable, __file__, 'app'])
for _ in range(120):
    if os.path.exists('places.json') and os.path.getsize('places.json'): break
    time.sleep(0.5)
time.sleep(1)
places = json.load(open('places.json'))

if WINDOWS:
    KEY = 'ab' * 32
    helper = subprocess.Popen(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "$env:XROGA_KEY='%s'; Get-Content -Raw windows.ps1 | Invoke-Expression" % KEY])
    def post(path, body):
        request = urllib.request.Request('http://127.0.0.1:47820' + path, json.dumps(body).encode(), {'Authorization': 'Bearer ' + KEY, 'Origin': 'https://xroga.com', 'Content-Type': 'application/json'})
        return json.load(urllib.request.urlopen(request, timeout=60))
    for _ in range(60):
        try: post('/mode', {'mode': 'full'}); break
        except OSError: time.sleep(1)
    def use(op, args):
        answer = post('/tool', {'tool': op, 'args': args, 'approved': True})
        if not answer['ok']: raise RuntimeError(answer['error'])
        return answer['result']
else:
    spec = importlib.util.spec_from_file_location('unix', 'unix.py'); unix = importlib.util.module_from_spec(spec); spec.loader.exec_module(unix)
    unix.STATE['mode'] = 'full'
    def use(op, args):
        return unix.drive_input(op, args) if op in ('mouse', 'keys') else unix.tool(op, args)
    act = unix.act   # the path the website uses, so the person's own input is respected

bad = []
def check(label, op, args, want):
    start = os.path.getsize('events.log')
    try:
        use(op, dict(args, window='Xroga input test')); time.sleep(0.8)
        seen = open('events.log', 'rb').read()[start:].decode()
        ok = want(seen)
    except Exception as problem:
        ok, seen = False, str(problem)
    print('PASS' if ok else 'FAIL', label, '' if ok else repr(seen[-300:]), flush=True)
    if not ok: bad.append(label)

X, Y = places['area']; BX, BY = places['box']
SIDE = 3 if MAC else 2   # Tk calls the right button 2 on a Mac
RIGHT, MIDDLE = (2, 3) if MAC else (3, 2)
here = {'x': X, 'y': Y}
check('click', 'mouse', here, lambda s: 'press 1 ' in s and 'release 1 ' in s)
time.sleep(1)
check('double click', 'mouse', dict(here, action='double'), lambda s: 'double 1' in s)
check('right click', 'mouse', dict(here, action='right'), lambda s: 'press %d ' % RIGHT in s)
check('middle click', 'mouse', dict(here, action='middle'), lambda s: 'press %d ' % MIDDLE in s)
time.sleep(1)
check('shift click', 'mouse', dict(here, hold='shift'), lambda s: any(l.startswith('press 1 ') and int(l.split('state=')[1].split()[0]) & 1 for l in s.splitlines()))
check('scroll', 'mouse', dict(here, action='scroll', amount=-3), lambda s: any(k in s for k in ('wheel', 'press 5 ')))
check('sideways scroll', 'mouse', dict(here, action='scroll', amount=3, across=True), lambda s: any(k in s for k in ('wheel', 'press 7 ', 'press 5 ')))
check('drag', 'mouse', dict(here, action='drag', toX=X + 80, toY=Y + 40), lambda s: 'press 1 ' in s and 'release 1 ' in s)
def through(s):
    lines = [l for l in s.splitlines() if l.startswith(('press 1 ', 'release 1 ', 'move '))]
    seen = [l.split(' at=')[1] for l in lines if l.startswith('move ')]
    return 'press 1 ' in s and 'release 1 ' in s and any(int(p.split(',')[1]) > 180 for p in seen) and any(int(p.split(',')[0]) > 270 for p in seen)
time.sleep(1)
if MAC:
    try:
        got = use('see', {'screen': 1}); seen = len(got['image']) > 4000 and unix.SCALE['left'] == 0
    except Exception as problem:
        seen = str(problem)
    print('PASS' if seen is True else 'FAIL', 'the first screen is pictured by number', '' if seen is True else seen, flush=True)
    if seen is not True: bad.append('screen 1')
    use('mouse', {'x': BX, 'y': BY, 'window': 'Xroga input test'}); unix.SCALE['x'] = 1.0
check('drag through places', 'mouse', dict(here, action='drag', path=[[X, Y + 60], [X + 90, Y + 60], [X + 90, Y]]), through)
use('mouse', {'x': BX, 'y': BY, 'window': 'Xroga input test'}); time.sleep(0.5)
def typed(expected):
    return lambda s: open('text.txt').read() == expected
check('keys: letters and a named key', 'keys', {'keys': 'abc{BACKSPACE}d'}, typed('abd'))
check('keys: held shift', 'keys', {'keys': '+(ef)'}, lambda s: open('text.txt').read().lower() == 'abdef' and 'E' in open('text.txt').read())
check('keys: select all then delete', 'keys', {'keys': '^a{DELETE}'} if WINDOWS else {'keys': '{HOME}+{END}{DELETE}'}, typed(''))
time.sleep(1)
def held_for(s):
    return 'press 1 ' in s and 'release 1 ' in s
began = time.time()
check('long press', 'mouse', dict(here, action='long'), lambda s: held_for(s) and time.time() - began > 1.7)

def step(label, work):
    try: ok = work()
    except Exception as problem: ok = str(problem)
    print('PASS' if ok is True else 'FAIL', label, '' if ok is True else repr(ok)[:300], flush=True)
    if ok is not True: bad.append(label)

here_dir = os.path.abspath('.')
note = os.path.join(here_dir, 'note.txt')
open(note, 'w', encoding='utf-8').write('say \u201chello\u201d to it\u2019s owner\nx x\n')
def edit_quotes():
    use('edit', {'path': note, 'old': 'say "hello" to it\'s', 'new': 'greet the'})
    return open(note, encoding='utf-8').read().startswith('greet the owner')
step('edit matches other quote marks', edit_quotes)
def edit_all():
    use('edit', {'path': note, 'old': 'x', 'new': 'y', 'all': True})
    return 'y y' in open(note, encoding='utf-8').read()
step('edit changes every place when asked', edit_all)
def wait_words():
    command = 'Start-Sleep 2; Write-Output ready-now; Start-Sleep 20' if WINDOWS else 'sleep 2; echo ready-now; sleep 20'
    job = use('run', {'command': command, 'waitMs': 0})
    if 'id' not in job: return job
    got = use('wait', {'id': job['id'], 'text': 'ready-now', 'seconds': 15})
    use('kill', {'id': job['id']})
    return got.get('done') is True or got
step('wait until a command says it is ready', wait_words)
def shared():
    import urllib.request, urllib.parse, re
    got = use('share', {'path': note}); url = re.sub(r'//[^:/]+:', '//127.0.0.1:', got['urls'][0])
    body = urllib.request.urlopen(url, timeout=15).read()
    try:
        urllib.request.urlopen(url.rsplit('/', 2)[0] + '/wrong/x', timeout=15); return 'a wrong address was served'
    except urllib.error.HTTPError as problem:
        if problem.code != 404: return repr(problem)
    use('share', {'off': True}); time.sleep(1)
    try:
        urllib.request.urlopen(url, timeout=5); return 'still served after off'
    except OSError:
        pass
    return body == open(note, 'rb').read() or body[:100]
if WINDOWS:
    import socket
    open(note, 'w').write('input-file')
    secret = os.path.join(os.path.expanduser('~'), 'xroga-secret.txt'); open(secret, 'w').write('TOPSECRET')
    outside = os.path.join(here_dir, 'outside.txt')
    def inside(command, **more):
        got = use('run', dict({'command': command, 'sandbox': True, 'waitMs': 25000}, **more))
        return str(got.get('output')), got
    def works():
        out, got = inside('Get-Content note.txt; Set-Content made.txt ok; Get-Content made.txt', files=[note])
        return ('input-file' in out and 'ok' in out and got.get('exitCode') == 0) or got
    step('sandbox runs a command on copies', works)
    def closed():
        out, _ = inside("Get-Content '%s'; Set-Content '%s' bad; Write-Output end" % (secret, outside))
        return ('TOPSECRET' not in out and not os.path.exists(outside) and 'end' in out) or out
    step('sandbox cannot read personal files or write outside', closed)
    reach = "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('%s', %d); Write-Output connected } catch { Write-Output blocked }"
    step('sandbox has no internet', lambda: (lambda out: 'blocked' in out or out)(inside(reach % ('1.1.1.1', 443))[0]))
    step('sandbox cannot reach the helper', lambda: (lambda out: 'blocked' in out or out)(inside(reach % ('127.0.0.1', 47820))[0]))
    step('sandbox has internet when asked', lambda: (lambda out: 'connected' in out or out)(inside(reach % ('1.1.1.1', 443), network=True)[0]))
    step('sandbox with internet still cannot reach the helper', lambda: (lambda out: 'blocked' in out or out)(inside(reach % ('127.0.0.1', 47820), network=True)[0]))
    step('a file is shared with another device and then closed', shared)
    step('a refused sandbox says what to do', lambda: (lambda got: 'network:true' in got.get('note', '') or got)(inside('(New-Object Net.WebClient).DownloadString("https://example.com")')[1]))
    step('words are found in a long log', lambda: (lambda got: (lambda f: (f['matches'] == 1 and 'needle' in f['lines'][0]) or f)(use('output', {'id': got['id'], 'find': 'needle'})))(use('run', {'command': '1..3000 | ForEach-Object { "line $_" }; "a needle here"; 1..3000 | ForEach-Object { "after $_" }', 'waitMs': 25000})))
    step('sandbox runs a very long command', lambda: (lambda out: 'long-done' in out or out[:300])(inside('$x = "%s"\nWrite-Output long-done' % ('a' * 12000))[0]))
    os.remove(secret)
else:
    open(note, 'w').write('input-file')
    secret = os.path.join(os.path.expanduser('~'), 'xroga-secret.txt'); open(secret, 'w').write('TOPSECRET')
    outside = os.path.join(here_dir, 'outside.txt')
    def inside(command, **more):
        got = use('run', dict({'command': command, 'sandbox': True, 'waitMs': 25000}, **more))
        return str(got.get('output')), got
    def works():
        out, got = inside('cat note.txt; echo ok > made.txt; cat made.txt', files=[note])
        return ('input-file' in out and 'ok' in out and os.path.exists(os.path.join(got['sandbox'], 'made.txt'))) or out
    step('sandbox runs a command on copies', works)
    def closed():
        out, _ = inside("cat '%s'; ls '%s'; echo bad > '%s'; echo end" % (secret, os.path.expanduser('~'), outside))
        return ('TOPSECRET' not in out and 'xroga-secret' not in out.replace(secret, '') and not os.path.exists(outside) and 'end' in out) or out
    step('sandbox cannot read personal files or write outside', closed)
    step('sandbox has no network', lambda: (lambda out: 'offline' in out or out)(inside('curl -sS -m 8 https://example.com >/dev/null && echo online || echo offline')[0]))
    step('a file is shared with another device and then closed', shared)
    step('a refused sandbox says what to do', lambda: (lambda got: 'network:true' in got.get('note', '') or got)(inside('curl -sS -m 8 https://example.com')[1]))
    step('words are found in a long log', lambda: (lambda got: (lambda f: (f['matches'] == 1 and 'needle' in f['lines'][0]) or f)(use('output', {'id': got['id'], 'find': 'needle'})))(use('run', {'command': 'seq 1 9000; echo a needle here; seq 1 9000', 'waitMs': 25000})))
    step('sandbox has a network when asked', lambda: (lambda out: 'online' in out or out)(inside('curl -sS -m 15 https://example.com >/dev/null && echo online || echo offline', network=True)[0]))
    if MAC:
        step('sandbox cannot drive other apps', lambda: (lambda out: 'blocked' in out or out)(inside('osascript -e \'tell application "Finder" to get name of home\' || echo blocked; open -a TextEdit && echo opened')[0]))
    else:
        step('sandbox has no desktop sockets or environment', lambda: (lambda out: ('[]' in out and 'none' in out) or out)(inside('echo "[$DISPLAY$DBUS_SESSION_BUS_ADDRESS$XAUTHORITY]"; ls /run/user 2>/dev/null || echo none')[0]))
    if not MAC:
        real = unix.shutil.which
        unix.shutil.which = lambda name, *rest: None if name == 'bwrap' else real(name, *rest)
        step('without bubblewrap: runs on copies', works)
        step('without bubblewrap: closed', closed)
        step('without bubblewrap: no network', lambda: (lambda out: 'offline' in out or out)(inside('curl -sS -m 8 https://example.com >/dev/null && echo online || echo offline')[0]))
        step('without bubblewrap: network when asked', lambda: (lambda out: 'online' in out or out)(inside('curl -sS -m 15 https://example.com >/dev/null && echo online || echo offline', network=True)[0]))
        step('without bubblewrap: no desktop sockets', lambda: (lambda out: 'refused' in out or out)(inside('python3 -c "import socket; socket.socket(socket.AF_UNIX)" 2>/dev/null && echo made || echo refused', network=True)[0]))
        unix.shutil.which = real
    os.remove(secret)
if not MAC:
    # A person moving the mouse: real input the helper did not send.
    def person(seconds):
        end = time.time() + seconds; n = 0
        while time.time() < end:
            n += 1
            if WINDOWS:
                ctypes.windll.user32.mouse_event(1, 1 if n % 2 else -1, 0, 0, 0)
            else:
                subprocess.run(['xdotool', 'mousemove', str(300 + n % 20), '300'])
            time.sleep(0.2)
    def waits_for_person():
        click = dict(here, window='Xroga input test')
        use('mouse', click) if WINDOWS else act('mouse', click)
        mover = threading.Thread(target=person, args=(5,)); mover.start(); time.sleep(0.8)
        began = time.time()
        use('mouse', click) if WINDOWS else act('mouse', click)
        took = time.time() - began; mover.join()
        return took > 4 or 'clicked after %.1fs while the mouse was moving' % took
    step('waits while the person moves the mouse', waits_for_person)
def picture():
    if WINDOWS:
        use('mouse', dict(here, window='Xroga input test'))
        shot = "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $s=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $b=New-Object Drawing.Bitmap($s.Width,$s.Height); $g=[Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(0,0,0,0,$b.Size); $b.Save('frame.png')"
        subprocess.run(['powershell.exe', '-NoProfile', '-Command', shot], timeout=60)
    else:
        act('mouse', dict(here, window='Xroga input test')); unix.frame(X - 40, Y - 30, 80, 60); time.sleep(0.6)
        subprocess.run(['screencapture', '-x', 'frame.png'] if MAC else ['import', '-window', 'root', 'frame.png'], timeout=60)
    return os.path.exists('frame.png')
step('a picture of the frame', picture)
app.kill()
if WINDOWS:
    try: post('/disconnect', {})
    except OSError: pass
    helper.kill()
print('FAILED:' if bad else 'ALL PASS', bad or ''); sys.exit(1 if bad else 0)
