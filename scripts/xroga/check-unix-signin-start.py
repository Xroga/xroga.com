#!/usr/bin/env python3
"""Linux/Mac: after one connection, the login entry starts it again with the same key; forget() removes it.
Uses a HOME of its own. Run: python3 scripts/xroga/check-unix-signin-start.py"""
import configparser, http.server, os, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.path.join(HERE, '..', '..', 'frontend', 'public', 'connect', 'unix.py')
KEY, PORT, HOME = 'a' * 40, 47600, tempfile.mkdtemp(prefix='xroga-signin-')


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = open(HELPER, 'rb').read() if self.path == '/connect/unix.py' else b''
        self.send_response(200 if body else 404)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
ORIGIN = 'http://127.0.0.1:%d' % site.server_port
ENV = dict(os.environ, HOME=HOME, XROGA_PORT=str(PORT), XROGA_ORIGIN=ORIGIN)


def call(path):
    request = urllib.request.Request('http://127.0.0.1:%d%s' % (PORT, path), data=b'{}', headers={'Authorization': 'Bearer ' + KEY, 'Origin': ORIGIN})
    try:
        return urllib.request.urlopen(request, timeout=5).status
    except urllib.error.HTTPError as error:
        return error.code


def up():
    for _ in range(80):
        try:
            return call('/mode')
        except OSError:
            time.sleep(0.5)
    raise AssertionError('the connection did not start')


entry = os.path.join(HOME, 'Library', 'LaunchAgents', 'com.xroga.connect.plist') if sys.platform == 'darwin' else os.path.join(HOME, '.config', 'autostart', 'xroga-computer.desktop')
processes = []
try:
    processes.append(subprocess.Popen([sys.executable, HELPER], env=dict(ENV, XROGA_KEY=KEY, XROGA_REMEMBER='1'), stdout=subprocess.DEVNULL))
    up()
    assert os.path.exists(entry), 'no login entry'
    processes[0].kill()
    processes[0].wait()
    # The person signs in again: the desktop runs the entry's command.
    if sys.platform == 'darwin':
        import plistlib
        command = ['/bin/sh', plistlib.load(open(entry, 'rb'))['ProgramArguments'][-1]]
    else:
        parser = configparser.ConfigParser(interpolation=None)
        parser.read(entry)
        command = ['/bin/sh', parser['Desktop Entry']['Exec'].split('"')[1]]
    processes.append(subprocess.Popen(command, env=ENV, stdout=subprocess.DEVNULL, start_new_session=True))
    assert up() != 401, 'the same pairing must work with nothing pressed'
    call('/disconnect')
    for _ in range(40):
        if not os.path.exists(entry):
            break
        time.sleep(0.5)
    assert not os.path.exists(entry), 'Disconnect must remove the login entry'
    print('PASS: starts again at sign-in with the same key; Disconnect removes it')
finally:
    try:
        call('/disconnect')
    except OSError:
        pass
    for process in processes:
        process.kill()
    site.shutdown()
    shutil.rmtree(HOME, ignore_errors=True)
