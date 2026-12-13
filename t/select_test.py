# Selects words by what they say in a real text box. Run beside unix.py and windows.ps1.
import importlib.util, json, os, subprocess, sys, time, urllib.request
TEXT = 'The quick brown fox jumps over the lazy dog.'
if sys.argv[1:2] == ['app']:
    import gi
    gi.require_version('Gtk', '3.0')
    from gi.repository import Gtk
    window = Gtk.Window(title='Xroga select test'); window.set_default_size(420, 200)
    view = Gtk.TextView(); view.get_buffer().set_text(TEXT); window.add(view)
    window.show_all(); Gtk.main(); sys.exit()

if os.name == 'nt':
    form = ("Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.Form; $f.Text='Xroga select test';"
            " $t=New-Object Windows.Forms.TextBox; $t.Multiline=$true; $t.Dock='Fill'; $t.Text='%s'; $f.Controls.Add($t); $b=New-Object Windows.Forms.Button; $b.Text='Press me'; $b.Dock='Bottom'; $b.Add_Click({$f.Close()}); $f.Controls.Add($b); [Windows.Forms.Application]::Run($f)" % TEXT)
    app = subprocess.Popen(['powershell.exe', '-NoProfile', '-STA', '-Command', form])
    KEY = 'cd' * 32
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
    app = subprocess.Popen([sys.executable, __file__, 'app'])
    spec = importlib.util.spec_from_file_location('unix', 'unix.py'); unix = importlib.util.module_from_spec(spec); spec.loader.exec_module(unix)
    unix.STATE['mode'] = 'full'
    use = unix.tool

time.sleep(6)
bad = []
for label, args, want in (('one word', {'select': 'brown'}, 'brown'), ('from one phrase to another', {'select': 'quick', 'to': 'jumps'}, 'quick brown fox jumps'),
                          ('words that are not there say so', {'select': 'elephant'}, None)):
    try:
        got = use('click', dict(args, window='Xroga select test'))
        ok = want is not None and got.get('selected') == want and got.get('verified')
    except BaseException as problem:
        got, ok = repr(problem), want is None and 'not in any text' in repr(problem)
    print('PASS' if ok else 'FAIL', label, '' if ok else str(got)[:600], flush=True)
    if not ok: bad.append(label)

def check(label, work):
    try:
        got = work(); ok = got is True
    except BaseException as problem:
        got, ok = repr(problem), False
    print('PASS' if ok else 'FAIL', label, '' if ok else str(got)[:600], flush=True)
    if not ok: bad.append(label)

folder = os.path.abspath('undo-test'); import shutil; shutil.rmtree(folder, ignore_errors=True); os.makedirs(folder)
a, b = os.path.join(folder, 'a.txt'), os.path.join(folder, 'b.txt')
def read(p): return open(p, encoding='utf-8').read()
def undo_edit():
    use('write', {'path': a, 'text': 'one'}); use('edit', {'path': a, 'old': 'one', 'new': 'two'}); use('undo', {})
    return read(a) == 'one' or read(a)
def undo_move_delete():
    use('move', {'path': a, 'to': b}); use('delete', {'path': b}); use('undo', {'count': 2})
    return (os.path.exists(a) and not os.path.exists(b)) or os.listdir(folder)
def undo_new():
    use('write', {'path': b, 'text': 'new'}); use('undo', {})
    return not os.path.exists(b)
check('undo puts an edit back', undo_edit)
check('undo puts back a move and a delete', undo_move_delete)
check('undo removes a file it made', undo_new)
check('showing a control presses nothing', lambda: use('screen', {'window': 'Xroga select test'}) is not None and True)
check('waiting for the internet returns', lambda: use('wait', {'network': True, 'seconds': 10})['done'])
if os.name == 'nt':
    check('show marks a control without pressing it', lambda: use('click', {'window': 'Xroga select test', 'name': 'Press me', 'show': True})['shown'] == 'Press me' and app.poll() is None)
    def hidden():
        use('window', {'window': 'Xroga select test', 'action': 'minimize'}); time.sleep(1)
        picture = use('see', {'window': 'Xroga select test'})
        import base64; open('frame.png', 'wb').write(base64.b64decode(picture['image'].split(',')[1]))
        return (picture.get('minimised') is True and picture['width'] > 100 and len(picture['image']) > 4000) or str({k: v for k, v in picture.items() if k != 'image'})
    check('a minimised window is pictured without opening it', hidden)
    check('a picture after an action waits and arrives', lambda: use('window', {'window': 'Xroga select test', 'action': 'restore'}) and time.sleep(1) is None and use('click', {'window': 'Xroga select test', 'select': 'fox'})['verified'] and use('see', {})['width'] > 100)
if os.name == 'nt':
    def marked():
        got = use('see', {'window': 'Xroga select test', 'marks': True})
        import base64; open('frame.png', 'wb').write(base64.b64decode(got['image'].split(',')[1]))
        return bool(got.get('marks')) or str(got.get('marks'))
    check('controls are numbered on the picture', marked)
def screens():
    first = use('see', {'screen': 1})
    try:
        use('see', {'screen': 9})
    except BaseException as problem:
        return first['width'] > 100 and 'screen' in str(problem) or str(problem)
    return 'screen 9 was pictured'
if os.name == 'nt':
    check('one screen of several is pictured by number', screens)
def covered_place():
    try:
        use('mouse', {'window': 'Xroga select test', 'x': 3, 'y': 3})
    except BaseException as problem:
        return 'Something else is at that place: ' in str(problem) or str(problem)
    return 'the mouse was used outside the window'
def behind_dialog():
    code = ("Add-Type -AssemblyName System.Windows.Forms; $f=New-Object Windows.Forms.Form; $f.Text='Xroga owner';"
            " $f.Add_Shown({ $d=New-Object Windows.Forms.Form; $d.Text='Xroga question'; $null=$d.ShowDialog($f) }); [Windows.Forms.Application]::Run($f)")
    owner = subprocess.Popen(['powershell.exe', '-NoProfile', '-STA', '-Command', code])
    try:
        time.sleep(5)
        got = use('screen', {'window': 'Xroga owner'})
        return 'dialog is open' in str(got.get('blocked')) or str(got)[:600]
    finally:
        owner.kill()
if os.name == 'nt':
    check('a place covered by something else says what is there', covered_place)
    check('a window waiting on a dialog says so', behind_dialog)
def layouts():
    saved = use('layout', {'save': 'ci'}); use('window', {'window': 'Xroga select test', 'action': 'place', 'x': 40, 'y': 40}) if os.name == 'nt' else None
    got = use('layout', {'apply': 'ci'}); use('layout', {'forget': 'ci'})
    return (saved['windows'] >= 1 and got['placed'] >= 1) or str((saved, got))
if os.name == 'nt' or shutil.which('wmctrl'):
    check('window places are saved and put back', layouts)
def covered():
    got = use('cover', {'window': 'Xroga select test', 'seconds': 5}); time.sleep(1); gone = use('cover', {'off': True})
    return (got['covered'][2] > 100 and gone['covers'] == 0) or str(got)
check('a window is covered and uncovered', covered)
app.kill(); print('FAILED:' if bad else 'ALL PASS', bad or ''); os._exit(1 if bad else 0)
