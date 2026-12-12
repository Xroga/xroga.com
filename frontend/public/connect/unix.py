# Xroga computer connection for Mac and Linux (RFC-002).
# Runs only while this Terminal window is open. It listens on this computer only (127.0.0.1), answers only the
# Xroga website that holds the pairing key, and enforces the permission mode itself. Nothing is installed.
# Same protocol and rules as connect/windows.ps1. Uses only Python's standard library.
import hashlib, hmac, json, os, platform, re, shutil, signal, subprocess, sys, tempfile, time, zipfile
import fnmatch, shlex, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.etree import ElementTree

KEY = os.environ.pop('XROGA_KEY', '')   # Commands started later must not be able to read the pairing key.
PORT = int(os.environ.get('XROGA_PORT') or 47820)
ORIGINS = [os.environ['XROGA_ORIGIN']] if os.environ.get('XROGA_ORIGIN') else ['https://xroga.com', 'https://www.xroga.com']
HOME = os.path.realpath(os.path.expanduser('~'))
MAC = sys.platform == 'darwin'
STATE = {'mode': 'ask', 'jobs': {}, 'next': 0, 'stop': False}
WORK = ''
ONE_AT_A_TIME = threading.Lock()   # silent spare connections must not block, but tools run one by one

# Credential stores are never read or changed by the file tools, in any mode.
SECRET_PATHS = re.compile(
    r'(?i)/(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.password-store|keychains|keyrings|gcloud)(/|$)'
    r'|/\.mozilla/firefox(/|$)|/Firefox/Profiles(/|$)|/(Google/Chrome|google-chrome|chromium|BraveSoftware|Microsoft Edge|microsoft-edge)(/|$)'
    r'|/\.config/xroga(/|$)|/(id_rsa|id_ed25519|\.git-credentials|\.npmrc|\.netrc)$|\.(pem|pfx|p12|kdbx)$|^/etc/(shadow|gshadow|sudoers)')
SECRET_LINE = re.compile(r'(?im)^(\s*(?:export\s+)?[\w.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|CONNECTION_STRING)[\w.-]*\s*[=:]\s*)\S.*$')


def hide(text):
    return SECRET_LINE.sub(r'\1[hidden]', text)


def keep_previous(path):
    """The version of a file before a change, kept so it can be put back. The newest 200 are held."""
    try:
        if not os.path.isfile(path) or os.path.getsize(path) > 25 * 1024 * 1024:
            return None
        folder = os.path.join(HOME, '.xroga', 'before')
        os.makedirs(folder, mode=0o700, exist_ok=True)
        copy = os.path.join(folder, '%d-%s' % (time.time_ns(), os.path.basename(path)))
        shutil.copy2(path, copy)
        for name in sorted(os.listdir(folder), reverse=True)[200:]:
            os.remove(os.path.join(folder, name))
        return copy
    except OSError:
        return None


def safe(path):
    if not path:
        raise ValueError('A path is needed.')
    path = os.path.expandvars(os.path.expanduser(str(path)))
    if not os.path.isabs(path):
        path = os.path.join(HOME, path)
    full = os.path.normpath(path)
    # Where it really leads is checked too, so a link cannot hide where it ends.
    if SECRET_PATHS.search(full) or SECRET_PATHS.search(os.path.realpath(full)):
        raise ValueError('This location holds passwords or keys, so Xroga does not open it.')
    return full


def assert_removable(path):
    target = os.path.normpath(path)
    keep = [HOME] + [os.path.join(HOME, n) for n in ('Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'Movies', 'Music', 'Library', '.config')]
    system = ('/bin', '/sbin', '/usr', '/etc', '/var', '/boot', '/lib', '/lib64', '/System', '/Library', '/Applications', '/private')
    holds_one = any(k == target or k.startswith(target.rstrip('/') + '/') for k in keep)
    in_system = any(target == s or target.startswith(s + '/') for s in system)
    # Temporary folders live under /var on a Mac.
    if in_system and not target.startswith(os.path.realpath(tempfile.gettempdir()) + '/'):
        raise ValueError('Removing or moving system folders is refused.')
    if target == '/' or holds_one:
        raise ValueError('Removing or moving this whole folder is refused. Name the files or folders inside it.')


READ_ONLY = re.compile(r'\A[ \t]*(whoami|hostname|pwd|date|ps|df|uptime|node --version|npm --version|python3 --version)[ \t]*\Z')


# Places whose files later run by themselves. Outside "full" a change there is always asked about.
AUTOSTART = re.compile(r'/(\.bashrc|\.bash_profile|\.bash_login|\.profile|\.zshrc|\.zprofile|\.zshenv|\.zlogin|\.gitconfig)$|/(LaunchAgents|LaunchDaemons|\.config/autostart|\.config/systemd|\.config/fish|\.git/hooks)(/|$)')


def autostart(path):
    if not path:
        return False
    full = os.path.normpath(os.path.expandvars(os.path.expanduser(str(path))))
    if not os.path.isabs(full):
        full = os.path.join(HOME, full)
    return bool(AUTOSTART.search(full.replace(os.sep, '/')) or AUTOSTART.search(os.path.realpath(full).replace(os.sep, '/')))


def needs_approval(op, a):
    mode = STATE['mode']
    if mode == 'full':
        return False
    if op in ('write', 'edit', 'move', 'copy', 'unzip') and autostart(a.get('path') if op in ('write', 'edit') else a.get('to')):
        return True
    if op in ('write', 'edit', 'mkdir', 'move', 'copy', 'zip', 'unzip'):
        return mode == 'ask'
    if op in ('delete', 'kill', 'open', 'endprocess', 'clipboard', 'input', 'see', 'click', 'type', 'keys', 'mouse'):
        return True
    if op == 'run':
        return mode == 'ask' or a.get('admin') is True or not READ_ONLY.match(str(a.get('command', '')))
    return False


def elevated(command, cwd):
    """The system's own password window asks the person; the password never reaches Xroga."""
    script = 'cd %s && %s' % (shlex.quote(cwd), command)
    if MAC:
        return ['osascript', '-e', 'do shell script %s with administrator privileges' % json.dumps(script, ensure_ascii=False)]
    if shutil.which('pkexec'):
        return ['pkexec', 'bash', '-c', script]
    raise ValueError('This computer has no window for giving administrator permission (pkexec is missing), so this step was not run.')


def entry(path):
    info = os.lstat(path)
    folder = os.path.isdir(path)
    return {'path': path, 'folder': folder, 'bytes': None if folder else info.st_size,
            'changed': time.strftime('%Y-%m-%d %H:%M', time.localtime(info.st_mtime))}


def walk(root, limit, state=None):
    """The person's own folders first; hidden and program-data folders after them. state['cut'] says whether the walk
    ended before everything was seen."""
    seen, until = 0, time.time() + 120
    for folder, folders, files in os.walk(root, onerror=lambda e: None):
        names = folders + files
        folders[:] = [n for n in folders if n not in ('node_modules', '.git', '.Trash', 'proc', 'sys', 'dev')
                      and not SECRET_PATHS.search(os.path.join(folder, n))]
        folders.sort(key=lambda n: n.startswith('.') or (MAC and n == 'Library'))
        for name in names:
            path = os.path.join(folder, name)
            if SECRET_PATHS.search(path) or SECRET_PATHS.search(os.path.realpath(path)):
                continue
            seen += 1
            yield path
        if seen >= limit or time.time() > until:
            if state is not None:
                state['cut'] = True
            return


def plain_files(root, limit):
    for path in walk(root, limit):
        if os.path.isfile(path) and not os.path.islink(path):
            yield path


def read_job(job):
    text = b''
    for name in (job['out'], job['err']):
        with open(name, 'rb') as stream:
            stream.seek(max(0, os.path.getsize(name) - 40000))
            text += stream.read()
    code = job['process'].poll()
    return {'id': job['id'], 'running': code is None, 'exitCode': code, 'output': hide(text.decode('utf-8', 'replace'))}


def wait_job(job, milliseconds):
    try:
        job['process'].wait(max(0, min(25000, int(milliseconds))) / 1000)
    except subprocess.TimeoutExpired:
        pass


def stop_tree(job):
    if job['process'].poll() is None:
        try:
            os.killpg(job['process'].pid, signal.SIGKILL)
        except OSError:
            pass
        job['process'].wait()


def job_of(a):
    job = STATE['jobs'].get(int(a.get('id', 0)))
    if not job:
        raise ValueError('No such command.')
    return job


def to_trash(path):
    trash = os.path.join(HOME, '.Trash') if MAC else os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.join(HOME, '.local/share'), 'Trash')
    files = trash if MAC else os.path.join(trash, 'files')
    os.makedirs(files, exist_ok=True)
    name, number = os.path.basename(path), 1
    while os.path.lexists(os.path.join(files, name)):
        number += 1
        name = '%s %d' % (os.path.basename(path), number)
    if not MAC:
        os.makedirs(os.path.join(trash, 'info'), exist_ok=True)
        from urllib.parse import quote
        with open(os.path.join(trash, 'info', name + '.trashinfo'), 'w') as note:
            note.write('[Trash Info]\nPath=%s\nDeletionDate=%s\n' % (quote(path), time.strftime('%Y-%m-%dT%H:%M:%S')))
    shutil.move(path, os.path.join(files, name))


def document_text(path):
    wanted = {'.docx': r'^word/(document|footnotes)\.xml$', '.pptx': r'^ppt/slides/slide\d+\.xml$',
              '.xlsx': r'^xl/(sharedStrings|worksheets/sheet\d+)\.xml$'}.get(os.path.splitext(path)[1].lower())
    if not wanted:
        raise ValueError('This reads .docx, .xlsx and .pptx files. Use read for text files.')
    xml = {}
    with zipfile.ZipFile(path) as archive:
        for item in archive.infolist():
            if re.match(wanted, item.filename) and item.file_size < 50 * 1024 * 1024:
                data = archive.read(item)
                if b'<!DOCTYPE' in data or b'<!ENTITY' in data:   # Office files have neither; both can be abused
                    raise ValueError('This document is not a normal Office file.')
                xml[item.filename] = ElementTree.fromstring(data)
    local = lambda node: node.tag.rsplit('}', 1)[-1]
    find = lambda node, name: [n for n in node.iter() if local(n) == name]
    text_of = lambda node: ''.join(node.itertext())
    shared = [text_of(n) for n in find(xml['xl/sharedStrings.xml'], 'si')] if 'xl/sharedStrings.xml' in xml else []
    out = []
    for name in sorted((n for n in xml if n != 'xl/sharedStrings.xml'), key=lambda n: int('0' + re.sub(r'\D', '', n))):
        out.append('[%s]' % name)
        if name.startswith('xl/'):
            for row in find(xml[name], 'row'):
                cells = []
                for cell in find(row, 'c'):
                    values = find(cell, 'v')
                    value = values[0].text if values else text_of(cell)
                    if values and cell.get('t') == 's':
                        value = shared[int(value)]
                    cells.append('%s=%s' % (cell.get('r'), value))
                out.append(' | '.join(cells))
        else:
            out += [''.join(t.text or '' for t in find(p, 't')) for p in find(xml[name], 'p')]
    return '\n'.join(out)


def clipboard(text):
    ways = [(['pbcopy'], ['pbpaste'])] if MAC else [(['wl-copy'], ['wl-paste', '-n']), (['xclip', '-selection', 'clipboard'], ['xclip', '-selection', 'clipboard', '-o'])]
    for put, get in ways:
        if shutil.which(put[0]):
            if text is not None:
                subprocess.run(put, input=text.encode(), check=True, timeout=10)
                return {'copied': len(text)}
            got = subprocess.run(get, capture_output=True, timeout=10).stdout.decode('utf-8', 'replace')
            return {'text': hide(got[:60000])}
    raise ValueError('This computer has no clipboard tool installed.')


def processes():
    out = subprocess.run(['ps', '-axo', 'pid=,rss=,comm='], capture_output=True, text=True, timeout=20).stdout
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3:
            yield {'id': int(parts[0]), 'memoryMB': int(parts[1]) // 1024, 'name': os.path.basename(parts[2]), 'window': ''}


def sh(command, seconds=20):
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=seconds, stdin=subprocess.DEVNULL)
        return (done.stdout or '').strip()
    except Exception:
        return ''


def hardware():
    cpu, cores, ram, gpus = '', os.cpu_count() or 0, 0, []
    if MAC:
        cpu = sh(['sysctl', '-n', 'machdep.cpu.brand_string']) or platform.processor()
        try: ram = round(int(sh(['sysctl', '-n', 'hw.memsize']) or 0) / 2**30)
        except ValueError: ram = 0
        gpus = [line.split(':', 1)[1].strip() for line in sh(['system_profiler', 'SPDisplaysDataType'], 30).splitlines() if 'Chipset Model' in line]
    else:
        for line in open('/proc/cpuinfo', errors='replace') if os.path.exists('/proc/cpuinfo') else []:
            if line.startswith('model name'):
                cpu = line.split(':', 1)[1].strip(); break
        try:
            for line in open('/proc/meminfo'):
                if line.startswith('MemTotal'): ram = round(int(line.split()[1]) / 2**20); break
        except OSError: ram = 0
        gpus = [line.split(': ', 1)[-1] for line in sh(['lspci'], 10).splitlines() if re.search('VGA|3D|Display', line)] if shutil.which('lspci') else []
    return {'cpu': cpu or platform.processor() or platform.machine(), 'cores': cores, 'ramGB': ram, 'gpus': gpus}


def displays():
    if MAC:
        return {'text': sh(['system_profiler', 'SPDisplaysDataType'], 30)[:4000]}
    if shutil.which('xrandr'):
        return {'text': sh(['xrandr', '--query'])[:4000]}
    return {'text': 'No display tool found (xrandr is missing); the screens cannot be listed here.'}


def selfcheck():
    out = []
    def add(name, ok, detail='', fix=''):
        out.append({'name': name, 'ok': bool(ok), 'detail': detail, 'fix': fix})
    add('Python', sys.version_info >= (3, 6), platform.python_version(), 'Install Python 3.6 or newer')
    add('System', True, '%s %s, %s, language %s' % ('macOS' if MAC else 'Linux', platform.release(), platform.machine(), os.environ.get('LANG', 'unknown')))
    add('Administrator', os.geteuid() == 0 if hasattr(os, 'geteuid') else False, 'root' if hasattr(os, 'geteuid') and os.geteuid() == 0 else 'normal user; sudo asks the person for a password and Xroga never types it')
    try:
        import socket
        socket.create_connection(('1.1.1.1', 53), 3).close(); net = True
    except OSError:
        net = False
    add('Internet', net, 'connection to 1.1.1.1', 'Check the network connection')
    if MAC:
        add('Screenshots', bool(shutil.which('screencapture')), 'screencapture', 'Allow Terminal under System Settings > Privacy & Security > Screen Recording')
        add('Packages (brew)', bool(shutil.which('brew')), 'Homebrew', 'Optional: install Homebrew from brew.sh')
        add('Built-in protection', os.path.exists('/Library/Apple/System/Library/CoreServices/XProtect.bundle') or os.path.exists('/System/Library/CoreServices/XProtect.bundle'), 'XProtect', '')
    else:
        shot = [t for t in ('gnome-screenshot', 'scrot', 'import', 'grim', 'spectacle') if shutil.which(t)]
        add('Screenshots', bool(shot), ', '.join(shot) or 'none found', 'Install scrot or gnome-screenshot (and xdotool to click and type)')
        add('Click and type (xdotool)', bool(shutil.which('xdotool')), 'xdotool', 'Install xdotool (works on X11)')
        pm = [t for t in ('apt', 'dnf', 'pacman', 'zypper', 'apk') if shutil.which(t)]
        add('Package manager', bool(pm), ', '.join(pm) or 'none found')
        av = [t for t in ('clamscan', 'rkhunter', 'chkrootkit') if shutil.which(t)]
        add('Malware scanners', bool(av), ', '.join(av) or 'none installed', 'Optional: install ClamAV')
    free = shutil.disk_usage(HOME).free / 2**30
    add('Free space', free > 2, '%.1f GB free' % free, 'Free up space')
    problems = [c for c in out if not c['ok'] and c['fix']]
    return {'checks': out, 'problems': len(problems), 'summary': '%d thing(s) to fix before everything works' % len(problems) if problems else 'everything the helper needs is present'}


def picture():
    import base64
    path = os.path.join(tempfile.mkdtemp(prefix='xroga-see-'), 'screen.jpg')
    try:
        if MAC:
            sh(['screencapture', '-x', '-t', 'jpg', path], 15)
            if os.path.exists(path): sh(['sips', '-Z', '1600', path], 15)
        else:
            for line in (['gnome-screenshot', '-f', path], ['scrot', '-q', '80', path], ['import', '-window', 'root', path], ['grim', '-t', 'jpeg', path], ['spectacle', '-b', '-n', '-o', path]):
                if shutil.which(line[0]):
                    sh(line, 15)
                    if os.path.exists(path): break
        if not os.path.exists(path) or os.path.getsize(path) < 500:
            raise ValueError('No picture could be taken. ' + ('Allow Terminal under Screen Recording in System Settings.' if MAC else 'Install scrot or gnome-screenshot.'))
        data = open(path, 'rb').read()
        if len(data) > 2_000_000:
            raise ValueError('The picture is too large to send.')
        return {'image': 'data:image/jpeg;base64,' + base64.b64encode(data).decode(), 'note': 'Screen picture. Give mouse x,y as pixels of this picture.'}
    finally:
        shutil.rmtree(os.path.dirname(path), ignore_errors=True)


def app_windows():
    if MAC:
        text = sh(['osascript', '-e', 'tell application "System Events" to get name of every process whose background only is false'])
        return {'apps': [n.strip() for n in text.split(',') if n.strip()]}
    if shutil.which('wmctrl'):
        return {'windows': sh(['wmctrl', '-l']).splitlines()[:100]}
    return {'windows': [], 'note': 'wmctrl is not installed, so open windows cannot be listed. Install wmctrl.'}


def drive_input(op, a):
    if MAC:
        if op == 'type' and a.get('text'):
            sh(['osascript', '-e', 'tell application "System Events" to keystroke ' + json.dumps(str(a['text']))]); return {'typed': len(str(a['text']))}
        if op in ('click', 'mouse') and shutil.which('cliclick'):
            x, y = int(a.get('x', a.get('mouse', [0, 0])[0])), int(a.get('y', a.get('mouse', [0, 0])[-1]))
            sh(['cliclick', 'c:%d,%d' % (x, y)]); return {'clicked': [x, y]}
        raise ValueError('Clicking needs cliclick (brew install cliclick) and the Accessibility permission for Terminal.')
    if not shutil.which('xdotool'):
        raise ValueError('Clicking and typing need xdotool (works on X11). Install it, or use files and commands.')
    if op == 'type' and a.get('text'):
        sh(['xdotool', 'type', '--delay', '5', str(a['text'])]); return {'typed': len(str(a['text']))}
    if op == 'keys' and a.get('keys'):
        sh(['xdotool', 'key', str(a['keys'])]); return {'pressed': str(a['keys'])}
    if op in ('click', 'mouse'):
        point = a.get('mouse') or [a.get('x', 0), a.get('y', 0)]
        sh(['xdotool', 'mousemove', str(int(point[0])), str(int(point[1])), 'click', '1']); return {'clicked': point}
    raise ValueError('Say what to do: text to type, keys to press, or x,y to click.')


def tool(op, a):
    if op == 'info':
        disk = shutil.disk_usage(HOME)
        names = {'desktop': 'Desktop', 'documents': 'Documents', 'pictures': 'Pictures', 'videos': 'Movies' if MAC else 'Videos', 'downloads': 'Downloads'}
        return {'system': 'macOS' if MAC else 'Linux', 'version': platform.release(), 'user': os.environ.get('USER', ''), 'home': HOME,
                'mode': STATE['mode'], 'shell': 'bash', 'drives': [{'name': '/', 'freeBytes': disk.free, 'totalBytes': disk.total}],
                'folders': {k: os.path.join(HOME, v) for k, v in names.items()},
                'hardware': hardware(), 'note': 'Screen picture, window list, click and type work when the system tools named by selfcheck are present; recording is not available here.'}
    if op == 'selfcheck':
        return selfcheck()
    if op == 'displays':
        return displays()
    if op == 'see':
        return picture()
    if op == 'windows':
        return app_windows()
    if op in ('click', 'type', 'keys', 'mouse'):
        return drive_input(op, a)
    if op == 'list':
        path = safe(a.get('path'))
        names = sorted(os.listdir(path))
        start = int(a.get('from') or 0)
        return {'path': path, 'total': len(names), 'from': start, 'entries': [entry(os.path.join(path, n)) for n in names[start:start + 500]]}
    if op == 'read':
        path = safe(a.get('path'))
        start = int(a.get('from') or 0)
        with open(path, encoding='utf-8-sig', errors='replace', newline='') as stream:
            skipped = 0
            while skipped < start:
                piece = stream.read(min(60000, start - skipped))
                if not piece:
                    break
                skipped += len(piece)
            text = stream.read(60000)
            return {'path': path, 'bytes': os.path.getsize(path), 'from': skipped, 'more': bool(stream.read(1)), 'text': hide(text)}
    if op == 'search':
        root = safe(a.get('path'))
        name, needle, found = str(a.get('name') or '*'), str(a.get('text') or ''), []
        state = {}
        for path in walk(root, 2000000, state):
            if not fnmatch.fnmatch(os.path.basename(path).lower(), name.lower()):
                continue
            if needle:
                if not os.path.isfile(path) or os.path.getsize(path) > 200 * 1024 * 1024:
                    continue
                try:
                    with open(path, encoding='utf-8', errors='ignore') as stream:
                        line = next((i for i, text in enumerate(stream, 1) if needle.lower() in text.lower()), 0)
                except OSError:
                    continue
                if not line:
                    continue
                found.append(dict(entry(path), line=line))
            else:
                found.append(entry(path))
            if len(found) >= 200:
                break
        answer = {'path': root, 'matches': found, 'complete': not (state.get('cut') or len(found) >= 200)}
        if state.get('cut'):
            answer['note'] = 'The search ran out of time before looking everywhere. Not finding something is not proof it is not there: search a narrower folder.'
        return answer
    if op == 'largest':
        root = safe(a.get('path'))
        files = [(os.path.getsize(p), p) for p in plain_files(root, 300000)]
        return {'path': root, 'files': len(files), 'bytes': sum(s for s, _ in files), 'largest': [entry(p) for _, p in sorted(files, reverse=True)[:40]]}
    if op == 'duplicates':
        root = safe(a.get('path'))
        sizes = {}
        for path in plain_files(root, 100000):
            size = os.path.getsize(path)
            if size:
                sizes.setdefault(size, []).append(path)
        same, until = [], time.time() + 120
        for size in sorted((s for s in sizes if len(sizes[s]) > 1), reverse=True):
            if time.time() > until or len(same) >= 50:
                break
            hashes = {}
            for path in sizes[size]:
                try:
                    digest = hashlib.sha256()
                    with open(path, 'rb') as stream:
                        for block in iter(lambda: stream.read(1 << 20), b''):
                            digest.update(block)
                    hashes.setdefault(digest.hexdigest(), []).append(path)
                except OSError:
                    pass
            same += [{'bytes': size, 'paths': p} for p in hashes.values() if len(p) > 1]
        return {'path': root, 'groups': same}
    if op == 'write':
        path = safe(a.get('path'))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        previous = None if a.get('append') is True else keep_previous(path)
        if a.get('base64'):
            import base64
            with open(path, 'ab' if a.get('append') is True else 'wb') as stream:
                stream.write(base64.b64decode(str(a['base64'])))
        else:
            with open(path, 'w', encoding='utf-8', newline='') as stream:
                stream.write(str(a.get('text') or ''))
        return {'path': path, 'bytes': os.path.getsize(path), **({'previous': previous} if previous else {})}
    if op == 'edit':
        path = safe(a.get('path'))
        with open(path, encoding='utf-8', newline='') as stream:
            text = stream.read()
        old, new = str(a.get('old') or ''), str(a.get('new') or '')
        if '\r\n' in text:
            old, new = (s.replace('\r\n', '\n').replace('\n', '\r\n') for s in (old, new))
        if not old:
            raise ValueError('The text to replace is empty.')
        if text.count(old) != 1:
            raise ValueError('The text to replace was found %d times; it must be found exactly once.' % text.count(old))
        previous = keep_previous(path)
        with open(path, 'w', encoding='utf-8', newline='') as stream:
            stream.write(text.replace(old, new))
        return {'path': path, 'previous': previous}
    if op == 'mkdir':
        path = safe(a.get('path'))
        os.makedirs(path, exist_ok=True)
        return {'path': path}
    if op in ('move', 'copy', 'zip', 'unzip'):
        source, to = safe(a.get('path')), safe(a.get('to'))
        if os.path.lexists(to):
            raise ValueError('Something already exists at the new place; nothing was overwritten.')
        if os.path.isdir(source) and (to + '/').startswith(source.rstrip('/') + '/'):
            raise ValueError('Choose a place outside the folder itself.')
        if op == 'move':
            assert_removable(source)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        if op == 'move':
            shutil.move(source, to)
            return {'path': source, 'to': to}
        if op == 'copy':
            (shutil.copytree(source, to, symlinks=True) if os.path.isdir(source) else shutil.copy2(source, to))
            return {'path': source, 'to': to}
        if op == 'zip':
            with zipfile.ZipFile(to, 'x', zipfile.ZIP_DEFLATED) as archive:
                if os.path.isdir(source):
                    for path in plain_files(source, 300000):
                        archive.write(path, os.path.relpath(path, source))
                else:
                    archive.write(source, os.path.basename(source))
            return {'zip': to, 'bytes': os.path.getsize(to)}
        if os.path.exists(to) and os.listdir(to):
            raise ValueError('Unzip into a folder that does not exist yet or is empty.')
        with zipfile.ZipFile(source) as archive:
            root = os.path.realpath(to) + os.sep
            for member in archive.namelist():
                if not os.path.realpath(os.path.join(to, member)).startswith(root):
                    raise ValueError('Unsafe path in the archive: ' + member)
            archive.extractall(to)
        return {'folder': to}
    if op == 'delete':
        path = safe(a.get('path'))
        assert_removable(path)
        to_trash(path)   # the Trash, so that a mistake can be undone
        return {'path': path, 'recycled': True}
    if op == 'document':
        path = safe(a.get('path'))
        text = document_text(path)
        start = max(0, min(int(a.get('from') or 0), len(text)))
        return {'path': path, 'characters': len(text), 'from': start, 'text': hide(text[start:start + 60000])}
    if op == 'processes':
        wanted = str(a.get('name') or '').lower()
        found = sorted((p for p in processes() if wanted in p['name'].lower()), key=lambda p: -p['memoryMB'])
        return {'total': len(found), 'processes': found[:60]}
    if op == 'endprocess':
        number = int(a.get('id', 0))
        found = next((p for p in processes() if p['id'] == number), None)
        if not found:
            raise ValueError('No such process.')
        if str(a.get('name')) != found['name']:
            raise ValueError("Process %d is called '%s'. Send that exact name." % (number, found['name']))
        if number in (1, os.getpid(), os.getppid()):
            raise ValueError('Ending this one would stop the computer or this connection.')
        os.kill(number, signal.SIGTERM)
        return {'ended': found['name']}
    if op == 'clipboard':
        return clipboard(None if a.get('text') is None else str(a['text']))
    if op == 'run':
        command = str(a.get('command') or '')
        if not command.strip():
            raise ValueError('A command is needed.')
        cwd = safe(a['cwd']) if a.get('cwd') else HOME
        line = elevated(command, cwd) if a.get('admin') is True else ['bash', '-c', command]
        STATE['next'] += 1
        number = STATE['next']
        job = {'id': number, 'out': os.path.join(WORK, '%d.out' % number), 'err': os.path.join(WORK, '%d.err' % number)}
        with open(job['out'], 'wb') as out, open(job['err'], 'wb') as err:
            job['process'] = subprocess.Popen(line, cwd=cwd, stdin=subprocess.PIPE, stdout=out, stderr=err, start_new_session=True)
        STATE['jobs'][number] = job
        wait_job(job, 15000 if a.get('waitMs') is None else a['waitMs'])
        return read_job(job)
    if op == 'input':
        job = job_of(a)
        if job['process'].poll() is not None:
            raise ValueError('That command has already ended.')
        job['process'].stdin.write((str(a.get('text') or '') + '\n').encode())
        job['process'].stdin.flush()
        wait_job(job, 3000)
        return read_job(job)
    if op == 'output':
        job = job_of(a)
        if a.get('waitMs'):
            wait_job(job, a['waitMs'])
        return read_job(job)
    if op == 'kill':
        job = job_of(a)
        stop_tree(job)
        return read_job(job)
    if op == 'open':
        target = str(a.get('target') or '').strip()
        if not target:
            raise ValueError('Name what to open: a program, file, folder or web address.')
        target = os.path.expanduser(target)
        extra = str(a.get('args') or '').split()
        if MAC:
            is_thing = os.path.exists(target) or '://' in target
            line = ['open', target] if is_thing else ['open', '-a', target]
            if extra:
                line += ['--args'] + extra
        elif shutil.which(target):
            line = [target] + extra
        else:
            line = ['xdg-open', target]
        if not shutil.which(line[0]):
            raise ValueError('This computer cannot open things from here (%s is missing).' % line[0])
        subprocess.Popen(line, cwd=HOME, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return {'opened': target}
    if op in ('window', 'wait', 'screen', 'look', 'record'):
        raise ValueError('The window tree and recording work on Windows only. Use see for a picture, files and commands here.')
    raise ValueError('Unknown tool: %s' % op)


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def reply(self, status, origin, body=None):
        data = b'' if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        # A website that points its own name at this computer sends its own Host and Origin, and is refused.
        origin = self.headers.get('origin', '')
        if self.headers.get('host') != '127.0.0.1:%d' % PORT or origin not in ORIGINS:
            self.reply(403, '', {'error': 'refused'})
            return ''
        return origin

    def do_OPTIONS(self):
        origin = self.allowed()
        if origin:
            self.reply(204, origin)

    def do_POST(self):
        origin = self.allowed()
        if not origin:
            return
        given = re.sub('^Bearer ', '', self.headers.get('authorization', ''))
        if not hmac.compare_digest(given.encode(), KEY.encode()):
            return self.reply(401, origin, {'error': 'This is not the paired Xroga session.'})
        length = int(self.headers.get('content-length') or 0)
        if length < 0 or length > 12 * 1024 * 1024:
            return self.reply(413, origin, {'error': 'Too large.'})
        try:
            request = json.loads(self.rfile.read(length) or b'{}')
            if self.path == '/mode':
                if request.get('mode') not in ('ask', 'auto', 'full'):
                    raise ValueError('Unknown mode.')
                STATE['mode'] = request['mode']
                print(time.strftime('%H:%M:%S'), ' mode:', STATE['mode'], flush=True)
                return self.reply(200, origin, {'ok': True, 'result': {'mode': STATE['mode']}})
            if self.path == '/disconnect':
                STATE['stop'] = True
                return self.reply(200, origin, {'ok': True, 'result': {}})
            if self.path != '/tool':
                return self.reply(404, origin, {'error': 'Not found.'})
            op, a = str(request.get('tool')), request.get('args') or {}
            # "approved" is set by the website only after the person presses Allow; the model cannot send it.
            if needs_approval(op, a) and request.get('approved') is not True:
                return self.reply(200, origin, {'ok': False, 'needsApproval': True})
            shown = str(a.get('command') or a.get('target') or a.get('path') or '')
            print(time.strftime('%H:%M:%S'), '', op, '', hide(shown), flush=True)
            with ONE_AT_A_TIME:
                result = tool(op, a)
            self.reply(200, origin, {'ok': True, 'result': result})
        except Exception as problem:   # the website is told what went wrong
            self.reply(200, origin, {'ok': False, 'error': str(problem)})


def main():
    global WORK
    if len(KEY) < 32:
        print('Open Xroga, choose "Connect my computer" and copy the line it shows.')
        return
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        print('Xroga is already connected in another window. Close that window first.')
        return
    WORK = tempfile.mkdtemp(prefix='xroga-connect-')
    server.timeout = 0.5
    import base64
    for shade, row in zip((27, 33, 33, 69, 75, 111), base64.b64decode('4paI4paI4pWXICDilojilojilZfilojilojilojilojilojilojilZcgIOKWiOKWiOKWiOKWiOKWiOKWiOKVlyAg4paI4paI4paI4paI4paI4paI4pWXICDilojilojilojilojilojilZcgCuKVmuKWiOKWiOKVl+KWiOKWiOKVlOKVneKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVlOKVkOKVkOKVkOKVkOKVnSDilojilojilZTilZDilZDilojilojilZcKIOKVmuKWiOKWiOKWiOKVlOKVnSDilojilojilojilojilojilojilZTilZ3ilojilojilZEgICDilojilojilZHilojilojilZEgIOKWiOKWiOKWiOKVl+KWiOKWiOKWiOKWiOKWiOKWiOKWiOKVkQog4paI4paI4pWU4paI4paI4pWXIOKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVl+KWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVkSAgIOKWiOKWiOKVkeKWiOKWiOKVlOKVkOKVkOKWiOKWiOKVkQrilojilojilZTilZ0g4paI4paI4pWX4paI4paI4pWRICDilojilojilZHilZrilojilojilojilojilojilojilZTilZ3ilZrilojilojilojilojilojilojilZTilZ3ilojilojilZEgIOKWiOKWiOKVkQrilZrilZDilZ0gIOKVmuKVkOKVneKVmuKVkOKVnSAg4pWa4pWQ4pWdIOKVmuKVkOKVkOKVkOKVkOKVkOKVnSAg4pWa4pWQ4pWQ4pWQ4pWQ4pWQ4pWdIOKVmuKVkOKVnSAg4pWa4pWQ4pWd').decode('utf-8').split(chr(10))):
        print('[1;38;5;%dm  %s[0m' % (shade, row))
    print('[38;5;75m  Super Intelligence, running on your computer[0m', flush=True)
    print('\nXroga is connected to this computer.\nEverything it does is listed below. Close this window to disconnect.\n', flush=True)
    for name in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(name, lambda *_: STATE.update(stop=True))
    try:
        while not STATE['stop']:
            server.handle_request()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        for job in STATE['jobs'].values():
            stop_tree(job)
        shutil.rmtree(WORK, ignore_errors=True)
        print('Disconnected.')


main()
