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
            " $t=New-Object Windows.Forms.TextBox; $t.Multiline=$true; $t.Dock='Fill'; $t.Text='%s'; $f.Controls.Add($t); [Windows.Forms.Application]::Run($f)" % TEXT)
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
app.kill(); print('FAILED:' if bad else 'ALL PASS', bad or ''); os._exit(1 if bad else 0)
