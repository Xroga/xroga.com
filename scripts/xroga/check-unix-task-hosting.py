"""Drives the real unix.py task routes on Linux, with a stand-in for node (the runner itself is tested elsewhere).
    python3 -I scripts/xroga/check-unix-task-hosting.py "$PWD/frontend/public/connect/unix.py"
"""
import json, os, shutil, subprocess, sys, tempfile, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Site(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'// the runner')

    def log_message(self, *_):
        pass


site = ThreadingHTTPServer(('127.0.0.1', 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:%d' % site.server_address[1]
helper_file = sys.argv[1]
home = tempfile.mkdtemp()
key, port, task_key = 'k' * 40, '47611', 'xrt_' + 't' * 43
tasks = os.path.join(home, '.xroga', 'tasks')
fake = os.path.join(home, 'fake-node')
with open(fake, 'w') as f:
    f.write('#!/usr/bin/env python3\nimport json,sys,os,time\nkeys=json.load(sys.stdin)\nfile=os.path.join(sys.argv[2],"job.json")\n'
            'job=json.load(open(file))\njob["state"]="done"\njob["sawKeys"]=keys["token"].startswith("xrt_") and bool(keys["key"])\n'
            'open(file,"w").write(json.dumps(job,separators=(",",":")))\ntime.sleep(30)\n')
os.chmod(fake, 0o755)
environment = dict(os.environ, HOME=home, XROGA_KEY=key, XROGA_PORT=port, XROGA_ORIGIN=origin, XROGA_NODE=fake, XROGA_TASK_LEASE='2')


def call(path, body):
    request = urllib.request.Request('http://127.0.0.1:%s%s' % (port, path), json.dumps(body).encode(),
                                     {'authorization': 'Bearer ' + key, 'origin': origin, 'content-type': 'application/json'})
    with urllib.request.urlopen(request, timeout=30) as got:
        return json.load(got)


def start():
    process = subprocess.Popen([sys.executable, helper_file], stdout=subprocess.DEVNULL, env=environment)
    for _ in range(100):
        try:
            call('/task', {'op': 'alive', 'runId': 'run-nothing-1'})
            return process
        except OSError:
            time.sleep(0.2)
    raise SystemExit('the connection did not start')


def put(run):
    assert call('/task', {'op': 'put', 'runId': run, 'job': json.dumps({'runId': run, 'state': 'running'}, separators=(',', ':'))})['result']['kept']


def done(run):
    file = os.path.join(tasks, run, 'job.json')
    for _ in range(100):
        time.sleep(0.2)
        with open(file) as kept:
            if '"done"' in kept.read():
                return file
    raise AssertionError('not carried on')


helper = start()
try:
    prepared = call('/task', {'op': 'prepare'})['result']
    assert prepared == {'ready': True, 'key': False}, prepared
    assert call('/task', {'op': 'key', 'token': task_key})['ok']
    assert os.stat(os.path.join(tasks, 'key')).st_mode & 0o777 == 0o600
    refused = call('/tool', {'tool': 'read', 'args': {'path': os.path.join(tasks, 'key')}})
    assert not refused['ok'] or task_key not in json.dumps(refused), refused

    # The page says nothing: taken over, and its late actions are refused.
    put('run-11111111')
    file = done('run-11111111')
    assert task_key not in open(file).read()
    assert not call('/tool', {'tool': 'list', 'args': {'path': home}, 'task': 'run-11111111'})['ok']
    assert call('/task', {'op': 'alive', 'runId': 'run-11111111'})['result']['taken']
    number = int(open(os.path.join(os.path.dirname(file), 'pid')).read())
    job = json.loads(call('/task', {'op': 'take', 'runId': 'run-11111111'})['result']['job'])
    assert job['state'] == 'done' and job['sawKeys'], job
    assert not os.path.exists('/proc/%d/cmdline' % number) or not open('/proc/%d/cmdline' % number).read(), 'the runner is still running'
    assert not os.path.exists(os.path.dirname(file))

    # A swapped runner is never given the key.
    put('run-22222222')
    with open(os.path.join(tasks, 'taskrunner.mjs'), 'w') as swapped:
        swapped.write('// something else')
    assert not call('/task', {'op': 'start', 'runId': 'run-22222222'})['result']['started']

    # The connection restarts: the task is picked up again.
    helper.kill()
    helper.wait()
    helper = start()
    done('run-22222222')

    assert not call('/task', {'op': 'put', 'runId': '../../x', 'job': '{}'})['ok']
    call('/disconnect', {})
    assert not os.path.exists(os.path.join(tasks, 'key')), 'disconnecting forgets the key'
    print('PASS')
finally:
    helper.kill()
    shutil.rmtree(home, ignore_errors=True)
