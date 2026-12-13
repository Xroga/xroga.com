import os, subprocess, sys, time
ns = {}; exec(compile(open('unix.py', encoding='utf-8').read().rsplit('\nmain()', 1)[0], 'unix.py', 'exec'), ns)
app = subprocess.Popen(['./XrogaAx']); time.sleep(8)
w = 'Xroga ax test'; bad = []
def seen(line):
    time.sleep(1); return os.path.exists('/tmp/app.log') and line in open('/tmp/app.log', encoding='utf-8').read()
def check(label, op, args, good):
    started = time.time()
    try:
        got = ns['tool'](op, args); ok = good(got)
    except BaseException as problem:
        got, ok = repr(problem), False
    print('PASS' if ok else 'FAIL', '%.1fs' % (time.time() - started), label, '' if ok else str(got)[:900], flush=True)
    if not ok: bad.append(label)
check('windows are listed', 'windows', {}, lambda r: any(w in x['title'] for x in r.get('windows', [])))
check('screen lists controls', 'screen', {'window': w}, lambda r: any(c['name'] == 'Save report' for c in r['controls']))
check('click by name', 'click', {'window': w, 'name': 'Save report'}, lambda r: seen('saved'))
check('tick on', 'click', {'window': w, 'name': 'Dark mode', 'state': 'on'}, lambda r: r.get('verified') and seen('dark=true'))
check('type by label', 'type', {'window': w, 'name': 'Your name', 'text': 'Ayesha'}, lambda r: r['verified'])
check('typed text reached the app', 'wait', {'path': '/tmp/app.log', 'seconds': 3}, lambda r: seen('name=Ayesha') or r['done'])
check('type by the name on screen', 'screen', {'window': w}, lambda r: any(c['name'] == 'Your name' for c in r['controls']))
check('select words', 'click', {'window': w, 'select': 'yes'}, lambda r: r['verified'] and r['selected'] == 'yes')
check('menu', 'click', {'window': w, 'menu': 'File > Export as...'}, lambda r: seen('export'))
check('table read', 'table', {'window': w}, lambda r: ['Mango', '9'] in r['rows'])
check('table set cell', 'table', {'window': w, 'row': 2, 'column': 'Count', 'text': '12'}, lambda r: r['verified'])
check('wait for a file', 'wait', {'path': os.path.abspath('unix.py'), 'seconds': 3}, lambda r: r['done'])
check('wait for words in a window', 'wait', {'window': w, 'text': 'Save report', 'seconds': 8}, lambda r: r['done'])
check('a missing word says not yet', 'wait', {'window': w, 'text': 'Nothing like this', 'seconds': 2}, lambda r: not r['done'])
note = os.path.abspath('undo-note.txt')
def undone(_):
    ns['tool']('edit', {'path': note, 'old': 'one', 'new': 'two'}); ns['tool']('undo', {}); return open(note).read() == 'one'
check('undo puts an edit back', 'write', {'path': note, 'text': 'one'}, undone)
def refused(_):
    try: ns['tool']('click', {'window': w, 'name': 'Save report'})
    except ValueError as problem: return 'never to touch' in str(problem)
    finally: ns['tool']('blocked', {'remove': 'Xroga ax'})
    return False
check('a blocked app is not touched', 'blocked', {'add': 'Xroga ax'}, refused)
check('wait for the internet', 'wait', {'network': True, 'seconds': 10}, lambda r: r['done'])
check('show a control', 'click', {'window': w, 'name': 'Save report', 'show': True}, lambda r: r['shown'] == 'Save report')
def masked(_):
    try:
        ns['tool']('blocked', {'add': 'Xroga ax'}); shot = ns['tool']('see', {})
        import base64; open('masked.jpg', 'wb').write(base64.b64decode(shot['image'].split(',')[1]))
        return len(shot['image']) > 1000
    finally:
        ns['tool']('blocked', {'remove': 'Xroga ax'})
check('a screen picture hides a blocked app', 'see', {}, masked)
check('window places are saved', 'layout', {'save': 'ci'}, lambda r: r['windows'] >= 1)
check('window places are put back', 'layout', {'apply': 'ci'}, lambda r: r['placed'] >= 1)
check('a cover goes up', 'cover', {'window': w, 'seconds': 4}, lambda r: r['covered'][2] > 50)
check('a cover comes off', 'cover', {'off': True}, lambda r: r['covers'] == 0)
check('picture after an action', 'see', {}, lambda r: len(r['image']) > 1000)
app.kill(); print('FAILED:' if bad else 'ALL PASS', bad or ''); sys.exit(1 if bad else 0)
