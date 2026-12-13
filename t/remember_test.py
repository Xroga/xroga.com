# Connect once, then again from the xroga-computer:// link alone, then disconnect. Run beside a copy of unix.py.
import json, os, socket, subprocess, sys, time, urllib.request
KEY, SITE, MAC = 'ab' * 32, 'http://127.0.0.1:8765', sys.platform == 'darwin'
os.makedirs('site/connect', exist_ok=True)
open('site/connect/unix.py', 'w', encoding='utf-8').write(open('unix.py', encoding='utf-8').read().replace("['https://xroga.com', 'https://www.xroga.com']", "['%s']" % SITE))
web = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1', '--directory', 'site'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
home = os.path.expanduser('~'); bad = []

def listening():
    try:
        socket.create_connection(('127.0.0.1', 47820), 1).close(); return True
    except OSError:
        return False

def wait(want, seconds=40):
    until = time.time() + seconds
    while time.time() < until:
        if listening() == want: return True
        time.sleep(0.5)
    return False

def check(label, ok):
    print('PASS' if ok else 'FAIL', label, flush=True)
    if not ok: bad.append(label)

def post(path, body):
    request = urllib.request.Request('http://127.0.0.1:47820' + path, json.dumps(body).encode(), {'Authorization': 'Bearer ' + KEY, 'Origin': SITE, 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(request, timeout=20))

starter = os.path.join(home, '.xroga', 'connect.command' if MAC else 'connect.sh')
handler = os.path.join(home, 'Applications', 'Xroga Connect.app') if MAC else os.path.join(home, '.local/share/applications/xroga-computer.desktop')
first = subprocess.Popen([sys.executable, 'site/connect/unix.py'], env=dict(os.environ, XROGA_KEY=KEY, XROGA_REMEMBER='1', XROGA_ORIGIN=SITE))
check('first connection', wait(True))
time.sleep(5)
check('starter written and private', os.path.exists(starter) and os.stat(starter).st_mode & 0o077 == 0)
check('link handler written', os.path.exists(handler))
check('the file tools refuse the starter', post('/tool', {'tool': 'read', 'args': {'path': starter}})['ok'] is False)
first.kill(); first.wait(); check('closed', wait(False))
if MAC:
    subprocess.run(['open', 'xroga-computer://start'], check=False)
    check('the link alone reconnects', wait(True, 90))
else:
    got = subprocess.run(['xdg-mime', 'query', 'default', 'x-scheme-handler/xroga-computer'], capture_output=True, text=True).stdout.strip()
    check('the system knows the link', got == 'xroga-computer.desktop')
    again = subprocess.Popen(['/bin/sh', starter])
    check('the starter reconnects', wait(True))
if listening():
    post('/disconnect', {}); wait(False)
check('disconnect forgets it', not os.path.exists(starter) and not os.path.exists(handler))
web.kill(); print('FAILED:' if bad else 'ALL PASS', bad or ''); sys.exit(1 if bad else 0)
