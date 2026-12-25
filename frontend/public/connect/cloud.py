#!/usr/bin/env python3
"""Xroga internet access for Mac and Linux: reach this computer from your own Xroga account, on any network.

It only connects out to Xroga and asks whether there is anything to do; nothing is opened here. Each step is carried
out by the Xroga computer connection (unix.py) on this computer. --install starts it now and after a restart,
--remove takes it off.
"""
import json
import os
import random
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

FOLDER = os.environ.get('XROGA_CLOUD_HOME') or os.path.expanduser('~/.xroga/cloud')
CONFIG = os.path.join(FOLDER, 'device.json')
PORT = int(os.environ.get('XROGA_PORT') or 47820)
MARK = '# xroga-internet-access'


def crontab(line):
    """Keeps exactly one (or, with an empty line, no) start-after-restart entry."""
    if not shutil.which('crontab'):
        return
    old = subprocess.run(['crontab', '-l'], capture_output=True, text=True).stdout.splitlines()
    new = [entry for entry in old if MARK not in entry] + ([line] if line else [])
    subprocess.run(['crontab', '-'], input='\n'.join(new) + '\n', text=True)


def start(args):
    subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def config():
    try:
        with open(CONFIG, encoding='utf-8-sig') as file:
            return json.load(file)
    except OSError:
        return None


def send(url, auth, body, origin=None, seconds=30):
    headers = {'Authorization': 'Bearer ' + auth, 'Content-Type': 'application/json'}
    if origin:
        headers['Origin'] = origin
    request = urllib.request.Request(url, data=body.encode(), headers=headers, method='POST')
    with urllib.request.urlopen(request, timeout=seconds) as reply:
        return reply.read().decode()


def listening():
    with socket.socket() as probe:
        return probe.connect_ex(('127.0.0.1', PORT)) == 0


def connection(now):
    """Starts the computer connection again when the computer has restarted."""
    if listening():
        return
    helper = os.path.join(FOLDER, 'unix.py')
    urllib.request.urlretrieve(now['site'] + '/connect/unix.py', helper)
    os.environ['XROGA_KEY'] = now['key']
    start([sys.executable, helper])
    del os.environ['XROGA_KEY']
    for _ in range(60):
        if listening():
            return
        time.sleep(0.5)


def run():
    busy_until, wait = 0.0, 8
    while True:
        now = config()
        if not now:
            return
        try:
            asked = json.loads(send(now['server'] + '/api/computer/agent/poll', now['token'], '{}'))
            wait = 8
            job = asked.get('job')
            if job:
                print(time.strftime('%H:%M:%S'), job['tool'], flush=True)
                try:
                    connection(now)
                    step = json.dumps({'tool': job['tool'], 'args': job['args'], 'approved': bool(job['approved'])})
                    result = json.loads(send('http://127.0.0.1:%d/tool' % PORT, now['key'], step, now['site'], 900))
                except Exception as error:  # the person is told whatever went wrong
                    result = {'ok': False, 'error': 'This computer could not do it: %s' % error}
                body = json.dumps({'id': job['id'], 'result': result})
                for attempt in range(1, 5):
                    try:
                        send(now['server'] + '/api/computer/agent/result', now['token'], body, seconds=120)
                        break
                    except OSError:
                        time.sleep(2 * attempt)
                busy_until = time.time() + 180
                continue
        except urllib.error.HTTPError as error:
            if error.code == 401:
                remove()
                return
            wait = min(60, wait * 2)
        except (OSError, ValueError):
            wait = min(60, wait * 2)
        time.sleep(1 if time.time() < busy_until else wait + random.random() * 1.5)


def remove():
    crontab('')
    if os.path.exists(CONFIG):
        os.remove(CONFIG)
    print('Internet access to this computer is off.')


if __name__ == '__main__':
    if '--remove' in sys.argv:
        remove()
    elif '--install' in sys.argv:
        if not config():
            sys.exit('Ask Xroga to add this computer first.')
        os.chmod(CONFIG, 0o600)
        crontab('@reboot "%s" "%s" %s' % (sys.executable, os.path.abspath(__file__), MARK))
        start([sys.executable, os.path.abspath(__file__)])
        print('STARTED. This computer can now be reached from your Xroga account.')
    else:
        # One at a time: a second copy would take steps from the first.
        lock = socket.socket()
        try:
            lock.bind(('127.0.0.1', PORT + 1))
        except OSError:
            sys.exit('Xroga internet access is already running.')
        run()
