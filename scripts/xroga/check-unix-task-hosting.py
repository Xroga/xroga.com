"""Drives the real unix.py task routes on Linux, with a stand-in for node (the runner itself is tested elsewhere)."""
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
key, port = 'k' * 40, '47611'
fake = os.path.join(home, 'fake-node')
with open(fake, 'w') as f:
    f.write('#!/usr/bin/env python3\nimport json,sys,os,time\nkeys=json.load(sys.stdin)\nfile=os.path.join(sys.argv[2],"job.json")\n'
            'job=json.load(open(file))\njob["state"]="done"\njob["sawKeys"]=bool(keys["token"] and keys["key"])\njson.dump(job,open(file,"w"))\ntime.sleep(30)\n')
os.chmod(fake, 0o755)
helper = subprocess.Popen([sys.executable, helper_file], stdout=subprocess.DEVNULL, env=dict(os.environ, HOME=home, XROGA_KEY=key, XROGA_PORT=port, XROGA_ORIGIN=origin, XROGA_NODE=fake))


def call(path, body):
    request = urllib.request.Request('http://127.0.0.1:%s%s' % (port, path), json.dumps(body).encode(),
                                     {'authorization': 'Bearer ' + key, 'origin': origin, 'content-type': 'application/json'})
    with urllib.request.urlopen(request, timeout=30) as got:
        return json.load(got)


try:
    for _ in range(100):
        try:
            prepared = call('/task', {'op': 'prepare'})
            break
        except OSError:
            time.sleep(0.2)
    assert prepared['result']['ready'], prepared
    run = 'run-12345678'
    assert call('/task', {'op': 'put', 'runId': run, 'job': json.dumps({'runId': run, 'state': 'running'})})['ok']
    runner = os.path.join(home, '.xroga', 'tasks', 'taskrunner.mjs')
    with open(runner, 'w') as swapped:
        swapped.write('// something else')
    assert not call('/task', {'op': 'start', 'runId': run, 'token': 'SIGN-IN'})['result']['started'], 'a swapped runner was started'
    call('/task', {'op': 'prepare'})
    assert call('/task', {'op': 'start', 'runId': run, 'token': 'SIGN-IN'})['result']['started']
    file = os.path.join(home, '.xroga', 'tasks', run, 'job.json')
    for _ in range(50):
        time.sleep(0.2)
        if '"done"' in open(file).read():
            break
    number = int(open(os.path.join(os.path.dirname(file), 'pid')).read())
    assert 'SIGN-IN' not in open(file).read()
    job = json.loads(call('/task', {'op': 'take', 'runId': run})['result']['job'])
    assert job['state'] == 'done' and job['sawKeys'], job
    assert not os.path.exists('/proc/%d/cmdline' % number) or not open('/proc/%d/cmdline' % number).read(), 'the runner is still running'
    assert not os.path.exists(os.path.dirname(file))
    assert not call('/task', {'op': 'put', 'runId': '../../x', 'job': '{}'})['ok']
    print('PASS')
finally:
    helper.kill()
    shutil.rmtree(home, ignore_errors=True)
